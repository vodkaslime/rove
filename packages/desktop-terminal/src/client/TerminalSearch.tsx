import { useI18n } from '../../../../apps/desktop/renderer/src/i18n.js'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { Terminal } from '@xterm/xterm'
import type { SearchAddon } from '@xterm/addon-search'
import type { TerminalClient } from './index.js'

/** Search the retained xterm buffer; each pane keeps its own query and options. */
export function TerminalSearch({ terminal, search, client, open, onClose }: {
  terminal: Terminal; search: SearchAddon; client: TerminalClient; open: boolean; onClose(): void
}) {
  const { t, locale } = useI18n()
  const input = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [caseSensitive, setCaseSensitive] = useState(false)
  const [wholeWord, setWholeWord] = useState(false)
  const [regex, setRegex] = useState(false)
  const [results, setResults] = useState({ resultIndex: -1, resultCount: 0 })
  const theme = useSyncExternalStore(listener => client.ctx.on('theme/change', listener), () => client.theme.getTheme())
  const preferences = useSyncExternalStore(listener => client.terminalPreferences.subscribe(listener), () => client.terminalPreferences.getSnapshot())
  const options = useMemo(() => {
    const dark = theme.active.colorScheme === 'dark'
    return { caseSensitive, wholeWord, regex, decorations: {
      matchBackground: dark ? '#66531a' : '#ffe8a3', matchOverviewRuler: '#b58a16',
      activeMatchBackground: dark ? '#8a6600' : '#ffd060', activeMatchBorder: dark ? '#75c3ff' : '#0060c0',
      activeMatchColorOverviewRuler: '#b58a16',
    } }
  }, [caseSensitive, wholeWord, regex, theme.active.colorScheme])
  let invalid = false
  if (regex && query) { try { new RegExp(query) } catch { invalid = true } }
  useEffect(() => {
    const listener = search.onDidChangeResults(setResults)
    return () => listener.dispose()
  }, [search])
  useEffect(() => {
    if (open) { input.current?.focus(); input.current?.select() }
  }, [open])
  useEffect(() => {
    if (!open || !query || invalid) {
      search.clearDecorations()
      if (open) terminal.clearSelection()
      setResults({ resultIndex: -1, resultCount: 0 })
      return
    }
    search.clearDecorations()
    search.findNext(query, { ...options, incremental: true })
  }, [open, query, invalid, options, search, terminal, preferences.revision])
  const find = useCallback((previous: boolean) => {
    if (!query || invalid) return
    if (previous) search.findPrevious(query, options)
    else search.findNext(query, options)
  }, [query, invalid, search, options])
  const close = () => { search.clearDecorations(); terminal.clearSelection(); onClose(); terminal.focus() }
  if (!open) return null
  const count = results.resultCount >= 1000 ? '1000+' : String(results.resultCount)
  const status = invalid ? t("Invalid regular expression") : !query ? t("Search terminal output")
    : results.resultCount === 0 ? t("No matches")
    : results.resultIndex < 0 ? t("{count} matches", { count: count }) : t("{value} of {count} matches", { value: results.resultIndex + 1, count: count })
  return <div className="terminal-search" role="search" aria-label={t("Terminal search")} onKeyDown={event => {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close() }
    else if (event.key === 'Enter' && event.target === input.current) { event.preventDefault(); event.stopPropagation(); find(event.shiftKey) }
  }}>
    <div className="terminal-search-controls">
      <input ref={input} type="text" aria-label={t("Find in terminal")} placeholder={t("Find in terminal…")} value={query} maxLength={1000}
        aria-invalid={invalid} onChange={event => setQuery(event.target.value)} />
      <button title={t("Match case")} aria-label={t("Match case")} aria-pressed={caseSensitive} onClick={() => setCaseSensitive(!caseSensitive)}>{"Aa"}</button>
      <button title={t("Match whole word")} aria-label={t("Match whole word")} aria-pressed={wholeWord} onClick={() => setWholeWord(!wholeWord)}>{"Ab"}</button>
      <button title={t("Use regular expression")} aria-label={t("Use regular expression")} aria-pressed={regex} onClick={() => setRegex(!regex)}>.*</button>
      <button title={t("Previous match (Shift+Enter)")} aria-label={t("Previous match")} disabled={!query || invalid || !results.resultCount} onClick={() => find(true)}>↑</button>
      <button title={t("Next match (Enter)")} aria-label={t("Next match")} disabled={!query || invalid || !results.resultCount} onClick={() => find(false)}>↓</button>
      <button title={t("Close search (Escape)")} aria-label={t("Close terminal search")} onClick={close}>×</button>
    </div>
    <span className={invalid ? 'error' : ''} role="status" aria-live="polite">{status}</span>
  </div>
}
