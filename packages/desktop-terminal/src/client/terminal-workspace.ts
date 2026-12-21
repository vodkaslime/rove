import { registerTerminalSearch } from './application-search.js'
import type { Translate } from '@rove/runtime/i18n'
import { Terminal, type ITheme } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { SearchAddon } from '@xterm/addon-search'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { Context } from '@deepseek-ai/cordis'
import type {} from './index.js'
import type { TerminalCommand } from '@rove/runtime'
import { DEFAULT_TERMINAL_PREFERENCES } from '../../../../apps/desktop/electron/terminal-options.js'
import type { TerminalStatus } from './workspace-layout.js'
import type { NativeTerminalInfo } from '../../../../apps/desktop/electron/terminal-connection.js'

interface TerminalOwner { ctx: Context }

export type { TerminalStatus } from './workspace-layout.js'
export interface TerminalSnapshot {
  id: string
  status: TerminalStatus
  selected: boolean
  commands: TerminalCommand[]
  commandError: string
  historyError: string
  directoryWarning: string
  connectionError?: boolean
}
export const EMPTY_TERMINAL_SNAPSHOT: TerminalSnapshot = {
  id: '', status: { phase: 'starting', label: 'Starting shell…' }, selected: false,
  commands: [], commandError: '', historyError: '', directoryWarning: '',
}
export type TerminalSurface = ReturnType<typeof createTerminalSurface>

/** Client presentation retention only; the original Host subprocess provider owns every PTY. */
export function installTerminalWorkspace(client: TerminalOwner) {
  const projects = new Map<string, ReturnType<typeof createWorkspace>>()
  client.ctx.effect(() => () => window.rove.terminal.closeAll())
  return {
    forWorkspace(directory: string) {
      let project = projects.get(directory)
      if (!project) {
        project = createWorkspace(client, directory)
        projects.set(directory, project)
      }
      return project
    },
  }
}

function createWorkspace(client: TerminalOwner, directory: string) {
  const surfaces = new Map<string, TerminalSurface>()
  const retained = new Map<string, NativeTerminalInfo>()
  const started = new Set<string>()
  const close = async (tabId: string) => {
    const surface = surfaces.get(tabId)
    if (!surface) return
    try { await surface.dispose() }
    finally { if (surfaces.get(tabId) === surface) surfaces.delete(tabId) }
  }
  client.ctx.effect(() => async () => {
    await Promise.all([...surfaces.keys()].map(close))
    started.clear()
  })
  return {
    close,
    restore(terminals: readonly NativeTerminalInfo[]) {
      for (const terminal of terminals) retained.set(terminal.tabId, terminal)
    },
    open(tabId: string, name: string) {
      let surface = surfaces.get(tabId)
      if (!surface) {
        surface = createTerminalSurface(client, directory, tabId, name, !started.has(tabId), retained.get(tabId))
        retained.delete(tabId)
        surfaces.set(tabId, surface)
        started.add(tabId)
      }
      return surface
    },
  }
}

function createTerminalSurface(client: TerminalOwner, workspace: string, tabId: string, name: string, restore: boolean, retained?: NativeTerminalInfo) {
  const id = retained?.id ?? crypto.randomUUID()
  const store = createSnapshotStore<TerminalSnapshot>({ ...EMPTY_TERMINAL_SNAPSHOT, id })
  let disposed = false, ready = false, exited = false, opened = false
  let connecting = false, connected = false, allocated = Boolean(retained)
  let pendingOutput: { data: string; sequence: number }[] = []
  let lastExit: { code: number; signal?: string | number } | undefined
  let frame = 0, refreshing = false, dirty = false
  const patch = (change: Partial<TerminalSnapshot>) => { if (!disposed) store.set({ ...store.getSnapshot(), ...change }) }
  const { restoreOutput: _, restoreDirectory: __, nativeShortcuts: ___, colors: defaultColors, ...display } = DEFAULT_TERMINAL_PREFERENCES
  let colors = defaultColors
  let inheritedTheme: ITheme = {}
  const terminal = new Terminal({ ...display, allowProposedApi: true })
  let label = name
  let translate = client.ctx.get('locale')?.bind('rove')
  const setLabel = (name: string) => {
    label = name
    const modifier = navigator.platform.includes('Mac') ? '⌘' : 'Ctrl'
    terminal.textarea?.setAttribute('aria-label', translate?.('{name} terminal input', { name }) ?? name)
    terminal.textarea?.setAttribute('aria-description', translate?.('Press {modifier}+Shift+F6 to focus this terminal’s tab. Tab and Shift+Tab then navigate the interface; Enter on the tab returns to the shell.', { modifier }) ?? '')
    terminal.textarea?.setAttribute('aria-keyshortcuts', `${modifier === '⌘' ? 'Meta' : 'Control'}+Shift+F6`)
  }
  const languageScope = client.ctx.inject(['locale'], scope => {
    translate = scope.locale.bind('rove')
    const update = () => {
      setLabel(label)
      Terminal.strings.promptLabel = translate!('Terminal input')
      Terminal.strings.tooMuchOutput = translate!('Too much output to announce. Navigate to the output to read it.')
    }
    scope.effect(() => scope.locale.subscribe(update))
    update()
  })
  const fit = new FitAddon(), search = new SearchAddon()
  terminal.loadAddon(fit); terminal.loadAddon(search)
  const element = document.createElement('div')
  element.className = 'terminal-surface'
  const resize = () => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => {
      if (disposed || !opened || !element.clientWidth || !element.clientHeight) return
      fit.fit()
      if (ready) window.rove.terminal.resize(id, terminal.cols, terminal.rows)
    })
  }
  const refreshCommands = async () => {
    dirty = true
    if (refreshing) return
    refreshing = true
    try {
      while (dirty && !disposed) {
        dirty = false
        const commands = await window.rove.terminal.commands(id)
        patch({ commands, commandError: '' })
      }
    } catch (error) { patch({ commandError: error instanceof Error ? error.message : String(error) }) }
    finally { refreshing = false }
  }
  const applyColors = () => {
    terminal.options.theme = { ...inheritedTheme, ...colors, cursorAccent: colors.cursorAccent ?? colors.background ?? inheritedTheme.cursorAccent }
    resize()
  }
  const applyTheme = () => {
    const styles = getComputedStyle(document.body)
    const color = (token: string) => styles.getPropertyValue(token).trim()
    inheritedTheme = {
      background: color('--rove-terminal-background') || color('--dsw-alias-bg-base'),
      foreground: color('--rove-terminal-foreground') || color('--dsw-alias-label-primary'),
      cursor: color('--rove-terminal-cursor') || color('--dsw-alias-brand-primary'),
      cursorAccent: color('--rove-terminal-background') || color('--dsw-alias-bg-base'),
      selectionBackground: color('--rove-terminal-selection') || color('--dsw-alias-interactive-bg-active'),
      selectionInactiveBackground: color('--rove-terminal-selection-inactive') || color('--dsw-alias-interactive-bg-hover'),
    }
    const ansiNames = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white',
      'brightBlack', 'brightRed', 'brightGreen', 'brightYellow', 'brightBlue', 'brightMagenta', 'brightCyan', 'brightWhite'] as const
    const theme = inheritedTheme as ITheme & Record<string, string>
    ansiNames.forEach(name => {
      const token = name.replace(/[A-Z]/g, value => '-' + value.toLowerCase())
      const resolved = color('--rove-terminal-ansi-' + token)
      if (resolved) theme[name] = resolved
    })
    applyColors()
  }
  const selection = terminal.onSelectionChange(() => patch({ selected: terminal.hasSelection() }))
  const input = terminal.onData(data => { if (ready) window.rove.terminal.write(id, data) })
  const cursorPoint = () => {
    const cursor = element.querySelector<HTMLElement>('.xterm-cursor')
    const cursorRect = cursor?.getBoundingClientRect()
    if (cursorRect && cursorRect.width && cursorRect.height) return { x: cursorRect.left + cursorRect.width / 2, y: cursorRect.top + cursorRect.height / 2 }
    const rows = element.querySelector<HTMLElement>('.xterm-rows')
    const firstRow = rows?.firstElementChild instanceof HTMLElement ? rows.firstElementChild : undefined
    const rowsRect = rows?.getBoundingClientRect()
    const rowRect = firstRow?.getBoundingClientRect()
    const cellWidth = rowRect && terminal.cols > 0 ? rowRect.width / terminal.cols : undefined
    const cellHeight = rowRect?.height || (rowsRect && terminal.rows > 0 ? rowsRect.height / terminal.rows : undefined)
    const buffer = terminal.buffer.active
    if (!rowsRect || !cellWidth || !cellHeight || !Number.isFinite(buffer.cursorX) || !Number.isFinite(buffer.cursorY)) return undefined
    const row = Math.max(0, Math.min(Math.max(terminal.rows - 1, 0), buffer.cursorY))
    return { x: rowsRect.left + (buffer.cursorX + .5) * cellWidth, y: rowsRect.top + (row + .5) * cellHeight }
  }
  const enter = terminal.onKey(({ key, domEvent: event }) => {
    if (!ready || disposed || key !== '\r' || event.key !== 'Enter' || !event.isTrusted || event.repeat || event.isComposing || event.keyCode === 229 || event.ctrlKey || event.metaKey || event.altKey) return
    client.ctx.emit('rove/terminal-enter', { workspaceRoot: workspace, terminalId: id, tabId, cursor: cursorPoint() })
  })
  const offChanged = window.rove.terminal.onChanged(event => { if (event.id === id && !disposed) void refreshCommands() })
  const offHistory = window.rove.terminal.onHistoryStatus(event => { if (event.id === id) patch({ historyError: event.error ?? '' }) })
  const offData = window.rove.terminal.onData(event => {
    if (event.id !== id || disposed) return
    if (!connected) {
      if (connecting && event.sequence !== undefined) pendingOutput.push({ data: event.data, sequence: event.sequence })
      return
    }
    if (event.restored && event.cols && event.rows) terminal.resize(event.cols, event.rows)
    terminal.write(event.data)
  })
  const showExit = (event: { code: number; signal?: string | number }) => {
    exited = true; ready = false
    const label = `Exited · code ${event.code}${event.signal ? ` · signal ${event.signal}` : ''}`
    terminal.writeln(`\r\n[${label}]`)
    patch({ status: { phase: 'exited', label, exit: event } })
  }
  const offExit = window.rove.terminal.onExit(event => {
    if (event.id !== id || disposed) return
    lastExit = event
    if (connected) showExit(event)
  })
  const themeScope = client.ctx.inject(['theme'], scope => {
    applyTheme()
    scope.on('theme/change', applyTheme)
  })
  const preferenceScope = client.ctx.inject(['roveTerminalPreferences'], scope => {
    const update = () => {
      const preferences = scope.roveTerminalPreferences.getSnapshot().value
      if (!disposed && preferences) {
        const { restoreOutput: _, restoreDirectory: __, nativeShortcuts: ___, colors: nextColors = defaultColors, ...display } = preferences
        colors = nextColors
        terminal.options = display; applyColors()
      }
    }
    update()
    scope.effect(() => scope.roveTerminalPreferences.subscribe(update))
  })
  const searchScope = client.ctx.inject(['roveSearch'], scope => {
    scope.effect(() => registerTerminalSearch(scope.roveSearch, terminal, workspace, tabId, () => label, () => translate as Translate))
  })
  const observer = new ResizeObserver(resize)
  observer.observe(element)
  const reconnect = async () => {
    if (disposed || connecting) return
    connecting = true; connected = false; ready = false; pendingOutput = []
    patch({ connectionError: false, status: { phase: 'starting', label: allocated ? 'Connecting to shell…' : 'Starting shell…' } })
    try {
      if (!allocated) {
        await window.rove.terminal.create(id, name, { tabId, restore, workspace })
        allocated = true
        if (disposed) return await window.rove.terminal.close(id)
      }
      const result = await window.rove.terminal.connect(id, tabId, workspace)
      if (disposed) return
      terminal.reset()
      terminal.resize(result.output.cols, result.output.rows)
      terminal.write(result.output.data)
      for (const event of pendingOutput) if (event.sequence > result.output.sequence) terminal.write(event.data)
      pendingOutput = []; connected = true
      const exit = lastExit ?? result.exit
      if (exit) showExit(exit)
      else {
        exited = result.info.phase === 'exited'
        ready = result.info.phase === 'ready'
        patch({ status: { phase: result.info.phase, label: ready ? 'Shell ready' : exited ? 'Shell exited' : 'Shell unavailable' } })
      }
      patch({ directoryWarning: result.directoryWarning ?? '', historyError: result.historyError ?? '', connectionError: false })
      void refreshCommands(); resize()
      const focused = document.activeElement
      if (!document.querySelector('dialog[open]') && (focused === document.body || focused === terminal.textarea) && element.clientWidth) terminal.focus()
    } catch (error) {
      pendingOutput = []
      patch({ connectionError: allocated, status: { phase: 'failed', label: error instanceof Error ? error.message : String(error) } })
    } finally { connecting = false }
  }
  void reconnect()
  let closing: Promise<void> | undefined
  const release = () => closing ??= (async () => {
    disposed = true; ready = false
    cancelAnimationFrame(frame)
    observer.disconnect(); input.dispose(); enter.dispose(); selection.dispose()
    offData(); offExit(); offChanged(); offHistory()
    await Promise.all([languageScope.dispose(), themeScope.dispose(), preferenceScope.dispose(), searchScope.dispose()])
    terminal.dispose(); element.remove()
    // Settle the original Host cleanup before native shutdown closes its pipe.
    await window.rove.terminal.close(id)
  })()
  const dispose = client.ctx.effect(() => release)
  return {
    terminal, search, store, patch, resize, reconnect, setLabel,
    async dispose() { await dispose(); await release() },
    attach(container: HTMLElement) {
      container.append(element)
      if (!opened) { terminal.open(element); opened = true }
      setLabel(label)
      resize()
      return () => { if (element.parentElement === container) element.remove() }
    },
  }
}
