import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import type { EditorController } from './controller.js'
import type { NoteSummary } from '../shared/document.js'
import { markdownLinkHref } from '../shared/markdown-links.js'
import { currentLinkPassage, type LinkPassage, type LinkPassageSource } from './link-passages.js'
import css from './editor.module.css'

/** One chooser for primary files and private drafts. Reads never navigate or save. */
export function MarkdownLinkPicker({ editor, from, t, open, setOpen, choose, focusAddress, disabled = false }: {
  editor: EditorController; from: string; t: Translate; open: boolean; setOpen(value: boolean): void;
  choose(value: { href: string; label: string }): void; focusAddress(): void; disabled?: boolean;
}) {
  const id = useId(), generation = useRef(0)
  const [scope, setScope] = useState<'document' | 'passage'>('document'), [query, setQuery] = useState('')
  const [results, setResults] = useState<NoteSummary[]>([]), [selected, setSelected] = useState(0)
  const [source, setSource] = useState<LinkPassageSource>(), [passageQuery, setPassageQuery] = useState('')
  const [busy, setBusy] = useState(false), [loading, setLoading] = useState(false), [error, setError] = useState('')
  useEffect(() => () => { generation.current++ }, [open])
  useEffect(() => {
    if (!open || source) return
    let live = true; setLoading(true); setResults([]); setSelected(0)
    const timer = setTimeout(() => {
      void editor.searchMarkdownLinks(query).then(value => { if (live) setResults(value) })
        .catch(() => { if (live) setError('Document links could not be searched. Try again.') })
        .finally(() => { if (live) setLoading(false) })
    }, 150)
    return () => { live = false; clearTimeout(timer) }
  }, [editor, open, query, source])
  const matches = useMemo(() => {
    const text = passageQuery.trim().toLocaleLowerCase()
    return source?.passages.filter(row => !text || row.label.toLocaleLowerCase().includes(text) || row.id.toLocaleLowerCase().includes(text)) ?? []
  }, [source, passageQuery])
  const passages = matches.slice(0, 50), count = source ? passages.length : results.length
  useEffect(() => { if (open) document.getElementById(id + '-' + selected)?.scrollIntoView({ block: 'nearest' }) }, [id, open, selected, source])
  const close = () => { generation.current++; setBusy(false); setOpen(false); requestAnimationFrame(focusAddress) }
  const back = () => { generation.current++; setBusy(false); setError(''); setSource(undefined); setSelected(0); setPassageQuery('') }
  const finish = (note: NoteSummary, passage?: LinkPassage) => {
    choose({ href: markdownLinkHref(from, note, passage?.id), label: passage?.label || note.title || t('Untitled') }); close()
  }
  const pickDocument = async (note: NoteSummary) => {
    if (busy) return
    const token = ++generation.current; setError('')
    if (scope === 'document') { try { finish(note) } catch (error) { setError(error instanceof Error ? error.message : String(error)) }; return }
    setBusy(true)
    try {
      const value = await editor.markdownLinkPassages(note)
      if (token === generation.current) { setSource(value); setPassageQuery(''); setSelected(0) }
    } catch (error) { if (token === generation.current) setError(error instanceof Error ? error.message : String(error)) }
    finally { if (token === generation.current) setBusy(false) }
  }
  const pickPassage = async (passage: LinkPassage) => {
    if (busy || !source) return
    const captured = source, token = ++generation.current; setBusy(true); setError('')
    try {
      const latest = await editor.markdownLinkPassages(captured.note)
      if (token !== generation.current) return
      setSource(latest)
      finish(latest.note, currentLinkPassage(captured, latest, passage.id))
    } catch (error) { if (token === generation.current) setError(error instanceof Error ? error.message : String(error)) }
    finally { if (token === generation.current) setBusy(false) }
  }
  return <>
    <button type="button" className={css.linkChoose} aria-expanded={open} disabled={disabled}
      onClick={() => { back(); if (open) close(); else setOpen(true) }}>{t('Choose a document')}</button>
    {open && <div className={css.linkPicker} aria-busy={busy || !source && loading}
      onKeyDown={event => { if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
        event.preventDefault(); event.stopPropagation(); if (source) back(); else close()
      } }}>
      {source ? <button type="button" className={css.linkSource} onClick={back}><strong>{source.note.title || t('Untitled')}</strong><small>{source.note.path} · {t('Change source')}</small></button>
        : <label className={css.linkScope}>{t('Link to')}<select aria-label={t('Link to')} value={scope} disabled={busy}
          onChange={event => { generation.current++; setScope(event.target.value as typeof scope); setError('') }}>
          <option value="document">{t('Whole document')}</option><option value="passage">{t('Heading or block')}</option>
        </select></label>}
      <input key={source ? 'passage' : 'document'} autoFocus type="search" role="combobox" maxLength={1000}
        aria-label={t(source ? 'Search passages' : 'Search documents')} aria-expanded="true" aria-controls={id} aria-autocomplete="list"
        aria-activedescendant={count && selected < count ? id + '-' + selected : undefined} value={source ? passageQuery : query}
        onChange={event => { generation.current++; setBusy(false); setSelected(0); setError(''); if (source) setPassageQuery(event.target.value); else setQuery(event.target.value) }}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing) return
          if (count && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
            event.preventDefault(); setSelected(index => event.key === 'Home' ? 0 : event.key === 'End' ? count - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + count) % count)
          }
          if (event.key === 'Enter') { event.preventDefault(); if (source ? passages[selected] : results[selected]) void (source ? pickPassage(passages[selected]!) : pickDocument(results[selected]!)) }
        }} />
      <div id={id} role="listbox" aria-label={t(source ? 'Source passages' : 'Documents')} className={css.linkResults}>
        {source ? passages.map((passage, index) => <button key={passage.id} id={id + '-' + index} type="button" role="option" tabIndex={-1}
          aria-selected={selected === index} disabled={busy} onClick={() => void pickPassage(passage)}>
          <span>{passage.label || t('Untitled')}</span><small>{source.note.id.startsWith('file:') ? '#' + passage.id : t('Block {number}', { number: passage.index + 1 })}</small>
        </button>) : results.map((note, index) => <button key={note.id} id={id + '-' + index} type="button" role="option" tabIndex={-1}
          aria-selected={selected === index} disabled={busy} onClick={() => void pickDocument(note)}>
          <span>{note.title || t('Untitled')}</span><small>{note.path}</small>
        </button>)}
      </div>
      {!error && (busy || !source && loading || !count) && <p role="status">{t(busy || !source && loading ? 'Loading…' : source ? 'No matching passages.' : 'No matching documents.')}</p>}
      {source && matches.length > passages.length && <p role="status">{t('Showing {count} passages. Refine your search to find more.', { count: passages.length })}</p>}
      {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
    </div>}
  </>
}
