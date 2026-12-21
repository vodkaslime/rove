import { Context, Service } from '@deepseek-ai/cordis'
import { SessionId, SessionLogOffset } from '@deepseek-ai/dsh-session'
import { encodeSegment } from '@deepseek-ai/dsh-session-persistence-jsonl/format'
import { appendFile, mkdir, readFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { SavedSession, SessionEvent } from './index.js'
import { ApiSessionList } from '@deepseek-ai/dsh-api-session-controller/list'

/** One app display projection; the original Harness log remains authoritative. */
export class SessionDocument {
  readonly events: SessionEvent[] = []
  private sequence = 0
  private writes: Promise<unknown> = Promise.resolve()
  private opening?: Promise<void>
  private readonly file: string
  projectionWarning?: string

  constructor(readonly sessionId: string, rootDir: string, private readonly emit: (event: SessionEvent) => void) {
    if (typeof this.sessionId !== 'string' || !this.sessionId) throw new Error('Invalid session identifier')
    this.file = join(rootDir, '.rove', 'sessions', `${encodeSegment(this.sessionId)}.jsonl`)
  }

  open() { return this.opening ??= this.read() }

  private async read() {
    await mkdir(dirname(this.file), { recursive: true })
    try {
      const content = await readFile(this.file, 'utf8')
      for (const line of content.split('\n')) {
        if (!line.trim()) continue
        try {
          const event = JSON.parse(line) as SessionEvent
          if (event.sessionId !== this.sessionId || !Number.isSafeInteger(event.id) || event.id < 1 || typeof event.timestamp !== 'string' || !Number.isFinite(Date.parse(event.timestamp)) || typeof event.type !== 'string' || !event.data || typeof event.data !== 'object') throw new Error('Invalid display record')
          this.events.push(event)
          this.sequence = Math.max(this.sequence, event.id)
        } catch {
          this.projectionWarning = 'Some saved display details were damaged. The conversation and tool history were recovered.'
        }
      }
      // Preserve a torn display record, but start subsequent records on a new line.
      if (content && !content.endsWith('\n')) await appendFile(this.file, '\n', 'utf8')
    } catch (error: any) {
      if (error?.code !== 'ENOENT') throw error
    }
  }

  async flush() { await this.writes }

  /** Rebuild display state from the canonical log without rewriting old logs. */
  restore(events: Omit<SessionEvent, 'id' | 'sessionId'>[]) {
    this.events.splice(0, this.events.length, ...events.map((event, index) => ({ ...event, id: index + 1, sessionId: this.sessionId })))
    this.sequence = Math.max(this.sequence, this.events.length)
  }

  append(type: SessionEvent['type'], data: Record<string, unknown>) {
    const snapshot = structuredClone(data)
    const write = this.writes.then(async () => {
      // Protocol-created Agents use the original registry without opening a
      // native conversation. Their optional app projection initializes lazily.
      await this.open()
      const event: SessionEvent = {
        id: this.sequence + 1, sessionId: this.sessionId,
        timestamp: new Date().toISOString(), type, data: snapshot,
      }
      await appendFile(this.file, `${JSON.stringify(event)}\n`, 'utf8')
      this.sequence = event.id
      this.events.push(event)
      this.emit(event)
      return event
    })
    this.writes = write.catch(() => undefined)
    return write
  }

}

/** Selected display session plus the exact initiator's projection during agent work. */
export class SessionStore extends Service {
  selectedId: string
  private readonly documents = new Map<string, SessionDocument>()
  private readonly rootDir: string
  private queryOwner?: { ctx: Context; summaries: ApiSessionList }

  constructor(ctx: Context, config: { rootDir?: string; sessionId?: string } = {}) {
    super(ctx, 'session')
    this.rootDir = resolve(config.rootDir ?? process.cwd())
    this.selectedId = config.sessionId ?? `session-${randomUUID()}`
    // Selection and display documents belong to the native application.
    // Replaceable original query providers own only their query helpers.
    ctx.inject(['sessionPersistence', 'sessionProjections', 'sessionProjectionCache', 'sessionQuery', 'sessions', 'agents', 'sessionTitle', 'jobs'], scope => {
      const owner = { ctx: scope, summaries: new ApiSessionList(scope) }
      scope.effect(() => {
        this.queryOwner = owner
        return () => { if (this.queryOwner === owner) this.queryOwner = undefined }
      })
    })
    ctx.effect(() => async () => { await Promise.all([...this.documents.values()].map(document => document.flush())) })
  }

  get sessionId() { return this.ctx.get('agents')?.currentInitiator()?.id ?? this.selectedId }
  get events() { return this.document(this.sessionId).events }
  get projectionWarning() { return this.document(this.sessionId).projectionWarning }

  document(id: string) {
    let document = this.documents.get(id)
    if (!document) {
      const rootDir = this.ctx.get('sessions')?.get(SessionId(id))?.header.cwd ?? this.rootDir
      document = new SessionDocument(id, rootDir, event => this.ctx.emit('rove/session-event', event))
      this.documents.set(id, document)
    }
    return document
  }
  discard(id: string) { this.documents.delete(id) }
  open() { return this.document(this.sessionId).open() }
  flush() { return this.document(this.sessionId).flush() }
  restore(events: Omit<SessionEvent, 'id' | 'sessionId'>[]) { this.document(this.sessionId).restore(events) }
  append(type: SessionEvent['type'], data: Record<string, unknown>) { return this.document(this.sessionId).append(type, data) }

  private get query() {
    if (!this.queryOwner) throw new Error('Conversation history services are unavailable')
    return this.queryOwner
  }

  live() {
    const { ctx, summaries } = this.query
    const adapter = this.ctx.get('agent')
    if (!adapter) throw new Error('The conversation service is unavailable')
    return adapter.liveAgents().map(agent => {
      const jobs = ctx.jobs.list(agent).map(({ id, kind, label, status, detail, startedAt, finishedAt }) => ({ id, kind, label, status, detail, startedAt, finishedAt }))
      return { id: agent.id, title: ctx.sessionTitle.get(agent.session)?.title,
        phase: adapter.statusFor(agent.id)!.phase,
        summary: summaries.summaryFor(agent.session), jobs,
        activeJobs: jobs.filter(job => job.status === 'running' || job.status === 'stopping').length }
    })
  }

  /** Original cold-safe summaries for the Client's standard session-list hook. */
  async clientSummaries() { return this.query.summaries.list() }

  /** Header and original projection-cache reads do not activate cold agents. */
  async list(): Promise<SavedSession[]> {
    const { ctx } = this.query
    const snapshots = await ctx.sessionPersistence.list()
    const live = new Map(this.live().map(session => [session.id, session]))
    return snapshots.filter(({ header }) => header.origin !== 'subagent').map(({ header, eventCount }) => {
      const agent = ctx.agents.get(header.id)
      const cached = !header.isSeeded ? ctx.sessionProjectionCache.cachedSnapshot(header, SessionLogOffset(0), ['title']) : undefined
      const title = agent ? ctx.sessionTitle.get(agent.session)?.title : cached?.values.title
      return { id: header.id, createdAt: header.createdAt, cwd: header.cwd, eventCount,
        ...(title ? { title } : {}), live: Boolean(agent), phase: live.get(header.id)?.phase, activeJobs: live.get(header.id)?.activeJobs }
    }).sort((left, right) => right.createdAt - left.createdAt || left.id.localeCompare(right.id))
  }
}
