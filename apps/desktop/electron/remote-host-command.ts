import { managedRemoteHost } from './remote-host-process.js'

/** Private SSH command entry; only start returns the transient original sign-in URL. */
const command = process.argv[2]
try {
  if (!['start', 'status', 'stop'].includes(command ?? '')) throw new Error('Expected start, status or stop.')
  let input = ''
  process.stdin.setEncoding('utf8')
  for await (const chunk of process.stdin) {
    input += chunk
    if (input.length > 32768) throw new Error('Remote Host request is too large.')
  }
  const controller = new AbortController()
  process.once('SIGINT', () => controller.abort())
  process.once('SIGTERM', () => controller.abort())
  const record = await managedRemoteHost(command as 'start' | 'status' | 'stop', JSON.parse(input), AbortSignal.any([controller.signal, AbortSignal.timeout(60000)]))
  process.stdout.write(JSON.stringify(record ? { running: true, info: record.info, ...(command === 'start' ? { loginUrl: record.loginUrl } : {}) } : { running: false }) + '\n')
} catch (error) {
  process.stderr.write((error instanceof Error ? error.message : String(error)) + '\n')
  process.exitCode = 1
}
