import type { AttachmentStore, ImageMediaType } from '@deepseek-ai/dsh-attachment'
import { proxyRouteFor } from '@deepseek-ai/dsh-http-proxy'
import { isNonPublicIpLiteral, publicHttpNetwork } from '@deepseek-ai/dsh-web-fetch-http/src/network.ts'
import { isSameOrigin, validateFetchUrl } from '@deepseek-ai/dsh-web-fetch-http/src/policy.ts'
import { webAddress, type DownloadedImage } from '../shared/document-web.js'

const extensions: Record<ImageMediaType, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' }
export const maxDownloadedImageBytes = 8 * 1024 * 1024

/** Explicit binary intake through the original anonymous HTTP transport and proxy policy.
 * The text-only WebRuntime remains the owner of page/provider selection.
 * No file is published here: Apply uses the original editor attachment importer.
 */
export async function downloadDocumentImage(value: string, attachments: Pick<AttachmentStore, 'validateImage' | 'imageLimits'>, signal: AbortSignal): Promise<DownloadedImage> {
  let url = validateFetchUrl(webAddress(value))
  const limit = Math.min(maxDownloadedImageBytes, attachments.imageLimits.maxImageBytes)
  for (let redirects = 0; ; redirects++) {
    signal.throwIfAborted()
    const route = proxyRouteFor(url), headers = { 'user-agent': 'rove-document-editor', accept: Object.keys(extensions).join(',') }
    const request = route.proxied && !isNonPublicIpLiteral(url.hostname)
      ? await publicHttpNetwork.requestVia(route.dispatcher, url, headers, signal)
      : await publicHttpNetwork.request(url, await publicHttpNetwork.resolve(url.hostname, signal), headers, signal)
    const { response } = request
    try {
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get('location')
        if (redirects >= 5 || !location) throw new Error('The image redirect could not be followed. Use its final URL.')
        const target = validateFetchUrl(webAddress(new URL(location, url).href))
        if (!isSameOrigin(url, target)) throw new Error('The image redirect could not be followed. Use its final URL.')
        url = target
        continue
      }
      if (response.status < 200 || response.status >= 300 || response.status === 206) throw new Error('The address did not return a complete image.')
      const mediaType = (response.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase() as ImageMediaType
      if (!Object.hasOwn(extensions, mediaType) || !attachments.imageLimits.mediaTypes.includes(mediaType)) throw new Error('Use a direct PNG, JPEG, WebP or GIF image URL.')
      const declared = response.headers.get('content-length')
      if (declared !== null && Number(declared) > limit) throw new Error('Choose a web image up to 8 MiB and within the configured image limit.')
      const reader = response.body?.getReader(), chunks: Uint8Array[] = []
      let size = 0
      try {
        if (reader) for (;;) {
          signal.throwIfAborted()
          const { done, value: chunk } = await reader.read()
          if (done) break
          size += chunk.byteLength
          if (size > limit) throw new Error('Choose a web image up to 8 MiB and within the configured image limit.')
          chunks.push(chunk)
        }
      } finally { await reader?.cancel().catch(() => {}); reader?.releaseLock() }
      signal.throwIfAborted()
      const data = Buffer.concat(chunks, size)
      try { await attachments.validateImage({ data, mediaType }) }
      catch { throw new Error('The downloaded image is damaged or exceeds the configured image limits.') }
      signal.throwIfAborted()
      let leaf = url.pathname.split('/').pop() || 'image'
      try { leaf = decodeURIComponent(leaf) } catch { leaf = 'image' }
      const stem = leaf.replace(/\.[^.]*$/, '').replace(/[^\p{L}\p{N}_ -]/gu, '_').trim().slice(0, 100) || 'image'
      return { data: data.toString('base64'), name: stem + '.' + extensions[mediaType], mediaType }
    } finally {
      await response.body?.cancel().catch(() => {})
      await request.close()
    }
  }
}
