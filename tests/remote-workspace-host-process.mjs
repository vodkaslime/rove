import { pathToFileURL } from 'node:url'
import { join } from 'node:path'

// Exercise an isolated compiled application without replacing the release candidate.
const { createAppHost } = await import(pathToFileURL(join(process.argv[2], 'dist/electron/app-host.js')).href)
let host
let closing
const stop = () => closing ??= Promise.resolve().then(() => host?.dispose())
const shutdown = () => { void stop().catch(error => { console.error(error); process.exitCode = 1 }) }
process.once('SIGINT', shutdown)
process.once('SIGTERM', shutdown)
try {
  host = await createAppHost({ remote: { port: 0, stop } })
  if (closing) await host.dispose()
  else console.log(`Sign in with the original Harness session: ${host.remote.loginUrl}`)
} catch (error) {
  console.error(error)
  process.exitCode = 1
  await stop()
}
