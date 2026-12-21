import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { installRemoteHost } from './remote-host-install.js'
import { manageRemoteHostPlugins } from './remote-host-plugins.js'
import { remoteProfileMessageLimit } from './remote-plugin-types.js'
import { deleteRemoteHostConversation } from './remote-conversation-deletion.js'

/** Bundled private installer entry: progress goes to stderr; only its result goes to stdout. */
const resultOutput = process.stdout.write.bind(process.stdout)
// A disconnected SSH reader must not interrupt an admitted original package transaction.
const closedOutput = (error: NodeJS.ErrnoException) => {
  if (error.code !== 'EPIPE' && error.code !== 'ERR_STREAM_DESTROYED') throw error
}
process.stdout.on('error', closedOutput)
process.stderr.on('error', closedOutput)
try {
  let input = ''
  process.stdin.setEncoding('utf8')
  for await (const chunk of process.stdin) {
    input += chunk
    if (Buffer.byteLength(input) > remoteProfileMessageLimit) throw new Error('Remote Host installation request is too large.')
  }
  const request: unknown = JSON.parse(input)
  // As with the desktop's quit flow, admitted installation finishes before exit.
  // These listeners do not retain the event loop after the transaction settles.
  for (const signal of ['SIGHUP', 'SIGINT', 'SIGTERM'] as const) process.on(signal, () => undefined)
  for (const key of Object.keys(process.env)) if (key.startsWith('ROVE_') || key === 'NODE_OPTIONS' || key === 'ELECTRON_RUN_AS_NODE') delete process.env[key]
  // Original candidate processes can write diagnostics through the parent stream.
  process.stdout.write = process.stderr.write.bind(process.stderr)
  const runtime = join(dirname(fileURLToPath(import.meta.url)), 'runtime')
  const action = request && typeof request === 'object' ? Reflect.get(request, 'action') : undefined
  if (action !== undefined && action !== 'plugins-list' && action !== 'plugins-mutate' && action !== 'profile-read' && action !== 'conversation-delete') throw new Error('Unknown remote Host operation.')
  const execute = action === undefined ? installRemoteHost : action === 'conversation-delete' ? deleteRemoteHostConversation : manageRemoteHostPlugins
  const result = await execute(runtime, request, text => { process.stderr.write(text) })
  resultOutput(JSON.stringify(result) + '\n')
} catch (error) {
  const message = error instanceof Error ? error.message : String(error)
  process.stderr.write(message + '\n')
  // Keep the bounded result separate from pnpm/startup output. Even escaped
  // control characters fit inside the SSH response's 64 KiB limit.
  resultOutput(JSON.stringify({ error: message.slice(0, 8192) }) + '\n')
  process.exitCode = 1
} finally { process.stdout.write = resultOutput }
