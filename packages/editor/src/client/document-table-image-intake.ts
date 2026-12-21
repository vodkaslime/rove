import { createExtension } from '@blocknote/core'
import { Fragment } from 'prosemirror-model'
import { TextSelection, type EditorState } from 'prosemirror-state'
import { closeHistory } from 'prosemirror-history'
import { inlineImageType } from '../shared/document-inline-images.js'
import { attachmentMediaType } from '../shared/media.js'
import type { DocumentEditor } from './document-blocks.js'
import type { DocumentSession } from './documents.js'

export function tableImageRange(state: EditorState, from: number, to = from) {
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from < 0 || to < from || to > state.doc.content.size) return
  const start = state.doc.resolve(from), end = state.doc.resolve(to)
  if (!start.sameParent(end) || !start.parent.isTextblock) return
  let cell = false, table = false
  for (let depth = start.depth; depth > 0; depth--) {
    const node = start.node(depth)
    if (['tableCell', 'tableHeader'].includes(node.type.name)) cell = true
    if (node.type.name === 'table') table = true
    if (node.attrs.id && cell && table) return { blockId: String(node.attrs.id), from, to }
  }
}

/** The original history owns one insertion per gesture. Each placeholder has
 * its own receipt identity, even when a cell receives several equal files. */
export function insertTableImages(editor: DocumentEditor, names: string[], from: number, to = from) {
  const state = editor.prosemirrorState, range = tableImageRange(state, from, to)
  if (!editor.isEditable || !range || !names.length || names.length > 256) return []
  const entries = names.map(name => ({ blockId: range.blockId, inlineUrl: 'rove-pending-image:' + crypto.randomUUID(), name }))
  const nodes = entries.map(entry => state.schema.nodes[inlineImageType]!.create({ url: entry.inlineUrl, alt: entry.name }))
  const tr = closeHistory(state.tr).replaceWith(from, to, Fragment.fromArray(nodes))
  tr.setSelection(TextSelection.create(tr.doc, from + nodes.length))
  editor.prosemirrorView.dispatch(tr)
  editor.prosemirrorView.dispatch(closeHistory(editor.prosemirrorState.tr))
  return entries
}

export function resolveTableImage(editor: DocumentEditor, blockId: string, inlineUrl: string, url: string) {
  const state = editor.prosemirrorState, matches: number[] = []
  state.doc.descendants((block, pos) => {
    if (block.attrs.id !== blockId) return
    block.descendants((node, offset) => { if (node.type.name === inlineImageType && node.attrs.url === inlineUrl) matches.push(pos + 1 + offset) })
    return false
  })
  if (matches.length !== 1) return
  const at = matches[0]!, node = state.doc.nodeAt(at)!
  editor.prosemirrorView.dispatch(state.tr.setNodeMarkup(at, undefined, { ...node.attrs, url }).setMeta('addToHistory', false))
}

/** Extend the same mounted native editor boundary used by documentCopy.
 * Other clipboard MIME types and non-image files retain the maintained path. */
export function documentTableImageIntake(notes: DocumentSession, target: { id: string; epoch: number; commentSlot?: number }, slot: number) {
  return createExtension(({ editor: supplied }) => ({ key: 'roveTableImageIntake', mount({ dom, signal }) {
    const editor = supplied as DocumentEditor
    const owns = () => editor.isEditable && notes.canEditModuleBlock(target.id, target.epoch, slot)
    const receive = (event: ClipboardEvent | DragEvent) => {
      if (event.target instanceof Element && event.target.closest('input, textarea, select, button')) return
      const data = 'clipboardData' in event ? event.clipboardData : event.dataTransfer
      if (!data?.types.includes('Files') || ['blocknote/html', 'vscode-editor-data', 'text/markdown', 'text/html'].some(type => data.types.includes(type))) return
      const files = [...data.files]
      if (!files.length || files.length > 256 || files.some(file => !attachmentMediaType(file.name, file.type).startsWith('image/'))) return
      const selection = editor.prosemirrorState.selection
      const point = 'clientX' in event ? editor.prosemirrorView.posAtCoords({ left: event.clientX, top: event.clientY })?.pos : undefined
      const range = tableImageRange(editor.prosemirrorState, point ?? selection.from, point ?? selection.to)
      if (!range || 'clientX' in event && point === undefined) return
      event.preventDefault(); event.stopImmediatePropagation()
      if (!owns()) return
      const entries = insertTableImages(editor, files.map(file => file.name), range.from, range.to)
      for (const [index, entry] of entries.entries()) void notes.uploadFile(files[index]!, { ...target, blockId: entry.blockId, inlineUrl: entry.inlineUrl },
        url => resolveTableImage(editor, entry.blockId, entry.inlineUrl, url)).catch(() => { /* Original upload state and receipts expose retry. */ })
    }
    const hover = (event: DragEvent) => {
      if (!event.dataTransfer?.types.includes('Files') || !(event.target instanceof Element) || !event.target.closest('td, th')) return
      event.preventDefault(); event.stopPropagation(); event.dataTransfer.dropEffect = owns() ? 'copy' : 'none'
    }
    dom.addEventListener('paste', receive, { capture: true, signal })
    dom.addEventListener('drop', receive, { capture: true, signal })
    dom.addEventListener('dragenter', hover, { capture: true, signal })
    dom.addEventListener('dragover', hover, { capture: true, signal })
  } }))()
}
