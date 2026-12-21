import { lstat, mkdir, readdir, rm, rmdir } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { writeFileAtomic } from '@deepseek-ai/dsh-atomic-write'
import { DirectoryTransaction, TransactionLock } from '@rove/harness-desktop/directory-transaction'
import { assertModuleName } from './module-manifest.js'
import { assertDraftId } from './module-drafts.js'
import { moduleDirectory, moduleFile } from './module-files.js'

const transactionId = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/
const digest = /^[a-f0-9]{64}$/
// A Host can retain several workspace Agents at once. They share the global
// module catalog, so their repository-local queues must also share one
// in-process queue before entering Harness's process lock.
const catalogQueues = new Map<string, Promise<unknown>>()
export interface ModuleFileOperation {
  schemaVersion: 1
  id: string
  name: string
  baseDigest: string | null
  installedDigest: string
  draft?: { id: string; digest: string }
}
export interface ModuleFileRecovery {
  operation: ModuleFileOperation
  outcome: 'installed' | 'not-installed' | 'conflict'
  message: string
  backupPath?: string
}

/** Application receipts around Harness's unchanged directory transaction. */
export class ModuleFileTransactions {
  readonly root: string
  private readonly modules: string
  private readonly history: string
  private readonly lock: TransactionLock
  private tail: Promise<unknown> = Promise.resolve()
  private closed = false

  constructor(root: string, private readonly readDigest: (name: string) => Promise<string>, private readonly settled: (recovery: ModuleFileRecovery) => Promise<void>) {
    // Module source is application-global. `root` is the resolved Rove data
    // home (the same home that stores shared settings and history), rather
    // than the active workspace directory.
    this.root = join(root, 'module-transactions')
    this.modules = join(root, 'modules')
    this.history = join(root, 'module-history')
    this.lock = new TransactionLock({ root: this.root, lock: join(this.root, 'lock') })
  }

  private paths(operation: ModuleFileOperation) {
    const directory = join(this.root, operation.id)
    return { directory, profile: join(this.modules, operation.name), staging: join(directory, 'staging'),
      rollback: join(this.history, `${operation.name}-${operation.id}`), pending: join(directory, 'pending.json') }
  }

  private async current(operation: ModuleFileOperation) {
    const path = this.paths(operation).profile
    const info = await lstat(path).catch(error => {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
      throw error
    })
    if (!info) return null
    if (!info.isDirectory() || info.isSymbolicLink()) throw new Error(`Module must be a regular saved-module directory: ${path}`)
    return this.readDigest(operation.name)
  }

  async withLock<T>(work: () => Promise<T>): Promise<T> {
    if (this.closed) throw new Error('Module file transactions have stopped')
    const previous = catalogQueues.get(this.root) ?? Promise.resolve()
    const result = previous.then(async () => {
      await moduleDirectory(join(this.modules, '..'))
      await moduleDirectory(this.modules)
      await moduleDirectory(this.root)
      await moduleDirectory(this.history)
      return this.lock.withLock(async () => { await this.recover(); return work() })
    })
    const queued = result.catch(() => undefined)
    catalogQueues.set(this.root, queued)
    this.tail = queued
    void queued.then(() => { if (catalogQueues.get(this.root) === queued) catalogQueues.delete(this.root) })
    return result
  }

  async close() {
    this.closed = true
    await this.tail
  }

  private async readOperation(id: string): Promise<ModuleFileOperation> {
    const value = JSON.parse(await moduleFile(join(this.root, id, 'operation.json'))) as ModuleFileOperation
    if (!value || value.schemaVersion !== 1 || value.id !== id || !transactionId.test(id)
      || (value.baseDigest !== null && (typeof value.baseDigest !== 'string' || !digest.test(value.baseDigest)))
      || typeof value.installedDigest !== 'string' || !digest.test(value.installedDigest)) throw new Error(`Invalid module installation receipt: ${id}`)
    assertModuleName(value.name)
    if (value.draft) {
      assertDraftId(value.draft.id)
      if (typeof value.draft.digest !== 'string' || !digest.test(value.draft.digest)) throw new Error(`Invalid module draft receipt: ${id}`)
    }
    return value
  }

  private async recover() {
    for (const entry of await readdir(this.root, { withFileTypes: true })) {
      if (!transactionId.test(entry.name)) continue
      if (!entry.isDirectory() || entry.isSymbolicLink()) throw new Error(`Invalid module transaction directory: ${join(this.root, entry.name)}`)
      let operation: ModuleFileOperation
      try { operation = await this.readOperation(entry.name) }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
          throw new Error(`Cannot read module installation receipt ${join(this.root, entry.name, 'operation.json')}; files were retained. ${String(error)}`, { cause: error })
        }
        // Staging cannot start before the atomic operation receipt exists.
        const directory = join(this.root, entry.name)
        const files = await readdir(directory, { withFileTypes: true })
        if (files.some(file => !file.isFile() || !/^operation\.json\.[a-f0-9]{12}\.tmp$/.test(file.name))) throw new Error(`Incomplete module installation receipt; files were retained: ${directory}`)
        for (const file of files) await rm(join(directory, file.name))
        await rmdir(directory)
        continue
      }
      const paths = this.paths(operation)
      try { new DirectoryTransaction(paths).recover() }
      catch (error) {
        throw new Error(`Cannot recover module ${operation.name}; files and transaction records were retained at ${paths.directory}. ${String(error)}`, { cause: error })
      }
      let current: string | null | undefined
      let problem: string | undefined
      try { current = await this.current(operation) }
      catch (error) { problem = error instanceof Error ? error.message : String(error) }
      const outcome = current === operation.installedDigest ? 'installed' : current === operation.baseDigest ? 'not-installed' : 'conflict'
      const message = outcome === 'installed'
        ? 'Recovered saved files after an interrupted installation. The module is stopped; review its source and enable it when ready.'
        : outcome === 'not-installed'
          ? 'The interrupted installation did not replace your files. Review the draft again to install it.'
          : `Files changed during an interrupted installation. Existing files and backups were preserved; inspect them before proposing another update.${problem ? ' ' + problem : ''}`
      const backup = await lstat(paths.rollback).catch(error => {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
        throw error
      })
      const recovery: ModuleFileRecovery = { operation, outcome, message, ...(backup ? { backupPath: paths.rollback } : {}) }
      await this.settled(recovery)
      await writeFileAtomic(join(this.history, `${operation.name}-${operation.id}.recovery.json`), JSON.stringify(recovery, null, 2) + '\n', { mode: 0o600 })
      await this.finish(operation)
    }
  }

  private async finish(operation: ModuleFileOperation) {
    const paths = this.paths(operation)
    await rm(paths.staging, { recursive: true, force: true })
    const remaining = await readdir(paths.directory)
    if (remaining.length !== 1 || remaining[0] !== 'operation.json') {
      throw new Error(`Unexpected module transaction files were retained: ${paths.directory}`)
    }
    // Keep the receipt until all staging work is gone. Interruption after its
    // removal leaves only an empty directory that recovery can safely discard.
    await rm(join(paths.directory, 'operation.json'))
    await rmdir(paths.directory)
  }

  /** Must run under withLock; code execution belongs outside this transaction. */
  async install(input: Omit<ModuleFileOperation, 'schemaVersion' | 'id'>, stageFiles: (stage: string) => Promise<void>, committed: (backupPath: string | undefined) => Promise<void>) {
    const operation: ModuleFileOperation = { ...input, schemaVersion: 1, id: randomUUID() }
    const paths = this.paths(operation)
    await mkdir(paths.directory)
    await writeFileAtomic(join(paths.directory, 'operation.json'), JSON.stringify(operation, null, 2) + '\n', { mode: 0o600 })
    const stage = join(paths.staging, 'module')
    try {
      await mkdir(stage, { recursive: true })
      await stageFiles(stage)
      await new DirectoryTransaction(paths).activate(stage, {
        beforeActivate: async () => {
          if (await this.current(operation) !== input.baseDigest) throw new Error('Module changed while installing. Review a new draft based on the current files.')
        },
        afterActivate: () => committed(input.baseDigest === null ? undefined : paths.rollback),
      })
      await this.finish(operation)
    } catch (error) {
      try { await this.recover() }
      catch (recoveryError) { throw new AggregateError([error, recoveryError], 'Module installation and recovery failed; saved files and transaction records were retained.') }
      throw error
    }
  }
}
