import type { IMarker, Terminal } from '@xterm/headless'
import { randomUUID } from 'node:crypto'

/** Shell-reported command metadata; terminal output never grants operation authority. */
export interface TerminalCommand {
  id: string
  command: string
  cwd?: string
  startedAt: string
  endedAt?: string
  status: 'running' | 'completed' | 'interrupted'
  exitCode?: number
  /** PowerShell's reported success/failure; its integration does not expose the native exit code. */
  succeeded?: boolean
}

export interface TerminalCommandOutput {
  command: TerminalCommand
  text: string
  truncated: boolean
  buffer: 'normal' | 'alternate'
}

interface RunningCommand {
  info: TerminalCommand
  marker: IMarker
  column: number
}

/** Decode VS Code's property/command escaping without treating shell text as code. */
function decode(value: string): string {
  return value.replace(/\\x([0-9a-f]{2})|\\\\/gi, (_match, byte: string | undefined) => byte ? String.fromCharCode(parseInt(byte, 16)) : '\\')
}

/** Bound terminal text without cutting a surrogate pair. */
export function terminalTail(text: string, limit: number): string {
  const tail = text.slice(-limit)
  return /^[\uDC00-\uDFFF]/.test(tail) ? tail.slice(1) : tail
}

/** Command projection over xterm's parsed OSC 633 events and owned scrollback markers. */
export class TerminalCommands {
  private pending?: string
  private current?: RunningCommand
  private cwd?: string
  private readonly history: TerminalCommandOutput[] = []
  private readonly handler: { dispose(): void }
  active = false

  constructor(private readonly terminal: Terminal, private readonly nonce: string, private readonly limit: number,
    private readonly directory: (path: string) => void, private readonly successStatus = false,
    private readonly finished?: (result: TerminalCommandOutput) => void) {
    this.handler = terminal.parser.registerOscHandler(633, data => this.accept(data))
  }

  private accept(data: string): boolean {
    const [code, ...fields] = data.split(';')
    if (code === 'P' && fields[0] === 'HasRichCommandDetection=True') this.active = true
    if (code === 'P' && fields[0]?.startsWith('Cwd=')) {
      const cwd = decode(fields[0].slice(4))
      if (cwd.length > 0 && cwd.length <= 8192 && !cwd.includes('\0')) { this.cwd = cwd; this.directory(cwd) }
    }
    if (code === 'E') {
      const command = fields.length === 2 && fields[1] === this.nonce && fields[0]!.length <= 16384 ? decode(fields[0]!) : undefined
      this.pending = command && command.length <= 4096 ? command : undefined
    }
    if (code === 'C' && this.pending) {
      this.finish(undefined, true)
      const marker = this.terminal.registerMarker(0)
      if (marker && this.terminal.buffer.active.type === 'normal') {
        this.current = { marker, column: this.terminal.buffer.active.cursorX,
          info: { id: randomUUID(), command: this.pending, ...(this.cwd ? { cwd: this.cwd } : {}), startedAt: new Date().toISOString(), status: 'running' } }
      }
      this.pending = undefined
    }
    if (code === 'D') {
      const exitCode = fields.length === 1 && /^\d{1,3}$/.test(fields[0]!) && Number(fields[0]) <= 255 ? Number(fields[0]) : undefined
      this.finish(exitCode, false)
      this.pending = undefined
    }
    return true
  }

  private output(current: RunningCommand): TerminalCommandOutput {
    const buffer = this.terminal.buffer.active
    const end = buffer.baseY + buffer.cursorY
    const marker = buffer.type === 'normal' && !current.marker.isDisposed ? current.marker.line : -1
    const start = Math.max(0, marker, end - 199)
    const lines: string[] = []
    for (let row = start; row <= end; row++) {
      const from = row === marker ? current.column : 0
      lines.push(buffer.getLine(row)?.translateToString(true, from, row === end ? buffer.cursorX : undefined) ?? '')
    }
    const full = lines.join('\n').trimEnd()
    const text = terminalTail(full, 16000)
    return { command: { ...current.info }, text, truncated: marker < 0 || start > marker || full.length > text.length, buffer: buffer.type }
  }

  /** Settle a command when its shell marker arrives or the shell ends unexpectedly. */
  finish(exitCode?: number, interrupted = true) {
    const current = this.current
    if (!current) return
    const result = this.successStatus
      ? exitCode === 0 || exitCode === 1 ? { succeeded: exitCode === 0 } : {}
      : exitCode === undefined ? {} : { exitCode }
    current.info = { ...current.info, endedAt: new Date().toISOString(), status: interrupted ? 'interrupted' : 'completed', ...result }
    const output = this.output(current)
    this.history.push(output)
    if (this.history.length > this.limit) this.history.shift()
    if (this.finished) {
      try { this.finished(structuredClone(output)) }
      catch { /* Observation callbacks must never disrupt shell parsing. */ }
    }
    current.marker.dispose()
    this.current = undefined
  }

  list(): TerminalCommand[] { return [...this.history.map(entry => ({ ...entry.command })), ...(this.current ? [{ ...this.current.info }] : [])] }

  read(id: string): TerminalCommandOutput {
    if (this.current?.info.id === id) return this.output(this.current)
    const found = this.history.find(entry => entry.command.id === id)
    if (!found) throw new Error('This command is no longer available in terminal history')
    return structuredClone(found)
  }

  dispose() { this.handler.dispose(); this.current?.marker.dispose(); this.current = undefined; this.history.length = 0 }
}
