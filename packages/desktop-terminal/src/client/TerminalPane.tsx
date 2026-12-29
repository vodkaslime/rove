import type {} from '@rove/runtime/search'
import { terminalStatusLabel } from '../../../../apps/desktop/renderer/src/status-label.js'
import { useI18n } from '../../../../apps/desktop/renderer/src/i18n.js'
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import { useParentTabState } from 'react-resizable-panels'
import '@xterm/xterm/css/xterm.css'
import type { TerminalClient } from './index.js'
import type { TerminalContext } from '@rove/runtime'
import { TerminalSearch } from './TerminalSearch.js'
import { EMPTY_TERMINAL_SNAPSHOT, type TerminalSurface } from './terminal-workspace.js'
import { friendlyErrorText } from '../../../../apps/desktop/renderer/src/friendly-error.js'
import { ActionMenu, Icon } from '../../../../apps/desktop/renderer/src/WorkbenchControls.js'
import type { MemoSource } from '../../../memo/src/types.js'

interface MemoCapture {
  subscribe(listener: () => void): () => void
  getSnapshot(): string[]
  capture(root: string, text: string, source: MemoSource): Promise<unknown>
}

export type { TerminalStatus } from './terminal-workspace.js'
import type { TerminalStatus } from './terminal-workspace.js'

export interface TerminalPaneOwner {
  workspaceRoot: string
  tabId: string
  name: string
  onStatus(id: string, status: TerminalStatus): void
  onAttach?(): (capture: TerminalContext) => void
}

/** Presentation attaches to a Cordis-owned xterm; frame withdrawal only detaches its DOM. */
export function TerminalPane({ client, workspaceRoot, tabId, name, onStatus, onAttach }: TerminalPaneOwner & { client: TerminalClient }) {
  const { t, locale } = useI18n()
  const terminals = client.terminalWorkspace.forWorkspace(workspaceRoot)
  const container = useRef<HTMLDivElement>(null)
  const refit = useRef<() => void>(() => {})
  const visible = useParentTabState()?.isVisible ?? true
  const [restart, setRestart] = useState(0)
  const [searchOpen, setSearchOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const historyId = useId()
  const [surface, setSurface] = useState<TerminalSurface>()
  const showSearch = () => {
    setSearchOpen(true)
    container.current?.parentElement?.querySelector<HTMLInputElement>('.terminal-search input')?.focus()
  }
  const snapshot = useSyncExternalStore(surface?.store.subscribe ?? emptySubscribe,
    surface?.store.getSnapshot ?? emptySnapshot)
  const { id: sessionId, status, selected, commands, commandError, historyError, directoryWarning, connectionError } = snapshot
  const [capturing, setCapturing] = useState(false)
  const [captureError, setCaptureError] = useState('')
  const subscribeComposer = useCallback((listener: () => void) => {
    const offSlots = client.slots.subscribe('conversation.composer.bar', listener)
    const offService = client.ctx.on('internal/service', name => { if (name === 'roveTerminalCaptures') listener() })
    return () => { offSlots(); offService() }
  }, [client])
  const composerAvailable = useCallback(() => client.ctx.get('roveTerminalCaptures') !== undefined && client.slots.entries('conversation.composer.bar').length > 0, [client])
  const canAttach = useSyncExternalStore(subscribeComposer, composerAvailable) && onAttach !== undefined
  const memos = () => client.ctx.get('roveMemoUi') as unknown as MemoCapture | undefined
  const subscribeMemos = useCallback((listener: () => void) => {
    let off = memos()?.subscribe(listener)
    const services = client.ctx.on('internal/service', name => { if (name === 'roveMemoUi') { off?.(); off = memos()?.subscribe(listener); listener() } })
    return () => { off?.(); services() }
  }, [client])
  const canSaveMemo = useSyncExternalStore(subscribeMemos, () => memos()?.getSnapshot().includes(workspaceRoot) ?? false)
  const saveMemo = async (kind: 'selection' | 'screen') => {
    setCapturing(true); setCaptureError('')
    try {
      const service = memos()
      if (!service) return
      const text = kind === 'selection' ? surface?.terminal.getSelection() : undefined
      if (text !== undefined && !text.trim()) throw new Error(t('Select terminal text first'))
      const captured = await window.rove.terminal.capture(sessionId, text)
      if (!captured.text.trim()) throw new Error(t('This terminal has no text to attach yet'))
      await service.capture(workspaceRoot, captured.text.slice(0, 20000), { kind: 'terminal', root: workspaceRoot, title: name,
        terminalId: sessionId, tabId, capturedAt: new Date().toISOString(), excerpt: captured.text.slice(0, 20000) })
    } catch (error) { setCaptureError(friendlyErrorText(error, t)) }
    finally { setCapturing(false) }
  }
  const captureCommand = async (commandId: string) => {
    setCapturing(true); setCaptureError('')
    try {
      if (!onAttach) throw new Error(t("Terminal attachments are unavailable"))
      const attach = onAttach()
      attach(await window.rove.terminal.captureCommand(sessionId, commandId))
    } catch (error) { setCaptureError(friendlyErrorText(error, t)) }
    finally { setCapturing(false) }
  }
  const capture = async (kind: 'selection' | 'screen') => {
    setCapturing(true); setCaptureError('')
    try {
      if (!onAttach) throw new Error(t("Terminal attachments are unavailable"))
      const attach = onAttach()
      const text = kind === 'selection' ? surface?.terminal.getSelection() : undefined
      if (text !== undefined && !text.trim()) throw new Error(t("Select terminal text first"))
      const snapshot = await window.rove.terminal.capture(sessionId, text)
      if (!snapshot.text.trim()) throw new Error(t("This terminal has no text to attach yet"))
      attach(snapshot)
    } catch (error) { setCaptureError(friendlyErrorText(error, t)) }
    finally { setCapturing(false) }
  }

  useEffect(() => {
    const surface = terminals.open(tabId, name)
    setSurface(surface)
    refit.current = surface.resize
    return surface.attach(container.current!)
  }, [terminals, tabId, restart])
  useEffect(() => { onStatus(tabId, status) }, [onStatus, tabId, status])
  useEffect(() => { surface?.setLabel(name) }, [surface, name])

  useEffect(() => {
    if (!surface || !container.current) return
    const service = client.ctx.get('roveSearch')
    return service?.bindView({ id: 'terminal:' + tabId, providerIds: ['terminal:' + tabId], workspaceRoot, element: container.current.parentElement!, label: () => name,
      nativeKeys: () => client.ctx.get('roveTerminalPreferences')?.getSnapshot().value?.nativeShortcuts === true, advanced: showSearch })
  }, [client, surface, tabId, workspaceRoot, name])
  useEffect(() => { if (visible) refit.current() }, [visible])
  useEffect(() => {
    if (sessionId && (status.phase === 'ready' || status.phase === 'exited')) void window.rove.terminal.rename(sessionId, name).catch(() => {})
  }, [name, sessionId, status.phase])

  return <section className="terminal-session" aria-label={t("{name} terminal", { name: name })} data-terminal-tab={tabId} data-terminal-id={sessionId} data-phase={status.phase}
    onKeyDownCapture={event => {
      const modifier = navigator.platform.includes('Mac') ? event.metaKey : event.ctrlKey
      if (!event.nativeEvent.isComposing && modifier && event.shiftKey && !event.altKey && event.key.toLowerCase() === 'f') {
        event.preventDefault(); event.stopPropagation(); showSearch()
      }
    }}>
    {surface && <TerminalSearch key={sessionId} {...surface} client={client} open={searchOpen} onClose={() => setSearchOpen(false)} />}
    <div className="terminal-pane" ref={container} />
    <div className="terminal-details" role="region" aria-label={t("{name} controls", { name: name })}>
      {commands.length > 0 && <div className="terminal-commands" id={historyId} hidden={!historyOpen}>
        <ol aria-label={t("Terminal command history")}>{[...commands].reverse().map(command => <li key={command.id} className="terminal-command-row" data-command-id={command.id}>
          <div><code>{command.command}</code><small>{command.status === 'running' ? t("Running") : command.succeeded !== undefined ? command.succeeded ? t("Succeeded") : t("Failed") : command.exitCode === undefined ? t("Ended without a status report") : t("Exit {exitCode}", { exitCode: command.exitCode })}{command.cwd ? ` · ${command.cwd}` : ''}</small></div>
          {canAttach && <button disabled={capturing} onClick={() => void captureCommand(command.id)}>{t("Attach command")}</button>}
        </li>)}</ol>
      </div>}
      <div className={`terminal-process-status ${status.phase}`} role="status">
        {commands.length > 0 && <button type="button" className="terminal-history-toggle" aria-expanded={historyOpen} aria-controls={historyId} onClick={() => setHistoryOpen(open => !open)}>
          <Icon name="chevron" />{t("Commands · ")}{commands.length}
        </button>}
        <span>{status.phase === 'ready' && commands.at(-1)?.status === 'running' ? t("Command running") : terminalStatusLabel(t, status)}</span>
        <div className="terminal-context-actions">
          {canAttach && selected && <button className="selection-attachment" disabled={capturing} onClick={() => void capture('selection')}>{t("Attach selection")}</button>}
          {commands.at(-1)?.status === 'running' && <button className="terminal-interrupt" disabled={status.phase !== 'ready'} title={t("Send Ctrl+C")} onClick={() => window.rove.terminal.write(sessionId, '\u0003')}>{t("Interrupt")}</button>}
          <ActionMenu label={t("Terminal actions for {name}", { name: name })} side="top" actions={[
            { id: 'find', label: t("Find"), icon: 'search', disabled: !surface, run: () => { const search = client.ctx.get('roveSearch'); if (search) search.open('current', container.current); else showSearch() } },
            { id: 'advanced-find', label: t('Advanced find'), disabled: !surface, run: showSearch },
            { id: 'interrupt', label: t("Interrupt"), shortcut: 'Ctrl C', disabled: status.phase !== 'ready', run: () => { void window.rove.terminal.write(sessionId, '\u0003') } },
            ...(canSaveMemo ? [
              { id: 'memos', type: 'separator' as const },
              { id: 'memo-selection', label: t('Save selection to Memos'), disabled: !selected || capturing, run: () => { void saveMemo('selection') } },
              { id: 'memo-screen', label: t('Save screen to Memos'), disabled: !sessionId || capturing, run: () => { void saveMemo('screen') } },
            ] : []),
            ...(canAttach ? [
              { id: 'attachments', type: 'separator' as const },
              { id: 'selection', label: t("Attach selection"), disabled: !selected || capturing, run: () => { void capture('selection') } },
              { id: 'screen', label: capturing ? t("Capturing…") : t("Attach screen"), disabled: status.phase === 'starting' || status.phase === 'failed' || capturing, run: () => { void capture('screen') } },
            ] : []),
          ]}><Icon name="more" /></ActionMenu>
        </div>
        {connectionError && <button onClick={() => void surface?.reconnect()}>{t("Retry connection")}</button>}
        {(status.phase === 'exited' || status.phase === 'failed') && <button onClick={() => {
          void terminals.close(tabId).then(() => setRestart(value => value + 1), error => setCaptureError(friendlyErrorText(error, t)))
        }}>{status.phase === 'failed' && !connectionError ? t("Retry shell") : t("Restart shell")}</button>}
      </div>
      {captureError && <p className="error terminal-context-error" role="alert">{captureError}</p>}
      {commandError && <p className="error terminal-context-error" role="alert">{commandError}</p>}
      {directoryWarning && <p className="error terminal-context-error" role="alert">{directoryWarning} <button onClick={() => surface?.patch({ directoryWarning: '' })}>{t("Dismiss")}</button></p>}
      {historyError && <p className="error terminal-context-error" role="alert">{friendlyErrorText(historyError, t)} <button onClick={() => void window.rove.terminal.saveOutput(sessionId).catch(error => surface?.patch({ historyError: friendlyErrorText(error, t) }))}>{t("Retry saving terminal history")}</button></p>}
    </div>
  </section>
}

const emptySubscribe = () => () => {}
const emptySnapshot = () => EMPTY_TERMINAL_SNAPSHOT
