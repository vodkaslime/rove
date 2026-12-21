import { useEffect, useRef, useState } from 'react'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import type { PublicationConfiguration, PublicationInput, PublicationList, PublicationStatus, ReadingPublication } from '../shared/document-publication.js'
import type { DocumentSession } from './documents.js'
import css from './document.module.css'
import styles from './document-publication.module.css'

type Publish = (input: Pick<PublicationInput, 'hours' | 'id' | 'version'>) => Promise<ReadingPublication>
export function PublicationControls({ notes, t, source, publish, initial, review, disabled = false }: {
  notes: DocumentSession; t: Translate; source?: string; publish?: Publish; initial?: ReadingPublication; review?(entry: ReadingPublication): Promise<void>; disabled?: boolean;
}) {
  const [configuration, setConfiguration] = useState<PublicationConfiguration>(), [status, setStatus] = useState<PublicationStatus>()
  const [list, setList] = useState<PublicationList>(), [selected, setSelected] = useState(initial?.id ?? ''), [hours, setHours] = useState(168)
  const [host, setHost] = useState<'127.0.0.1' | '0.0.0.0'>('127.0.0.1'), [port, setPort] = useState(0)
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [copied, setCopied] = useState(''), [published, setPublished] = useState<ReadingPublication>()
  const alive = useRef(false)
  const detail = (value: unknown) => t(String(value instanceof Error ? value.message : value) as MessageKey, {} as never)
  const reload = async () => {
    const [config, current, entries] = await Promise.all([notes.publicationConfiguration(), notes.publicationStatus(), notes.publications()])
    if (alive.current) { setConfiguration(config); setHost(config.value.host); setPort(config.value.port); setStatus(current); setList(entries) }
  }
  useEffect(() => { alive.current = true; void reload().catch(reason => { if (alive.current) setError(detail(reason)) }); return () => { alive.current = false } }, [notes])
  const run = async (work: () => Promise<unknown>) => {
    if (busy) return
    setBusy(true); setError(''); setCopied('')
    try { await work(); await reload() } catch (reason) { if (alive.current) setError(detail(reason)) }
    finally { if (alive.current) setBusy(false) }
  }
  const configure = (enabled: boolean) => run(async () => {
    if (!configuration) return
    const next = await notes.configurePublications({ enabled, host, port }, configuration.revision)
    if (alive.current) setConfiguration(next)
  })
  const blocked = busy || disabled, candidates = list?.entries.filter(entry => !entry.revoked && entry.source === source) ?? []
  const links = (entry: ReadingPublication) => <div className={styles.links}>{status?.origins.map(origin => {
    const url = origin + entry.linkPath
    return <div key={origin}><a href={url} target="_blank" rel="noopener noreferrer">{url}</a><button disabled={blocked} onClick={() => void run(async () => { await navigator.clipboard.writeText(url); if (alive.current) setCopied(url) })}>{t(copied === url ? 'Copied' : 'Copy link')}</button></div>
  })}</div>
  return <section className={styles.controls} aria-label={t('Reading links')}>
    <p className={css.help}>{t('Anyone with this link can read the published copy and its attachments. It grants no workspace or editing access. Keep Rove and this module running.')}</p>
    <details className={styles.server} open={!status?.running}>
      <summary>{t(status?.running ? 'Reading-link server is running' : 'Reading-link server is stopped')}</summary>
      {configuration && <>
        <label>{t('Reach')}<select aria-label={t('Reach')} disabled={blocked || !configuration.writable} value={host} onChange={event => setHost(event.target.value as typeof host)}><option value="127.0.0.1">{t('This computer')}</option><option value="0.0.0.0">{t('Local network')}</option></select></label>
        <p className={css.help}>{t(host === '127.0.0.1' ? 'Only browsers on this computer can open these links.' : 'Local-network links use unencrypted HTTP. This is not Internet hosting; people on your network need the link and network access to this computer.')}</p>
        <label>{t('Reading-link port')}<input type="number" min={0} max={65535} step={1} disabled={blocked || !configuration.writable} value={Number.isNaN(port) ? '' : port} onChange={event => setPort(event.target.valueAsNumber)} /></label>
        <small>{t('Use 0 to choose a free port once. The chosen port is saved for the next launch.')}</small>
        <div className={styles.actions}><button disabled={blocked || !configuration.writable || !Number.isSafeInteger(port) || port < 0 || port > 65535} onClick={() => void configure(true)}>{t(status?.running ? 'Apply server settings' : 'Start reading-link server')}</button>
          {status?.running && <button disabled={blocked || !configuration.writable} onClick={() => void configure(false)}>{t('Stop reading-link server')}</button>}</div>
      </>}
    </details>
    {status?.error && <p role="alert">{detail(status.error)}</p>}
    {publish && <fieldset className={styles.publish} disabled={blocked || !status?.running || !list}>
      <label>{t('Reading link')}<select aria-label={t('Reading link')} value={selected} onChange={event => setSelected(event.target.value)}><option value="">{t('Create a new reading link')}</option>{candidates.map(row => <option key={row.id} value={row.id}>{row.title} · {new Date(row.updatedAt).toLocaleString()}</option>)}</select></label>
      <label>{t('Link expiry')}<select aria-label={t('Link expiry')} value={hours} onChange={event => setHours(Number(event.target.value))}>{([[1, 'One hour'], [24, 'One day'], [168, 'Seven days'], [720, 'Thirty days'], [0, 'No expiry']] as const).map(([value, key]) => <option key={value} value={value}>{t(key)}</option>)}</select></label>
      <button onClick={() => void run(async () => {
        const previous = candidates.find(row => row.id === selected)
        if (selected && !previous) throw new Error('The publication changed. Refresh its details before updating it.')
        const value = await publish({ hours, ...(previous ? { id: previous.id, version: previous.version } : {}) })
        if (alive.current) { setPublished(value); setSelected(value.id) }
      })}>{t(selected ? 'Update reading link' : 'Publish reading link')}</button>
    </fieldset>}
    {published && <section role="status"><p>{t('Reading copy published. Your original document is unchanged.')}</p>{links(published)}</section>}
    {!publish && <div className={styles.entries}>{list?.entries.map(entry => {
      const expired = !!entry.expiresAt && Date.parse(entry.expiresAt) <= Date.now()
      return <article key={entry.id} className={styles.entry}>
        <div><strong>{entry.title}</strong><small>{entry.source}</small></div>
        <p>{t('{count} documents included', { count: entry.pages })} · {t('{count} attachments included', { count: entry.assets })}</p>
        <p>{t(entry.revoked ? 'Reading link revoked' : expired ? 'Reading link expired' : 'Reading link active')}{entry.expiresAt && <> · {new Date(entry.expiresAt).toLocaleString()}</>}</p>
        {!entry.revoked && !expired && status?.running && links(entry)}
        <div className={styles.actions}>{!entry.revoked && <>
          <button disabled={blocked} onClick={() => void run(() => review!(entry))}>{t('Review and update')}</button>
          <button disabled={blocked} onClick={() => void run(() => notes.revokePublication(entry.id, entry.version))}>{t('Revoke reading link')}</button>
        </>}{entry.revoked && <button disabled={blocked} onClick={() => void run(() => notes.removePublication(entry.id, entry.version))}>{t('Remove revoked copy')}</button>}</div>
      </article>
    })}{list && !list.entries.length && <p>{t('No reading links yet. Publish a reading website from Export document.')}</p>}</div>}
    {!!list?.errors.length && <ul role="alert">{list.errors.map(row => <li key={row.path}>{row.path}: {detail(row.message)}</li>)}</ul>}
    {error && <p role="alert">{error}</p>}
    <p className={css.help}>{t('Updates replace the full snapshot. Revoking a link blocks future page and attachment requests; already downloaded copies remain with their readers.')}</p>
    <button disabled={blocked} onClick={() => void run(reload)}>{t('Refresh reading links')}</button>
  </section>
}
export function PublicationDialog({ notes, t, review, close }: { notes: DocumentSession; t: Translate; review(entry: ReadingPublication): Promise<void>; close(): void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { const previous = document.activeElement; dialog.current?.showModal(); return () => { if (previous instanceof HTMLElement && previous.isConnected) previous.focus() } }, [])
  return <dialog ref={dialog} className={`${css.locationDialog} ${css.transferDialog} ${styles.dialog}`} aria-label={t('Reading links')} onCancel={close}>
    <header><strong>{t('Reading links')}</strong><button aria-label={t('Close document panel')} onClick={close}>×</button></header>
    <PublicationControls notes={notes} t={t} review={review} />
    <footer><button onClick={close}>{t('Close')}</button></footer>
  </dialog>
}
