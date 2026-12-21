import { validateRetentionSettings, type RetentionSettings, type RetentionStatus } from '../shared/document-retention.js'
import type { DocumentRepository } from './documents.js'

/** Module-owned scheduling only. Original repository operations retain every
 * preview, admission, journal, path/policy check and unlink. */
export class DocumentRetention {
  private settings: RetentionSettings
  private generation = 0
  private disposed = false
  private changing = false
  private timer?: ReturnType<typeof setTimeout>
  private pending?: Promise<RetentionStatus>
  private state: RetentionStatus = { phase: 'disabled', historyVersions: 0, trashEntries: 0, bytes: 0, protectedTrash: 0 }
  constructor(private readonly repository: DocumentRepository, settings: RetentionSettings) {
    validateRetentionSettings(settings); this.settings = { ...settings }; this.schedule(30000)
  }
  getStatus() { return structuredClone(this.state) }
  private enabled() { return this.settings.historyEnabled || this.settings.trashEnabled || this.settings.restoredEnabled }
  private schedule(delay = 86400000) {
    clearTimeout(this.timer)
    if (this.disposed || this.changing || !this.enabled()) { delete this.state.nextRunAt; this.state.phase = 'disabled'; return }
    this.state = { ...this.state, phase: this.state.phase === 'disabled' ? 'waiting' : this.state.phase, nextRunAt: new Date(Date.now() + delay).toISOString() }
    this.timer = setTimeout(() => { void this.run() }, delay)
  }
  async configure(value: RetentionSettings, foldersChanged = false) {
    validateRetentionSettings(value)
    if (!foldersChanged && JSON.stringify(value) === JSON.stringify(this.settings)) { if (this.changing) await this.pending; return }
    const generation = ++this.generation
    this.changing = true; clearTimeout(this.timer); this.settings = { ...value }
    await this.pending
    if (generation !== this.generation || this.disposed) return
    this.changing = false
    this.state = { phase: this.enabled() ? 'waiting' : 'disabled', historyVersions: 0, trashEntries: 0, bytes: 0, protectedTrash: 0 }
    this.schedule(1000)
  }
  run(): Promise<RetentionStatus> {
    if (this.disposed || this.changing || !this.enabled()) return Promise.resolve(this.getStatus())
    if (this.pending) return this.pending
    clearTimeout(this.timer)
    const generation = this.generation, settings = { ...this.settings }
    const check = () => { if (this.disposed || this.changing || generation !== this.generation) throw new Error('The editor stopped.') }
    this.state = { phase: 'running', historyVersions: 0, trashEntries: 0, bytes: 0, protectedTrash: 0 }
    this.pending = this.repository.runRetention(settings, check, value => { check(); this.state = { ...this.state, ...value } }).then(result => {
      check(); this.state = { ...result, phase: result.error ? 'attention' : 'ready', ...(!result.error ? { completedAt: new Date().toISOString() } : {}) }
      return this.getStatus()
    }).catch(error => {
      if (generation === this.generation && !this.disposed) this.state = { ...this.state, phase: 'attention', error: error instanceof Error ? error.message : String(error) }
      return this.getStatus()
    }).finally(() => {
      this.pending = undefined
      if (generation === this.generation && !this.disposed) this.schedule(this.state.more && !this.state.error ? 60000 : 86400000)
    })
    return this.pending
  }
  async dispose() {
    this.disposed = true; this.generation++; clearTimeout(this.timer); await this.pending
    delete this.state.nextRunAt; this.state.phase = 'disabled'
  }
}
