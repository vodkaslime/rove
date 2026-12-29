import { randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import { Context, Service } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { SessionId } from '@deepseek-ai/dsh-session'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { PROACTIVE_EVENT_PREFIX, withProactiveGuidance } from './proactive-prompt.js'
import { registerProactiveCompletion } from './proactive-tools.js'

export type ProactivePolicy = 'off' | 'suggest' | 'followup'
export type ProactiveSeverity = 'info' | 'warning' | 'error'
export type ProactiveDeliveryStatus = 'delivered' | 'deduplicated' | 'disabled' | 'rate-limited' | 'no-agent'

export interface ProactiveEventInput {
  type: string
  source: string
  summary: string
  detail?: string
  context?: Record<string, unknown>
  workspaceRoot?: string
  sessionId?: string
  severity?: ProactiveSeverity
  policy?: ProactivePolicy
  dedupKey?: string
  createdAt?: number
}

export interface ProactiveEvent {
  id: string
  type: string
  source: string
  summary: string
  detail?: string
  context?: Readonly<Record<string, unknown>>
  workspaceRoot: string
  sessionId?: string
  severity: ProactiveSeverity
  policy: ProactivePolicy
  dedupKey?: string
  createdAt: number
}

export interface ProactivePublishResult {
  status: ProactiveDeliveryStatus
  event: ProactiveEvent
  /** True only when this publication started an idle Agent turn. */
  wokeAgent?: boolean
}

export interface ProactiveDeliveryOptions {
  /** Maximum detail excerpt included in the model-facing notice. */
  maxExcerptLength?: number
}

export interface ProactiveListOptions {
  workspaceRoot?: string
  sessionId?: string
  limit?: number
}

export interface ProactiveOptions {
  enabled?: boolean
  defaultPolicy?: ProactivePolicy
  maxEventsPerMinute?: number
  dedupWindowMs?: number
  historyLimit?: number
  /** Dependency-free clock hook for deterministic Host tests. */
  now?: () => number
}

export type ProactiveListener = (event: ProactiveEvent) => void | Promise<void>

const MAX_TYPE = 96
const MAX_SOURCE = 96
const MAX_SUMMARY = 512
const MAX_DETAIL = 4096
const MAX_CONTEXT_KEYS = 24
const MAX_CONTEXT_DEPTH = 3
const MAX_CONTEXT_STRING = 1024

function text(value: unknown, limit: number, fallback: string): string {
  if (typeof value !== 'string') return fallback
  const normalized = value.replaceAll('\0', '').trim()
  return normalized.length > limit ? `${normalized.slice(0, limit - 1)}…` : normalized
}

/** Preserve diagnostic headings and trailing errors when an output exceeds the excerpt budget. */
function detailExcerpt(value: unknown, limit: number): string {
  if (typeof value !== 'string') return ''
  const normalized = value.replaceAll('\0', '').trim()
  if (normalized.length <= limit) return normalized
  const head = Math.floor((limit - 3) / 2)
  return `${normalized.slice(0, head)}\n…\n${normalized.slice(-(limit - head - 3))}`
}

function finiteTimestamp(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : fallback
}

function enumValue<T extends string>(value: unknown, values: readonly T[], fallback: T): T {
  return typeof value === 'string' && (values as readonly string[]).includes(value) ? value as T : fallback
}

function boundedValue(value: unknown, depth = 0): unknown {
  if (value === null || typeof value === 'boolean' || typeof value === 'number') return value
  if (typeof value === 'string') return text(value, MAX_CONTEXT_STRING, '')
  if (depth >= MAX_CONTEXT_DEPTH) return '[truncated]'
  if (Array.isArray(value)) return value.slice(0, MAX_CONTEXT_KEYS).map(item => boundedValue(item, depth + 1))
  if (typeof value === 'object') {
    const output: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(value).slice(0, MAX_CONTEXT_KEYS)) {
      output[text(key, 128, 'field')] = boundedValue(item, depth + 1)
    }
    return output
  }
  return String(value)
}

function boundedContext(value: Record<string, unknown> | undefined): Readonly<Record<string, unknown>> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  return boundedValue(value) as Readonly<Record<string, unknown>>
}

function safeJson(value: unknown): string {
  try { return JSON.stringify(value) ?? '' }
  catch { return '[unserializable]' }
}

function sameWorkspace(agent: Agent, workspaceRoot: string): boolean {
  // Harness sessions normally carry their workspace cwd. Older or synthetic
  // sessions may omit it; in that case the live Host workspace is the only
  // safe fallback instead of treating the session as belonging everywhere.
  const cwd = agent.session.header.cwd ?? agent.ctx.workspace.rootDir
  return resolve(cwd) === resolve(workspaceRoot)
}

function messageFor(event: ProactiveEvent, maxExcerptLength = MAX_DETAIL): string {
  const lines = [
    `${PROACTIVE_EVENT_PREFIX} ${event.summary}`,
    `Event ID: ${event.id}`,
    `Source: ${event.source}`,
    `Severity: ${event.severity}`,
    `Workspace: ${event.workspaceRoot}`,
  ]
  if (event.detail) lines.push(`Detail: ${detailExcerpt(event.detail, Math.max(64, Math.min(MAX_DETAIL, maxExcerptLength)))}`)
  if (event.context) lines.push(`Context: ${safeJson(event.context)}`)
  return withProactiveGuidance(lines.join('\n'), 'automatic')
}

/**
 * Rove's bounded event bus for signals that can enrich an Agent session.
 * Delivery deliberately reuses DSH's Agent Inbox: `suggest` injects context
 * without waking a cold or idle Agent, while `followup` wakes an idle Agent
 * and is still non-interrupting when the Agent is already busy.
 */
export class ProactiveService extends Service {
  private readonly enabled: boolean
  private readonly defaultPolicy: ProactivePolicy
  private readonly maxEventsPerMinute: number
  private readonly dedupWindowMs: number
  private readonly historyLimit: number
  private readonly now: () => number
  private readonly history: ProactiveEvent[] = []
  private readonly listeners = new Set<ProactiveListener>()
  private readonly dedup = new Map<string, number>()
  private readonly recent: number[] = []

  constructor(ctx: Context, options: ProactiveOptions = {}) {
    super(ctx, 'proactive')
    ctx.inject(['tools'], registerProactiveCompletion)
    this.enabled = options.enabled ?? true
    this.defaultPolicy = enumValue(options.defaultPolicy, ['off', 'suggest', 'followup'] as const, 'off')
    this.maxEventsPerMinute = options.maxEventsPerMinute ?? 20
    this.dedupWindowMs = options.dedupWindowMs ?? 30000
    this.historyLimit = options.historyLimit ?? 100
    this.now = options.now ?? Date.now
    if (!Number.isInteger(this.maxEventsPerMinute) || this.maxEventsPerMinute < 1 || this.maxEventsPerMinute > 1000) throw new Error('maxEventsPerMinute must be between 1 and 1000')
    if (!Number.isInteger(this.dedupWindowMs) || this.dedupWindowMs < 0 || this.dedupWindowMs > 86_400_000) throw new Error('dedupWindowMs must be between 0 and 86400000')
    if (!Number.isInteger(this.historyLimit) || this.historyLimit < 1 || this.historyLimit > 1000) throw new Error('historyLimit must be between 1 and 1000')
  }

  /** Record one bounded observation. This never spends model tokens or wakes an Agent. */
  observe(input: ProactiveEventInput): ProactiveEvent {
    const createdAt = finiteTimestamp(input.createdAt, this.now())
    const initiator = this.currentInitiator()
    const workspaceRoot = resolve(input.workspaceRoot ?? initiator?.session.header.cwd ?? this.ctx.workspace.rootDir)
    const sessionId = input.sessionId ?? initiator?.id
    const context = boundedContext(input.context)
    const event: ProactiveEvent = {
      id: randomUUID(),
      type: text(input.type, MAX_TYPE, 'rove.event'),
      source: text(input.source, MAX_SOURCE, 'rove'),
      summary: text(input.summary, MAX_SUMMARY, 'Proactive event'),
      ...(input.detail ? { detail: detailExcerpt(input.detail, MAX_DETAIL) } : {}),
      ...(context ? { context } : {}),
      workspaceRoot,
      ...(sessionId ? { sessionId: String(sessionId) } : {}),
      severity: enumValue(input.severity, ['info', 'warning', 'error'] as const, 'info'),
      policy: enumValue(input.policy, ['off', 'suggest', 'followup'] as const, this.defaultPolicy),
      ...(input.dedupKey ? { dedupKey: text(input.dedupKey, 256, '') } : {}),
      createdAt,
    }
    this.history.push(event)
    if (this.history.length > this.historyLimit) this.history.shift()
    try { this.ctx.emit('rove/proactive-event', event) }
    catch (error) { this.ctx.logger.warn(`proactive event listener failed: ${String(error)}`) }
    for (const listener of [...this.listeners]) {
      try {
        const result = listener(event)
        if (result && typeof (result as Promise<void>).catch === 'function') {
          void (result as Promise<void>).catch(error => this.ctx.logger.warn(`proactive listener failed: ${String(error)}`))
        }
      } catch (error) { this.ctx.logger.warn(`proactive listener failed: ${String(error)}`) }
    }
    return event
  }

  /**
   * Deliver a previously observed event through the original Harness Agent Inbox.
   * Producers should call observe(); only an explicit policy module should call this.
   */
  deliver(event: ProactiveEvent, policy: ProactivePolicy = event.policy, options: ProactiveDeliveryOptions = {}): ProactivePublishResult {
    const selected = enumValue(policy, ['off', 'suggest', 'followup'] as const, 'off')
    if (!this.enabled || selected === 'off') return { status: 'disabled', event }
    // A retained observation must not consume delivery budget or a cooldown
    // slot when there is no live Agent to receive it. In particular, this
    // keeps cold sessions cold without silently discarding their first later
    // eligible event.
    const agent = this.resolveAgent(event)
    if (!agent) return { status: 'no-agent', event }
    const createdAt = finiteTimestamp(event.createdAt, this.now())
    const cutoff = createdAt - 60_000
    while (this.recent[0] !== undefined && this.recent[0]! < cutoff) this.recent.shift()
    if (this.recent.length >= this.maxEventsPerMinute) return { status: 'rate-limited', event }
    if (event.dedupKey) {
      const previous = this.dedup.get(event.dedupKey)
      if (previous !== undefined && createdAt - previous < this.dedupWindowMs) return { status: 'deduplicated', event }
      this.dedup.set(event.dedupKey, createdAt)
    }
    this.recent.push(createdAt)
    const message = createUserMessage({ content: [{ type: 'text', text: messageFor(event, options.maxExcerptLength) }], source: {
      kind: 'plugin', plugin: 'rove-proactive', form: 'notice', summary: event.summary,
      proactiveEventId: event.id, proactivePolicy: selected, proactiveType: event.type, proactiveSource: event.source,
      proactiveWake: selected === 'followup' && agent.status === 'idle',
    } })
    if (selected === 'followup' && agent.status === 'idle') {
      agent.followup(message)
      return { status: 'delivered', event, wokeAgent: true }
    }
    agent.inject(message)
    return { status: 'delivered', event, wokeAgent: false }
  }

  /** @deprecated Use observe() and deliver() separately. Kept as an observation-only alias. */
  publish(input: ProactiveEventInput): ProactiveEvent { return this.observe(input) }

  /** Read retained events without starting a cold Agent. */
  list(options: ProactiveListOptions = {}): ProactiveEvent[] {
    const limit = Math.max(1, Math.min(1000, Math.floor(options.limit ?? 50)))
    const workspaceRoot = resolve(options.workspaceRoot ?? this.currentInitiator()?.session.header.cwd ?? this.ctx.workspace.rootDir)
    return this.history.filter(event => event.workspaceRoot === workspaceRoot
      && (options.sessionId === undefined || event.sessionId === options.sessionId)).slice(-limit).map(event => structuredClone(event))
  }

  /** Subscribe to normalized events; the disposer is safe to call repeatedly. */
  subscribe(listener: ProactiveListener): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  private currentInitiator(): Agent | undefined {
    try { return this.ctx.get('agents')?.currentInitiator() }
    catch { return undefined }
  }

  private resolveAgent(event: ProactiveEvent): Agent | undefined {
    try {
      const agents = this.ctx.get('agents')
      if (event.sessionId) {
        const agent = agents?.get(SessionId(event.sessionId))
        return agent && sameWorkspace(agent, event.workspaceRoot) ? agent : undefined
      }
      // UI and background module calls often have no ambient initiator. Resolve
      // only from the live registry so an observation can never cold-start a
      // persisted session. Prefer the ambient/selected session, then an idle
      // live session in the same workspace, and finally any live session there.
      const ambient = this.currentInitiator()
      if (ambient && sameWorkspace(ambient, event.workspaceRoot)) return ambient
      const selectedId = this.ctx.get('session')?.sessionId
      const selected = selectedId ? agents?.get(SessionId(selectedId)) : undefined
      if (selected && sameWorkspace(selected, event.workspaceRoot)) return selected
      const candidates = (agents?.list() ?? []).filter(agent => sameWorkspace(agent, event.workspaceRoot))
      return candidates.find(agent => agent.status === 'idle') ?? candidates[0]
    } catch { return undefined }
  }
}
