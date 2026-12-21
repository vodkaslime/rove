import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { createExtension } from '@blocknote/core'
import { useEditorState } from '@blocknote/react'
import { closeHistory } from 'prosemirror-history'
import { TextSelection } from 'prosemirror-state'
import { replaceAll, replaceNext, search, SearchQuery, setSearchState } from 'prosemirror-search'
import type { Translate } from '@rove/runtime/i18n'
import type { DocumentEditor } from './document-blocks.js'
import { DocumentSearchQuery, documentSearchMatches } from './document-search-query.js'
import { selectedDocumentSearchText } from './document-search-text.js'
import type { DocumentBlockArchive } from '../shared/block-operations.js'
import css from './document.module.css'

export const documentSearch = createExtension(() => ({ key: 'roveDocumentSearch', prosemirrorPlugins: [search()] }))
export interface DocumentFindRequest { mode: 'find' | 'replace' }

function insertLineBreak(event: KeyboardEvent<HTMLTextAreaElement>, update: (value: string) => void) {
  if (event.nativeEvent.isComposing || event.key !== 'Enter' || !event.altKey) return false
  event.preventDefault(); event.stopPropagation()
  const input = event.currentTarget, start = input.selectionStart, end = input.selectionEnd
  if (input.maxLength >= 0 && input.value.length - (end - start) + 1 > input.maxLength) return true
  input.setRangeText('\n', start, end, 'end')
  update(input.value)
  return true
}

export function revealMatch(editor: DocumentEditor) {
  const { node } = editor.prosemirrorView.domAtPos(editor.prosemirrorState.selection.from)
  // Toggle openness is reader state owned by the native toggle control. Reveal
  // ancestors through that control without rewriting document blocks or props.
  for (let element = node instanceof Element ? node : node.parentElement; element && element !== editor.domElement; element = element.parentElement) {
    if (element.matches('.bn-toggle-wrapper')) element.querySelector<HTMLButtonElement>(':scope > .bn-toggle-button[aria-expanded="false"]')?.click()
  }
  const fallback = (node instanceof Element ? node : node.parentElement)?.closest('.bn-block-content')
  ;(editor.domElement?.querySelector('.ProseMirror-active-search-match') ?? fallback)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

/** Search stays in ProseMirror transactions so marks, block IDs and undo survive. */
export function DocumentSearch({ editor, archive, request, close, t, disabled, readOnly = false, navigated }: { editor: DocumentEditor; archive: DocumentBlockArchive; request: DocumentFindRequest; close(): void; t: Translate; disabled: boolean; readOnly?: boolean; navigated?(): void }) {
  const input = useRef<HTMLTextAreaElement>(null)
  const [text, setText] = useState(() => { const { doc, selection } = editor.prosemirrorState; return selectedDocumentSearchText(doc, selection.from, selection.to).slice(0, 2000) })
  const [replacement, setReplacement] = useState(''), [showReplace, setShowReplace] = useState(request.mode === 'replace')
  const [matchCase, setMatchCase] = useState(false), [wholeWord, setWholeWord] = useState(false), [regexp, setRegexp] = useState(false)
  const [message, setMessage] = useState('')
  const copied = useCallback((source: string, id: string) => { const original = archive.get(source); if (original) archive.remember([{ ...original, id }]) }, [archive])
  const query = useMemo(() => new DocumentSearchQuery({ search: text, replace: regexp ? replacement : replacement.replaceAll('$', () => '$$'), literal: true, caseSensitive: matchCase, wholeWord, regexp }, copied), [text, replacement, matchCase, wholeWord, regexp, copied])
  const state = useEditorState({ editor, selector: () => editor.prosemirrorState, equalityFn: Object.is })
  const matches = useMemo(() => documentSearchMatches(query, state), [query, state.doc])
  const active = matches.findIndex(match => match.from === state.selection.from && match.to === state.selection.to)
  const previousQuery = useRef<SearchQuery>(undefined)
  useEffect(() => {
    setShowReplace(request.mode === 'replace'); input.current?.focus({ preventScroll: true }); input.current?.select()
  }, [request])
  useEffect(() => {
    const previous = previousQuery.current
    const moved = !previous || previous.search !== query.search || previous.caseSensitive !== query.caseSensitive || previous.wholeWord !== query.wholeWord || previous.regexp !== query.regexp
    previousQuery.current = query
    const state = editor.prosemirrorState
    const match = moved && query.valid ? query.findNext(state, state.selection.from) ?? query.findNext(state) : null
    editor.transact(tr => {
      setSearchState(tr, query)
      if (match) tr.setSelection(TextSelection.create(tr.doc, match.from, match.to))
    })
    setMessage('')
    if (moved && query.valid) { revealMatch(editor); navigated?.() }
  }, [editor, query, navigated])
  useEffect(() => () => {
    if (editor.domElement?.isConnected) editor.transact(tr => setSearchState(tr, new SearchQuery({ search: '' })))
  }, [editor])
  const dismiss = () => { close(); requestAnimationFrame(() => {
    if (!editor.domElement?.isConnected) return
    // ProseMirror's focus() restores selection but deliberately skips DOM
    // focus for a read-only view. Its existing focus handler then restores it.
    if (readOnly) editor.domElement.focus({ preventScroll: true })
    else editor.focus()
    navigated?.()
  }) }
  const navigate = (back = false) => {
    if (disabled || !matches.length) return
    // Moving past an empty regex match must advance, instead of finding the same
    // zero-width position forever. Matches are already ordered in document order.
    const index = active >= 0 ? (active + (back ? -1 : 1) + matches.length) % matches.length
      : back ? matches.map(match => match.to < state.selection.from).lastIndexOf(true) : matches.findIndex(match => match.from >= state.selection.to)
    const match = matches[index < 0 ? back ? matches.length - 1 : 0 : index]!
    editor.transact(tr => tr.setSelection(TextSelection.create(tr.doc, match.from, match.to)))
    revealMatch(editor); navigated?.(); setMessage('')
  }
  const replace = (all: boolean) => {
    if (disabled || !editor.isEditable || !query.valid || !matches.length) return
    // Isolate each explicit replacement from typing and the next replacement.
    editor.transact(tr => closeHistory(tr))
    editor.exec(all ? replaceAll : replaceNext)
    editor.transact(tr => closeHistory(tr))
    if (all) setMessage(t('Replaced {count} matches.', { count: matches.length }))
    else { revealMatch(editor); navigated?.() }
  }
  return <section className={css.documentSearch} data-document-search aria-label={t('Find in document')} onKeyDown={event => {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); dismiss() }
    if (event.key === 'Enter' && event.target === input.current && !event.altKey) { event.preventDefault(); event.stopPropagation(); navigate(event.shiftKey) }
  }}>
    <div className={css.searchRow}>
      {!readOnly && <button type="button" aria-label={t('Show replacement')} aria-expanded={showReplace} onClick={() => setShowReplace(value => !value)}>{showReplace ? '⌄' : '›'}</button>}
      <textarea ref={input} rows={Math.min(4, text.split('\n').length)} aria-label={t('Find in document')} placeholder={t('Find in document')} title={t('Enter finds the next match; Shift+Enter finds the previous match. Alt+Enter inserts a line break.')} value={text} onChange={event => setText(event.target.value)} onKeyDown={event => { insertLineBreak(event, setText) }} maxLength={2000} spellCheck={false} />
      <span role="status" aria-live="polite">{text && (query.valid ? matches.length ? active < 0 ? t('{count} matches', { count: matches.length }) : t('{value} of {count} matches', { value: active + 1, count: matches.length }) : t('No matches') : t('Invalid regular expression'))}</span>
      <button type="button" aria-label={t('Previous match')} title={t('Previous match')} disabled={!matches.length || disabled} onClick={() => navigate(true)}>↑</button>
      <button type="button" aria-label={t('Next match')} title={t('Next match')} disabled={!matches.length || disabled} onClick={() => navigate()}>↓</button>
      <button type="button" aria-label={t('Close document search')} onClick={dismiss}>×</button>
    </div>
    <div className={css.searchOptions}>
      <label><input type="checkbox" checked={matchCase} onChange={event => setMatchCase(event.target.checked)} />{t('Match case')}</label>
      <label><input type="checkbox" checked={wholeWord} onChange={event => setWholeWord(event.target.checked)} />{t('Whole word')}</label>
      <label><input type="checkbox" checked={regexp} onChange={event => setRegexp(event.target.checked)} />{t('Regular expression')}</label>
    </div>
    {!readOnly && showReplace && <div className={css.searchRow}>
      <textarea rows={Math.min(4, replacement.split('\n').length)} aria-label={t('Replace with')} placeholder={t('Replace with')} title={t('Alt+Enter inserts a line break within the block.')} value={replacement} onChange={event => setReplacement(event.target.value)} spellCheck={false}
        onKeyDown={event => { if (insertLineBreak(event, setReplacement)) return; if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); event.stopPropagation(); replace(false) } }} />
      <button type="button" disabled={disabled || !query.valid || !matches.length} onClick={() => replace(false)}>{t('Replace')}</button>
      <button type="button" disabled={disabled || !query.valid || !matches.length} onClick={() => replace(true)}>{t('Replace all')}</button>
    </div>}
    {message && <p role="status">{message}</p>}
  </section>
}
