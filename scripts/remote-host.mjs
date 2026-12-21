import { createAppHost } from '../apps/desktop/dist/electron/app-host.js'

const args = process.argv.slice(2)
if (args.length === 1 && args[0] === '--help') {
  console.log('Usage: node scripts/remote-host.mjs [--port PORT]\nStart the source-development Rove Host on loopback. ROVE_WORKSPACE selects its project.\nBuild the desktop first, then use Connect to Host in the source desktop with the printed sign-in URL.')
} else {
  const port = args.length === 0 ? 3081 : args.length === 2 && args[0] === '--port' && /^\d+$/.test(args[1]) ? Number(args[1]) : NaN
  if (!Number.isSafeInteger(port) || port < 0 || port > 65535) {
    console.error('Expected --port followed by an integer from 0 to 65535.')
    process.exitCode = 1
  } else {
    let host
    let closing
    const stop = () => closing ??= Promise.resolve().then(() => host?.dispose())
    const shutdown = () => { void stop().catch(error => { console.error(error); process.exitCode = 1 }) }
    process.once('SIGINT', shutdown)
    process.once('SIGTERM', shutdown)
    try {
      host = await createAppHost({ remote: { port, stop } })
      if (closing) await host.dispose()
      else {
        console.log(`Rove Host listening at ${host.remote.origin}`)
        console.log(`Sign in with the original Harness session: ${host.remote.loginUrl}`)
      }
    } catch (error) {
      console.error(error)
      process.exitCode = 1
      await stop()
    }
  }
}
