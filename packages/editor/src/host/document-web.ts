import { parse, type DefaultTreeAdapterMap } from 'parse5'
import type { WebFetchResult, WebRuntime } from '@deepseek-ai/dsh-web'
import { webAddress, type WebPageDetails } from '../shared/document-web.js'
import type { AttachmentStore } from '@deepseek-ai/dsh-attachment'
import { downloadDocumentImage } from './document-web-image.js'

type Node = DefaultTreeAdapterMap['node']
const clean = (value: string, limit: number) => value.replace(/[\u0000-\u001f\u007f\s]+/g, ' ').trim().slice(0, limit)
export function pageDetails(result: WebFetchResult): WebPageDetails {
  if (result.statusCode < 200 || result.statusCode >= 300) throw new Error('The page did not return usable content. Keep the link or retry.')
  const href = webAddress(result.url), meta = new Map<string, string>()
  let title = ''
  if (result.body.kind === 'html') {
    const nodes: Node[] = [parse(result.body.content.slice(0, 200000))]
    while (nodes.length) {
      const node = nodes.pop()!
      if ('tagName' in node) {
        if (['script', 'style', 'template', 'svg'].includes(node.tagName)) continue
        if (node.tagName === 'title' && !title) title = clean(node.childNodes.filter(child => child.nodeName === '#text').map(child => (child as DefaultTreeAdapterMap['textNode']).value).join(''), 500)
        if (node.tagName === 'meta') {
          const attrs = new Map(node.attrs.map(attr => [attr.name, attr.value])), name = (attrs.get('property') || attrs.get('name'))?.toLowerCase()
          if (name && !meta.has(name)) meta.set(name, attrs.get('content') ?? '')
        }
      }
      if ('childNodes' in node) for (let i = node.childNodes.length - 1; i >= 0; i--) nodes.push(node.childNodes[i]!)
    }
  }
  return { href, title: clean(meta.get('og:title') || meta.get('twitter:title') || title || new URL(href).hostname, 500),
    description: clean(meta.get('og:description') || meta.get('description') || meta.get('twitter:description') || (result.body.kind === 'text' ? result.body.content : ''), 2000),
    siteName: clean(meta.get('og:site_name') || new URL(href).hostname, 200) }
}

/** Module-owned requests through the original provider selection and transport. */
export class DocumentWebScope {
  private readonly pending = new Map<string, AbortController>()
  private closed = false
  constructor(private readonly web: () => Pick<WebRuntime, 'fetch'> | undefined, private readonly attachments?: Pick<AttachmentStore, 'validateImage' | 'imageLimits'>) {}
  fetch(id: string, value: string): Promise<WebPageDetails> {
    return this.run(id, value, async (href, signal) => {
      const web = this.web()
      if (!web) throw new Error('The web provider is unavailable. Keep the link or retry.')
      return pageDetails(await web.fetch({ url: href }, signal))
    })
  }
  image(id: string, value: string) {
    return this.run(id, value, (href, signal) => {
      if (!this.attachments) throw new Error('The original file upload service is unavailable.')
      return downloadDocumentImage(href, this.attachments, signal)
    })
  }
  private async run<T>(id: string, value: string, work: (href: string, signal: AbortSignal) => Promise<T>): Promise<T> {
    if (this.closed) throw new Error('The editor stopped.')
    if (typeof id !== 'string' || !/^[\w-]{1,100}$/.test(id) || this.pending.has(id)) throw new Error('Invalid web request.')
    if (this.pending.size >= 8) throw new Error('Wait for the current page requests to finish.')
    const href = webAddress(value), controller = new AbortController()
    this.pending.set(id, controller)
    const timer = setTimeout(() => controller.abort(), 30000)
    let abort!: () => void
    const cancelled = new Promise<never>((_, reject) => {
      abort = () => reject(new Error('The page request was cancelled.'))
      controller.signal.addEventListener('abort', abort, { once: true })
    })
    try {
      const result = await Promise.race([work(href, controller.signal), cancelled])
      if (controller.signal.aborted || this.closed) throw new Error('The page request was cancelled.')
      return result
    } finally { clearTimeout(timer); controller.signal.removeEventListener('abort', abort); this.pending.delete(id) }
  }
  cancel(id: string) { this.pending.get(id)?.abort() }
  dispose() { this.closed = true; for (const request of this.pending.values()) request.abort(); this.pending.clear() }
}
