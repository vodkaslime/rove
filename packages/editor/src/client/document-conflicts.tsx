import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { Translate } from '@rove/runtime/i18n'
import { documentText, type NoteRecord } from '../shared/document.js'
import { mergeDocuments, type MergeChoice } from '../shared/document-merge.js'
import { findDocumentBlock } from '../shared/document-attachments.js'
import type { DocumentSession } from './documents.js'
import css from './document.module.css'

function previewValue(value: unknown): string {
  if (value === undefined) return '—'
  if (typeof value === 'string') return value
  if (value && typeof value === 'object') {
    const row = value as Record<string, unknown>
    if (row.data) return previewValue(row.data)
    if (Array.isArray(row.blocks)) return String(row.title ?? '') + '\n' + documentText(row.blocks)
    if (typeof row.id === 'string' && typeof row.type === 'string') return documentText([row as unknown as NoteRecord['document']['blocks'][number]]) || JSON.stringify(row, null, 2)
  }
  return JSON.stringify(value, null, 2)
}

export function DocumentConflicts({ notes, id, t, close, recover }: { notes: DocumentSession; id: string; t: Translate; close(): void; recover?(): Promise<void> }) {
  const state = useSyncExternalStore(notes.subscribe, () => notes.document(id)), dialog = useRef<HTMLDialogElement>(null)
  const [preview, setPreview] = useState<{ local: NoteRecord; base?: NoteRecord; disk: NoteRecord; revision: number }>()
  const [choices, setChoices] = useState<Record<string, MergeChoice>>({}), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const refresh = async () => {
    setBusy(true); setError(''); setChoices({}); setPreview(undefined)
    try {
      const disk = await notes.reviewExternal(id, !!recover), current = notes.document(id)
      if (current) setPreview({ local: current.current, base: current.base, disk, revision: current.revision })
    } catch (error) { setError(error instanceof Error ? error.message : String(error)) }
    finally { setBusy(false) }
  }
  useEffect(() => { dialog.current?.showModal(); void refresh() }, [notes, id])
  const result = useMemo(() => {
    if (!preview) return
    try { return { plan: mergeDocuments(preview.base?.document, preview.local.document, preview.disk.document, choices) } }
    catch (error) { return { error: error instanceof Error ? error.message : String(error) } }
  }, [preview, choices])
  const stale = !state || !!preview && (state.revision !== preview.revision || state.current.version !== preview.local.version || state.external?.version !== preview.disk.version)
  const apply = async () => {
    if (!preview) return
    setBusy(true); setError('')
    try { await notes.mergeExternal(id, choices, { revision: preview.revision, version: preview.local.version, diskVersion: preview.disk.version }); await recover?.(); close() }
    catch (error) { setError(error instanceof Error ? error.message : String(error)) }
    finally { setBusy(false) }
  }
  return <dialog ref={dialog} className={`${css.locationDialog} ${css.mergeDialog}`} aria-label={t('Compare external changes')} onCancel={event => { if (busy) event.preventDefault(); else close() }}>
    <header><strong>{t('Compare external changes')}</strong><button disabled={busy} aria-label={t('Close document panel')} onClick={close}>×</button></header>
    <p className={css.help}>{t('Independent changes are combined. Choose which version to keep wherever both versions changed the same content.')}</p>
    {preview && !preview.base && <p role="status">{t('This older draft has no common saved version. Choose one complete document or save a separate copy.')}</p>}
    <div className={css.mergeBody}>
      {result?.plan?.conflicts.map((conflict, index) => {
        const block = conflict.path[0] === 'blocks' ? findDocumentBlock(preview!.local.document.blocks, conflict.path[1]!) ?? findDocumentBlock(preview!.disk.document.blocks, conflict.path[1]!) : undefined
        const label = conflict.path[0] === 'metadata' ? conflict.path[1] === 'title' ? t('Document title') : conflict.path[1] === 'tags' ? t('Tags') : t('Properties')
          : conflict.path[0] === 'order' ? t('Block order') : conflict.path[0] === 'structure' ? t('Document structure') : t('Changed content')
        return <article key={conflict.id} className={css.mergeConflict} aria-label={t('Conflict {number}', { number: index + 1 })}>
          <strong>{label}</strong>{block && <p className={css.help}>{documentText([block]).slice(0, 160)}</p>}
          <div className={css.mergeVersions}>
            {[['base', t('Common saved version')], ['local', t('My version')], ['disk', t('Disk version')]].map(([side, label]) => <section key={side}>
              <strong>{label}</strong><pre>{previewValue(conflict[side as 'base' | 'local' | 'disk']).slice(0, 20000)}</pre>
              {side !== 'base' && <button disabled={busy || stale} aria-pressed={choices[conflict.id] === side} onClick={() => setChoices(previous => ({ ...previous, [conflict.id]: side as MergeChoice }))}>{t(side === 'local' ? 'Use my version' : 'Use disk version')}</button>}
            </section>)}
          </div>
        </article>
      })}
      {result?.plan && !result.plan.conflicts.length && <p>{t('These changes can be combined without conflicts.')}</p>}
      {result?.plan && <details className={css.mergePreview}><summary>{t('Merged preview')}</summary><h3>{result.plan.document.title}</h3><pre>{documentText(result.plan.document.blocks)}</pre></details>}
    </div>
    {preview && stale && <p role="status">{t('The document changed. Refresh the comparison before merging.')}</p>}
    {(error || result?.error) && <div role="alert"><p>{t('The file operation could not be completed. Try again.')}</p><details><summary>{t('Error details')}</summary><pre>{error || result!.error}</pre></details></div>}
    <footer><button disabled={busy} onClick={close}>{t('Keep editing')}</button><button disabled={busy} onClick={() => void refresh()}>{t('Refresh comparison')}</button>
      <button disabled={busy || stale || !result?.plan || !!result.plan.unresolved} onClick={() => void apply()}>{t(recover ? 'Apply merge and reconnect' : 'Apply merge')}</button></footer>
  </dialog>
}
