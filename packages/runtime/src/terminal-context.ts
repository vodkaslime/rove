import headless from '@xterm/headless'
import serialize from '@xterm/addon-serialize'
import { randomUUID } from 'node:crypto'
import { isAbsolute } from 'node:path'
import { TerminalCommands, terminalTail, type TerminalCommandOutput } from './terminal-commands.js'
import type { TerminalDirectory } from './terminal-directory.js'
import type { IntegratedShell } from './shell-integration.js'
import { TERMINAL_OUTPUT_MAX_BYTES, type TerminalOutput, type TerminalConnectionOutput } from './terminal-output.js'
export { TERMINAL_OUTPUT_MAX_BYTES, type TerminalOutput, type TerminalConnectionOutput } from './terminal-output.js'

const { Terminal } = headless
import { TERMINAL_CONTEXT_MAX_CHARS, type TerminalInfo, type TerminalContext } from './terminal-capture.js'
export { TERMINAL_CONTEXT_MAX_CHARS, TERMINAL_CONTEXT_MAX_ITEMS, parseTerminalContexts, type TerminalInfo, type TerminalContext } from './terminal-capture.js'

/** Read-only screen projection using the same terminal library as the desktop. */
export class TerminalDisplay {
  private readonly terminal: InstanceType<typeof Terminal>
  private readonly waiters = new Set<() => void>()
  private pending = Promise.resolve()
  private sequence = 0
  private parsedSequence = 0
  private disposed = false
  private timer?: ReturnType<typeof setTimeout>
  private state: TerminalInfo
  private commands?: TerminalCommands
  private integratedShell?: IntegratedShell
  private shellDirectory?: TerminalDirectory
  private readonly serializer = new serialize.SerializeAddon()

  constructor(id: string, name: string, cwd: string, cols: number, rows: number, private readonly changed: () => void, workspaceRoot?: string, reply?: (data: string) => void) {
    this.state = { id, name, initialCwd: cwd, phase: 'starting', revision: 0, ...(workspaceRoot === undefined ? {} : { workspaceRoot }) }
    this.terminal = new Terminal({ cols, rows, scrollback: 10000, allowProposedApi: true })
    if (reply) this.terminal.onData(reply)
    // The addon uses the shared buffer API; headless omits browser-only methods.
    this.serializer.activate(this.terminal as unknown as import('@xterm/xterm').Terminal)
    this.terminal.parser.registerOscHandler(7, data => {
      try {
        const uri = new URL(data)
        const path = decodeURIComponent(uri.pathname)
        if (uri.protocol === 'file:' && !uri.username && !uri.password && !uri.search && !uri.hash
          && uri.hostname.length <= 255 && path.length <= 8192 && !/[\x00-\x1f]/.test(path)) {
          this.state.reportedDirectory = { host: uri.hostname, path }
        }
      } catch { /* Malformed shell reports do not change the known location. */ }
      return true
    })
  }

  info(): TerminalInfo { return { ...structuredClone(this.state), ...(this.commands?.active ? { shellIntegration: this.integratedShell } : {}) } }
  /** Retain a process observation without interpreting output as a local path. */
  observeDirectory(directory: TerminalDirectory | undefined) { if (directory) this.state.observedDirectory = directory }
  /** Keep PowerShell's last filesystem-location report distinct from its kernel process directory. */
  restartDirectory(): TerminalDirectory | undefined {
    const directory = this.integratedShell === 'pwsh' ? this.shellDirectory : this.state.observedDirectory
    return directory && { ...directory }
  }
  /** Serialize the normal buffer with xterm's addon, excluding application modes and alternate screens. */
  async snapshot(): Promise<TerminalOutput> {
    const { sequence: _, ...output } = await this.serialize(false)
    return output
  }
  /** Repaint a connected browser from parsed state without replaying shell input. */
  async connectionSnapshot(): Promise<TerminalConnectionOutput> {
    return this.serialize(true)
  }
  private async serialize(live: boolean): Promise<TerminalConnectionOutput> {
    await this.pending
    if (this.disposed) throw new Error('This terminal is closed')
    let lines = this.terminal.options.scrollback ?? 10000
    let data: string
    let truncated = false
    do {
      data = this.serializer.serialize({ scrollback: lines, excludeAltBuffer: !live, excludeModes: !live })
      if (Buffer.byteLength(data) <= TERMINAL_OUTPUT_MAX_BYTES) break
      if (lines === 0) throw new Error('The terminal screen exceeds the saved output limit')
      lines = Math.floor(lines / 2); truncated = true
    } while (true)
    return { data, cols: this.terminal.cols, rows: this.terminal.rows, capturedAt: new Date().toISOString(), truncated, sequence: this.parsedSequence }
  }
  /** Parse stored output before publishing it; raw control requests never reach the new shell or browser. */
  async restore(output: TerminalOutput): Promise<TerminalOutput> {
    this.terminal.resize(output.cols, output.rows)
    this.write(output.data)
    await this.pending
    delete this.state.reportedDirectory
    if (this.terminal.buffer.active.type === 'alternate') { this.write('\u001b[?1049l'); await this.pending }
    const buffer = this.terminal.buffer.normal
    let last = buffer.length - 1
    while (last > buffer.baseY && !buffer.getLine(last)?.translateToString(true).trim()) last--
    const row = Math.max(buffer.cursorY, last - buffer.baseY) + 1
    this.write(`\u001b[0m\u001b[?6l\u001b[r\u001b[${row};1H\r\n[Previous terminal output restored. A new shell starts below.]\r\n`)
    const restored = await this.snapshot()
    return { ...restored, capturedAt: output.capturedAt, truncated: output.truncated || restored.truncated }
  }
  /** Install the shell's original OSC projection before its first output arrives. */
  integrate(nonce: string, historyLimit: number, shell: IntegratedShell = 'bash', finished?: (result: TerminalCommandOutput) => void) {
    this.integratedShell = shell
    this.commands = new TerminalCommands(this.terminal, nonce, historyLimit, path => {
      this.state.reportedDirectory = { host: '', path }
      if (shell === 'pwsh' && isAbsolute(path)) this.shellDirectory = { path, capturedAt: new Date().toISOString(), source: 'powershell' }
    }, shell === 'pwsh', finished)
  }
  async listCommands() { await this.pending; if (this.disposed) throw new Error('This terminal is closed'); return this.commands?.list() ?? [] }
  async readCommand(id: string): Promise<TerminalContext> {
    await this.pending
    if (this.disposed) throw new Error('This terminal is closed')
    if (!this.commands) throw new Error('Command history is unavailable for this shell')
    const result = this.commands.read(id)
    const prefix = `$ ${result.command.command}\n`
    const output = terminalTail(result.text, TERMINAL_CONTEXT_MAX_CHARS - prefix.length)
    return { captureId: randomUUID(), terminal: this.info(), capturedAt: new Date().toISOString(), kind: 'command', command: result.command,
      text: prefix + output, truncated: result.truncated || output.length < result.text.length, buffer: result.buffer,
      cols: this.terminal.cols, rows: this.terminal.rows }
  }
  rename(name: string) {
    if (typeof name !== 'string' || !name.trim() || name.length > 80) throw new Error('Enter a terminal name (up to 80 characters)')
    this.state.name = name.trim(); this.notify()
  }
  phase(phase: TerminalInfo['phase']) {
    this.state.phase = phase; this.notify()
    if (phase === 'exited' || phase === 'failed') void this.pending.then(() => { if (!this.disposed) { this.commands?.finish(); this.notify() } })
  }
  resize(cols: number, rows: number) { if (!this.disposed) { this.terminal.resize(cols, rows); this.notify() } }
  /** Apply the retained-line limit to this existing parser without replacing its shell. */
  setScrollback(lines: number) {
    if (!this.disposed) { this.terminal.options.scrollback = lines; this.state.revision++; this.notify() }
  }
  write(data: string) {
    const sequence = ++this.sequence
    if (this.disposed) return sequence
    this.pending = new Promise<void>(resolve => {
      this.waiters.add(resolve)
      this.terminal.write(data, () => {
        this.waiters.delete(resolve)
        if (!this.disposed) { this.parsedSequence = sequence; this.state.revision++; this.notify() }
        resolve()
      })
    })
    return sequence
  }
  private notify() {
    if (this.disposed || this.timer) return
    this.timer = setTimeout(() => { this.timer = undefined; if (!this.disposed) this.changed() }, 100)
    this.timer.unref()
  }
  async read(selection?: string, maxLines = 100): Promise<TerminalContext> {
    if (!Number.isInteger(maxLines) || maxLines < 1 || maxLines > 200) throw new Error('Read between 1 and 200 terminal lines')
    if (selection !== undefined && (typeof selection !== 'string' || selection.length > 1024 * 1024)) throw new Error('Invalid terminal selection')
    await this.pending
    if (this.disposed) throw new Error('This terminal is closed')
    const buffer = this.terminal.buffer.active
    let end = buffer.length
    while (end > buffer.baseY + buffer.cursorY + 1 && !buffer.getLine(end - 1)?.translateToString(true).trim()) end--
    const start = Math.max(0, end - maxLines)
    const lines: string[] = []
    for (let index = start; index < end; index++) lines.push(buffer.getLine(index)?.translateToString(true) ?? '')
    const full = selection ?? lines.join('\n').trimEnd()
    let text = selection === undefined ? full.slice(-TERMINAL_CONTEXT_MAX_CHARS) : full.slice(0, TERMINAL_CONTEXT_MAX_CHARS)
    if (/^[\uDC00-\uDFFF]/.test(text)) text = text.slice(1)
    if (/[\uD800-\uDBFF]$/.test(text)) text = text.slice(0, -1)
    return { captureId: randomUUID(), terminal: this.info(), capturedAt: new Date().toISOString(), kind: selection === undefined ? 'screen' : 'selection',
      text, truncated: full.length > text.length || (selection === undefined && start > 0), buffer: buffer.type,
      cols: this.terminal.cols, rows: this.terminal.rows }
  }
  dispose() {
    this.disposed = true
    clearTimeout(this.timer)
    for (const resolve of this.waiters) resolve()
    this.waiters.clear()
    this.commands?.dispose()
    this.serializer.dispose()
    this.terminal.dispose()
  }
}
