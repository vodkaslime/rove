import { useContext, useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { createReactBlockSpec, useEditorState } from '@blocknote/react'
import { columnConfig, columnGroupConfig } from '../shared/document-schema.js'
import type { BlockNoteEditor } from '@blocknote/core'
import { closeHistory } from 'prosemirror-history'
import { DocumentAppearance, DocumentSurface, DocumentTranslation } from './document-context.js'
import type { DocumentSession } from './documents.js'
import type { DocumentBlock } from '../shared/document.js'
import type { DocumentBlockArchive } from '../shared/block-operations.js'
import { selectedRoots } from '../shared/block-operations.js'
import { fromEditorBlocks, toEditorBlocks } from './document-block-conversion.js'
import { columnGroupType, columnType, columnWidth, columnGap, columnSiblings, createColumns, emptyColumn, findColumnGroup } from '../shared/document-columns.js'
import css from './document-columns.module.css'

type Editor = BlockNoteEditor<any, any, any>
function transact(editor: Editor, change: () => void) {
  editor.transact(tr => { closeHistory(tr); change() })
  editor.transact(tr => closeHistory(tr))
}
function resumeEditing(editor: Editor, id?: string) {
  requestAnimationFrame(() => {
    if (!editor.isEditable || !editor.domElement?.isConnected) return
    if (id && editor.getBlock(id)) editor.setTextCursorPosition(id, 'start')
    editor.focus()
  })
}
function useLayoutMenu(editable: boolean) {
  const ref = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const node = ref.current
    if (!node) return
    const document = node.ownerDocument
    const pointer = (event: globalThis.PointerEvent) => { if (node.open && event.target instanceof Node && !node.contains(event.target)) node.open = false }
    const key = (event: KeyboardEvent) => {
      if (!node.open || event.key !== 'Escape') return
      event.preventDefault(); event.stopPropagation(); node.open = false; node.querySelector('summary')?.focus()
    }
    // Read native open state directly: a rapid Escape can precede the queued
    // details toggle event, including when this is a ProseMirror node view.
    document.addEventListener('pointerdown', pointer, true); node.addEventListener('keydown', key, true)
    return () => { document.removeEventListener('pointerdown', pointer, true); node.removeEventListener('keydown', key, true) }
  }, [editable])
  return { ref }
}
export function arrangeColumns(editor: Editor, archive: DocumentBlockArchive, ids: Set<string>, count = 2) {
  if (!editor.isEditable) return
  const canonical = fromEditorBlocks(editor.document as DocumentBlock[], archive.values())
  const roots = selectedRoots(canonical, ids), siblings = columnSiblings(canonical, new Set(roots.map(block => block.id)))
  const layout = createColumns(siblings, count); archive.remember([layout])
  transact(editor, () => editor.replaceBlocks(siblings.map(block => block.id), toEditorBlocks([layout]) as Parameters<Editor['replaceBlocks']>[1]))
  resumeEditing(editor, layout.children![0]!.children![0]!.id)
}

function useLayoutAccess(editor: Editor, notes?: DocumentSession) {
  const surface = useContext(DocumentSurface), appearance = useContext(DocumentAppearance)
  const editable = !!surface && surface.mode === 'edit' && appearance.editable && editor.isEditable
  const check = () => {
    if (!editable || !surface || !notes?.canEditModuleBlock(surface.documentId, surface.epoch, surface.slot)) throw new Error('This document view is no longer active. Reopen it before editing.')
  }
  return { editable, check }
}

function GroupFrame({ block, editor, slotRef, notes }: { block: DocumentBlock; editor: Editor; slotRef(node: HTMLElement | null): void; notes?: DocumentSession }) {
  const t = useContext(DocumentTranslation), { editable, check } = useLayoutAccess(editor, notes)
  const [error, setError] = useState(''), menu = useLayoutMenu(editable)
  const change = (operation: 'add' | 'equal' | 'stack') => {
    try {
      check(); const current = editor.getBlock(block.id)
      if (current?.type !== columnGroupType) return
      const columns = current.children
      let focus: string | undefined
      transact(editor, () => {
        if (operation === 'stack') editor.replaceBlocks([current.id], columns.flatMap(column => column.children))
        else if (operation === 'add') {
          if (columns.length >= 4) throw new Error('Choose two, three or four columns.')
          const added = toEditorBlocks([emptyColumn()]) as Parameters<Editor['replaceBlocks']>[1]
          editor.updateBlock(current.id, { children: [...columns, ...added] })
          focus = added[0]?.children?.[0]?.id
        }
        else for (const column of columns) editor.updateBlock(column.id, { props: { width: 1 } })
      })
      if (menu.ref.current) menu.ref.current.open = false
      setError(''); resumeEditing(editor, focus)
    } catch (error) { setError(error instanceof Error ? error.message : String(error)) }
  }
  return <div className={css.group} data-rove-columns="" style={{ '--rove-column-gap': columnGap(block.props?.gap) + 'px' } as CSSProperties}>
    {editable && <details {...menu} className={css.menu} contentEditable={false}><summary aria-label={t('Column layout')}>{t('Columns')}</summary><div>
      <button type="button" disabled={(block.children?.length ?? 0) >= 4} onClick={() => change('add')}>{t('Add column')}</button>
      <button type="button" onClick={() => change('equal')}>{t('Equal column widths')}</button>
      <button type="button" onClick={() => change('stack')}>{t('Stack columns')}</button>
    </div></details>}
    {error && <p role="alert" contentEditable={false}>{t(error as Parameters<typeof t>[0], {} as never)}</p>}
    <div className={css.columns}><div ref={slotRef} className={css.slot} /></div>
  </div>
}

function ColumnFrame({ block, editor, slotRef, notes }: { block: DocumentBlock; editor: Editor; slotRef(node: HTMLElement | null): void; notes?: DocumentSession }) {
  const t = useContext(DocumentTranslation), { editable, check } = useLayoutAccess(editor, notes)
  const root = useRef<HTMLDivElement>(null), cleanup = useRef<(() => void) | undefined>(undefined)
  const [error, setError] = useState(''), menu = useLayoutMenu(editable)
  useEffect(() => () => cleanup.current?.(), [])
  const group = useEditorState({ editor, selector: () => {
    const parent = findColumnGroup(editor.document as DocumentBlock[], block.id)
    return parent ? { id: parent.id, children: parent.children?.map(column => ({ id: column.id, props: column.props })) } : undefined
  } }), index = group?.children?.findIndex(column => column.id === block.id) ?? -1
  const next = group?.children?.[index + 1]
  const share = next ? columnWidth(block.props?.width) / (columnWidth(block.props?.width) + columnWidth(next.props?.width)) * 100 : 50
  const resize = (percentage: number, expected: { group: string; next: string; left: number; right: number }) => {
    check()
    const group = findColumnGroup(editor.document as DocumentBlock[], block.id), columns = group?.children ?? [], at = columns.findIndex(column => column.id === block.id), left = columns[at], right = columns[at + 1]
    if (group?.id !== expected.group || !left || right?.id !== expected.next || columnWidth(left.props?.width) !== expected.left || columnWidth(right.props?.width) !== expected.right) throw new Error('The column layout changed. Try resizing again.')
    const total = expected.left + expected.right, part = Math.min(85, Math.max(15, percentage)) / 100
    transact(editor, () => { editor.updateBlock(left.id, { props: { width: total * part } }); editor.updateBlock(right.id, { props: { width: total * (1 - part) } }) })
  }
  const start = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !next || !group || !root.current) return
    try { check() } catch { return }
    event.preventDefault(); cleanup.current?.()
    const left = root.current, right = editor.domElement?.querySelector<HTMLElement>('[data-rove-column][data-id="' + CSS.escape(next.id) + '"]')
    if (!right) return
    const initialLeft = left.style.flexGrow, initialRight = right.style.flexGrow, x = event.clientX, totalPixels = left.getBoundingClientRect().width + right.getBoundingClientRect().width
    const expected = { group: group.id, next: next.id, left: columnWidth(block.props?.width), right: columnWidth(next.props?.width) }, total = expected.left + expected.right
    let percentage = expected.left / total * 100
    const handle = event.currentTarget, pointer = event.pointerId
    const stop = () => { handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', end); handle.removeEventListener('pointercancel', cancel); handle.removeEventListener('lostpointercapture', cancel); left.style.flexGrow = initialLeft; right.style.flexGrow = initialRight; if (handle.hasPointerCapture(pointer)) handle.releasePointerCapture(pointer); cleanup.current = undefined }
    const move = (event: globalThis.PointerEvent) => { percentage = Math.min(85, Math.max(15, expected.left / total * 100 + (event.clientX - x) / totalPixels * 100)); left.style.flexGrow = String(total * percentage / 100); right.style.flexGrow = String(total * (1 - percentage / 100)) }
    const end = () => { stop(); try { resize(percentage, expected); setError('') } catch (error) { setError(error instanceof Error ? error.message : String(error)) } }
    const cancel = () => stop()
    handle.addEventListener('pointermove', move); handle.addEventListener('pointerup', end); handle.addEventListener('pointercancel', cancel); handle.addEventListener('lostpointercapture', cancel)
    cleanup.current = stop; handle.setPointerCapture(pointer)
  }
  const moveColumn = (direction: -1 | 1) => {
    try {
      check(); const parent = findColumnGroup(editor.document as DocumentBlock[], block.id), group = parent && editor.getBlock(parent.id)
      const children = [...group?.children ?? []], at = children.findIndex(column => column.id === block.id)
      if (!group || at + direction < 0 || at + direction >= children.length) return
      ;[children[at], children[at + direction]] = [children[at + direction]!, children[at]!]
      transact(editor, () => editor.updateBlock(group.id, { children })); if (menu.ref.current) menu.ref.current.open = false; setError(''); resumeEditing(editor)
    } catch (error) { setError(error instanceof Error ? error.message : String(error)) }
  }
  return <div ref={root} className={css.column} data-rove-column="" style={{ flexGrow: columnWidth(block.props?.width) }}>
    {editable && <details {...menu} className={css.columnMenu} contentEditable={false}><summary aria-label={t('Column actions')}>…</summary><div>
      <button type="button" disabled={index <= 0} onClick={() => moveColumn(-1)}>{t('Move column left')}</button>
      <button type="button" disabled={!next} onClick={() => moveColumn(1)}>{t('Move column right')}</button>
    </div></details>}
    <div ref={slotRef} className={css.content} />
    {editable && next && <div className={css.resize} role="separator" tabIndex={0} aria-label={t('Resize columns')} aria-orientation="vertical" aria-valuemin={15} aria-valuemax={85} aria-valuenow={Math.round(share)} contentEditable={false}
      onPointerDown={start} onKeyDown={event => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key) || !group) return
        event.preventDefault(); event.stopPropagation()
        try { resize(event.key === 'Home' ? 15 : event.key === 'End' ? 85 : share + (event.key === 'ArrowLeft' ? -5 : 5), { group: group.id, next: next.id, left: columnWidth(block.props?.width), right: columnWidth(next.props?.width) }); setError('') }
        catch (error) { setError(error instanceof Error ? error.message : String(error)) }
      }} />}
    {error && <p role="alert" contentEditable={false}>{t(error as Parameters<typeof t>[0], {} as never)}</p>}
  </div>
}

/** Layout/keyboard/drag normalization belongs to BlockNote's existing schema. */
export function documentColumnSpecs(notes?: DocumentSession) {
  const specs = {
    [columnGroupType]: createReactBlockSpec(columnGroupConfig, {
      renderFrame: props => <GroupFrame {...props} notes={notes} />,
      toExternalHTML: ({ block, childrenRef }) => <div data-rove-columns="" data-gap={columnGap(block.props.gap)} style={{ display: 'flex', gap: columnGap(block.props.gap) }} ref={childrenRef} />,
      parse: element => element.hasAttribute('data-rove-columns') ? { gap: columnGap(Number(element.getAttribute('data-gap') ?? 24)) } : undefined,
    })(),
    [columnType]: createReactBlockSpec(columnConfig, {
      renderFrame: props => <ColumnFrame {...props} notes={notes} />,
      toExternalHTML: ({ block, childrenRef }) => <div data-rove-column="" data-width={columnWidth(block.props.width)} style={{ flex: columnWidth(block.props.width) + ' 1 0', minWidth: 0 }} ref={childrenRef} />,
      parse: element => element.hasAttribute('data-rove-column') ? { width: columnWidth(Number(element.getAttribute('data-width') ?? 1)) } : undefined,
    })(),
  }
  specs[columnGroupType].implementation.toExternalHTML = block => {
    const dom = document.createElement('div')
    dom.setAttribute('data-rove-columns', ''); dom.dataset.gap = String(columnGap(block.props.gap))
    dom.style.display = 'flex'; dom.style.gap = columnGap(block.props.gap) + 'px'
    return { dom, childrenDOM: dom }
  }
  specs[columnType].implementation.toExternalHTML = block => {
    const dom = document.createElement('div')
    dom.setAttribute('data-rove-column', ''); dom.dataset.width = String(columnWidth(block.props.width))
    dom.style.flex = columnWidth(block.props.width) + ' 1 0'; dom.style.minWidth = '0'
    return { dom, childrenDOM: dom }
  }
  return specs
}
