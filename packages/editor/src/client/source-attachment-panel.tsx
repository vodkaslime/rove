import { useRef, useState } from 'react'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import type { EditorController } from './controller.js'
import css from './editor.module.css'

export function SourceAttachmentPanel({ editor, t }: { editor: EditorController; t: Translate }) {
  const items = editor.attachmentImports(), input = useRef<HTMLInputElement>(null), target = useRef<{ id: string; documentId: string }>(undefined), [error, setError] = useState('')
  const run = async (work: () => unknown) => { try { setError(''); await work() } catch (error) { setError(error instanceof Error ? error.message : String(error)) } }
  return <div className={css.metadata}>
    <p className={css.help}>{t('Attachments stay with the file where you started the import.')}</p>
    {!items.length && <p>{t('No pending attachment imports.')}</p>}
    {items.map(item => <section className={css.metadataProperty} key={item.id}>
      <strong>{item.name}</strong>
      <p role={item.busy || item.prepared && !item.error ? 'status' : 'alert'}>{t((item.busy ? 'Uploading…' : item.error || (item.prepared ? 'Imported; waiting for the remaining files.' : item.ref ? 'The uploaded attachment is retained. Retry importing it.' : 'Choose the file again to finish this attachment import.')) as MessageKey, {} as never)}</p>
      <div className={css.actions}>
        {!item.busy && (!item.prepared || item.error || item.at === null) && (item.ref ? <button onClick={() => void run(() => editor.retryAttachment(item.id, undefined, item.at === null))}>{t(item.at === null ? 'Insert at caret' : 'Retry attachment import')}</button>
          : <button onClick={() => { target.current = { id: item.id, documentId: editor.getSnapshot().documentId }; input.current?.click() }}>{t('Choose file again')}</button>)}
        <button onClick={() => void run(() => editor.cancelAttachment(item.id))}>{t('Cancel import')}</button>
        {item.batch && items.find(row => row.batch === item.batch)?.id === item.id && <button onClick={() => void run(() => editor.cancelAttachment(item.id, true))}>{t('Cancel batch')}</button>}
      </div>
    </section>)}
    <input ref={input} hidden type="file" aria-label={t('Retry attachment file')} onChange={event => {
      const file = event.target.files?.[0], captured = target.current; event.target.value = ''
      if (file && captured) void run(() => { if (captured.documentId !== editor.getSnapshot().documentId) throw new Error('The document changed. Preview the edit again.'); return editor.retryAttachment(captured.id, file) })
    }} />
    {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
  </div>
}
