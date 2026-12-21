import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import type { EditorController } from './controller.js'
import css from './editor.module.css'

export function SourceConflicts({ editor, t, close, recover }: { editor: EditorController; t: Translate; close(): void; recover?(): Promise<void> }) {
  const live = useSyncExternalStore(editor.subscribe, editor.getSnapshot), [snapshot] = useState(live)
  const dialog = useRef<HTMLDialogElement>(null), [busy, setBusy] = useState(false), [error, setError] = useState('')
  useEffect(() => {
    const surface = dialog.current, opener = document.activeElement
    surface?.showModal()
    return () => {
      surface?.close()
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
    }
  }, [])
  const stale = live.documentId !== snapshot.documentId || live.revision !== snapshot.revision || live.external?.version !== snapshot.external?.version
  const choose = async (choice: 'merge' | 'local' | 'disk') => {
    setBusy(true); setError('')
    try { await editor.resolveExternal(choice, { documentId: snapshot.documentId, revision: snapshot.revision, version: snapshot.external!.version }); await recover?.(); close() }
    catch (error) { setError(error instanceof Error ? error.message : String(error)) }
    finally { setBusy(false) }
  }
  return <dialog ref={dialog} className={css.fileConflict} aria-label={t('Compare file versions')} onCancel={event => { if (busy) event.preventDefault(); else close() }}>
    <header><strong>{t('Compare file versions')}</strong><button disabled={busy} aria-label={t('Close file comparison')} onClick={close}>×</button></header>
    <p>{snapshot.path}</p><p>{t('Merge non-overlapping edits, or choose which complete version to keep. The result remains undoable.')}</p>
    {recover && <p>{t('The reviewed result will reconnect and save to the owner.')}</p>}
    {editor.recoveryDraft().unbased && <p>{t('This copy has no common saved version. Review and choose one complete file version.')}</p>}
    <div className={css.fileVersions}><label>{t('Your file version')}<textarea aria-label={t('Your file version')} readOnly value={snapshot.text} /></label><label>{t('Disk file version')}<textarea aria-label={t('Disk file version')} readOnly value={snapshot.external?.text ?? ''} /></label></div>
    {stale && <p role="alert">{t('The file comparison is stale. Review the current versions again.')}</p>}
    {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
    <footer><button disabled={busy || stale || !snapshot.external || editor.recoveryDraft().unbased} onClick={() => void choose('merge')}>{t('Merge file changes')}</button><button disabled={busy || stale || !snapshot.external} onClick={() => void choose('local')}>{t('Keep my file version')}</button><button disabled={busy || stale || !snapshot.external} onClick={() => void choose('disk')}>{t('Use disk file version')}</button></footer>
  </dialog>
}
