import type { FileSystem, FsTarget, FsInfo } from '@deepseek-ai/dsh-fs'

/** Single byte ranges cover native media seeking. Multipart requests are refused. */
export function byteRange(header: string | null, size: number): { start: number; end: number; partial: boolean } | undefined {
  if (!header) return { start: 0, end: size - 1, partial: false }
  const match = /^bytes=(\d*)-(\d*)$/.exec(header)
  if (!match || !match[1] && !match[2] || !size) return undefined
  let start: number, end: number
  if (!match[1]) { const suffix = Number(match[2]); if (!Number.isSafeInteger(suffix) || suffix <= 0) return undefined; start = Math.max(0, size - suffix); end = size - 1 }
  else { start = Number(match[1]); end = match[2] ? Number(match[2]) : size - 1 }
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= size || end < start) return undefined
  return { start, end: Math.min(end, size - 1), partial: true }
}

export async function streamFile(request: Request, fs: FileSystem, target: FsTarget, mediaType: string, lifetime: AbortSignal): Promise<Response> {
  const abort = new AbortController(), signal = AbortSignal.any([request.signal, lifetime, abort.signal])
  signal.throwIfAborted()
  const info = await fs.stat(target, signal)
  const headers: Record<string, string> = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "sandbox; default-src 'none'", 'Accept-Ranges': 'bytes', 'Content-Type': mediaType }
  if (!info || info.type !== 'file' || info.size === undefined) return new Response(null, { status: 404, headers })
  if (!Number.isSafeInteger(info.size) || info.size < 0) throw new Error('Invalid media size.')
  const etag = '"' + encodeURIComponent(String(info.version)) + '"'
  headers.ETag = etag
  const range = byteRange(request.headers.get('if-range') && request.headers.get('if-range') !== etag ? null : request.headers.get('range'), info.size)
  if (!range) return new Response(null, { status: 416, headers: { ...headers, 'Content-Range': 'bytes */' + info.size } })
  headers['Content-Length'] = String(Math.max(0, range.end - range.start + 1))
  if (range.partial) headers['Content-Range'] = `bytes ${range.start}-${range.end}/${info.size}`
  const status = range.partial ? 206 : 200
  if (request.method === 'HEAD' || !info.size) return new Response(null, { status, headers })
  let offset = range.start
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        signal.throwIfAborted()
        const current: FsInfo | undefined = await fs.stat(target, signal)
        if (current?.version !== info.version || current.size !== info.size) throw new Error('The media file changed. Open it again.')
        const length = Math.min(256 * 1024, range.end - offset + 1)
        const chunk = await fs.readByteRange(target, { offset, length }, signal)
        signal.throwIfAborted()
        if (chunk.byteLength !== length) throw new Error('The media file ended early.')
        offset += chunk.length; controller.enqueue(chunk)
        if (offset > range.end) controller.close()
      } catch (error) { controller.error(error); abort.abort() }
    },
    cancel() { abort.abort() },
  }, { highWaterMark: 0 })
  return new Response(body, { status, headers })
}
