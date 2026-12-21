import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { encodeSegment } from '../../vendor/harness-session-persistence-jsonl/lib/types/format.js'

/** Count durable request observations, which survive rebuilding the native display projection. */
export async function modelRequestCount(workspace, sessionId) {
  const path = join(workspace, '.rove/sessions', `${encodeSegment(sessionId)}.jsonl`)
  let content
  try { content = await readFile(path, 'utf8') }
  catch (error) { if (error.code === 'ENOENT') return 0; throw error }
  // appendFile can be observed while its final record is still being written.
  const complete = content.slice(0, content.lastIndexOf('\n') + 1)
  return complete.split('\n').filter(line => line.trim()).map(line => JSON.parse(line))
    .filter(event => event.sessionId === sessionId && event.type === 'model/request').length
}
