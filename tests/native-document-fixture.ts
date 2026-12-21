import type { DocumentBlock, NoteDocument } from '../packages/editor/src/shared/document.js'
import { createColumns } from '../packages/editor/src/shared/document-columns.js'

const text = (value: string) => [{ type: 'text', text: value, styles: { bold: true } }]
export const paragraph = (id: string, value = id): DocumentBlock => Object.assign({ id, type: 'paragraph', content: text(value) }, { privateMetadata: { retained: ['value', null] } })
export const note = (blocks: DocumentBlock[]): NoteDocument => ({ format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Native source',
  createdAt: '2026-12-15T00:00:00Z', updatedAt: '2026-12-15T00:00:00Z', tags: ['test'], properties: { nested: { keep: [true, 'value'] } }, blocks })

export function nativeCorpus(): NoteDocument {
  return note([
    paragraph('paragraph', 'Hello world'),
    { id: 'callout', type: 'callout', props: { tone: 'warning' }, content: text('Warning'), children: [paragraph('nested')] },
    { id: 'formula', type: 'math', props: { source: 'E=mc^2' } },
    { id: 'diagram', type: 'mermaid', props: { source: 'graph LR; A-->B' } },
    { id: 'inline', type: 'paragraph', content: [...text('Formula '), { type: 'roveInlineMath', props: { source: 'x^2' } }] },
    { id: 'card', type: 'webLink', props: { href: 'https://example.com/', display: 'bookmark', title: 'Example', description: 'Retained card' } },
    { id: 'image', type: 'image', props: { url: 'rove-asset:Notes%2Fassets%2Fimage.svg#image%2Fsvg%2Bxml', alt: 'Accessible image', previewWidth: 320 } },
    { id: 'audio', type: 'audio', props: { url: 'recording.ogg', name: 'Audio', caption: 'Retained recording' } },
    { id: 'video', type: 'video', props: { url: 'video.mp4', name: 'Video', previewWidth: 480 } },
    { id: 'file', type: 'file', props: { url: 'document.pdf', name: 'PDF', showPreview: false } },
    createColumns([paragraph('left'), paragraph('right')]),
    { id: 'table', type: 'table', content: { type: 'tableContent', columnWidths: [130, 240], headerRows: 1, rows: [{ cells: [text('A'), text('B')] }, { cells: [text('C'), text('D')] }] } },
    Object.assign({ id: 'opaque', type: 'provider.unavailable', props: { original: { unknown: [1, true, null] } }, children: [paragraph('opaque-child')] }, { payload: { exact: '保留 🚀' } }),
  ])
}

