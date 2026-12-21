import { parseDocumentLink } from '../shared/document-links.js'

export interface PassageLink { href: string; label: string }

/** Plain paste exposes the workspace-local URL; rich paste uses the original
 * import owners. Neither flavor includes private content beyond the label. */
export async function writePassageLink(link: PassageLink) {
  if (!parseDocumentLink(link.href)) throw new Error('Invalid document link.')
  const escape = (value: string) => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!)
  try {
    await navigator.clipboard.write([new ClipboardItem({
      'text/plain': new Blob([link.href], { type: 'text/plain' }),
      'text/html': new Blob(['<a href="' + escape(link.href) + '">' + escape(link.label) + '</a>'], { type: 'text/html' }),
    })])
  } catch { throw new Error('The link could not be copied. Try copying it again.') }
}

/** Only validated application links cross the sanitizer/parser as inert HTTPS
 * tokens. Arbitrary protocols retain the maintained sanitizer's restrictions. */
export function protectPassageLinks(root: DocumentFragment) {
  const links = new Map<string, string>()
  for (const anchor of root.querySelectorAll('a[href]')) {
    const href = anchor.getAttribute('href')!
    if (!parseDocumentLink(href)) continue
    const token = 'https://rove-link.invalid/' + crypto.randomUUID()
    links.set(token, href); anchor.setAttribute('href', token)
  }
  return links
}
export function restorePassageLinks<T>(value: T, links: Map<string, string>): T {
  if (!value || typeof value !== 'object') return value
  if (Array.isArray(value)) return value.map(item => restorePassageLinks(item, links)) as T
  const object = value as Record<string, unknown>
  return Object.fromEntries(Object.entries(object).map(([key, item]) => [key,
    key === 'href' && object.type === 'link' && typeof item === 'string' && links.has(item) ? links.get(item) : restorePassageLinks(item, links),
  ])) as T
}
