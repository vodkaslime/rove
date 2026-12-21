import { randomBytes } from 'node:crypto'
import { createServer, type Socket } from 'node:net'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { SshPrompt } from './ssh-types.js'

const quote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`

/** Present OpenSSH's own prompts; neither credentials nor trust decisions are persisted here. */
export async function createSshAskpass(directory: string, ask: (message: string, kind: SshPrompt['kind'], signal: AbortSignal) => Promise<string | undefined>) {
  const key = randomBytes(32).toString('hex'), path = join(directory, 'prompt.sock'), sockets = new Set<Socket>()
  const controller = new AbortController()
  let queue = Promise.resolve()
  const server = createServer(socket => {
    socket.setEncoding('utf8')
    sockets.add(socket)
    socket.once('close', () => sockets.delete(socket))
    socket.on('error', () => socket.destroy())
    let input = '', consumed = false
    socket.on('data', data => {
      if (consumed) return
      input += data.toString()
      if (input.length > 32768) { socket.destroy(); return }
      const end = input.indexOf('\n')
      if (end < 0) return
      consumed = true
      let message: { key?: unknown; message?: unknown; hint?: unknown }
      try { message = JSON.parse(input.slice(0, end)) } catch { socket.destroy(); return }
      if (message.key !== key || typeof message.message !== 'string') { socket.destroy(); return }
      const text = message.message
      queue = queue.then(async () => {
        if (socket.destroyed || controller.signal.aborted) return
        // OpenSSH's host-key question does not set SSH_ASKPASS_PROMPT.
        const hostKeyQuestion = /Are you sure you want to continue connecting \(yes\/no(?:\/\[fingerprint\])?\)\?\s*$/.test(text)
        const answer = await ask(text, message.hint === 'confirm' || hostKeyQuestion ? 'confirm' : message.hint === 'none' ? 'notice' : 'secret', controller.signal)
        if (!socket.destroyed) socket.end(JSON.stringify({ answer }) + '\n')
      }).catch(() => { socket.destroy() })
    })
  })
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(path, resolve) })
  const script = join(directory, 'askpass')
  try {
    await writeFile(script, `#!/bin/sh\nexec ${quote(process.execPath)} ${quote(fileURLToPath(new URL('./ssh-askpass.cjs', import.meta.resolve('@rove/desktop/host'))))} "$@"\n`, { mode: 0o700 })
  } catch (error) { server.close(); throw error }
  return {
    env: { SSH_ASKPASS: script, SSH_ASKPASS_REQUIRE: 'force', DISPLAY: process.env.DISPLAY || 'rove-ssh', ROVE_SSH_PROMPT_SOCKET: path, ROVE_SSH_PROMPT_KEY: key },
    async dispose() {
      controller.abort()
      for (const socket of sockets) socket.destroy()
      await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
      await queue
    },
  }
}
