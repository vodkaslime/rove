import { useEditorMounted } from './editor-portal.js'
import { useContext, useMemo, type ComponentProps } from 'react'
import { TableHandlesExtension } from '@blocknote/core/extensions'
import { ColorPickerButton, SplitButton, TableCellButton, TableCellMenu, TableHandlesController, useBlockNoteEditor, useComponentsContext, useExtensionState, type TableCellButtonProps } from '@blocknote/react'
import type { DocumentEditor } from './document-blocks.js'
import { DocumentAppearance, DocumentImageActions, DocumentTranslation } from './document-context.js'
import { tableCellImageTarget } from './document-image-target.js'

/** Retained documents keep table state while their ProseMirror view is unmounted.
 * Floating handles need the current DOM, so follow the original mount events. */
export function DocumentTableHandles(props: ComponentProps<typeof TableHandlesController>) {
  const editor = useBlockNoteEditor()
  const mounted = useEditorMounted(editor)
  return mounted ? <TableHandlesController {...props} /> : null
}

function DocumentTableCellMenu() {
  const editor = useBlockNoteEditor() as DocumentEditor, Components = useComponentsContext()!
  const t = useContext(DocumentTranslation), openImage = useContext(DocumentImageActions), { editable } = useContext(DocumentAppearance)
  const { block, rowIndex, colIndex } = useExtensionState(TableHandlesExtension, {
    selector: state => ({ block: state?.block, rowIndex: state?.rowIndex, colIndex: state?.colIndex }),
  })
  const target = useMemo(() => {
    if (!block || rowIndex === undefined || colIndex === undefined) return
    try { return tableCellImageTarget(editor, block.id, rowIndex, colIndex) } catch { return }
  }, [editor, block, rowIndex, colIndex])
  return <TableCellMenu>
    <SplitButton /><ColorPickerButton />
    {openImage && editable && editor.isEditable && <Components.Generic.Menu.Item className="bn-menu-item" disabled={!target}
      onClick={() => { if (target) openImage(target, false) }}>{t('Insert image')}</Components.Generic.Menu.Item>}
  </TableCellMenu>
}

/** Keep the original table menu and give its compact trigger an accessible name. */
export function DocumentTableCellHandle(props: TableCellButtonProps) {
  const t = useContext(DocumentTranslation)
  return <TableCellButton {...props} tableCellMenu={DocumentTableCellMenu}><svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" role="img" aria-label={t('Cell actions')}><path d="m3 4 3 3 3-3" /></svg></TableCellButton>
}
