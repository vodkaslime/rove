import { notePath } from './files.js'

/** Online and private recipient uploads must choose the same managed location.
 * Root-level Markdown retains the original private-upload Notes fallback. */
export function documentAssetFolder(path: string) {
  notePath(path, true)
  const slash = path.lastIndexOf('/')
  return slash < 0 ? 'Notes' : path.slice(0, slash)
}

export function managedAssetPath(path: string) {
  const parts = typeof path === 'string' ? path.split('/') : []
  const name = parts.at(-1) ?? '', digest = parts.at(-2) ?? '', folder = parts.slice(0, -3).join('/')
  if (parts.at(-3) !== 'assets' || !/^[a-f0-9]{64}$/.test(digest) || !name || /[\/\\\x00-\x1f]/.test(name) || ['.', '..'].includes(name)) throw new Error('Invalid attachment path.')
  try { notePath(folder, true) } catch { throw new Error('Invalid attachment path.') }
  return { folder, digest, name }
}

/** Canonical attachment references remain ordinary workspace-relative files. */
export function documentAsset(url: string): { path: string; name: string; mediaType: string } | undefined {
  if (!url.startsWith('rove-asset:')) return
  const [encoded, type] = url.slice('rove-asset:'.length).split('#')
  const path = decodeURIComponent(encoded ?? '')
  const { name } = managedAssetPath(path)
  return { path, name, mediaType: decodeURIComponent(type || 'application/octet-stream') }
}

export function attachmentMediaType(name: string, supplied: string): string {
  if (/^[a-z]+\/[a-z0-9.+-]+$/i.test(supplied) && supplied !== 'application/octet-stream') return supplied.toLowerCase()
  const types: Record<string, string> = { pdf: 'application/pdf', wav: 'audio/wav', mp3: 'audio/mpeg', m4a: 'audio/mp4', ogg: 'audio/ogg', flac: 'audio/flac', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', avif: 'image/avif', bmp: 'image/bmp', ico: 'image/x-icon', txt: 'text/plain' }
  return types[name.split('.').at(-1)!.toLowerCase()] ?? 'application/octet-stream'
}
