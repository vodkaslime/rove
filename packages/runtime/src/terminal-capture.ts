import type { TerminalCommand } from './terminal-commands.js'
import type { TerminalDirectory } from './terminal-directory.js'
import type { IntegratedShell } from './shell-integration.js'

export const TERMINAL_CONTEXT_MAX_CHARS = 16000
export const TERMINAL_CONTEXT_MAX_ITEMS = 4

export interface TerminalInfo {
  id: string
  name: string
  initialCwd: string
  /** Owning workspace; absent only in captures saved before workspace attribution. */
  workspaceRoot?: string
  phase: 'starting' | 'ready' | 'exited' | 'failed'
  /** Unverified location reported through OSC 7 or the shell's OSC 633 integration. */
  reportedDirectory?: { host: string; path: string }
  /** Most recent Linux observation of the local shell process; retained after shell exit. */
  observedDirectory?: TerminalDirectory
  shellIntegration?: IntegratedShell
  revision: number
}

export interface TerminalContext {
  captureId: string
  terminal: TerminalInfo
  capturedAt: string
  kind: 'selection' | 'screen' | 'command'
  command?: TerminalCommand
  text: string
  truncated: boolean
  buffer: 'normal' | 'alternate'
  cols: number
  rows: number
}

/** Validate copied captures at the Agent boundary; historical captures may outlive a terminal. */
export function parseTerminalContexts(value: unknown): TerminalContext[] {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.length > TERMINAL_CONTEXT_MAX_ITEMS) throw new Error('Attach at most four terminal captures')
  return value.map(item => {
    const str = (value: unknown, max: number) => typeof value === 'string' && value.length > 0 && value.length <= max
    const terminal = item?.terminal
    if (!str(item?.captureId, 100) || !str(item?.capturedAt, 64) || !Number.isFinite(Date.parse(item.capturedAt))
      || !['selection', 'screen', 'command'].includes(item.kind) || !str(item.text, TERMINAL_CONTEXT_MAX_CHARS)
      || typeof item.truncated !== 'boolean' || !['normal', 'alternate'].includes(item.buffer)
      || ![item.cols, item.rows].every(n => Number.isInteger(n) && n > 0 && n <= 1000)
      || !str(terminal?.id, 100) || !str(terminal?.name, 80) || !str(terminal?.initialCwd, 8192)
      || !['starting', 'ready', 'exited', 'failed'].includes(terminal.phase)
      || !Number.isSafeInteger(terminal.revision) || terminal.revision < 0) throw new Error('Invalid terminal capture')
    const directory = terminal.reportedDirectory
    if (terminal.workspaceRoot !== undefined && !str(terminal.workspaceRoot, 8192)) throw new Error('Invalid terminal workspace directory')
    if (directory !== undefined && (!str(directory?.path, 8192) || typeof directory.host !== 'string' || directory.host.length > 255)) throw new Error('Invalid reported terminal directory')
    const observed = terminal.observedDirectory
    if (observed !== undefined && (!str(observed?.path, 8192) || !str(observed.capturedAt, 64) || !Number.isFinite(Date.parse(observed.capturedAt)))) throw new Error('Invalid observed terminal directory')
    let command: TerminalCommand | undefined
    if (item.kind === 'command') {
      const raw = item.command
      if (!str(raw?.id, 100) || !str(raw.command, 4096) || !str(raw.startedAt, 64) || !Number.isFinite(Date.parse(raw.startedAt))
        || !['running', 'completed', 'interrupted'].includes(raw.status)
        || (raw.cwd !== undefined && !str(raw.cwd, 8192))
        || (raw.endedAt !== undefined && (!str(raw.endedAt, 64) || !Number.isFinite(Date.parse(raw.endedAt))))
        || (raw.exitCode !== undefined && (!Number.isInteger(raw.exitCode) || raw.exitCode < 0 || raw.exitCode > 255))
        || (raw.succeeded !== undefined && (typeof raw.succeeded !== 'boolean' || raw.exitCode !== undefined))) throw new Error('Invalid terminal command capture')
      command = { id: raw.id, command: raw.command, status: raw.status, startedAt: raw.startedAt,
        ...(raw.cwd === undefined ? {} : { cwd: raw.cwd }), ...(raw.endedAt === undefined ? {} : { endedAt: raw.endedAt }),
        ...(raw.exitCode === undefined ? {} : { exitCode: raw.exitCode }),
        ...(raw.succeeded === undefined ? {} : { succeeded: raw.succeeded }) }
    }
    if (terminal.shellIntegration !== undefined && !['bash', 'zsh', 'fish', 'pwsh'].includes(terminal.shellIntegration)) throw new Error('Invalid terminal shell integration')
    return { captureId: item.captureId, terminal: { id: terminal.id, name: terminal.name, initialCwd: terminal.initialCwd,
      ...(terminal.workspaceRoot === undefined ? {} : { workspaceRoot: terminal.workspaceRoot }),
      ...(terminal.shellIntegration ? { shellIntegration: terminal.shellIntegration as IntegratedShell } : {}),
      ...(observed ? { observedDirectory: { path: observed.path, capturedAt: observed.capturedAt } } : {}),
      phase: terminal.phase, revision: terminal.revision, ...(directory ? { reportedDirectory: { host: directory.host, path: directory.path } } : {}) },
      capturedAt: item.capturedAt, kind: item.kind, ...(command ? { command } : {}), text: item.text, truncated: item.truncated, buffer: item.buffer, cols: item.cols, rows: item.rows }
  })
}

