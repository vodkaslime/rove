import { useEffect, useRef, useState } from 'react'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import type { EditorController } from './controller.js'
import type { RetainedHistoryList } from '../shared/history-retention.js'
import { HistoryCleanupPanel } from './history-cleanup.js'
import { RetainedHistoryDialog } from './retained-history-dialog.js'
import css from './history-cleanup.module.css'

/** Workspace history uses the same review and deletion owner as an open note. */
export function RetainedHistories({ editor, t, disabled, busyChanged }: {
  editor: EditorController; t: Translate; disabled: boolean; busyChanged(value: boolean): void;
}) {
  const [open, setOpen] = useState(false), [offset, setOffset] = useState(0), [refresh, setRefresh] = useState(0)
  const [list, setList] = useState<RetainedHistoryList>(), [selected, setSelected] = useState('')
  const [recovering, setRecovering] = useState(false)
  const [loading, setLoading] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const rows = useRef(new Map<string, HTMLButtonElement>())
  useEffect(() => {
    if (!open) return
    let active = true
    setLoading(true); setError('')
    void editor.retainedHistories(offset).then(value => { if (active) setList(value) })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : String(reason)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [editor, open, offset, refresh])
  const entry = list?.entries.find(row => row.namespace === selected)
  return <details className={css.pending} onToggle={event => {
    if (event.target !== event.currentTarget) return
    if (busy && !event.currentTarget.open) { event.currentTarget.open = true; return }
    setOpen(event.currentTarget.open)
  }}>
    <summary>{t('Retained version history')}</summary>
    {open && <section aria-label={t('Retained version history')} aria-busy={loading || busy && !recovering}>
      <p>{t('Review saved history even after a note moves or disappears. Recorded source paths describe historical writing and may no longer exist. Recent versions remain protected.')}</p>
      <div hidden={!!selected}>
        <button disabled={disabled || busy || loading} onClick={() => setRefresh(value => value + 1)}>{t('Reload')}</button>
        {!loading && list?.total === 0 && <p role="status">{t('No retained version history.')}</p>}
        <div className={css.historyLocations}>{list?.entries.map(row => <button key={row.namespace}
          ref={element => { if (element) rows.current.set(row.namespace, element); else rows.current.delete(row.namespace) }}
          disabled={disabled || busy || loading || !row.versions} onClick={() => setSelected(row.namespace)}>
          <strong>{row.title || t('Untitled')}</strong>
          <span>{t(row.kind === 'markdown' ? 'Markdown' : 'Document')} · {t('{count} saved versions', { count: row.versions })}</span>
          {row.latest && <time dateTime={row.latest}>{new Date(row.latest).toLocaleString()}</time>}
          {!!row.sourcePaths.length && <small>{row.sourcePaths.join(' · ')}</small>}
        </button>)}</div>
        {!!list?.total && <div className={css.actions}>
          <button disabled={disabled || busy || loading || offset === 0} onClick={() => setOffset(value => Math.max(0, value - 50))}>{t('Previous')}</button>
          <button disabled={disabled || busy || loading || offset + 50 >= list.total} onClick={() => setOffset(value => value + 50)}>{t('Next')}</button>
        </div>}
      </div>
      {!!selected && <>
        <button autoFocus disabled={busy} onClick={() => { const previous = selected; setSelected(''); requestAnimationFrame(() => rows.current.get(previous)?.focus()) }}>{t('Back to histories')}</button>
        <h4>{entry?.title || t('Untitled')}</h4>
        {entry && <button disabled={disabled || busy} onClick={() => { setRecovering(true); setBusy(true); busyChanged(true) }}>{t('Browse saved versions')}</button>}
        {!!entry?.sourcePaths.length && <p>{entry.sourcePaths.join(' · ')}</p>}
        <details className={css.copyDownloads}><summary>{t('History storage location')}</summary><p>{selected}</p></details>
        <HistoryCleanupPanel key={selected} access={editor} path={selected} t={t} disabled={disabled}
          busyChanged={value => { setBusy(value); busyChanged(value) }} changed={() => setRefresh(value => value + 1)} />
      </>}
      {loading && <p role="status">{t('Working…')}</p>}
      {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
      {list?.errors.map(row => <p role="alert" key={row.path}>{row.path}: {t(row.message as MessageKey, {} as never)}</p>)}
      {recovering && entry && <RetainedHistoryDialog history={entry} editor={editor} t={t} close={() => { setRecovering(false); setBusy(false); busyChanged(false); setRefresh(value => value + 1) }} />}
    </section>}
  </details>
}
