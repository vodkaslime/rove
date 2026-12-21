import { useEffect, useRef, useState } from 'react'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import type { DocumentAccessGrant, DocumentAccessInvitation, DocumentAccessPreview, DocumentAccessRole } from '../shared/document-access.js'
import type { DocumentSharingConfiguration, DocumentSharingStatus } from '../shared/document-collaboration.js'
import { validateDocumentSharingSettings } from '../shared/document-collaboration.js'
import type { DocumentSession } from './documents.js'
import type { DocumentSharingTarget } from './document-sharing-target.js'
import css from './document.module.css'
import styles from './document-sharing.module.css'

function Lifetime({ value, set, t }: { value: number; set(value: number): void; t: Translate }) {
  return <label>{t('Link expiry')}<select aria-label={t('Link expiry')} value={value} onChange={event => set(Number(event.target.value))}>
    {([[1, 'One hour'], [24, 'One day'], [168, 'Seven days'], [720, 'Thirty days']] as const).map(([hours, key]) => <option key={hours} value={hours}>{t(key)}</option>)}
  </select></label>
}
function Role({ value, set, t }: { value: DocumentAccessRole; set(value: DocumentAccessRole): void; t: Translate }) {
  return <label>{t('Invitation access')}<select aria-label={t('Invitation access')} value={value} onChange={event => set(event.target.value as DocumentAccessRole)}>
    <option value="read">{t('Can read')}</option><option value="write">{t('Can edit')}</option>
  </select></label>
}
function Resources({ preview, selected, set, t }: { preview: DocumentAccessPreview; selected: string[]; set(value: string[]): void; t: Translate }) {
  return <div className={styles.resources} data-sharing-resources>
    <p>{t('Only the selected local files are shared. Document text and metadata remain visible to invited readers.')}</p>
    {preview.resources.map(resource => <label key={resource.id}><input type="checkbox" checked={selected.includes(resource.id)} onChange={event => set(event.target.checked ? [...selected, resource.id] : selected.filter(id => id !== resource.id))} /><span>{resource.name}<small>{resource.path} · {t('{size} KiB', { size: Math.ceil(resource.bytes / 1024) })}</small></span></label>)}
    {!preview.resources.length && <p>{t('No local attachments in this saved document.')}</p>}
    {!!preview.errors.length && <ul role="status">{preview.errors.map(row => <li key={row.path}>{row.path}: {t(row.message as MessageKey, {} as never)}</li>)}</ul>}
  </div>
}
function InvitationRow({ grant, notes, t, busy, run }: { grant: DocumentAccessGrant; notes: DocumentSession; t: Translate; busy: boolean; run(work: () => Promise<unknown>): Promise<void> }) {
  const [name, setName] = useState(grant.name), [role, setRole] = useState(grant.role), [hours, setHours] = useState(24)
  const [review, setReview] = useState<DocumentAccessPreview>(), [selected, setSelected] = useState<string[]>([])
  useEffect(() => { setName(grant.name); setRole(grant.role); setReview(undefined) }, [grant.version])
  const expired = grant.expiresAt <= Date.now()
  return <details className={styles.entry} data-invitation={grant.id}>
    <summary><strong>{grant.name}</strong><span>{t(grant.revoked ? 'Invitation revoked' : expired ? 'Invitation expired' : grant.role === 'write' ? 'Can edit' : 'Can read')}</span></summary>
    <p className={styles.path}>{grant.path}</p><p>{t('Expires')}: {new Date(grant.expiresAt).toLocaleString()}</p>
    {!grant.revoked && !expired && <fieldset disabled={busy}>
      <label>{t('Invitation name')}<input maxLength={80} value={name} onChange={event => setName(event.target.value)} /></label>
      <div className={styles.fields}><Role t={t} value={role} set={setRole} /><Lifetime t={t} value={hours} set={setHours} /></div>
      <button disabled={!name.trim()} onClick={() => void run(() => notes.updateInvitation(grant.id, grant.version, { name, role, hours }))}>{t('Update invitation')}</button>
      <button onClick={() => void run(async () => { const preview = await notes.previewInvitationPath(grant.path); setReview(preview); setSelected(preview.resources.filter(row => grant.resources?.some(allowed => allowed.id === row.id)).map(row => row.id)) })}>{t('Review shared attachments')}</button>
      {review && <><Resources t={t} preview={review} selected={selected} set={setSelected} />
        <p>{t('Previously shared files that are not selected will lose access. Downloaded copies remain with their recipients.')}</p>
        <button onClick={() => void run(() => notes.replaceInvitationResources(grant.id, grant.version, review.fileVersion, review.resources.filter(row => selected.includes(row.id))))}>{t('Apply attachment access')}</button></>}
    </fieldset>}
    <div className={styles.actions}>{grant.revoked ? <button disabled={busy} onClick={() => void run(() => notes.removeInvitation(grant.id, grant.version))}>{t('Remove revoked invitation')}</button>
      : <button disabled={busy} onClick={() => void run(() => notes.revokeInvitation(grant.id, grant.version))}>{t('Revoke invitation')}</button>}</div>
  </details>
}

export function DocumentSharingDialog({ notes, target, t, close }: { notes: DocumentSession; target?: DocumentSharingTarget; t: Translate; close(): void }) {
  const dialog = useRef<HTMLDialogElement>(null), alive = useRef(false)
  const [configuration, setConfiguration] = useState<DocumentSharingConfiguration>(), [status, setStatus] = useState<DocumentSharingStatus>()
  const [grants, setGrants] = useState<DocumentAccessGrant[]>([]), [created, setCreated] = useState<DocumentAccessInvitation>()
  const [name, setName] = useState(''), [role, setRole] = useState<DocumentAccessRole>('read'), [hours, setHours] = useState(24)
  const [host, setHost] = useState<'127.0.0.1' | '0.0.0.0'>('127.0.0.1'), [port, setPort] = useState(0)
  const [secure, setSecure] = useState(false), [hostname, setHostname] = useState(''), [certificateFile, setCertificateFile] = useState(''), [privateKeyFile, setPrivateKeyFile] = useState('')
  const [review, setReview] = useState<{ preview: DocumentAccessPreview; check(): void }>(), [selected, setSelected] = useState<string[]>([])
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [copied, setCopied] = useState('')
  const detail = (value: unknown) => t(String(value instanceof Error ? value.message : value) as MessageKey, {} as never)
  const reload = async () => {
    const [config, current, entries] = await Promise.all([notes.sharingConfiguration(), notes.sharingStatus(), notes.invitations()])
    if (alive.current) {
      setConfiguration(config); setHost(config.value.host); setPort(config.value.port); setStatus(current); setGrants(entries)
      setSecure(!!config.value.https || config.value.host === '0.0.0.0'); setHostname(config.value.https?.hostname ?? '')
      setCertificateFile(config.value.https?.certificateFile ?? ''); setPrivateKeyFile(config.value.https?.privateKeyFile ?? '')
    }
  }
  const prepare = async () => {
    if (!target) return
    const saved = await target.prepare(), preview = await notes.previewInvitation(saved.path, saved.fileVersion); saved.check()
    if (alive.current) { setReview({ preview, check: saved.check }); setSelected(preview.resources.map(row => row.id)) }
  }
  useEffect(() => {
    alive.current = true; const previous = document.activeElement; dialog.current?.showModal()
    setBusy(true)
    void (async () => { try { await reload(); await prepare() } catch (error) { if (alive.current) setError(detail(error)) } finally { if (alive.current) setBusy(false) } })()
    return () => { alive.current = false; if (previous instanceof HTMLElement && previous.isConnected) previous.focus() }
  }, [notes, target])
  const run = async (work: () => Promise<unknown>) => {
    if (busy) return
    setBusy(true); setError(''); setCopied('')
    try { await work() } catch (error) { if (alive.current) setError(detail(error)) }
    finally {
      try { await reload() } catch (error) { if (alive.current) setError(detail(error)) }
      if (alive.current) setBusy(false)
    }
  }
  const configure = async (enabled: boolean) => {
    if (!configuration) throw new Error('Editor settings are unavailable.')
    await notes.configureSharing(enabled ? connectionSettings : { ...configuration.value, enabled: false }, configuration.revision)
    const current = await notes.sharingStatus()
    if (enabled && !current.running) throw new Error(current.error || 'Document sharing could not start. Check the port and try again.')
  }
  const connectionSettings = { enabled: true, host, port, https: secure ? { hostname: hostname.trim(), certificateFile: certificateFile.trim(), privateKeyFile: privateKeyFile.trim() } : null }
  let validSettings = host === '127.0.0.1' || secure
  try { validateDocumentSharingSettings(connectionSettings) } catch { validSettings = false }
  const usable = created && grants.some(row => row.id === created.grant.id && !row.revoked && row.expiresAt > Date.now())
  return <dialog ref={dialog} className={`${css.locationDialog} ${css.transferDialog} ${styles.dialog}`} aria-label={t('Share document')} onCancel={event => { if (busy) event.preventDefault(); else close() }}>
    <header><strong>{t('Share document')}</strong><button disabled={busy} aria-label={t('Close document panel')} onClick={close}>×</button></header>
    <div className={styles.body}>
      <p>{t('Invite people to this document only. Anyone with an invitation link has its access; invitation names do not verify personal identity. Keep Rove and this module running.')}</p>
      <details className={styles.connection}><summary>{t(status?.running ? 'Document sharing is running' : 'Document sharing is stopped')} · {t(host === '127.0.0.1' ? 'This computer' : 'Local network')}</summary>
        <fieldset disabled={busy || !configuration?.writable}>
          <label>{t('Reach')}<select aria-label={t('Reach')} value={host} onChange={event => { setHost(event.target.value as typeof host); if (event.target.value === '0.0.0.0') setSecure(true) }}><option value="127.0.0.1">{t('This computer')}</option><option value="0.0.0.0">{t('Local network')}</option></select></label>
          <p>{t(host === '127.0.0.1' ? 'Only browsers on this computer can open these links.' : 'People need the invitation link and network access to this computer. Local-network editing requires HTTPS.')}</p>
          <label>{t('Connection security')}<select aria-label={t('Connection security')} value={secure ? 'https' : 'http'} onChange={event => setSecure(event.target.value === 'https')}>
            <option value="http" disabled={host === '0.0.0.0'}>{t('HTTP on this computer')}</option><option value="https">{t('HTTPS with a certificate')}</option>
          </select></label>
          {secure && <>
            <label>{t('Certificate hostname')}<input autoCapitalize="none" spellCheck={false} value={hostname} onChange={event => setHostname(event.target.value)} /></label>
            <p>{t('Use a hostname or IPv4 address covered by the certificate, without a scheme, port or path. Recipient devices must resolve it and trust the certificate issuer.')}</p>
            <label>{t('Certificate file')}<input spellCheck={false} value={certificateFile} onChange={event => setCertificateFile(event.target.value)} /></label>
            <label>{t('Private key file')}<input spellCheck={false} value={privateKeyFile} onChange={event => setPrivateKeyFile(event.target.value)} /></label>
            <p>{t('Use absolute paths on the device running Rove: a PEM certificate chain and an unencrypted PEM private key. Only paths are saved. After renewing certificates, stop and start sharing to load them.')}</p>
          </>}
          <label>{t('Document-sharing port')}<input type="number" min={0} max={65535} step={1} value={Number.isNaN(port) ? '' : port} onChange={event => setPort(event.target.valueAsNumber)} /></label>
          <p>{t('Use 0 to choose a free port once. The chosen port is saved for the next launch.')}</p>
          <div className={styles.actions}><button disabled={!validSettings} onClick={() => void run(() => configure(true))}>{t(status?.running ? 'Apply server settings' : 'Start document sharing')}</button>
            {status?.running && <button onClick={() => void run(() => configure(false))}>{t('Stop document sharing')}</button>}</div>
        </fieldset>
      </details>
      {status?.error && <p role="alert">{detail(status.error)}</p>}
      {target && <section aria-label={t('Create invitation')}><p className={styles.path}>{target.path}</p>
        <fieldset disabled={busy || !configuration}>
          <label>{t('Invitation name')}<input maxLength={80} value={name} onChange={event => setName(event.target.value)} placeholder={t('A name to recognize this invitation')} /></label>
          <div className={styles.fields}><Role t={t} value={role} set={setRole} /><Lifetime t={t} value={hours} set={setHours} /></div>
          {review && <details open={review.preview.resources.length > 0}><summary>{t('Shared attachments')}</summary><Resources t={t} preview={review.preview} selected={selected} set={setSelected} /></details>}
          {!status?.running && <p>{t('Creating an invitation starts document sharing with the connection settings above.')}</p>}
          <div className={styles.actions}><button disabled={!name.trim() || !review || !validSettings || !status?.running && !configuration?.writable} onClick={() => void run(async () => {
            review!.check(); await target.connect(); review!.check()
            if (!status?.running) await configure(true)
            review!.check()
            const invitation = await notes.createInvitation({ path: review!.preview.path, fileVersion: review!.preview.fileVersion, name, role, hours, resources: review!.preview.resources.filter(row => selected.includes(row.id)) })
            if (alive.current) { setCreated(invitation); setName('') }
          })}>{t('Create invitation')}</button><button onClick={() => void run(prepare)}>{t('Refresh sharing review')}</button></div>
        </fieldset>
      </section>}
      {usable && status?.running && <section className={styles.created} aria-label={t('New invitation')}>
        <p role="status">{t('Invitation created. Copy its link now; it is not saved for later retrieval.')}</p>
        {status.origins.map(origin => { const address = origin + '/share/', url = address + '#' + created.token; return <div key={origin} className={styles.link}>
          <a href={url} target="_blank" rel="noopener noreferrer">{address}</a><button disabled={busy} onClick={() => void run(async () => { await navigator.clipboard.writeText(url); if (alive.current) setCopied(url) })}>{t(copied === url ? 'Copied' : 'Copy invitation link')}</button>
        </div> })}
      </section>}
      <section aria-label={t('Existing invitations')}><h3>{t('Existing invitations')}</h3>{grants.map(grant => <InvitationRow key={grant.id} grant={grant} notes={notes} t={t} busy={busy} run={run} />)}
        {!grants.length && <p>{t('No document invitations yet.')}</p>}</section>
      {error && error !== (status?.error && detail(status.error)) && <p role="alert">{error}</p>}
      <button disabled={busy} onClick={() => void run(reload)}>{t('Refresh invitations')}</button>
    </div>
    <footer><button disabled={busy} onClick={close}>{t('Close')}</button></footer>
  </dialog>
}
