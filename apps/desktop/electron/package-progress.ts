import { stripVTControlCharacters } from 'node:util'
import { redactModelError } from '@rove/runtime/model-profile'
import { en, type MessageKey, type MessageArgs } from '@rove/runtime/i18n'
import { formatDesktopMessage } from '@rove/harness-desktop/locale'
import type { DesktopProjectMutation } from '@rove/harness-desktop/project-manager'

type Phase = 'preparing' | 'installing' | 'checking' | 'activating' | 'restarting' | 'completed' | 'failed'
export interface PackageProgressSnapshot {
  operation: string
  /** Optional owned copy descriptor; operation and installer diagnostics remain stable. */
  message?: { key: MessageKey; values: Record<string, string> }
  phase: Phase
  startedAt: number
  finishedAt?: number
  /** True only once an actual package operation starts; ordinary launch stays compact. */
  setup?: boolean
  output: string
  error?: string
}

/** Bounded presentation of the original installer's output; owns no transaction or process. */
export class PackageProgress {
  private state: PackageProgressSnapshot | undefined
  private pending = ''
  private droppingLine = false
  constructor(private readonly secret: () => string | undefined = () => process.env.ROVE_API_KEY) {}

  private clean(value: unknown) {
    return redactModelError(stripVTControlCharacters(value instanceof Error ? value.message : String(value)), this.secret(), Infinity)
      .replace(/(https?:\/\/)[^\s/@]+:[^\s/@]+@/gi, '$1[redacted]@')
      .replace(/((?:_authToken|api[_-]?key|authorization|npm[_-]?token|password)\s*[=:]\s*)(?:Bearer\s+)?[^\s]+/gi, '$1[redacted]')
  }

  begin(operation: string) {
    this.pending = ''; this.droppingLine = false
    this.state = { operation: this.clean(operation).slice(0, 256), phase: 'preparing', startedAt: Date.now(), output: '' }
  }

  beginMessage<K extends MessageKey>(key: K, ...[params]: MessageArgs<K>) {
    const values = Object.fromEntries(Object.entries(params ?? {}).map(([name, value]) => [name, this.clean(value).slice(0, 256)]))
    this.begin(formatDesktopMessage(en[key], values))
    this.state!.message = { key, values }
  }

  beginMutation(mutation: DesktopProjectMutation) {
    switch (mutation.type) {
      case 'profile-refresh': return this.beginMessage('Apply core configuration')
      case 'plugin-archive': return this.beginMessage('Install local plugin package')
      case 'plugin-add': return this.beginMessage('Install {package}', { package: mutation.spec })
      case 'plugin-update': return this.beginMessage('Update {package} to {version}', { package: mutation.name, version: mutation.version })
      case 'plugin-remove': return this.beginMessage('Remove {package}', { package: mutation.name })
    }
  }

  phase(phase: Exclude<Phase, 'completed' | 'failed'>) {
    if (this.state && !this.state.finishedAt) {
      this.state.phase = phase
      if (phase === 'installing' || phase === 'checking' || phase === 'activating') this.state.setup = true
    }
  }

  append(chunk: string) {
    if (!this.state || this.state.finishedAt) return
    // Complete lines keep credentials split across stdout chunks out of the UI.
    const lines = (this.pending + chunk).split(/[\r\n]/)
    this.pending = lines.pop()!
    for (const line of lines) {
      if (this.droppingLine) { this.droppingLine = false; continue }
      this.line(line)
    }
    if (this.pending.length > 8192) {
      this.pending = ''; this.droppingLine = true
      this.line('[A package-manager output line exceeded the display limit.]')
    }
  }

  private line(value: string) {
    if (!this.state) return
    const line = this.clean(value)
    if (line.trim()) this.state.output = (this.state.output + line + '\n').slice(-65536)
  }

  finish(error?: unknown) {
    if (!this.state) return
    if (!this.droppingLine) this.line(this.pending)
    this.pending = ''; this.droppingLine = false
    this.state.finishedAt = Date.now()
    this.state.phase = error === undefined ? 'completed' : 'failed'
    if (error !== undefined) this.state.error = this.clean(error).slice(0, 2000)
  }

  read(): PackageProgressSnapshot | null {
    return this.state ? { ...this.state } : null
  }
}
