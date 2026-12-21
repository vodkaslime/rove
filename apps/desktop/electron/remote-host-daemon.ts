import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { TransactionLock } from '@rove/harness-desktop/directory-transaction'
import { writeFileAtomic } from '@deepseek-ai/dsh-atomic-write'
import { managedHostState, readManagedHostOptions, readManagedHostRecord, type ManagedRemoteHostRecord } from './remote-host-process.js'
import { prepareDesktopApplicationData } from './application-data-startup.js'
import { invokeHost } from './native-host-request.js'
import { readRemoteHostInfo } from './remote-host-info.js'

/** Private process entry; its original application runtime outlives the SSH launcher. */
async function run(input: unknown) {
  const options = await readManagedHostOptions(input)
  const lock = new TransactionLock({ root: options.home, lock: join(options.home, 'host-process.lock') })
  await lock.withLock(async () => {
    let host: Awaited<ReturnType<typeof import('./app-host.js').createAppHost>> | undefined
    let stopped = false, detached = false, closing: Promise<void> | undefined, record: ManagedRemoteHostRecord | undefined
    let starting: Promise<void> | undefined
    let finish!: () => void
    const lifetime = new Promise<void>(resolve => { finish = resolve })
    const stop = async () => {
      stopped = true
      closing ??= (async () => {
        // The startup caller reports its failure; teardown still drains any acquired Host.
        try { await starting } catch { /* Startup failure is reported by run(). */ }
        try { await host?.dispose() }
        finally {
          try {
            if (record && (await readManagedHostRecord(options.home))?.info.instanceId === record.info.instanceId) await rm(managedHostState(options.home), { force: true })
          } finally { finish() }
        }
      })()
      return closing
    }
    const shutdown = () => { void stop().catch(error => { console.error(error); process.exitCode = 1 }) }
    const interrupted = () => { if (!detached) shutdown() }
    process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown); process.on('disconnect', interrupted)
    starting = (async () => {
      const data = await prepareDesktopApplicationData({ userData: options.home, workspace: options.workspace, recent: [] })
      if (stopped) return
      process.env.ROVE_WORKSPACE = options.workspace
      process.env.ROVE_DATA_HOME = data.home
      process.env.ROVE_SETTINGS_PATH = join(options.home, 'settings.json')
      const { createAppHost } = await import('./app-host.js')
      host = await createAppHost({ profileDir: options.profileDir, remote: { port: 0, stop } })
      if (stopped) return
      const info = readRemoteHostInfo(await invokeHost(host, undefined, 'rove:host:describe'))
      if (stopped || !process.connected) return
      record = { ...options, schemaVersion: 1, pid: process.pid, info, loginUrl: host.remote!.loginUrl }
      await writeFileAtomic(managedHostState(options.home), JSON.stringify(record) + '\n', { mode: 0o600, dirMode: 0o700 })
      if (stopped || !process.connected) return
      await new Promise<void>((resolve, reject) => process.send!({ ready: record }, error => error ? reject(error) : resolve()))
      detached = true
      if (process.connected) process.disconnect()
    })()
    try {
      await starting
      if (!detached) await stop()
      await lifetime
    } finally {
      try { await stop() }
      finally { process.off('SIGINT', shutdown); process.off('SIGTERM', shutdown); process.off('disconnect', interrupted) }
    }
  })
}

if (!process.send) throw new Error('The remote Host daemon requires its application launcher.')
process.once('message', input => {
  void run(input).catch(error => {
    const message = error instanceof Error ? error.message : String(error)
    console.error(message)
    process.exitCode = 1
    if (process.connected) process.send!({ error: message }, () => { if (process.connected) process.disconnect() })
  })
})
