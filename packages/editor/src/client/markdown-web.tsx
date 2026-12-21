import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import { DocumentTranslation } from './document-context.js'
import { WebPlayer } from './document-web.js'
import { webAddress, webEmbed } from '../shared/document-web.js'
import type { EditorController, MarkdownWebCapture } from './controller.js'
import type { DocumentSession } from './documents.js'
import type { MarkdownWebMount, MarkdownWebRenderer } from './markdown-web-presentation.js'
import type { MarkdownWebDetails, MarkdownWebTarget } from '../shared/markdown-web.js'
import css from './document-web.module.css'
import shared from './document.module.css'

export function MarkdownWebViews({ editor, t }: { editor: EditorController; t: Translate }) {
  const { render, portals } = useMarkdownWebViews(t)
  useEffect(() => editor.renderWebCards(render), [editor, render])
  return portals
}

/** Each source surface owns its mounts. Private drafts must not replace the
 * primary controller's renderer or route their edits through its file owner. */
export function useMarkdownWebViews(t: Translate) {
  const [mounts, setMounts] = useState<(MarkdownWebMount & { id: string })[]>([])
  const live = useRef(false)
  useLayoutEffect(() => { live.current = true; setMounts([]); return () => { live.current = false } }, [])
  const render = useCallback<MarkdownWebRenderer>(mount => {
    const item = { ...mount, id: crypto.randomUUID() }
    if (live.current) setMounts(values => [...values, item])
    return () => { if (live.current) setMounts(values => values.filter(value => value !== item)) }
  }, [])
  const portals = mounts.map(mount => {
    const details = mount.card.details, embed = webEmbed(details.href)
    return createPortal(<DocumentTranslation.Provider value={t}><figure className={css.card} data-markdown-web-card={details.display}>
      <div className={css.header}><a className={css.title} href={details.href} target="_blank" rel="noopener noreferrer">{details.title || new URL(details.href).hostname}</a>
        {!mount.reading && <div className={css.headerActions}><button aria-label={t('Edit link card')} title={t('Edit link card')} onClick={mount.edit}>···</button></div>}
      </div>
      {details.description && <p className={css.description}>{details.description}</p>}
      <span className={css.address}>{details.siteName || new URL(details.href).hostname} · {details.href}</span>
      {details.display === 'embed' && embed && <WebPlayer embed={embed} title={details.title} />}
      {!mount.reading && <div className={css.actions}><button onClick={mount.source}>{t('Edit embed source')}</button></div>}
    </figure></DocumentTranslation.Provider>, mount.element, mount.id)
  })
  return { render, portals }
}
export function MarkdownWebDialog({ editor, notes, capture, t, close }: { editor: EditorController; notes: DocumentSession; capture: MarkdownWebCapture; t: Translate; close(): void }) {
  return <MarkdownWebForm notes={notes} target={capture.target} t={t} close={close} apply={value => editor.applyMarkdownWeb(capture, value)} />
}
export function MarkdownWebForm({ notes, target, t, close, apply: commit }: { notes: DocumentSession; target: MarkdownWebTarget; t: Translate; close(): void; apply(value: MarkdownWebDetails): void | Promise<void> }) {
  const dialog = useRef<HTMLDialogElement>(null), address = useRef<HTMLInputElement>(null), mounted = useRef(false)
  const [value, setValue] = useState(target.details), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const pending = useRef<ReturnType<DocumentSession['fetchWebPage']> | undefined>(undefined)
  useEffect(() => { mounted.current = true; dialog.current?.showModal(); address.current?.focus(); return () => { mounted.current = false; pending.current?.cancel() } }, [])
  const fetch = async () => {
    try {
      setError(''); const href = webAddress(value.href); setBusy(true)
      const request = pending.current = notes.fetchWebPage(href), result = await request.result
      // Page redirects may supply metadata, but cannot silently replace the user's URL.
      if (mounted.current && pending.current === request) setValue(previous => ({ ...previous, title: result.title, description: result.description, siteName: result.siteName }))
    } catch { if (mounted.current) setError('Page details could not be loaded. You can enter them yourself.') }
    finally { if (mounted.current) { pending.current = undefined; setBusy(false) } }
  }
  const apply = async () => {
    if (busy) return
    setBusy(true); setError('')
    try { await commit(value); if (mounted.current) close() }
    catch (error) { if (mounted.current) setError(error instanceof Error ? error.message : String(error)) }
    finally { if (mounted.current) setBusy(false) }
  }
  return <dialog ref={dialog} className={`${shared.locationDialog} ${css.dialog}`} aria-label={t('Link card')} onCancel={event => { event.preventDefault(); close() }}>
    <header><strong>{t('Link card')}</strong><button type="button" aria-label={t('Close link card')} onClick={close}>×</button></header>
    <form onSubmit={event => { event.preventDefault(); void apply() }}>
      <label>{t('Web address')}<input ref={address} value={value.href} maxLength={4096} disabled={busy} onChange={event => setValue({ ...value, href: event.target.value })} /></label>
      <label>{t('Link title')}<input value={value.title} maxLength={500} disabled={busy} onChange={event => setValue({ ...value, title: event.target.value })} /></label>
      <label>{t('Link description')}<textarea aria-label={t('Link description')} value={value.description} maxLength={2000} rows={3} disabled={busy} onChange={event => setValue({ ...value, description: event.target.value })} /></label>
      <label>{t('Link site name')}<input value={value.siteName} maxLength={200} disabled={busy} onChange={event => setValue({ ...value, siteName: event.target.value })} /></label>
      <label>{t('Link presentation')}<select aria-label={t('Link presentation')} value={value.display} disabled={busy} onChange={event => setValue({ ...value, display: event.target.value as typeof value.display })}><option value="bookmark">{t('Bookmark card')}</option><option value="embed">{t('Embedded media')}</option></select></label>
      {error && <p role="alert" className={shared.error}>{t(error as MessageKey, {} as never)}</p>}
      <footer><button type="button" disabled={busy || !value.href.trim()} onClick={() => void fetch()}>{t(busy ? 'Loading page details…' : 'Fetch page details')}</button><button type="submit" disabled={busy}>{t('Apply link card')}</button></footer>
    </form>
  </dialog>
}
