import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import { DocumentCanvas } from './document-panel.js'
import { EditorPanel } from './editor-panel.js'
import { DocumentEditors } from './document-editors.js'
import { DocumentRecipient, recipientRetainedDraft, recipientUnstoredDraft } from './document-recipient.js'
import { EditorPresentation } from './document-context.js'
import { MarkdownPdfViews } from './markdown-pdf-views.js'
import { MarkdownWebViews } from './markdown-web.js'
import { LivePresencePanel } from './live-presence-panel.js'
import { DocumentConflicts } from './document-conflicts.js'
import { SourceConflicts } from './source-conflicts.js'
import type { DocumentFindRequest } from './document-search.js'
import { resourceUrl } from '../shared/markdown-resources.js'
import { documentAccessDenied } from '../shared/document-access.js'
import css from './document.module.css'
import { SaveRecipientCopy } from '../recipient/saved-copies.js'
import { recipientPrivateDraft } from './recipient-offline-editor.js'

/** A single-document composition of the existing writing surfaces. */
export function DocumentRecipientView({ recipient, t, language, theme, close }: { recipient: DocumentRecipient; t: Translate; language: string; theme: 'light' | 'dark'; close(): Promise<void> }) {
  const editor = recipient.editor, notes = editor.documents
  const state = useSyncExternalStore(notes.subscribe, notes.getSnapshot), source = useSyncExternalStore(editor.subscribe, editor.getSnapshot)
  const [ready, setReady] = useState(false), [error, setError] = useState(''), [find, setFind] = useState<DocumentFindRequest>()
  const [reviewing, setReviewing] = useState(false), [busy, setBusy] = useState(false)
  const [closing, setClosing] = useState(false)
  const reveal = useRef<((id: string) => void) | undefined>(undefined), started = useRef(false)
  const native = recipient.kind === 'native', id = state.current?.document.id
  const current = id ? state.documents[id] : undefined, live = native ? current?.liveEditing : source.liveEditing
  const dirty = native ? !!current?.dirty : source.dirty, durable = native ? state.allDurable : source.durable
  const issue = !durable ? recipientUnstoredDraft : error || live?.error || current?.uploadError
  useEffect(() => { if (durable && error === recipientUnstoredDraft) setError('') }, [durable, error])
  const join = async () => {
    if (recipient.privateDraft) return
    const opened = recipient.transport.opened
    if (opened.kind === 'native') {
      const current = notes.document(opened.record.document.id)
      if (!current || current.dirty || current.conflict) throw new Error(recipientRetainedDraft)
      await DocumentEditors.for(notes).joinLive(opened.record.document.id, recipient.role, language)
    } else {
      if (editor.getSnapshot().dirty || editor.getSnapshot().conflict) throw new Error(recipientRetainedDraft)
      await editor.joinLiveText(recipient.role)
    }
  }
  useEffect(() => {
    if (started.current) return
    started.current = true
    void (async () => {
      try { await recipient.initialize(); await join() }
      catch (error) { setError(error instanceof Error ? error.message : String(error)) }
      finally { setReady(true) }
    })()
  }, [recipient])
  useEffect(() => {
    const leaving = (event: BeforeUnloadEvent) => { if (dirty && !recipient.privateDraft || recipient.service.hasUnstoredDrafts()) { event.preventDefault(); event.returnValue = '' } }
    window.addEventListener('beforeunload', leaving)
    return () => window.removeEventListener('beforeunload', leaving)
  }, [dirty, durable])
  const run = async (operation: () => Promise<unknown>) => { setError(''); try { await operation() } catch (error) { setError(error instanceof Error ? error.message : String(error)) } }
  const retry = () => run(async () => {
    if (!live) await join()
    else if (native && id) await notes.retryLiveBlocks(id)
    else await editor.retryLiveText()
  })
  const review = () => run(async () => {
    setBusy(true)
    try { await recipient.prepareRecovery(); setReviewing(true) } finally { setBusy(false) }
  })
  const recover = async () => {
    await recipient.publishPrivateMedia()
    if (native && id) {
      const current = notes.document(id)!
      await DocumentEditors.for(notes).joinLive(id, 'write', language, { revision: current.revision, version: current.current.version })
    } else {
      const current = editor.getSnapshot()
      await editor.joinLiveText('write', { revision: current.revision, version: editor.recoveryDraft().version! })
    }
    setError('')
  }
  const download = (blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob), link = document.createElement('a')
    link.href = url; link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const preview = (path: string) => { void run(async () => {
    const lease = notes.acquireFileBlob(resourceUrl(path))
    try { download(await lease.blob, path.split('/').at(-1)!) } finally { lease.release() }
  }) }
  const draft = () => {
    const current = notes.getSnapshot().current, source = editor.recoveryDraft()
    const text = native && current ? JSON.stringify(current.document, null, 2) : source.text
    download(new Blob([text], { type: native ? 'application/json' : 'text/markdown' }), (native ? current?.path : source.path)?.split('/').at(-1) || 'document.txt')
  }
  const status = recipient.privateDraft ? durable ? 'Private draft saved on this device.' : 'Changes pending' : live?.error ? 'Live editing needs attention' : live?.role === 'read' ? 'Following live changes' : dirty ? 'Changes pending' : "Saved to the owner's device"
  return <EditorPresentation.Provider value={{ language, theme }}><section className={css.workspace} data-recipient-editor data-library-overlay="false" aria-label={t('Shared document')}
    onKeyDown={event => { if (native && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); event.stopPropagation(); void run(() => notes.flush()) } }}>
    <header className="recipient-tools">
      <span role="status">{t(ready ? status : 'Opening shared document…')}</span>
      <button disabled={!ready || closing} onClick={() => native ? setFind({ mode: 'find' }) : editor.find()}>{t('Find in document')}</button>
      <button disabled={!ready} onClick={draft}>{t('Download document copy')}</button>
      <SaveRecipientCopy recipient={recipient} t={t} disabled={!ready || closing} />
      {!recipient.privateDraft && (error || live?.error || ready && !live) && <button disabled={closing} onClick={() => void retry()}>{t('Retry connection')}</button>}
      {!recipient.privateDraft && ready && (dirty && !live || live?.error) && recipient.role === 'write' && <button disabled={busy || closing} onClick={() => void review()}>{t('Review retained draft')}</button>}
      <button disabled={!ready || busy || closing} onClick={() => { setClosing(true); void run(close).finally(() => setClosing(false)) }}>{t('Close document')}</button>
    </header>
    {recipient.privateDraft && <p className="recipient-message">{t(recipientPrivateDraft)}</p>}
    {issue && <p className="recipient-message" role="alert">{t(issue as MessageKey, {} as never)}</p>}
    {!recipient.privateDraft && ready && dirty && durable && !live && <p className="recipient-message" role="status">{t('Your private draft is retained on this device. Download a copy before leaving this invitation.')}</p>}
    {native && state.current && <div className={css.panes} inert={closing}><section className={css.documentPane} data-document-pane="0" data-active="true"><div className={css.canvas}>
      <DocumentCanvas notes={notes} current={state.current} epoch={current!.epoch} slot={0} active navigating={!ready || closing} reading={!recipient.privateDraft && (!live || live.role === 'read')} source={editor} language={language} theme={theme} t={t}
        reveal={reveal} find={find} closeFind={() => setFind(undefined)} previewAttachment={preview}
        navigateLink={async target => { if (target.documentId !== id) throw new Error(documentAccessDenied); if (target.blockId) reveal.current?.(target.blockId) }} finishLinkJump={() => {}} />
    </div></section></div>}
    {!native && ready && <div className="recipient-source" inert={!recipient.privateDraft && !live || closing}>
      <MarkdownPdfViews editor={editor} notes={notes} t={t} /><MarkdownWebViews editor={editor} t={t} />
      <EditorPanel editor={editor} t={t} embedded reusableContext={{ notes, language, theme, preview: preview }} />
    </div>}
    {reviewing && (native && id ? <DocumentConflicts notes={notes} id={id} t={t} recover={recover} close={() => setReviewing(false)} />
      : <SourceConflicts editor={editor} t={t} recover={recover} close={() => setReviewing(false)} />)}
    {!recipient.privateDraft && <footer className="recipient-presence"><details><summary>{t('People in this document')}{live && !live.error ? ' · ' + live.peers.length : ''}</summary><LivePresencePanel t={t} session={live} /></details></footer>}
  </section></EditorPresentation.Provider>
}
