/** OpenSSH invokes this short-lived helper; answers return only on its private stdout. */
import { connect } from 'node:net'

const socket = connect(process.env.ROVE_SSH_PROMPT_SOCKET!)
socket.setEncoding('utf8')
let response = ''
socket.once('connect', () => socket.write(JSON.stringify({ key: process.env.ROVE_SSH_PROMPT_KEY,
  message: process.argv[2] ?? 'SSH authentication', hint: process.env.SSH_ASKPASS_PROMPT }) + '\n'))
socket.on('data', data => {
  response += data.toString()
  if (response.length > 32768) { process.exitCode = 1; socket.destroy(); return }
  const end = response.indexOf('\n')
  if (end < 0) return
  try {
    const value = JSON.parse(response.slice(0, end))
    if (typeof value.answer !== 'string') process.exitCode = 1
    else process.stdout.write(value.answer + '\n')
  } catch { process.exitCode = 1 }
  socket.end()
})
socket.once('error', () => { process.exitCode = 1 })
socket.once('end', () => { if (!response.includes('\n')) process.exitCode = 1 })
