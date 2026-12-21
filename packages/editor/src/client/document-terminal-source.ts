import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { Request } from './controller.js'
import { validateTerminalOutput, type TerminalOutputBinding, type TerminalOutputCapture } from '../shared/document-terminal.js'

export interface TerminalOutputSources { root: string; workspaceId: string; terminals: { id: string; name: string }[]; filters: { key: string; name: string }[] }
export interface TerminalOutputCommand { id: string; command: string; status: string }
export interface TerminalOutputState { value?: TerminalOutputCapture; loading: boolean; error: string }
interface Observation { binding: TerminalOutputBinding; store: ReturnType<typeof createSnapshotStore<TerminalOutputState>>; users: number; generation: number; timer?: ReturnType<typeof setTimeout>; work?: Promise<void> }

/** Bounded read subscriptions owned by the original module, never a document writer. */
export class DocumentTerminalSource {
  private readonly observations = new Map<string, Observation>()
  private closed = false
  constructor(readonly scope: { workspaceId: string; root: string; type: string; name: string }, private readonly request: Request, private readonly interval = 1500) {}
  isActive() { return !this.closed }
  private requireActive() { if (this.closed) throw new Error('The output module stopped.') }
  async list() {
    this.requireActive(); const result = await this.request<TerminalOutputSources>('list'); this.requireActive()
    if (result.root !== this.scope.root || result.workspaceId !== this.scope.workspaceId) throw new Error('The terminal output belongs to a different source.')
    return result
  }
  async commands(terminalId: string) { this.requireActive(); const value = await this.request<TerminalOutputCommand[]>('commands', { terminalId }); this.requireActive(); return value }
  async read(binding: TerminalOutputBinding) {
    this.requireActive(); const value = await this.request<unknown>('read', { ...binding }); this.requireActive()
    return validateTerminalOutput(value, this.scope.root, binding)
  }
  observe(binding: TerminalOutputBinding) {
    this.requireActive()
    const key = JSON.stringify([binding.terminalId, binding.commandId, binding.filterKey, binding.filterInstanceId ?? ''])
    let entry = this.observations.get(key)
    if (!entry) {
      entry = { binding: { ...binding }, store: createSnapshotStore<TerminalOutputState>({ loading: false, error: '' }), users: 0, generation: 0 }
    }
    let owned = entry
    return {
      getSnapshot: () => owned.store.getSnapshot(),
      subscribe: (listener: () => void) => {
        this.requireActive()
        if (!this.observations.has(key) && this.observations.size >= 128) throw new Error('Too many terminal output connections are open.')
        owned = this.observations.get(key) ?? owned
        const active = owned, stop = active.store.subscribe(listener); active.users++
        this.observations.set(key, active)
        if (active.users === 1) void this.poll(active)
        let attached = true
        return () => { if (!attached) return; attached = false; stop(); if (--active.users === 0) { active.generation++; clearTimeout(active.timer); if (this.observations.get(key) === active) this.observations.delete(key) } }
      },
      refresh: () => this.poll(owned),
    }
  }
  private poll(entry: Observation): Promise<void> {
    if (this.closed || !entry.users) return Promise.resolve()
    if (entry.work) return entry.work
    const generation = entry.generation
    clearTimeout(entry.timer); entry.store.set({ ...entry.store.getSnapshot(), loading: true })
    const work = Promise.resolve().then(async () => {
      try {
        const value = await this.read(entry.binding)
        if (!this.closed && entry.users && generation === entry.generation) entry.store.set({ value, loading: false, error: '' })
      } catch (error) {
        if (!this.closed && entry.users && generation === entry.generation) entry.store.set({ ...entry.store.getSnapshot(), loading: false, error: error instanceof Error ? error.message : String(error) })
      } finally {
        if (entry.work === work) entry.work = undefined
        if (!this.closed && entry.users)
          entry.timer = setTimeout(() => { void this.poll(entry) }, generation === entry.generation ? this.interval : 0)
      }
    })
    entry.work = work
    return work
  }
  dispose() {
    if (this.closed) return
    this.closed = true
    for (const entry of this.observations.values()) { entry.generation++; clearTimeout(entry.timer); entry.store.set({ ...entry.store.getSnapshot(), loading: false, error: 'The output module stopped.' }) }
    this.observations.clear()
  }
}
