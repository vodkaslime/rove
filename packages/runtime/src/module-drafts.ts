import { precheckCode } from '@deepseek-ai/dsh-cordis-host-runner/sandbox'
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { writeFileAtomic } from '@deepseek-ai/dsh-atomic-write'
import { assertModuleName, parseManifest, parseModuleIcon, type ModuleManifest } from './module-manifest.js'
import { moduleDirectory, moduleFile } from './module-files.js'

export interface ProposeModuleInput {
  name: string
  description: string
  summary: string
  source?: string
  clientSource?: string
  capabilities: string[]
  baseDigest: string | null
  /** Optional semantic icon; omitted updates retain the installed icon. */
  icon?: string
}
export type DraftStatus = 'pending' | 'applied' | 'dismissed' | 'failed'
export interface ModuleOrigin { sessionId: string; pluginId: string; packageId: string }
/** Original author identity; it does not retain an Agent or authorize execution. */
export interface ModuleAuthor { sessionId: string; parentSessionId?: string }
export interface ModuleDraft {
  schemaVersion: 1
  id: string
  createdAt: string
  manifest: ModuleManifest
  source?: string
  clientSource?: string
  summary: string
  baseDigest: string | null
  status: DraftStatus
  error?: string
  backupPath?: string
  recovery?: string
  origin?: ModuleOrigin
  author?: ModuleAuthor
}
export interface ModuleDraftInfo {
  /** Exact source plugin identity when this draft was saved from a live capability. */
  origin?: ModuleOrigin
  id: string
  name: string
  summary: string
  createdAt: string
  baseDigest: string | null
  status: DraftStatus | 'invalid'
  error?: string
  backupPath?: string
  recovery?: string
  author?: ModuleAuthor
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected a module draft object')
  return value as Record<string, unknown>
}
function digest(value: unknown): asserts value is string | null {
  if (value !== null && (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value))) throw new Error('baseDigest must be null for a new module or the digest returned by module_inspect')
}
export function assertDraftId(id: unknown): asserts id is string {
  if (typeof id !== 'string' || !/^draft-[a-f0-9-]{36}$/.test(id)) throw new Error('Invalid draft id')
}

export function parseProposal(value: unknown): ProposeModuleInput {
  const input = object(value)
  if (Object.keys(input).some(key => !['name', 'description', 'summary', 'source', 'clientSource', 'capabilities', 'baseDigest', 'icon'].includes(key))) throw new Error('Unknown module proposal field')
  assertModuleName(input.name)
  if (typeof input.description !== 'string' || !input.description.trim() || input.description.length > 2000) throw new Error('Description must contain 1–2000 characters')
  if (typeof input.summary !== 'string' || !input.summary.trim() || input.summary.length > 2000) throw new Error('Explain the proposed change in 1–2000 characters')
  if (input.source === undefined && input.clientSource === undefined) throw new Error('Provide Host source, Client source, or both')
  for (const key of ['source', 'clientSource']) {
    const code = input[key]
    if (code !== undefined && (typeof code !== 'string' || !code.trim() || Buffer.byteLength(code) > 64 * 1024)) throw new Error(`${key} must contain 1–65536 UTF-8 bytes`)
  }
  if (!Array.isArray(input.capabilities) || input.capabilities.length > 32 || input.capabilities.some(cap => typeof cap !== 'string' || cap.length > 200)) throw new Error('Use up to 32 short capability descriptions')
  const icon = parseModuleIcon(input.icon)
  digest(input.baseDigest)
  return { name: input.name, description: input.description.trim(), summary: input.summary.trim(), source: input.source as string | undefined, clientSource: input.clientSource as string | undefined, capabilities: input.capabilities as string[], baseDigest: input.baseDigest, icon }
}

// Harness compiles the async function body without evaluating it.
export function validateModuleSource(source?: string, clientSource?: string) {
  if (source !== undefined) precheckCode(source, 'code.host')
  if (clientSource !== undefined) precheckCode(clientSource, 'code.client')
}

export function draftDigest(draft: ModuleDraft) {
  return createHash('sha256').update(JSON.stringify({ id: draft.id, createdAt: draft.createdAt, manifest: draft.manifest, source: draft.source, clientSource: draft.clientSource, summary: draft.summary, baseDigest: draft.baseDigest, origin: draft.origin, author: draft.author })).digest('hex')
}
export function draftInfo(draft: ModuleDraft): ModuleDraftInfo {
  return { id: draft.id, name: draft.manifest.name, summary: draft.summary, createdAt: draft.createdAt, baseDigest: draft.baseDigest, status: draft.status, error: draft.error, backupPath: draft.backupPath, recovery: draft.recovery, author: draft.author, origin: draft.origin }
}

export class ModuleDraftStore {
  readonly path: string
  /** Drafts are shared with the global module catalog, not a project folder. */
  constructor(private readonly root: string) { this.path = join(root, 'module-drafts') }

  private async prepare() {
    await moduleDirectory(this.root)
    await moduleDirectory(this.path)
  }

  async read(id: string): Promise<ModuleDraft> {
    assertDraftId(id)
    await this.prepare()
    const data = object(JSON.parse(await moduleFile(join(this.path, `${id}.json`), 512 * 1024)))
    if (data.schemaVersion !== 1 || data.id !== id || typeof data.createdAt !== 'string' || !Number.isFinite(Date.parse(data.createdAt))) throw new Error('Invalid draft metadata')
    if (!['pending', 'applied', 'dismissed', 'failed'].includes(String(data.status))) throw new Error('Invalid draft status')
    const manifestValue = object(data.manifest)
    const manifest = parseManifest(manifestValue, String(manifestValue.name))
    if (manifest.template !== undefined) throw new Error('Drafts must describe custom source without automatic template startup')
    const input = parseProposal({ name: manifest.name, description: manifest.description, capabilities: manifest.capabilities, summary: data.summary, source: data.source, clientSource: data.clientSource, baseDigest: data.baseDigest, icon: manifest.icon })
    if (Boolean(manifest.entry) !== (input.source !== undefined) || Boolean(manifest.clientEntry) !== (input.clientSource !== undefined)) throw new Error('Draft source must match its manifest entries')
    let origin: ModuleOrigin | undefined
    if (data.origin !== undefined) {
      const saved = object(data.origin)
      if (typeof saved.sessionId !== 'string' || !saved.sessionId || ![saved.pluginId, saved.packageId].every(value => typeof value === 'string' && /^[a-z0-9-]{1,100}$/.test(value))) throw new Error('Invalid draft origin')
      origin = { sessionId: saved.sessionId as string, pluginId: saved.pluginId as string, packageId: saved.packageId as string }
    }
    let author: ModuleAuthor | undefined
    if (data.author !== undefined) {
      const saved = object(data.author)
      if (typeof saved.sessionId !== 'string' || !saved.sessionId || (saved.parentSessionId !== undefined && (typeof saved.parentSessionId !== 'string' || !saved.parentSessionId))) throw new Error('Invalid draft author')
      author = { sessionId: saved.sessionId, ...(saved.parentSessionId === undefined ? {} : { parentSessionId: saved.parentSessionId as string }) }
    }
    return { schemaVersion: 1, id, createdAt: data.createdAt, manifest, source: input.source, clientSource: input.clientSource, summary: input.summary, baseDigest: input.baseDigest, status: data.status as DraftStatus,
      origin, author,
      error: typeof data.error === 'string' ? data.error : undefined, backupPath: typeof data.backupPath === 'string' ? data.backupPath : undefined,
      recovery: typeof data.recovery === 'string' ? data.recovery : undefined }
  }

  async write(draft: ModuleDraft) {
    assertDraftId(draft.id)
    await this.prepare()
    const target = join(this.path, `${draft.id}.json`)
    await writeFileAtomic(target, JSON.stringify(draft, null, 2) + '\n', { mode: 0o600 })
  }

  async list(): Promise<ModuleDraftInfo[]> {
    await this.prepare()
    const result: ModuleDraftInfo[] = []
    for (const file of await readdir(this.path)) {
      if (!/^draft-[a-f0-9-]{36}\.json$/.test(file)) continue
      const id = file.slice(0, -5)
      try { result.push(draftInfo(await this.read(id))) }
      catch (error) { result.push({ id, name: 'Unreadable draft', summary: 'Repair or remove this draft file to recover it.', createdAt: '', baseDigest: null, status: 'invalid', error: String(error) }) }
    }
    return result.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }
}
