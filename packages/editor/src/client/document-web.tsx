import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { BlockNoteEditor } from '@blocknote/core'
import { createReactBlockSpec, useEditorState } from '@blocknote/react'
import { webConfig } from '../shared/document-schema.js'
import { closeHistory } from 'prosemirror-history'
import { DocumentAppearance, DocumentSurface, DocumentTranslation } from './document-context.js'
import { webAddress, webBlockType, webEmbed, type WebEmbed } from '../shared/document-web.js'
import { documentText, type DocumentBlock } from '../shared/document.js'
import type { DocumentSession } from './documents.js'
import css from './document-web.module.css'
import shared from './document.module.css'

type Editor = BlockNoteEditor<any, any, any>
export function changeWebBlock(editor: Editor, id: string, props: Record<string, string>) {
  editor.transact(tr => { closeHistory(tr); editor.updateBlock(id, { type: webBlockType, props, content: undefined }) })
  editor.transact(tr => closeHistory(tr))
}
export async function refreshWebBlock(editor: Editor, notes: DocumentSession, id: string, allowed: () => boolean, signal: AbortSignal) {
  if (signal.aborted) return
  const block = editor.getBlock(id)
  if (block?.type !== webBlockType || !allowed()) throw new Error('The link card changed. Open it again before applying changes.')
  const expected = JSON.stringify(block.props), request = notes.fetchWebPage(webAddress(block.props.href))
  const cancel = () => request.cancel()
  signal.addEventListener('abort', cancel, { once: true })
  try {
    const result = await request.result
    if (signal.aborted) return
    if (!allowed() || JSON.stringify(editor.getBlock(id)?.props) !== expected) throw new Error('The link card changed. Open it again before applying changes.')
    changeWebBlock(editor, id, { title: result.title, description: result.description, siteName: result.siteName })
  } finally { signal.removeEventListener('abort', cancel) }
}

export function WebPlayer({ embed, title }: { embed: WebEmbed; title: string }) {
  const t = useContext(DocumentTranslation), frame = useRef<HTMLIFrameElement>(null)
  const area = useRef<HTMLDivElement>(null)
  const [attempt, setAttempt] = useState(0), [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const player = useRef(crypto.randomUUID()).current
  useEffect(() => {
    const stopHidden = () => { if (document.hidden || !area.current?.getClientRects().length || !area.current.getBoundingClientRect().width) setAttempt(0) }
    const observer = new ResizeObserver(stopHidden)
    if (area.current) observer.observe(area.current)
    document.addEventListener('visibilitychange', stopHidden)
    return () => { observer.disconnect(); document.removeEventListener('visibilitychange', stopHidden) }
  }, [])
  useEffect(() => {
    if (!attempt) return
    setState('loading')
    const ready = () => { clearTimeout(timeout); clearInterval(poll); setState('ready') }
    const fail = () => { clearTimeout(timeout); clearInterval(poll); setState('failed') }
    const receive = (event: MessageEvent) => {
      if (event.origin !== embed.origin || event.source !== frame.current?.contentWindow) return
      let message: { event?: string; method?: string }
      try { message = typeof event.data === 'string' ? JSON.parse(event.data) : event.data } catch { return }
      if (!message || typeof message !== 'object') return
      if (message.event === 'onError' || message.event === 'error') fail()
      else if (embed.provider === 'youtube' && message.event === 'onReady' || embed.provider === 'vimeo' && (message.event === 'ready' || message.method === 'ping')) ready()
    }
    const poll = setInterval(() => {
      const target = frame.current?.contentWindow
      if (embed.provider === 'vimeo') target?.postMessage({ method: 'ping' }, embed.origin)
      else {
        target?.postMessage(JSON.stringify({ event: 'listening', id: player, channel: 'widget' }), embed.origin)
        for (const event of ['onReady', 'onError']) target?.postMessage(JSON.stringify({ event: 'command', func: 'addEventListener', args: [event], id: player, channel: 'widget' }), embed.origin)
      }
    }, 400)
    const timeout = setTimeout(fail, 15000)
    window.addEventListener('message', receive)
    return () => { clearInterval(poll); clearTimeout(timeout); window.removeEventListener('message', receive) }
  }, [attempt, embed.src, embed.origin, embed.provider, player])
  return <div ref={area}>
    {!!attempt && state !== 'failed' && <div className={css.frame}>
      <iframe key={attempt} ref={frame} title={title || t('Embedded media')} src={embed.src + (embed.provider === 'youtube' ? '&widgetid=' : '&player_id=') + player}
        sandbox="allow-scripts allow-same-origin allow-presentation" allow="fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" onError={() => setState('failed')} />
      {state === 'loading' && <div className={css.loading} role="status">{t('Loading embedded content…')}</div>}
    </div>}
    {!!attempt && state === 'failed' && <p className={css.error} role="alert">{t('This embed could not be loaded. Retry or open the original link.')}</p>}
    <div className={css.actions}>
      {(!attempt || state === 'failed') && <button onClick={() => { setState('loading'); setAttempt(value => value + 1) }}>{t(attempt ? 'Retry embedded content' : 'Load embedded content')}</button>}
      {!!attempt && <button onClick={() => setAttempt(0)}>{t('Unload embedded content')}</button>}
    </div>
  </div>
}

function WebCard({ block, editor, notes }: { block: DocumentBlock; editor: Editor; notes?: DocumentSession }) {
  const t = useContext(DocumentTranslation), surface = useContext(DocumentSurface), appearance = useContext(DocumentAppearance)
  const [editing, setEditing] = useState(false), [loading, setLoading] = useState(false), [error, setError] = useState('')
  const pending = useRef<AbortController | undefined>(undefined)
  const editable = !!notes && !!surface && surface.mode === 'edit' && appearance.editable && editor.isEditable
  const allowed = () => editable && !!notes?.canEditModuleBlock(surface!.documentId, surface!.epoch, surface!.slot)
  useEffect(() => () => pending.current?.abort(), [])
  let href = ''
  try { href = webAddress(block.props?.href) } catch { /* Retain invalid source as readable local data. */ }
  const refresh = async () => {
    if (!allowed() || !notes || loading) return
    const controller = new AbortController(); pending.current?.abort(); pending.current = controller; setLoading(true); setError('')
    try { await refreshWebBlock(editor, notes, block.id, allowed, controller.signal) }
    catch { if (!controller.signal.aborted) setError(t('Page details could not be loaded. The saved link is unchanged.')) }
    finally { if (!controller.signal.aborted) setLoading(false) }
  }
  const title = String(block.props?.title || (href ? new URL(href).hostname : t('Web bookmark'))), embed = webEmbed(href)
  return <figure className={css.card} contentEditable={false} data-web-link={block.props?.display || 'bookmark'}>
    <div className={css.header}>
      {href ? <a className={css.title} href={href} target="_blank" rel="noopener noreferrer">{title}</a> : <strong>{title}</strong>}
      {editable && <div className={css.headerActions}>
        {!!href && <button disabled={loading} aria-label={t(loading ? 'Loading page details…' : 'Refresh page details')} title={t('Refresh page details')} onClick={() => void refresh()}><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true"><path d="M13 6a5 5 0 1 0-1 6M13 2v4H9" /></svg></button>}
        <button aria-label={t('Edit link card')} title={t('Edit link card')} onClick={() => setEditing(true)}>···</button>
      </div>}
    </div>
    {!!block.props?.description && <p className={css.description}>{String(block.props.description)}</p>}
    {href && <span className={css.address}>{String(block.props?.siteName || new URL(href).hostname)} · {href}</span>}
    {block.props?.display === 'embed' && embed && surface?.mode !== 'review' && <WebPlayer key={href} embed={embed} title={title} />}
    {block.props?.display === 'embed' && !embed && <p className={css.error}>{t('Embedded media supports YouTube and Vimeo links. You can keep any web page as a bookmark.')}</p>}
    {editable && !href && <div className={css.actions}><button onClick={() => setEditing(true)}>{t('Add web link')}</button></div>}
    {error && <p role="alert" className={css.error}>{error}</p>}
    {editing && notes && <WebLinkDialog block={structuredClone(block)} editor={editor} notes={notes} allowed={allowed} close={() => { setEditing(false); requestAnimationFrame(() => { if (editor.domElement?.isConnected) editor.focus() }) }} />}
  </figure>
}

function WebLinkDialog({ block, editor, notes, allowed, close }: { block: DocumentBlock; editor: Editor; notes: DocumentSession; allowed(): boolean; close(): void }) {
  const t = useContext(DocumentTranslation), dialog = useRef<HTMLDialogElement>(null)
  const expected = useRef(JSON.stringify(block.props)).current
  const [href, setHref] = useState(String(block.props?.href || '')), [title, setTitle] = useState(String(block.props?.title || ''))
  const [description, setDescription] = useState(String(block.props?.description || '')), [siteName, setSiteName] = useState(String(block.props?.siteName || ''))
  const [display, setDisplay] = useState(String(block.props?.display || 'bookmark')), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const pending = useRef<ReturnType<DocumentSession['fetchWebPage']> | undefined>(undefined), mounted = useRef(false)
  useEffect(() => { mounted.current = true; dialog.current?.showModal(); return () => { mounted.current = false; pending.current?.cancel() } }, [])
  const fetch = async () => {
    try {
      setError(''); const url = webAddress(href); setBusy(true); const request = pending.current = notes.fetchWebPage(url), result = await request.result
      if (mounted.current && pending.current === request) { setTitle(result.title); setDescription(result.description); setSiteName(result.siteName) }
    } catch { if (mounted.current) setError(t('Page details could not be loaded. You can enter them yourself.')) }
    finally { if (mounted.current) setBusy(false) }
  }
  const save = () => {
    try {
      if (!allowed() || JSON.stringify(editor.getBlock(block.id)?.props) !== expected) throw new Error('The link card changed. Open it again before applying changes.')
      const url = webAddress(href)
      if (display === 'embed' && !webEmbed(url)) throw new Error('Embedded media supports YouTube and Vimeo links. You can keep any web page as a bookmark.')
      changeWebBlock(editor, block.id, { href: url, title, description, siteName, display }); close()
    } catch (error) { setError(t((error instanceof Error ? error.message : String(error)) as Parameters<typeof t>[0], {} as never)) }
  }
  return <dialog ref={dialog} className={`${shared.locationDialog} ${css.dialog}`} aria-label={t('Link card')} onCancel={close}>
    <header><strong>{t('Link card')}</strong><button type="button" aria-label={t('Close link card')} onClick={close}>×</button></header>
    <form onSubmit={event => { event.preventDefault(); save() }}>
      <label>{t('Web address')}<input autoFocus value={href} maxLength={4096} disabled={busy} onChange={event => setHref(event.target.value)} /></label>
      <label>{t('Link title')}<input value={title} maxLength={500} disabled={busy} onChange={event => setTitle(event.target.value)} /></label>
      <label>{t('Link description')}<textarea value={description} maxLength={2000} rows={3} disabled={busy} onChange={event => setDescription(event.target.value)} /></label>
      <label>{t('Link presentation')}<select aria-label={t('Link presentation')} value={display} onChange={event => setDisplay(event.target.value)}><option value="bookmark">{t('Bookmark card')}</option><option value="embed">{t('Embedded media')}</option></select></label>
      {error && <p role="alert" className={shared.error}>{error}</p>}
      <footer><button type="button" disabled={busy || !href.trim()} onClick={() => void fetch()}>{t(busy ? 'Loading page details…' : 'Fetch page details')}</button><button type="submit" disabled={busy}>{t('Apply link card')}</button></footer>
    </form>
  </dialog>
}

export function documentWebSpec(notes?: DocumentSession) {
  return createReactBlockSpec(webConfig, {
    render: ({ block, editor }) => <WebCard block={block} editor={editor} notes={notes} />,
    toExternalHTML: ({ block }) => {
      let href = ''; try { href = webAddress(block.props.href) } catch { /* Keep readable unsupported source. */ }
      return <figure data-rove-web="" data-href={href} data-title={block.props.title} data-description={block.props.description} data-site-name={block.props.siteName} data-presentation={block.props.display}>
        <p>{href ? <a href={href}>{block.props.title || href}</a> : block.props.title}</p>{block.props.description && <p>{block.props.description}</p>}
      </figure>
    },
    parse: element => element.hasAttribute('data-rove-web') ? { href: element.getAttribute('data-href') || '', title: element.getAttribute('data-title') || '', description: element.getAttribute('data-description') || '', siteName: element.getAttribute('data-site-name') || '', display: element.getAttribute('data-presentation') === 'embed' ? 'embed' as const : 'bookmark' as const } : undefined,
  })()
}

/** Keep the maintained editor's paste and offer conversion only for a lone URL. */
export function DocumentWebPaste({ editor, notes }: { editor: Editor; notes: DocumentSession }) {
  const t = useContext(DocumentTranslation), surface = useContext(DocumentSurface)
  const [paste, setPaste] = useState<{ id: string; href: string; expected: string }>(), [loading, setLoading] = useState(false), [error, setError] = useState('')
  const pending = useRef(new Set<AbortController>()), live = useRef(true)
  const popup = useRef<HTMLDivElement>(null), [position, setPosition] = useState<{ left: number; top: number }>()
  const dom = useEditorState({ editor, selector: () => editor.domElement, equalityFn: Object.is })
  const allowed = () => !!surface && surface.mode === 'edit' && editor.isEditable && notes.canEditModuleBlock(surface.documentId, surface.epoch, surface.slot)
  useEffect(() => { live.current = true; return () => { live.current = false; for (const request of pending.current) request.abort(); pending.current.clear() } }, [])
  useLayoutEffect(() => {
    if (!paste || !dom) { setPosition(undefined); return }
    const anchor = dom.querySelector<HTMLElement>('[data-id="' + CSS.escape(paste.id) + '"]')
    if (!anchor) { setPaste(undefined); return }
    const place = () => {
      const box = anchor.getBoundingClientRect(), menu = popup.current?.getBoundingClientRect()
      if (!menu) return
      if (!box.width || box.bottom < 0 || box.top > innerHeight) { setPaste(undefined); return }
      const left = Math.max(16, Math.min(box.left, innerWidth - menu.width - 16))
      const below = box.bottom + 6, above = box.top - menu.height - 6
      setPosition({ left, top: Math.max(16, Math.min(below + menu.height < innerHeight - 16 ? below : above, innerHeight - menu.height - 16)) })
    }
    const dismiss = (event: PointerEvent) => { if (event.target instanceof Node && !popup.current?.contains(event.target) && !anchor.contains(event.target)) setPaste(undefined) }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Tab' && !event.shiftKey && event.target === dom && !event.isComposing) {
        popup.current?.querySelector<HTMLButtonElement>('button')?.focus(); event.preventDefault(); event.stopPropagation(); return
      }
      if (event.key !== 'Escape' || event.isComposing) return
      const focused = popup.current?.contains(document.activeElement)
      setPaste(undefined)
      if (!document.querySelector('dialog[open]')) { if (focused) editor.focus(); event.preventDefault(); event.stopPropagation() }
    }
    const changed = editor.onChange(() => { if (JSON.stringify(editor.getBlock(paste.id)) !== paste.expected) setPaste(undefined) })
    const observer = new ResizeObserver(place); observer.observe(anchor); if (popup.current) observer.observe(popup.current)
    place(); document.addEventListener('scroll', place, true); window.addEventListener('resize', place)
    document.addEventListener('pointerdown', dismiss, true); document.addEventListener('keydown', escape, true)
    return () => { changed(); observer.disconnect(); document.removeEventListener('scroll', place, true); window.removeEventListener('resize', place); document.removeEventListener('pointerdown', dismiss, true); document.removeEventListener('keydown', escape, true) }
  }, [paste, dom, editor])
  useEffect(() => {
    if (!dom) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const observe = (event: ClipboardEvent) => {
      if (!allowed() || !editor.prosemirrorState.selection.empty || editor.prosemirrorState.selection.$from.parent.textContent) return
      const text = event.clipboardData?.getData('text/plain')?.trim()
      let href: string; try { href = webAddress(text) } catch { return }
      const block = editor.getTextCursorPosition().block
      if (block.type !== 'paragraph') return
      clearTimeout(timer)
      timer = setTimeout(() => {
        if (!allowed()) return
        const current = editor.getBlock(block.id)
        try {
          if (current?.type === 'paragraph' && webAddress(documentText([current as DocumentBlock]).trim()) === href) {
            setError(''); setPaste({ id: block.id, href, expected: JSON.stringify(current) })
          }
        } catch { /* A mixed-content paste stays with the maintained clipboard handler. */ }
      }, 0)
    }
    dom.addEventListener('paste', observe, true)
    return () => { clearTimeout(timer); dom.removeEventListener('paste', observe, true) }
  }, [dom, editor, notes, surface?.documentId, surface?.epoch, surface?.slot])
  const convert = async (display: 'bookmark' | 'embed') => {
    if (!paste) return
    const controller = new AbortController()
    try {
      if (!allowed() || JSON.stringify(editor.getBlock(paste.id)) !== paste.expected) throw new Error('The link card changed. Open it again before applying changes.')
      changeWebBlock(editor, paste.id, { href: paste.href, title: '', description: '', siteName: '', display }); setPaste(undefined)
      if (display === 'bookmark') { pending.current.add(controller); setLoading(true); await refreshWebBlock(editor, notes, paste.id, allowed, controller.signal) }
    } catch { if (live.current && !controller.signal.aborted) setError(t('Page details could not be loaded. The saved link is unchanged.')) }
    finally { pending.current.delete(controller); if (live.current) setLoading(pending.current.size > 0) }
  }
  return <>
    {paste && dom?.parentElement && createPortal(<div ref={popup} className={`${css.paste} ${css.pasteChoice}`} style={{ ...position, visibility: position ? 'visible' : 'hidden' }} role="group" aria-label={t('Pasted web link')}>
      <span>{t('Pasted web link')}</span><button onClick={() => { setPaste(undefined); editor.focus() }}>{t('Keep as link')}</button>
      <button onClick={() => void convert('bookmark')}>{t('Create bookmark')}</button>
      {webEmbed(paste.href) && <button onClick={() => void convert('embed')}>{t('Embed media')}</button>}
    </div>, dom.parentElement)}
    {loading && <div className={css.paste} role="status">{t('Loading page details…')}<button onClick={() => { for (const request of pending.current) request.abort(); pending.current.clear(); setLoading(false) }}>{t('Cancel')}</button></div>}
    {error && <div className={css.paste} role="alert">{error}<button onClick={() => setError('')}>{t('Dismiss')}</button></div>}
  </>
}
