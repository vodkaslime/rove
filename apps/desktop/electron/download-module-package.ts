import { createWriteStream } from 'node:fs'
import { mkdtemp, rename, rm } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { NativeClientAddress } from './client-address.js'

/** Download the reviewed Host archive, replacing a local file only after the entire response arrives. */
export async function downloadModulePackage(
  host: { fetch(request: Request): Promise<Response> }, client: NativeClientAddress,
  name: string, digest: string, options: { name: string; version: string }, destination: string, signal: AbortSignal,
) {
  if (!isAbsolute(destination) || !destination.endsWith('.tgz')) throw new Error('Choose an absolute .tgz destination')
  signal.throwIfAborted()
  const stage = await mkdtemp(join(dirname(destination), '.rove-download-'))
  let response: Response | undefined
  try {
    response = await host.fetch(new Request('http://rove/api/rove/module-export', {
      method: 'POST', headers: { 'content-type': 'application/json' }, signal,
      body: JSON.stringify({ client, name, digest, options }),
    }))
    if (!response.ok) {
      const error = await response.json() as { error?: unknown }
      throw new Error(typeof error.error === 'string' ? error.error : `Module export failed: ${response.status}`)
    }
    const length = Number(response.headers.get('content-length'))
    if (!response.body || response.headers.get('content-type') !== 'application/gzip'
      || response.headers.get('x-rove-module-digest') !== digest || !Number.isSafeInteger(length) || length <= 0) {
      throw new Error('The Host did not return the reviewed module package. Open export again.')
    }
    const path = join(stage, 'module.tgz')
    let received = 0
    const count = new Transform({ transform(chunk: Buffer, _encoding, callback) {
      received += chunk.byteLength
      callback(received > length ? new Error('The downloaded module exceeded its declared size.') : null, chunk)
    } })
    await pipeline(Readable.fromWeb(response.body as import('node:stream/web').ReadableStream<Uint8Array>), count,
      createWriteStream(path, { flags: 'wx' }), { signal })
    if (received !== length) throw new Error('The module download was incomplete. The destination file was preserved.')
    signal.throwIfAborted()
    await rename(path, destination)
    return { ...options, path: destination, filename: basename(destination), digest }
  } finally {
    // A rejected header can leave an unread response. Failed/aborted streams
    // may already be errored; cancellation is only to release their carrier.
    if (response?.body && !response.body.locked) await response.body.cancel().catch(() => undefined)
    await rm(stage, { recursive: true, force: true })
  }
}
