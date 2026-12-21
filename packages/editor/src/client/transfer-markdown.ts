import { cleanHTMLToMarkdown } from '@blocknote/core'
import type { DocumentEditor } from './document-blocks.js'
import { columnTypes } from '../shared/document-columns.js'
import { exportMarkdownTableLayout } from './markdown-table-layout.js'

/** Annotate the maintained exporter's actual block elements. Markers travel
 * through its HTML/Markdown serializer; list grouping and cell structure stay
 * with that serializer. Only this detached export instance is customized. */
export function transferMarkdown(editor: DocumentEditor, blocks: Parameters<DocumentEditor['blocksToHTMLLossy']>[0], anchors: ReadonlyMap<string, string>, standalone: ReadonlySet<string> = new Set()) {
  const originals = new Map(Object.entries(editor.blockImplementations)), found = new Set<string>()
  try {
    for (const [type, spec] of originals) editor.blockImplementations[type] = { ...spec, implementation: { ...spec.implementation,
      toExternalHTML(block, owner, context) {
        const quote = columnTypes.includes(type) || type === 'callout' ? document.createElement('blockquote') : undefined
        const content = type === 'callout' ? document.createElement('p') : undefined
        if (content) quote!.append(content)
        const result = quote ? { dom: quote, childrenDOM: content ? undefined : quote, contentDOM: content } : spec.implementation.toExternalHTML?.call({}, block, owner, context)
        if (!result) return
        const anchor = anchors.get(block.id)
        if (anchor) {
          const root = result.dom instanceof DocumentFragment ? result.dom.firstElementChild : result.dom
          root?.setAttribute('data-rove-transfer-anchor', anchor)
          if (standalone.has(block.id)) root?.setAttribute('data-rove-transfer-standalone', '')
          result.contentDOM?.setAttribute('data-rove-transfer-content', anchor)
        }
        return result
      },
    } }
    const container = document.createElement('div'); container.innerHTML = editor.blocksToHTMLLossy(blocks)
    // Standard Markdown quotes preserve each layout container's full passage
    // and its descendants. Flattening columns would delete those link targets.
    for (const element of container.querySelectorAll<HTMLElement>('[data-rove-transfer-anchor]')) {
      const anchor = element.dataset.roveTransferAnchor!
      if (found.has(anchor)) continue
      found.add(anchor)
      const content = container.querySelector<HTMLElement>('[data-rove-transfer-content="' + anchor + '"]')
      if (content && !element.hasAttribute('data-rove-transfer-standalone') && !content.closest('pre,table') && /^(P|H[1-6]|SPAN|DIV)$/.test(content.tagName)) content.append(document.createTextNode(' ' + anchor))
      else {
        const marker = document.createElement('p'); marker.textContent = anchor
        // List entries must remain direct siblings inside their original list.
        if (element.tagName === 'LI') element.append(marker); else element.after(marker)
      }
    }
    if ([...anchors.values()].some(anchor => !found.has(anchor))) throw new Error('Some selected blocks could not retain their reference targets during conversion. The source is unchanged.')
    return exportMarkdownTableLayout(cleanHTMLToMarkdown(container.innerHTML), container)
  } finally { for (const [type, spec] of originals) editor.blockImplementations[type] = spec }
}

/** A staged block can live inside a list or quote. Keep that maintained
 * serializer's indentation on every restored source line, including blanks. */
export function restoreTransferBlock(output: string, token: string, rendered: string) {
  const line = new RegExp('^([ \\t>]*(?:[-+*] |\\d+[.)] )?)' + token + '[ \\t]*$', 'gm')
  return output.replace(line, (_match, prefix: string) => rendered.split('\n').map((part, index) =>
    (index ? prefix.replace(/(?:[-+*]|\d+[.)]) $/, value => ' '.repeat(value.length)) : prefix) + part).join('\n'))
}
