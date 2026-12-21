import katex from 'katex'
import DOMPurify from 'dompurify'
import { MAX_TECHNICAL_SOURCE, type TechnicalContent } from '../shared/document-technical.js'

export function formulaMarkup(source: string, inline = false): string {
  if (source.length > MAX_TECHNICAL_SOURCE) throw new Error('Technical content exceeds the preview limit.')
  return katex.renderToString(source, { displayMode: !inline, throwOnError: true, trust: false, strict: 'ignore', maxExpand: 1000, maxSize: 50, output: 'htmlAndMathml' })
}

let queue = Promise.resolve()
const cache = new Map<string, Promise<string>>()

/** Mermaid's renderer uses global configuration; serialize its work and release its measuring DOM. */
export async function technicalMarkup(content: TechnicalContent, theme: 'light' | 'dark' = 'light'): Promise<string> {
  if (content.kind === 'math') return formulaMarkup(content.source, content.inline)
  if (content.source.length > MAX_TECHNICAL_SOURCE) throw new Error('Technical content exceeds the preview limit.')
  // Documents supply diagram text, not renderer configuration, HTML or resource loaders.
  if (/%%\{|^\s*---|<\/?[a-z][\s\S]*?>|\b(?:img|image|icon)\s*:/im.test(content.source)) throw new Error('Diagram configuration, HTML and external resources are not supported.')
  const key = theme + ':' + content.source
  let result = cache.get(key)
  if (!result) {
    result = queue.then(async () => {
      const { default: mermaid } = await import('mermaid')
      mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', suppressErrorRendering: true, theme: theme === 'dark' ? 'dark' : 'default', htmlLabels: false, maxTextSize: MAX_TECHNICAL_SOURCE, maxEdges: 500, flowchart: { htmlLabels: false }, fontFamily: 'system-ui, sans-serif' })
      const host = document.createElement('div')
      host.style.cssText = 'position:fixed;left:-10000px;top:0;width:1200px;visibility:hidden;pointer-events:none'
      host.setAttribute('aria-hidden', 'true'); document.body.append(host)
      try {
        const { svg } = await mermaid.render('roveDiagram' + crypto.randomUUID().replaceAll('-', ''), content.source, host)
        const safe = DOMPurify.sanitize(svg, { USE_PROFILES: { svg: true, svgFilters: true }, FORBID_TAGS: ['foreignObject', 'image', 'a', 'script'] })
        return safe
      } finally { host.remove() }
    })
    queue = result.then(() => undefined, () => undefined)
    cache.set(key, result)
    void result.catch(() => { if (cache.get(key) === result) cache.delete(key) })
    if (cache.size > 32) cache.delete(cache.keys().next().value!)
  }
  // Identical blocks in different panes must not share SVG marker/label identities.
  const markup = await result, template = document.createElement('template')
  template.innerHTML = markup
  const prefix = 'roveSvg' + crypto.randomUUID().replaceAll('-', ''), ids = new Map<string, string>()
  template.content.querySelectorAll('[id]').forEach((element, index) => { ids.set(element.id, prefix + '_' + index); element.id = prefix + '_' + index })
  for (const element of template.content.querySelectorAll('*')) {
    for (const attribute of [...element.attributes]) if (attribute.name !== 'id') {
      let value = attribute.value
      for (const [before, after] of ids) value = value.replaceAll('url(#' + before + ')', 'url(#' + after + ')').replaceAll('url("#' + before + '")', 'url("#' + after + '")')
      if (attribute.name === 'aria-labelledby' || attribute.name === 'aria-describedby') value = value.split(' ').map(id => ids.get(id) ?? id).join(' ')
      if (attribute.name === 'href' || attribute.name === 'xlink:href') value = value.startsWith('#') ? '#' + (ids.get(value.slice(1)) ?? value.slice(1)) : ''
      element.setAttribute(attribute.name, value)
    }
    if (element.tagName.toLowerCase() === 'style') for (const [before, after] of ids) element.textContent = element.textContent!.replaceAll('#' + before, '#' + after)
  }
  return template.innerHTML
}
