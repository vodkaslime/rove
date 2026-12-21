import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { resolve } from 'node:path'
import { EventEmitter, once } from 'node:events'
import type { SyncSettings } from '../packages/editor/src/shared/document-sync.js'

/** Actual WsgiDAV/cheroot server in a disposable, test-owned directory. */
export interface WebDavBehavior { lockSeconds?: number; historyDelay?: number; refreshDelay?: number; rejectRefresh?: boolean; lockResponseDelay?: number; publishDelay?: number }
export interface WebDavEvent { method: string; path: string; phase: 'request' | 'response'; refresh: boolean; status?: number; time: number }
export async function startWebDav(root: string, password: string, port = 0, delayCreate = false, behavior: WebDavBehavior = {}) {
  const python = process.env.ROVE_TEST_WEBDAV_PYTHON || resolve('.artifacts/document-sync-server-venv/bin/python')
  const child = spawn(python, [resolve('tests/fixtures/webdav-server.py'), root, String(port)], {
    env: { ...process.env, ROVE_TEST_WEBDAV_PASSWORD: password, ROVE_TEST_WEBDAV_DELAY_CREATE: delayCreate ? '1' : '0', ROVE_TEST_WEBDAV_BEHAVIOR: JSON.stringify(behavior) }, stdio: ['ignore', 'pipe', 'pipe'],
  })
  const events: WebDavEvent[] = [], notifications = new EventEmitter()
  let diagnostics = ''
  child.stderr.on('data', chunk => { diagnostics = (diagnostics + String(chunk)).slice(-4000) })
  const lines = createInterface({ input: child.stdout })
  const endpoint = await new Promise<string>((accept, reject) => {
    const timer = setTimeout(() => { child.kill('SIGTERM'); reject(new Error('Independent WebDAV server did not start.')) }, 10000)
    child.once('error', error => { clearTimeout(timer); reject(error) })
    child.once('exit', code => { clearTimeout(timer); reject(new Error('Independent WebDAV server exited: ' + code + '\n' + diagnostics)) })
    lines.on('line', line => {
      if (!line.startsWith('{')) return
      const value = JSON.parse(line) as { port?: number; event?: WebDavEvent }
      if (value.event) { events.push(value.event); notifications.emit('request', value.event) }
      if (value.port) { clearTimeout(timer); accept('http://127.0.0.1:' + value.port + '/') }
    })
  })
  return { endpoint, pid: child.pid!, port: Number(new URL(endpoint).port), events,
    async waitFor(predicate: (event: WebDavEvent) => boolean, after = 0) {
      const existing = events.slice(after).find(predicate)
      if (existing) return existing
      return new Promise<WebDavEvent>((accept, reject) => {
        const timer = setTimeout(() => { notifications.off('request', receive); reject(new Error('Independent WebDAV request did not reach its expected boundary.')) }, 15000)
        const receive = (event: WebDavEvent) => { if (predicate(event)) { clearTimeout(timer); notifications.off('request', receive); accept(event) } }
        notifications.on('request', receive)
      })
    },
    settings: { enabled: true, endpoint, username: 'rove-sync-test', password, intervalSeconds: 3600 } satisfies SyncSettings,
    async stop() {
      if (child.exitCode !== null || child.signalCode !== null) return
      const exited = once(child, 'exit'); child.kill('SIGTERM')
      const timeout = setTimeout(() => child.kill('SIGKILL'), 5000)
      try { await exited } finally { clearTimeout(timeout); lines.close() }
    },
  }
}
