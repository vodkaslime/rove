import { fileURLToPath } from 'node:url'
import { livePresetMounts } from '@deepseek-ai/dsh-agent-presets'
import type {} from '@deepseek-ai/dsh-terminal'
import { migrateUserPresets } from './preset-migration.js'
import TimerService from './harness/timer.js'
import type {} from '@deepseek-ai/dsh-subprocess-local'
import type {} from '@deepseek-ai/dsh-fs-local'
import type {} from '@deepseek-ai/dsh-bash-local'
import { deadline, clampTimeout, timeoutOf } from '@deepseek-ai/dsh-timeout'
import type { SubprocessHandle, SubprocessTerminalHandle } from '@deepseek-ai/dsh-subprocess'
import { SystemService } from './system.js'
import { RuntimeDiagnostics } from './diagnostics.js'
export type { RuntimeDiagnostics, DiagnosticsSnapshot, HostDiagnostic } from './diagnostics.js'
import { basename, dirname, isAbsolute, join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { Context, FiberState, Service } from '@deepseek-ai/cordis'
import { ModuleRegistry, ModuleViews, type RoveModule, type ModuleRuntimeOptions } from './modules.js'
import { AppTools, workspaceTools, moduleTools } from './app-tools.js'
import type { ParameterSchemaSpec } from '@deepseek-ai/dsh-tools'
import type {} from '@deepseek-ai/dsh-system-prompt'
import type {} from '@deepseek-ai/dsh-llm'
import type {} from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-session-persistence-jsonl'
import type {} from '@deepseek-ai/dsh-session-checkpoint-policy'
import type {} from '@deepseek-ai/dsh-session-persistence'
import type {} from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-agent-loop'
import type {} from '@deepseek-ai/dsh-session-projection'
import type {} from '@deepseek-ai/dsh-cordis-host-runner'
import type {} from '@deepseek-ai/dsh-tool-cordis'
import { AgentRuntime } from './agent.js'
import { SessionStore } from './sessions.js'
import { ProactiveService } from './proactive.js'
export { SessionStore } from './sessions.js'
export { ProactiveService } from './proactive.js'
export type { ProactiveDeliveryOptions, ProactiveDeliveryStatus, ProactiveEvent, ProactiveEventInput, ProactiveListOptions, ProactiveListener, ProactiveOptions, ProactivePolicy, ProactivePublishResult, ProactiveSeverity } from './proactive.js'
import type {} from '@deepseek-ai/dsh-session-title'
import type {} from '@deepseek-ai/dsh-session-projection-cache'
import type {} from '@deepseek-ai/dsh-session-query-sqlite'
import type {} from '@deepseek-ai/dsh-storage'
import type {} from '@deepseek-ai/dsh-storage-json'
import type {} from '@deepseek-ai/dsh-storage-domain'
import { DynamicModules } from './dynamic-modules.js'
import { harnessInspection } from './runtime-inspection.js'
import { TerminalDisplay, type TerminalInfo, type TerminalOutput } from './terminal-context.js'
import { observeTerminalDirectory, restoreTerminalDirectory, type TerminalDirectory } from './terminal-directory.js'
import { shellIntegrationLaunch } from './shell-integration.js'
export type { IntegratedShell } from './shell-integration.js'
export type { TerminalDirectory } from './terminal-directory.js'
export { TERMINAL_OUTPUT_MAX_BYTES, type TerminalOutput, type TerminalConnectionOutput } from './terminal-context.js'
export { parseTerminalContexts, type TerminalContext, type TerminalInfo } from './terminal-context.js'
export type { TerminalCommand, TerminalCommandOutput } from './terminal-commands.js'
import './foundation.js'
import { boot, assertEntriesActivated } from '@deepseek-ai/dsh-app-boot'
import { prepareComposition, type CompositionOptions } from './composition.js'
export type { CompositionOptions } from './composition.js'
export type { ToolCallView, ToolResultView } from '@deepseek-ai/dsh-tools'
export type { PublicJobSnapshot } from '@deepseek-ai/dsh-tool-jobs'
export type { DynamicPlugin, DynamicPackage } from './dynamic-modules.js'
export { AgentRuntime } from './agent.js'
export { createClientTransport, type ClientBootInjections, type ClientTransportPage, type TransportResult, type TransportFailure } from './client-transport.js'
import type {} from '@deepseek-ai/dsh-tool-call-timeout-policy'
import type { ModelProfile } from './model-profile.js'
import { ModelProfileService, ModelCredentials } from './model.js'
export { ModelProfileService, testModelProfile } from './model.js'
export { validateModelProfile, redactModelError, type ModelProfile } from './model-profile.js'
export * from './modules.js'

export interface SessionEvent {
  id: number
  sessionId: string
  timestamp: string
  type: 'user/message' | 'assistant/message' | 'agent/action' | 'agent/status' | 'model/request' | 'harness/event' | 'agent/context' | 'module/mount' | 'module/draft' | 'session/status'
  data: Record<string, unknown>
}

export interface AgentResult {
  text: string
  provider: string
  model: string
  mode: 'model' | 'local'
}

export interface TerminalSessionOptions {
  id?: string
  name?: string
  cwd?: string
  /** Workspace that owns this shell, independent of its restored or later working directory. */
  workspaceRoot?: string
  cols?: number
  rows?: number
  onData?: (data: string, sequence: number) => void
  /** A disconnected display uses the Host xterm to answer terminal protocol queries. */
  connected?: boolean
  onExit?: (exit: { code: number; signal?: number | string }) => void
  /** Previously serialized normal-buffer output; restores display only. */
  restore?: TerminalOutput
  /** Saved local shell directory; an unavailable path falls back to cwd or the workspace. */
  restoreDirectory?: string
  /** Normalized restored output, published before the new process starts. */
  onRestore?: (output: TerminalOutput) => void
}

export interface AppToolDefinition {
  name: string
  description: string
  parameters: ParameterSchemaSpec
  execute(args: Record<string, unknown>, options: { signal?: AbortSignal }): Promise<unknown>
}

export interface AgentStatus {
  phase: 'idle' | 'running' | 'cancelling' | 'completed' | 'cancelled' | 'failed'
  activity?: 'compaction'
  turnId?: string
  error?: string
}
export interface AgentOptions {
  /** Explicit native request and stream-idle timeout; omission retains the original provider defaults. */
  requestTimeoutMs?: number
}

export interface SavedSession {
  id: string
  createdAt: number
  cwd?: string
  eventCount?: number
  title?: string
  live?: boolean
  phase?: AgentStatus['phase']
  activeJobs?: number
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    workspace: WorkspaceService
    session: SessionStore
    model: ModelProfileService
    terminal: TerminalService
    proactive: ProactiveService
    appTools: AppTools
    agent: AgentRuntime
  }

  interface Events {
    /** A display event appended by a live conversation. @mode emit */
    'rove/session-event'(event: SessionEvent): void
    /** A visible terminal changed or closed; call listSessions/readSession for current data. @mode emit */
    'terminal/change'(event: { id: string; kind: 'updated' | 'closed' }): void
    /** A bounded Host event that may enrich the exact live Agent session. @mode emit */
    'rove/proactive-event'(event: import('./proactive.js').ProactiveEvent): void
  }
}

export class WorkspaceService extends Service {
  private readonly launchRoot: string

  constructor(ctx: Context, config: { rootDir?: string } = {}) {
    super(ctx, 'workspace')
    this.launchRoot = resolve(config.rootDir ?? process.cwd())
  }

  /** Calling Agent's recorded directory; agentless deployment calls retain the launch directory. */
  get rootDir() {
    return this.ctx.get('agents')?.currentInitiator()?.session.header.cwd ?? this.launchRoot
  }

  describe() {
    return {
      rootDir: this.rootDir,
      name: basename(this.rootDir) || this.rootDir,
    }
  }
}

export interface TerminalRuntimeOptions {
  commandTimeoutMs?: number
  maxCommandTimeoutMs?: number
  maxOutputBytes?: number
  maxSpillBytes?: number
  terminateGraceMs?: number
  /** Enable shipped Bash, zsh, fish and PowerShell command integration while preserving user startup files. */
  shellIntegration?: boolean
  /** Maximum completed commands retained per visible terminal; defaults to 100. */
  commandHistoryLimit?: number
}
export interface CommandOptions { cwd?: string; signal?: AbortSignal; timeoutMs?: number; env?: Record<string, string> }
export interface CommandResult {
  code: number
  stdout: string
  stderr: string
  signal: string | null
  aborted: boolean
  timedOut: boolean
  truncated: boolean
  stdoutSpillPath?: string
  stderrSpillPath?: string
}

export class TerminalService extends Service {
  static inject = ['workspace', 'subprocess', 'proactive']
  private readonly execution: Required<Omit<TerminalRuntimeOptions, 'shellIntegration' | 'commandHistoryLimit'>>
  private readonly shellIntegration: boolean
  private readonly commandHistoryLimit: number
  private scrollback = 10000
  private readonly sessions = new Map<string, { display: TerminalDisplay; directory(): TerminalDirectory | undefined; inputRevision: number; setConnected(value: boolean): void; write(data: string): Promise<void>; resize(cols: number, rows: number): Promise<void>; close(): Promise<void> }>()

  constructor(ctx: Context, options: TerminalRuntimeOptions = {}) {
    super(ctx, 'terminal')
    this.shellIntegration = options.shellIntegration ?? true
    this.commandHistoryLimit = options.commandHistoryLimit ?? 100
    if (typeof this.shellIntegration !== 'boolean') throw new Error('shellIntegration must be a boolean')
    if (!Number.isInteger(this.commandHistoryLimit) || this.commandHistoryLimit < 1 || this.commandHistoryLimit > 1000) throw new Error('commandHistoryLimit must be between 1 and 1000')
    this.execution = {
      commandTimeoutMs: options.commandTimeoutMs ?? 120000,
      maxCommandTimeoutMs: options.maxCommandTimeoutMs ?? 600000,
      maxOutputBytes: options.maxOutputBytes ?? 65536,
      maxSpillBytes: options.maxSpillBytes ?? 8 * 1024 * 1024,
      terminateGraceMs: options.terminateGraceMs ?? 500,
    }
    for (const [key, value] of Object.entries(this.execution)) {
      if (!Number.isSafeInteger(value) || value <= 0 || value > 2147483647) throw new Error(`${key} must be a positive integer at most 2147483647`)
    }
  }

  /** Execute one foreground command through Harness's managed subprocess provider. */
  async run(command: string, args: string[] = [], options: CommandOptions = {}): Promise<CommandResult> {
    options.signal?.throwIfAborted()
    const initiator = this.ctx.get('agents')?.currentInitiator()
    const workspaceRoot = initiator?.session.header.cwd ?? this.ctx.workspace.rootDir
    const sessionId = initiator?.id
    const reportFailure = (result: Partial<CommandResult> & { error?: unknown } = {}) => {
      const code = result.code
      const timedOut = result.timedOut === true
      const failed = result.error !== undefined || timedOut || result.signal !== null && result.signal !== undefined || (code !== undefined && code !== 0)
      if (!failed || result.aborted === true) return
      const commandText = [command, ...args].map(part => /[\s"'\\]/.test(part) ? JSON.stringify(part) : part).join(' ').slice(0, 512)
      const output = [result.stderr, result.stdout].find(value => typeof value === 'string' && value.trim())
      const detail = result.error instanceof Error ? result.error.message : output?.trim().slice(-2400)
      this.ctx.proactive.observe({
        type: 'terminal.command-failed', source: 'terminal', severity: 'error', workspaceRoot, sessionId,
        summary: `Command failed: ${commandText || command}`,
        ...(detail ? { detail } : {}),
        context: { command: commandText || command, cwd: options.cwd ?? workspaceRoot, ...(code === undefined ? {} : { exitCode: code }),
          ...(result.signal ? { signal: result.signal } : {}), ...(timedOut ? { timedOut: true } : {}), ...(result.truncated ? { outputTruncated: true } : {}) },
        dedupKey: `terminal.command-failed:${workspaceRoot}:${commandText}:${code ?? ''}:${timedOut ? 'timeout' : result.signal ?? ''}:${String(detail ?? '').slice(-400)}`,
      })
    }
    const owner = new AbortController()
    const signal = options.signal ? AbortSignal.any([options.signal, owner.signal]) : owner.signal
    const timeout = deadline(signal, clampTimeout(options.timeoutMs, this.execution.commandTimeoutMs, this.execution.maxCommandTimeoutMs), 'COMMAND_TIMEOUT')
    let handle: SubprocessHandle
    try {
      handle = this.ctx.subprocess.spawn({
        argv: [command, ...args], cwd: options.cwd ?? this.ctx.workspace.rootDir,
        env: options.env, signal: timeout.signal, graceMs: this.execution.terminateGraceMs,
        stdio: { stdin: 'ignore',
          stdout: { maxBytes: this.execution.maxOutputBytes, spill: { maxBytes: this.execution.maxSpillBytes } },
          stderr: { maxBytes: this.execution.maxOutputBytes, spill: { maxBytes: this.execution.maxSpillBytes } },
        },
      })
    } catch (error) {
      const aborted = timeout.signal.aborted && timeoutOf(timeout.signal, 'COMMAND_TIMEOUT') === undefined
      timeout[Symbol.dispose]()
      reportFailure({ error, aborted })
      throw error
    }
    const release = this.ctx.effect(() => async () => {
      owner.abort(new Error('The command owner stopped'))
      handle.terminate()
      await Promise.all([handle.done.catch(() => undefined), handle.waitForExit()])
    })
    try {
      const result = await handle.done
      const stdout = handle.collected.stdout!.readFrom(0)
      const stderr = handle.collected.stderr!.readFrom(0)
      const timedOut = timeoutOf(timeout.signal, 'COMMAND_TIMEOUT') !== undefined
      const output = {
        code: result.exitCode ?? (timedOut ? 124 : 1), stdout: stdout.text, stderr: stderr.text,
        signal: result.signal, timedOut, aborted: timeout.signal.aborted && !timedOut,
        truncated: stdout.lossy || stderr.lossy,
        ...(stdout.spillPath ? { stdoutSpillPath: stdout.spillPath } : {}),
        ...(stderr.spillPath ? { stderrSpillPath: stderr.spillPath } : {}),
      }
      reportFailure(output)
      return output
    } finally {
      timeout[Symbol.dispose]()
      await release()
    }
  }

  /** Set retained scrollback lines for existing and future display terminals; reducing it discards older output. */
  setScrollback(lines: number) {
    if (!Number.isInteger(lines) || lines < 0 || lines > 100000) throw new Error('Scrollback must be between 0 and 100000 lines')
    this.scrollback = lines
    for (const session of this.sessions.values()) session.display.setScrollback(lines)
  }

  /** Open a Host-owned display terminal through Harness's process provider. */
  async openSession(options: TerminalSessionOptions = {}) {
    const id = options.id ?? `terminal-${randomUUID()}`
    if (this.sessions.has(id)) throw new Error('Terminal already exists')
    const workspaceRoot = resolve(options.workspaceRoot ?? this.ctx.workspace.rootDir)
    const ownerAgent = this.ctx.get('agents')?.currentInitiator()
    const { cwd, directoryWarning } = restoreTerminalDirectory(options.restoreDirectory, resolve(options.cwd ?? workspaceRoot))
    const allocation = new AbortController()
    let terminal: SubprocessTerminalHandle | undefined
    let connected = options.connected ?? true
    const display = new TerminalDisplay(id, options.name ?? id, cwd, options.cols ?? 100, options.rows ?? 30,
      () => { this.sessions.get(id)?.directory(); this.ctx.emit('terminal/change', { id, kind: 'updated' }) }, workspaceRoot,
      data => { if (!connected && !allocation.signal.aborted && terminal) void terminal.write(data).catch(error => this.ctx.logger.error(error)) })
    display.setScrollback(this.scrollback)
    let directory: ReturnType<typeof observeTerminalDirectory> | undefined
    const forget = () => {
      if (this.sessions.get(id) !== session) return
      this.sessions.delete(id)
      this.ctx.emit('terminal/change', { id, kind: 'closed' })
    }
    const session = {
      display,
      setConnected(value: boolean) { connected = value },
      directory: () => {
        try { display.observeDirectory(directory?.read()) }
        catch (error) { directory?.dispose(); directory = undefined; this.ctx.logger.warn('Terminal directory observation stopped: %s', error) }
        return display.restartDirectory()
      },
      inputRevision: 0,
      write: async (data: string) => {
        if (!allocation.signal.aborted && display.info().phase === 'ready') {
          session.directory()
          session.inputRevision++
          await terminal!.write(data)
        }
      },
      resize: async (cols: number, rows: number) => {
        if (allocation.signal.aborted) return
        display.resize(cols, rows)
        if (display.info().phase === 'ready') await terminal?.resize(cols, rows)
      },
      close: async () => { await release() },
    }
    this.sessions.set(id, session)
    const onData = (data: Buffer | string) => {
      if (allocation.signal.aborted) return
      const sequence = display.write(data.toString())
      options.onData?.(data.toString(), sequence)
    }
    const onError = (error: unknown) => {
      directory?.dispose()
      this.ctx.logger.error(error)
      if (!allocation.signal.aborted) { display.phase('failed'); options.onExit?.({ code: 1 }) }
      void terminal?.terminate().catch(error => this.ctx.logger.error(error))
    }
    const allocating = (async () => {
      if (options.restore) {
        const output = await display.restore(options.restore)
        allocation.signal.throwIfAborted()
        options.onRestore?.(output)
        display.resize(options.cols ?? 100, options.rows ?? 30)
      }
      const shell = process.env.SHELL ?? (process.platform === 'win32' ? 'powershell.exe' : '/bin/sh')
      let executable: string
      try { executable = await this.ctx.subprocess.resolveExecutable(shell, undefined, allocation.signal) }
      catch (error) {
        allocation.signal.throwIfAborted()
        throw new Error(`Cannot start shell ${shell}: ${error instanceof Error ? error.message : String(error)}`)
      }
      allocation.signal.throwIfAborted()
      const launch = shellIntegrationLaunch(executable, Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)), this.shellIntegration)
      if (launch.shell && launch.nonce) display.integrate(launch.nonce, this.commandHistoryLimit, launch.shell, result => {
        // Visible shell failures are observations. The optional agent-reactions
        // module decides whether they should reach the Agent Inbox.
        const { command } = result
        if (command.status !== 'completed') return
        const failed = command.exitCode !== undefined ? command.exitCode !== 0 : command.succeeded === false
        if (!failed) return
        this.ctx.proactive.observe({
          type: 'terminal.visible-command-failed', source: 'terminal', severity: 'error',
          workspaceRoot, sessionId: ownerAgent?.id,
          summary: `Visible shell command failed: ${command.command}`,
          ...(result.text.trim() ? { detail: result.text } : {}),
          context: { command: command.command, ...(command.cwd ? { cwd: command.cwd } : {}),
            outputTruncated: result.truncated || result.text.length > 4096,
            ...(command.exitCode === undefined ? {} : { exitCode: command.exitCode }),
            ...(command.succeeded === undefined ? {} : { succeeded: command.succeeded }) },
          dedupKey: `terminal.visible-command-failed:${command.id}`,
        })
      })
      terminal = await this.ctx.subprocess.spawnTerminal({
        argv: launch.argv, cwd,
        // The visible user shell retains its launch environment. Agent command
        // executions continue to use the provider's scrubbed ambient defaults.
        env: launch.env,
        term: 'xterm-256color', rows: options.rows ?? 30, cols: options.cols ?? 100,
        graceMs: this.execution.terminateGraceMs, signal: allocation.signal,
      })
      allocation.signal.throwIfAborted()
      try { directory = observeTerminalDirectory(terminal.pid) }
      catch (error) { this.ctx.logger.warn('Terminal directory observation is unavailable: %s', error) }
      session.directory()
      terminal.output.on('data', onData)
      terminal.output.on('error', onError)
      display.phase('ready')
      void terminal.done.then(outcome => {
        directory?.dispose()
        if (!allocation.signal.aborted) {
          display.phase('exited')
          options.onExit?.({ code: outcome.exitCode ?? 1, signal: outcome.signal ?? undefined })
        }
        // The provider releases the process. Its screen remains readable until
        // the user closes the tab, including a shell that exited with an error.
        return terminal!.terminate()
      }).catch(onError)
      return { id, pty: true, ...(directoryWarning ? { directoryWarning } : {}) }
    })()
    // Keep cleanup owned until the provider has joined the complete process
    // range, including when the ID has already been reused by a new terminal.
    const release = this.ctx.effect(() => async () => {
      allocation.abort(new Error('Terminal closed during startup'))
      forget()
      display.dispose()
      await allocating.catch(() => undefined)
      directory?.dispose()
      if (terminal) {
        await terminal.terminate()
        terminal.output.off('data', onData)
        terminal.output.off('error', onError)
      }
    })
    try { return await allocating }
    catch (error) { await release(); throw error }
  }

  async writeSession(id: string, data: string): Promise<void> {
    await this.sessions.get(id)?.write(data)
  }

  /**
   * Send one bounded input after the consumer's operation policy settles.
   * Reject if the shell is replaced, exits, or receives other input while awaiting authorization.
   * The receipt confirms the provider write, never command completion.
   */
  async sendInput(id: string, data: string, authorize: () => Promise<void>, signal?: AbortSignal) {
    signal?.throwIfAborted()
    if (!data.length || data.length > 65536) throw new Error('Terminal input must contain 1–65536 characters')
    const session = this.sessions.get(id)
    if (!session || session.display.info().phase !== 'ready') throw new Error('This terminal is closed or not ready for input')
    const revision = session.inputRevision
    await authorize()
    signal?.throwIfAborted()
    if (this.sessions.get(id) !== session || session.display.info().phase !== 'ready') throw new Error('The terminal closed or restarted while input was awaiting authorization')
    if (session.inputRevision !== revision) throw new Error('The terminal received other input while awaiting authorization. Read its current screen before retrying.')
    await session.write(data)
    return { terminalId: id, terminalName: session.display.info().name, status: 'sent' as const,
      message: 'Input sent to the current foreground application. This is not a command-completion receipt. Read terminal_commands/terminal_command or terminal_screen to observe the result.' }
  }

  async resizeSession(id: string, cols: number, rows: number): Promise<void> {
    await this.sessions.get(id)?.resize(cols, rows)
  }

  /** Resolve after Harness has terminated and joined the owned process range. */
  async closeSession(id: string): Promise<void> {
    await this.sessions.get(id)?.close()
  }

  /** List the calling workspace's terminals, including retained exited tabs; an explicit directory selects another workspace. */
  listSessions(workspaceRoot = this.ctx.workspace.rootDir): TerminalInfo[] {
    return [...this.sessions.values()].filter(session => session.display.info().workspaceRoot === workspaceRoot)
      .map(session => { session.directory(); return session.display.info() })
  }

  /** Inspect an exact terminal identity without changing its workspace or working directory. */
  sessionInfo(id: string): TerminalInfo {
    const session = this.sessions.get(id)
    if (!session) throw new Error('This terminal is closed')
    session.directory()
    return session.display.info()
  }

  /** Last restart directory: Linux process cwd, or PowerShell's explicitly attributed filesystem-location report. */
  snapshotDirectory(id: string): TerminalDirectory | undefined {
    const session = this.sessions.get(id)
    if (!session) throw new Error('This terminal is closed')
    return session.directory()
  }

  /** Serialize bounded normal-buffer output for application restoration; does not retain a process. */
  async snapshotSession(id: string): Promise<TerminalOutput> {
    const session = this.sessions.get(id)
    if (!session) throw new Error('This terminal is closed')
    return session.display.snapshot()
  }

  /** Serialize live display state at a parsed output position for reconnecting presentation. */
  async connectSession(id: string) {
    const session = this.sessions.get(id)
    if (!session) throw new Error('This terminal is closed')
    return session.display.connectionSnapshot()
  }

  /** Let the Host parser answer protocol queries while no browser is connected. */
  setSessionConnected(id: string, connected: boolean) {
    this.sessions.get(id)?.setConnected(connected)
  }

  /** Read a bounded, parsed screen snapshot. Does not consume output or send input. */
  async readSession(id: string, maxLines = 100) {
    const session = this.sessions.get(id)
    if (!session) throw new Error('This terminal is closed')
    session.directory()
    return session.display.read(undefined, maxLines)
  }

  /** List bounded shell-reported command metadata without consuming terminal output. */
  async listCommands(id: string) {
    const session = this.sessions.get(id)
    if (!session) throw new Error('This terminal is closed')
    return session.display.listCommands()
  }

  /** Capture one running or completed command and its bounded parsed output. */
  async readCommand(id: string, commandId: string) {
    const session = this.sessions.get(id)
    if (!session) throw new Error('This terminal is closed')
    session.directory()
    return session.display.readCommand(commandId)
  }

  /** Capture user-selected text with the terminal's current identity and location provenance. */
  async captureSelection(id: string, text: string) {
    const session = this.sessions.get(id)
    if (!session) throw new Error('This terminal is closed')
    session.directory()
    return session.display.read(text)
  }

  renameSession(id: string, name: string): void {
    const session = this.sessions.get(id)
    if (!session) throw new Error('This terminal is closed')
    session.display.rename(name)
  }

}


export interface RoveRuntime {
  ctx: Context
  /** Resolved application data directory used by the launched composition. */
  dataHome: string
  diagnostics: RuntimeDiagnostics
  /** Open the initial conversation and its saved modules once, after app configuration. */
  startSession(): Promise<void>
  stopModules(): Promise<string[]>
  dispose(): Promise<void>
}

export interface RoveRuntimeOptions {
  rootDir?: string
  /** Absolute application data directory shared across projects; omission retains the project's .rove directory. Existing data is not moved. */
  dataHome?: string
  resumeSessionId?: string
  profile?: ModelProfile | null
  deferSessionStart?: boolean
  modules?: ModuleRuntimeOptions
  agent?: AgentOptions
  terminal?: TerminalRuntimeOptions
  proactive?: import('./proactive.js').ProactiveOptions
  composition?: CompositionOptions
  prepare?: (ctx: Context) => void
}

export async function createRoveRuntime(options: RoveRuntimeOptions = {}): Promise<RoveRuntime> {
  let ctx: Context | undefined
  let diagnostics: RuntimeDiagnostics | undefined
  let composition: Awaited<ReturnType<typeof prepareComposition>> | undefined
  const builtins = {
    'rove-workspace': WorkspaceService, 'rove-model': ModelProfileService,
    'rove-credentials': ModelCredentials, 'rove-timer': TimerService,
    'rove-proactive': ProactiveService,
    'rove-system': SystemService, 'rove-views': ModuleViews,
    'rove-terminal': TerminalService, 'rove-sessions': SessionStore,
    'rove-modules': ModuleRegistry, 'rove-tools': AppTools,
    'rove-workspace-tools': workspaceTools, 'rove-module-tools': moduleTools,
    'rove-inspect-providers': harnessInspection,
    'rove-agent': AgentRuntime, 'rove-dynamic-modules': DynamicModules,
  }
  try {
    const rootDir = resolve(options.rootDir ?? process.cwd())
    if (options.dataHome !== undefined && (!isAbsolute(options.dataHome) || options.dataHome.includes('\0'))) {
      throw new Error('Application data home must be an absolute directory path')
    }
    const dataHome = resolve(options.dataHome ?? join(rootDir, '.rove'))
    const settingsPath = options.composition?.settingsPath ?? join(dataHome, 'settings.json')
    const settingsDirectory = dirname(settingsPath)
    const userPresetRoot = join(settingsDirectory, 'agent-presets-v2')
    composition = await prepareComposition(options.composition, rootDir)
    const preparedComposition = composition
    ctx = await boot('rove', composition.rootConfig, composition.patches(), host => {
      ctx = host
      // Original protocol shutdown can dispose the root directly. Its launcher
      // resources belong to that same root, including during failed startup.
      host.effect(() => () => preparedComposition.dispose())
      diagnostics = new RuntimeDiagnostics(host)
      host.provide('roveLaunch', { ...options, rootDir, dataHome,
        skillHome: join(homedir(), '.rove'),
        presetRoot: fileURLToPath(new URL('../config/presets', import.meta.url)),
        userPresetRoot,
        bundledSkillDir: join(dirname(createRequire(import.meta.url).resolve('@deepseek-ai/dsh-agent-presets/package.json')), 'presets/cordis/skills'),
        credentialsPath: options.composition?.settingsPath || options.dataHome ? join(settingsDirectory, '.credentials.yaml') : undefined,
        settingsPath })
      Object.assign(host.loader.builtins, builtins)
      options.prepare?.(host)
    })
    const missing = ['workspace', 'session', 'terminal', 'model']
      .filter(name => ctx!.get(name) === undefined)
    if (missing.length) throw new Error(`Rove profile ${composition.profile.dir} does not provide required services: ${missing.join(', ')}`)
    // Include mounts siblings concurrently. Re-run the original registries'
    // activation audit after nested Includes settle: their incremental path
    // logs bad late contributors instead of rejecting application startup.
    for (const entry of ctx.loader.entries()) {
      if (['@deepseek-ai/dsh-typert-loader', '@deepseek-ai/dsh-client-modules'].includes(entry.options.name)) {
        await entry.fiber?.restart()
      }
    }
    await assertEntriesActivated(ctx, 'rove')
    await composition.watch(ctx)
    const active = ctx
    const prepared = composition
    let starting: Promise<void> | undefined
    let sessionStarted = false
    let disposal: Promise<void> | undefined
    const startSession = () => {
      if (disposal) return Promise.reject(new Error('The runtime is closing'))
      if (!active.get('agent')) return Promise.reject(new Error('Conversation providers are unavailable in this profile'))
      return starting ??= (async () => {
        const migration = await migrateUserPresets(join(settingsDirectory, 'agent-presets'), userPresetRoot)
        for (const warning of migration?.warnings ?? []) {
          active.logger.warn(`Preset migration: ${warning.file}: ${warning.message} Review ${migration!.reportPath}`)
        }
        await active.agent.open(options.resumeSessionId !== undefined)
        sessionStarted = true
        await active.agents.withInitiator(active.agent.native(), async () => {
          await active.session.append('session/status', { status: 'started', workspace: active.workspace.rootDir })
        })
      })()
    }
    if (!options.deferSessionStart) await startSession()
    return {
      ctx,
      dataHome,
      diagnostics: diagnostics!,
      startSession,
      async stopModules() {
        const results = await Promise.allSettled([active.modules.stopAll(), active.dynamicModules.stopAll()])
        const errors = results.flatMap(result => result.status === 'rejected' ? [result.reason] : [])
        if (errors.length) throw new AggregateError(errors, 'Some modules could not stop')
        return results.flatMap(result => result.status === 'fulfilled' ? result.value : [])
      },
      dispose() {
        return disposal ??= (async () => {
          try {
            // A failed startup still needs its partially opened owners drained.
            await starting?.catch(() => undefined)
            if (active.fiber.state !== FiberState.DISPOSED && active.fiber.state !== FiberState.UNLOADING) {
              // Original dependency teardown may already have removed these
              // native adapters while the application itself remains usable.
              await active.get('agent')?.shutdown()
              await active.get('modules')?.shutdown()
              if (sessionStarted) await active.get('session')?.append('session/status', { status: 'stopped' })
            }
          } finally {
            await active.fiber.dispose()
            // The original registry prunes disposed subtrees when observed.
            // Observe after teardown so the final Host releases its history.
            livePresetMounts()
            await prepared.dispose()
          }
        })()
      },
    }
  } catch (error) {
    await ctx?.fiber.dispose()
    livePresetMounts()
    await composition?.dispose()
    throw error
  }
}

