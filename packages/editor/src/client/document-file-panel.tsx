import { useContext, useState } from 'react'
import { FilePanel, UploadTab, useBlockNoteEditor, useComponentsContext, useDictionary, type FilePanelProps } from '@blocknote/react'
import type { DocumentEditor } from './document-blocks.js'
import type { DocumentSession } from './documents.js'
import { DocumentTranslation } from './document-context.js'
import { WebImageInput } from './web-image.js'

/** Keep the original file panel and local upload; image URLs become local attachments. */
export function DocumentFilePanel({ notes, ...props }: FilePanelProps & { notes: DocumentSession }) {
  const editor = useBlockNoteEditor() as DocumentEditor, t = useContext(DocumentTranslation), dictionary = useDictionary()
  const Components = useComponentsContext()!, [busy, setBusy] = useState(false), [tab, setTab] = useState<'upload' | 'web'>('upload')
  const snapshot = editor.getBlock(props.blockId)
  if (snapshot?.type !== 'image') return <FilePanel {...props} />
  const openTab = tab === 'upload' ? dictionary.file_panel.upload.title : t('Image URL')
  return <Components.FilePanel.Root className="bn-panel" loading={busy} defaultOpenTab={openTab} openTab={openTab}
    setOpenTab={name => setTab(name === dictionary.file_panel.upload.title ? 'upload' : 'web')} tabs={[
    { name: dictionary.file_panel.upload.title, tabPanel: <UploadTab blockId={props.blockId} setLoading={setBusy} /> },
    { name: t('Image URL'), tabPanel: <Components.FilePanel.TabPanel className="bn-tab-panel"><WebImageInput notes={notes} t={t} disabled={busy} select={async file => {
      const before = editor.getBlock(props.blockId)
      if (!editor.isEditable || !before || JSON.stringify(before) !== JSON.stringify(snapshot)) throw new Error('The attachment target changed. Its current content is retained.')
      setBusy(true)
      try {
        const url = await editor.uploadFile!(file, props.blockId)
        if (!editor.isEditable || !editor.getBlock(props.blockId) || typeof url !== 'string') throw new Error('The attachment target changed. Its current content is retained.')
        editor.updateBlock(props.blockId, { props: { url, name: file.name } })
      } finally { setBusy(false) }
    }} /></Components.FilePanel.TabPanel> },
  ]} />
}
