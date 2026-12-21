import type { Readable } from 'node:stream'
import { SshCommandError, type openSshSession } from './ssh-tunnel.js'

/** Read the private installer's error result; stderr remains available for progress details. */
export async function executeHostInstaller(session: Awaited<ReturnType<typeof openSshSession>>, argv: readonly string[],
  input: string | Readable, signal: AbortSignal, progress?: (text: string) => void, responseLimit?: number) {
  try { return await session.execute(argv, input, signal, progress, responseLimit) }
  catch (error) {
    if (error instanceof SshCommandError && error.stdout !== undefined) {
      let result: unknown
      try { result = JSON.parse(error.stdout) }
      catch { throw error } // SSH and shell failures need not contain a controller response.
      if (result && typeof result === 'object') {
        const message: unknown = Reflect.get(result, 'error')
        if (typeof message === 'string' && message.trim()) throw new Error(message, { cause: error })
      }
    }
    throw error
  }
}
