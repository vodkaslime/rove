import { constants } from 'node:fs'
import { open } from 'node:fs/promises'
import { basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse, type DefaultTreeAdapterMap } from 'parse5'
import type { Clipboard, ClipboardItem, ClipboardBookmark } from 'electron'

export interface ClipboardImage { url: string; name: string; mediaType: string; data: Uint8Array }
const htmlLimit = 16 * 1024 * 1024, imageLimit = 32 * 1024 * 1024, totalLimit = 64 * 1024 * 1024
const clean = (html: string) => html.replace(/\0+$/, '')

/** Enrich only the copy still owned by this request. Preserve Chromium's native
 * custom MIME payload so Rove-to-Rove paste keeps the original block structure.
 */
export async function completeDocumentClipboard(input: unknown, clipboard: Pick<Clipboard, 'read' | 'write'>,
  item: (data: Record<string, Blob | ClipboardBookmark>) => ClipboardItem): Promise<boolean> {
  const request = input as { token?: unknown; html?: unknown } | null
  if (!request || typeof request.token !== 'string' || !/^[a-f\d-]{36}$/.test(request.token) || typeof request.html !== 'string'
    || Buffer.byteLength(request.html) > totalLimit) throw new Error('Invalid document clipboard payload.')
  const marker = '<!--rove-copy:' + request.token + '-->', original = (await clipboard.read()).filter(value => value.types.length)
  const index = original.findIndex(value => value.types.includes('text/html'))
  if (index < 0) return false
  const expected = await (await original[index]!.getType('text/html')).text()
  if (!clean(expected).endsWith(marker)) return false
  let bytes = 0
  const values = await Promise.all(original.map(async (value, position) => {
    const entries = await Promise.all(value.types.map(async type => {
      const content = position === index && type === 'text/html' ? new Blob([request.html as string], { type }) : await value.getType(type)
      bytes += content instanceof Blob ? content.size : Buffer.byteLength(JSON.stringify(content))
      if (bytes > totalLimit) throw new Error('Clipboard content exceeds 64 MiB.')
      return [type, content] as const
    }))
    return item(Object.fromEntries(entries))
  }))
  const current = (await clipboard.read()).find(value => value.types.includes('text/html'))
  if (!current || await (await current.getType('text/html')).text() !== expected) return false
  await clipboard.write(values)
  return true
}

/** Local OS clipboard intake, like a file picker: callers cannot supply paths.
 * Only image sources actually offered by the current clipboard are admitted.
 * The editor uploads these bytes through its original Client attachment owner.
 */
export async function readClipboardImages(input: unknown, readHtml: () => string | Promise<string>, validateImage: (bytes: Buffer) => boolean): Promise<ClipboardImage[]> {
  if (typeof input !== 'string' || input.length > htmlLimit) throw new Error('Invalid clipboard content.')
  const html = clean(await readHtml())
  if (html.length > htmlLimit || clean(input) !== html) throw new Error('The clipboard changed. Copy the content again.')
  const sources = new Set<string>()
  const visit = (node: DefaultTreeAdapterMap['node']) => {
    if ('tagName' in node && node.tagName === 'img') {
      const url = node.attrs.find(attr => attr.name === 'src')?.value
      if (url && /^file:/i.test(url)) sources.add(url)
    }
    if ('childNodes' in node) node.childNodes.forEach(visit)
  }
  visit(parse(html))
  if (sources.size > 64) throw new Error('Too many clipboard images.')
  const result: ClipboardImage[] = []; let total = 0
  for (const url of sources) {
    const address = new URL(url)
    if (address.hostname && address.hostname !== 'localhost' || address.search || address.hash) throw new Error('Unsupported clipboard image location.')
    const path = fileURLToPath(address), file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    try {
      const stat = await file.stat()
      if (!stat.isFile() || stat.size < 8 || stat.size > imageLimit || (total += stat.size) > totalLimit) throw new Error('The clipboard image is empty or too large.')
      const bytes = Buffer.alloc(stat.size)
      let offset = 0
      while (offset < bytes.length) { const read = await file.read(bytes, offset, bytes.length - offset, offset); if (!read.bytesRead) throw new Error('The clipboard image changed.'); offset += read.bytesRead }
      const after = await file.stat()
      if (after.size !== stat.size || after.mtimeMs !== stat.mtimeMs) throw new Error('The clipboard image changed.')
      const mediaType = bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? 'image/png'
        : bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 ? 'image/jpeg' : undefined
      if (!mediaType || !validateImage(bytes)) throw new Error('The clipboard file is not a supported image.')
      result.push({ url, name: basename(path), mediaType, data: new Uint8Array(bytes) })
    } finally { await file.close() }
  }
  if (clean(await readHtml()) !== html) throw new Error('The clipboard changed. Copy the content again.')
  return result
}
