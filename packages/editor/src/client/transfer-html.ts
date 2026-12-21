import type { DocumentEditor } from './document-blocks.js'

/** Keep the maintained exporter's list/table structure and attach targets to its
 * actual block elements. The customization belongs to this detached exporter. */
export function anchoredHtml(editor: DocumentEditor, blocks: Parameters<DocumentEditor['blocksToHTMLLossy']>[0], anchors: ReadonlyMap<string, string>) {
  const originals = new Map(Object.entries(editor.blockImplementations)), seen = new Set<string>()
  try {
    for (const [type, spec] of originals) editor.blockImplementations[type] = { ...spec, implementation: { ...spec.implementation,
      toExternalHTML(block, owner, context) {
        const result = spec.implementation.toExternalHTML?.call({}, block, owner, context)
        if (!result) return
        const anchor = anchors.get(block.id)
        if (anchor) {
          const root = result.dom instanceof DocumentFragment ? result.dom.firstElementChild : result.dom
          root?.setAttribute('data-rove-reading-anchor', anchor)
        }
        return result
      },
    } }
    // Upstream removes editor IDs while simplifying its HTML. Carry our targets
    // through that pass as data, then assign IDs to the actual output elements.
    const container = document.createElement('div'); container.innerHTML = editor.blocksToHTMLLossy(blocks)
    for (const element of container.querySelectorAll('[data-rove-reading-anchor]')) {
      const anchor = element.getAttribute('data-rove-reading-anchor')!
      element.removeAttribute('data-rove-reading-anchor')
      if (!seen.has(anchor)) { element.setAttribute('id', anchor); seen.add(anchor) }
    }
    if ([...anchors.values()].some(anchor => !seen.has(anchor))) throw new Error('Some reading website links could not retain their targets.')
    return container.innerHTML
  } finally { for (const [type, spec] of originals) editor.blockImplementations[type] = spec }
}

export function restoreHtmlBlock(output: string, token: string, rendered: string) {
  return output.replace(new RegExp('<p([^>]*)>' + token + '</p>', 'g'), (_match, attributes: string) => attributes.trim() ? '<div' + attributes + '>' + rendered + '</div>' : rendered)
}
