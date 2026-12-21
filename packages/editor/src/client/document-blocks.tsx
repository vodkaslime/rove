import { BlockNoteSchema, createBlockSpec, defaultBlockSpecs, defaultInlineContentSpecs, imageParse, imageRender, imageToExternalHTML } from '@blocknote/core'
import { calloutConfig, imageConfig, preservedConfig } from '../shared/document-schema.js'
import { createReactBlockSpec } from '@blocknote/react'
import { useContext } from 'react'
import { DocumentTranslation } from './document-context.js'
import { documentMediaSpecs } from './document-media.js'
import { documentTechnicalSpecs, inlineFormula } from './document-technical.js'
import { inlineImageSpec } from './document-inline-images.js'
import type { DocumentSession } from './documents.js'
import { documentColumnSpecs } from './document-columns.js'
import { documentWebSpec } from './document-web.js'
import { PreservedDocumentBlock } from './document-module-block.js'
export { DocumentTranslation } from './document-context.js'

import { preservedType } from './document-block-conversion.js'
export { fromEditorBlocks, toEditorBlocks } from './document-block-conversion.js'

const callout = createReactBlockSpec(calloutConfig, {
  render: ({ block, editor, contentRef }) => {
    const t = useContext(DocumentTranslation)
    const tone = block.props.tone
    return <aside className="rove-callout" data-tone={tone}>
      <button type="button" className="rove-callout-tone" contentEditable={false} disabled={!editor.isEditable}
        aria-label={t('Callout style: {style}', { style: t(tone === 'note' ? 'Note' : tone === 'tip' ? 'Tip' : 'Warning') })} title={t('Change callout style')}
        onClick={() => editor.updateBlock(block.id, { props: { tone: tone === 'note' ? 'tip' : tone === 'tip' ? 'warning' : 'note' } })}>
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d={tone === 'note' ? 'M8 7v5M8 3v1' : tone === 'tip' ? 'm3 8 3 3 7-7' : 'M8 3v6m0 3v1'} /></svg>
      </button><div ref={contentRef} />
    </aside>
  },
  parse: element => element.matches('aside[data-rove-callout]') ? { tone: ['note', 'tip', 'warning'].includes(element.dataset.tone ?? '') ? element.dataset.tone as 'note' | 'tip' | 'warning' : 'note' } : undefined,
  toExternalHTML: ({ block, contentRef }) => <aside data-rove-callout="" data-tone={block.props.tone}><p ref={contentRef} /></aside>,
})

function calloutSpec() {
  const spec = callout()
  // Detached exporters have no React element renderer. Keep their external
  // representation independent of mounted UI, as with the media serializers.
  return { ...spec, implementation: { ...spec.implementation, toExternalHTML: (block: { props: { tone: string } }) => {
    // Keep the inline passage in a semantic paragraph so Markdown conversion
    // cannot join it to the following table, heading or ordinary paragraph.
    const dom = document.createElement('aside'), contentDOM = document.createElement('p')
    dom.setAttribute('data-rove-callout', ''); dom.dataset.tone = block.props.tone; dom.append(contentDOM)
    return { dom, contentDOM }
  } } }
}

function imageWithAlt(notes?: DocumentSession) {
  const config = imageConfig
  const render = imageRender(), external = imageToExternalHTML(), parse = imageParse()
  return createBlockSpec(config, {
    meta: { fileBlockAccept: ['image/*'] }, runsBefore: ['file'],
    render(block, editor) {
      const dom = document.createElement('div')
      dom.className = 'rove-image-presentation'
      dom.style.display = 'contents'
      let current: ReturnType<typeof render>
      const refresh = () => {
        const next = render(block, editor as unknown as Parameters<typeof render>[1])
        next.dom.querySelectorAll('img').forEach(image => { image.alt = block.props.alt })
        current?.destroy(); current = next; dom.replaceChildren(next.dom)
      }
      refresh()
      // Only the upstream image presentation is replaced. The ProseMirror node,
      // editor, selection, document bytes and undo history remain unchanged.
      const unsubscribe = notes?.onFileChange(block.props.url, refresh)
      return { dom, destroy() { unsubscribe?.(); current.destroy() } }
    },
    toExternalHTML(block, editor) {
      const result = external(block, editor as unknown as Parameters<typeof external>[1])
      const image = result.dom.matches('img') ? result.dom : result.dom.querySelector('img')
      image?.setAttribute('alt', block.props.alt)
      return result
    },
    parse(element) {
      const props = parse(element)
      if (!props) return undefined
      const image = element.matches('img') ? element : element.querySelector('img')
      return { ...props, alt: image?.getAttribute('alt') ?? '' }
    },
  })()
}

/** Unknown providers never make a document unopenable or remove its stored data. */
export function documentSchema(notes?: DocumentSession) {
  return BlockNoteSchema.create({ inlineContentSpecs: { ...defaultInlineContentSpecs, roveInlineMath: inlineFormula, roveInlineImage: inlineImageSpec() }, blockSpecs: { ...defaultBlockSpecs, ...documentColumnSpecs(notes), ...documentMediaSpecs(), ...documentTechnicalSpecs(), webLink: documentWebSpec(notes), image: imageWithAlt(notes), callout: calloutSpec(), [preservedType]: createReactBlockSpec(preservedConfig,
    { render: ({ block, editor }) => <PreservedDocumentBlock notes={notes} editor={editor} id={block.id} payload={block.props.payload} /> })() } })
}

export type DocumentEditor = ReturnType<typeof documentSchema>['BlockNoteEditor']

