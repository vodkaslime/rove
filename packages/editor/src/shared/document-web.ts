import type { DocumentBlock } from './document.js'

export const webBlockType = 'webLink'
export interface WebPageDetails { href: string; title: string; description: string; siteName: string }
export interface DownloadedImage { data: string; name: string; mediaType: string }
export interface WebEmbed { provider: 'youtube' | 'vimeo'; id: string; src: string; origin: string }

export function webAddress(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 4096 || /[\u0000-\u001f\u007f]/.test(value)) throw new Error('Enter a complete HTTP or HTTPS link.')
  let url: URL
  try { url = new URL(value.trim()) } catch { throw new Error('Enter a complete HTTP or HTTPS link.') }
  if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password) throw new Error('Enter a complete HTTP or HTTPS link.')
  return url.href
}

/** Generate provider URLs from validated identities, never from arbitrary embed HTML. */
export function webEmbed(value: unknown): WebEmbed | undefined {
  let url: URL
  try { url = new URL(webAddress(value)) } catch { return }
  if (url.protocol !== 'https:' || url.port) return
  const host = url.hostname.toLowerCase(), path = url.pathname.split('/').filter(Boolean)
  const youtube = host === 'youtu.be' ? path[0] : ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'www.youtube-nocookie.com'].includes(host)
    ? url.pathname === '/watch' ? url.searchParams.get('v') : ['embed', 'shorts', 'live'].includes(path[0] ?? '') ? path[1] : undefined : undefined
  if (youtube && /^[A-Za-z0-9_-]{11}$/.test(youtube)) {
    const start = url.searchParams.get('start') ?? url.searchParams.get('t') ?? ''
    const match = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(start)
    const seconds = /^\d+$/.test(start) ? Number(start) : match ? Number(match[1] ?? 0) * 3600 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0) : 0
    return { provider: 'youtube', id: youtube, origin: 'https://www.youtube-nocookie.com', src: 'https://www.youtube-nocookie.com/embed/' + youtube + '?enablejsapi=1&rel=0' + (seconds > 0 && seconds < 86400 ? '&start=' + seconds : '') }
  }
  const vimeo = ['vimeo.com', 'www.vimeo.com'].includes(host) ? path[0] : host === 'player.vimeo.com' && path[0] === 'video' ? path[1] : undefined
  if (vimeo && /^\d{1,12}$/.test(vimeo)) {
    const hash = url.searchParams.get('h') ?? (host !== 'player.vimeo.com' ? path[1] : undefined)
    return { provider: 'vimeo', id: vimeo, origin: 'https://player.vimeo.com', src: 'https://player.vimeo.com/video/' + vimeo + '?dnt=1' + (hash && /^[a-f\d]{6,64}$/i.test(hash) ? '&h=' + hash : '') }
  }
}

export function webLinkText(block: DocumentBlock): string {
  return [block.props?.title, block.props?.description, block.props?.href].filter(value => typeof value === 'string' && value).join('\n')
}

/** Markdown and static reading copies keep descriptive links, never live frames. */
export function webLinkParagraph(block: DocumentBlock): DocumentBlock {
  let href: string
  try { href = webAddress(block.props?.href) } catch { href = '' }
  const text = (text: string) => ({ type: 'text', text, styles: {} })
  const title = String(block.props?.title || href || 'Link')
  return { ...block, type: 'paragraph', props: {}, content: [
    href ? { type: 'link', href, content: [text(title)] } : text(title),
    ...(block.props?.description ? [text(' — ' + block.props.description)] : []),
  ] }
}
