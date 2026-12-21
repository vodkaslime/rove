import type { DocumentEditor } from './document-blocks.js'
import type { Node } from 'prosemirror-model'
import { inlineImageType, type InlineImageProps } from '../shared/document-inline-images.js'

export type ImageBlock = Extract<DocumentEditor['document'][number], { type: 'image' }>
export interface NativeImageDetails { url: string; alt: string; caption: string; name: string; width?: number; height?: number }
export interface NativeImageTarget {
  kind: 'block' | 'inline'; initial: NativeImageDetails; inserting?: true;
  matches(): boolean;
  update(value: NativeImageDetails): void;
}
export const changedImage = 'The image changed. Close this panel and open it again.'
export const changedImageCell = 'The table cell changed. Close this panel and choose the cell again.'

function uniqueBlock(editor: DocumentEditor, id: string) {
  const found: { node: Node; pos: number }[] = []
  editor.prosemirrorState.doc.descendants((node, pos) => {
    if (node.attrs.id !== id) return
    found.push({ node, pos }); return false
  })
  return found.length === 1 ? found[0] : undefined
}

/** Details forms use the original exact-block guard and ordinary editor
 * transactions. A table image additionally retains its offset inside that block. */
export function blockImageTarget(editor: DocumentEditor, snapshot: ImageBlock): NativeImageTarget {
  const expected = JSON.stringify(snapshot), props = snapshot.props
  const matches = () => JSON.stringify(editor.getBlock(snapshot.id)) === expected
  return { kind: 'block', initial: { url: props.url, alt: props.alt, caption: props.caption, name: props.name, width: props.previewWidth }, matches,
    update(value) {
      if (!matches()) throw new Error(changedImage)
      editor.updateBlock(snapshot.id, { props: { url: value.url, alt: value.alt, caption: value.caption, name: value.name, previewWidth: value.width } })
    } }
}

export function inlineImageTarget(editor: DocumentEditor, getPos: () => number | undefined): NativeImageTarget {
  const locate = () => {
    const pos = getPos(), doc = editor.prosemirrorState.doc
    if (pos === undefined || pos < 0 || pos >= doc.content.size) return
    const node = doc.nodeAt(pos)
    if (node?.type.name !== inlineImageType) return
    const resolved = doc.resolve(pos)
    for (let depth = resolved.depth; depth > 0; depth--) {
      const id = resolved.node(depth).attrs.id
      if (typeof id === 'string' && id) return { pos, node, id, offset: pos - resolved.before(depth), block: editor.getBlock(id) }
    }
  }
  const captured = locate()
  if (!captured?.block) throw new Error(changedImage)
  const expected = JSON.stringify(captured.block), props = captured.node.attrs as InlineImageProps
  const current = () => {
    try {
      if (JSON.stringify(editor.getBlock(captured.id)) !== expected) return
      // Read-only upload locks can recreate node views without changing content.
      // Resolve the original block identity and its exact captured offset; never
      // search for a similar image or depend on a retired node-view callback.
      const block = uniqueBlock(editor, captured.id)
      if (!block) return
      const pos = block.pos + captured.offset, node = editor.prosemirrorState.doc.nodeAt(pos)
      return node?.eq(captured.node) ? { pos, node } : undefined
    } catch { return }
  }
  return { kind: 'inline', initial: { url: props.url, alt: props.alt, caption: props.caption, name: '', width: props.width || undefined, height: props.height || undefined },
    matches: () => !!current(),
    update(value) {
      const live = current()
      if (!live) throw new Error(changedImage)
      editor.prosemirrorView.dispatch(editor.prosemirrorState.tr.setNodeMarkup(live.pos, undefined, {
        ...live.node.attrs, url: value.url, alt: value.alt, caption: value.caption, width: value.width ?? 0, height: value.height ?? 0,
      }))
    } }
}

/** The original cell menu uses physical row/cell indexes, including merged cells.
 * Append one inline node without replacing cell text, marks, layout or neighbors. */
export function tableCellImageTarget(editor: DocumentEditor, id: string, rowIndex: number, colIndex: number): NativeImageTarget {
  const captured = editor.getBlock(id)
  if (captured?.type !== 'table' || !Number.isInteger(rowIndex) || !Number.isInteger(colIndex) || rowIndex < 0 || colIndex < 0) throw new Error(changedImageCell)
  const expected = JSON.stringify(captured)
  const locate = () => {
    try {
      if (JSON.stringify(editor.getBlock(id)) !== expected) return
      const block = uniqueBlock(editor, id), table = block?.node.firstChild
      if (!block || table?.type.name !== 'table') return
      const row = table.maybeChild(rowIndex), cell = row?.maybeChild(colIndex)
      if (!row || !cell || !['tableCell', 'tableHeader'].includes(cell.type.name)) return
      const paragraph = cell.lastChild
      if (!paragraph || !paragraph.isTextblock || !paragraph.canReplaceWith(paragraph.childCount, paragraph.childCount, editor.prosemirrorState.schema.nodes[inlineImageType]!)) return
      let pos = block.pos + 5
      for (let index = 0; index < rowIndex; index++) pos += table.child(index).nodeSize
      for (let index = 0; index < colIndex; index++) pos += row.child(index).nodeSize
      for (let index = 0; index < cell.childCount - 1; index++) pos += cell.child(index).nodeSize
      return pos + paragraph.content.size
    } catch { return }
  }
  if (locate() === undefined) throw new Error(changedImageCell)
  return { kind: 'inline', inserting: true, initial: { url: '', alt: '', caption: '', name: '' }, matches: () => locate() !== undefined,
    update(value) {
      const pos = locate()
      if (pos === undefined) throw new Error(changedImageCell)
      if (!value.url) throw new Error('Choose an image file.')
      const state = editor.prosemirrorState
      editor.prosemirrorView.dispatch(state.tr.insert(pos, state.schema.nodes[inlineImageType]!.create({
        url: value.url, alt: value.alt, caption: value.caption, width: value.width ?? 0, height: value.height ?? 0, href: '',
      })))
    } }
}
