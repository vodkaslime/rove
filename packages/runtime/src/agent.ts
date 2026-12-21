import { projectSessionHistory } from './session-history.js'
import { Context, Service } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-workspace'
import { SessionId, type SessionEvent as HarnessEvent } from '@deepseek-ai/dsh-session'
import { createUserMessage, ToolCallId, type ContentBlock } from '@deepseek-ai/dsh-llm'
import { installModelSelection, type Agent, type AgentHandle } from '@deepseek-ai/dsh-agent'
import type { AgentOptions, AgentResult, AgentStatus, SessionEvent } from './index.js'
import type { RoveModule } from './modules.js'
import type { ToolResult, ToolCallView, ToolResultView } from '@deepseek-ai/dsh-tools'
import { JobId } from '@deepseek-ai/dsh-jobs'
import type { PublicJobSnapshot } from '@deepseek-ai/dsh-tool-jobs'
import { randomUUID } from 'node:crypto'
import { parseTerminalContexts, type TerminalContext } from './terminal-context.js'
import { parseCommand } from '@deepseek-ai/dsh-commands'
import { hasPromptRequest } from '@deepseek-ai/dsh-api-session-controller/commands'
import type { SessionRequestId, SessionPromptRequest, PromptContentPart } from '@deepseek-ai/dsh-api-session-controller/types'
import type {} from '@deepseek-ai/dsh-compaction'
import type {} from '@deepseek-ai/dsh-api-session-controller'

declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    /** Captures travel with their owned inbox occurrence until its pre-step. */
    'rove-user': { kind: 'user'; rpcId: SessionRequestId; terminalContexts: TerminalContext[] }
  }
}

function textOf(content: readonly ContentBlock[]): string {
  return content.flatMap(block => block.type === 'text' ? [block.text] : []).join('\n')
}

interface ConversationState {
  agent?: Agent
  /** Only Agents created by this adapter carry its disposal capability. */
  handle?: AgentHandle
  current: AgentStatus
  local?: AbortController
  localDone: Promise<void>
  logError?: Error
  ready: boolean
  compactCommand?: string
}

/** Desktop and CLI controls over the unchanged Harness agent driver. */
export class AgentRuntime extends Service {
  static inject = ['workspace', 'session', 'sessions', 'sessionPersistence', 'model', 'modules', 'tools', 'systemPrompt', 'agents', 'dynamicCordisRunner', 'jobs', 'commands', 'agentPresets']
  private readonly states = new Map<string, ConversationState>()
  private readonly opening = new Map<string, Promise<void>>()
  private selection: Promise<unknown> = Promise.resolve()
  private closed = false
  private get state() {
    const state = this.states.get(this.ctx.session.sessionId)
    if (!state) throw new Error('This conversation is not open')
    return state
  }
  private get activeAgent() { return this.state.agent }
  private get current() { return this.state.current }
  private set current(value: AgentStatus) { this.state.current = value }
  private get local() { return this.state.local }
  private set local(value: AbortController | undefined) { this.state.local = value }
  private get localDone() { return this.state.localDone }
  private set localDone(value: Promise<void>) { this.state.localDone = value }
  private readonly requestTimeoutMs: number | undefined

  constructor(ctx: Context, options: AgentOptions = {}) {
    super(ctx, 'agent')
    this.states.set(ctx.session.selectedId, { current: { phase: 'idle' }, localDone: Promise.resolve(), ready: false })
    this.requestTimeoutMs = options.requestTimeoutMs
    if (this.requestTimeoutMs !== undefined && (!Number.isFinite(this.requestTimeoutMs) || this.requestTimeoutMs < 50)) throw new Error('Model request timeout must be at least 50 ms')
    ctx.on('agent/request', async ({ agent }, next) => {
      const config = await next()
      if (!this.states.has(agent.id) || ctx.get('sessionController')) return config
      await ctx.model.prepare(this.requestTimeoutMs)
      return config
    })
    ctx.on('session/event', (session, event) => {
      const state = this.states.get(session.id)
      if (state?.ready && state.agent) ctx.agents.withInitiator(state.agent!, () => this.project(event))
    })
    ctx.on('agent/disposed', ({ agent }) => {
      const state = this.states.get(agent.id)
      if (state?.agent !== agent) return
      // Original provider withdrawal can release a Session-owned Agent while
      // the native adapter remains mounted. A later selection must resolve
      // its canonical owner again, not reuse this disposed display binding.
      state.local?.abort(new Error('The conversation Agent was disposed'))
      state.ready = false
      state.agent = undefined
      state.handle = undefined
      if (state.current.phase === 'running' || state.current.phase === 'cancelling') state.current = { phase: 'cancelled' }
    })
    ctx.on('agent/pre-step', async ({ messages }, next) => {
      const decision = await next()
      if (decision.kind === 'reject') return decision
      const notices = messages.flatMap(message => message.source.kind === 'user' && 'terminalContexts' in message.source
        ? parseTerminalContexts(message.source.terminalContexts).map(capture => createUserMessage({
          content: [{ type: 'text', text: JSON.stringify(capture).replaceAll('<', '\\u003c') }],
          source: { kind: 'plugin', plugin: 'rove-terminal-context', form: 'notice', summary: `${capture.terminal.name} · ${capture.kind}` },
        })) : [])
      return notices.length ? { ...decision, messages: [...decision.messages, ...notices] } : decision
    })
    ctx.on('agent/status', ({ agent, status }) => {
      const state = this.states.get(agent.id)
      if (!state || status !== 'running') return
      ctx.agents.withInitiator(agent, () => {
        this.current = { phase: 'running', turnId: this.current.turnId }
        this.record('agent/status', { ...this.current })
      })
    })
    ctx.on('tools/result', (exec, result) => {
      if (!exec.agent || !this.states.has(exec.agent.id)) return
      ctx.agents.withInitiator(exec.agent, () => this.record('agent/action', {
        phase: this.current.phase === 'cancelling' ? 'cancelled' : result.isError ? 'failed' : 'completed',
        tool: exec.name, callId: exec.callId, content: result.content,
        ...(result.isError ? { error: result.error.message } : { result: result.value }),
        ...(result.meta === undefined ? {} : { meta: result.meta }),
        ...this.presentation(exec.name, exec.arguments, result),
      }))
    })
    const service = this
    ctx.on('llm/stream', async function* (request, next) {
      const state = request.sessionId && service.states.get(request.sessionId)
      if (state && request.sessionId) {
        await ctx.session.document(request.sessionId).append('model/request', { provider: request.provider, model: request.model,
          messages: request.messages, tools: request.tools ?? [], stream: true })
        await service.flush(state, request.sessionId)
      }
      try {
        for await (const chunk of next()) {
          if (chunk.type === 'finish' && (chunk.reason.kind === 'error' || chunk.reason.kind === 'aborted')) {
            yield { ...chunk, reason: { ...chunk.reason, failure: { ...chunk.reason.failure, message: ctx.model.redactError(chunk.reason.failure.message) } } }
          } else yield chunk
        }
      } catch (error) { throw new Error(ctx.model.redactError(error)) }
    })
  }

  private record(type: SessionEvent['type'], data: Record<string, unknown>) {
    const state = this.state
    void this.ctx.session.append(type, data).catch(error => { state.logError = error instanceof Error ? error : new Error(String(error)) })
  }

  private async flush(state = this.state, id = this.ctx.session.sessionId) {
    if (state.agent) await this.ctx.sessions.flush(state.agent.session)
    await this.ctx.session.document(id).flush()
    if (state.logError) throw state.logError
  }

  /** Follow the original cache's fail-soft write path after the canonical log flush. */
  private async checkpoint(agent: Agent) {
    try { await this.ctx.sessionProjectionCache.write(agent.session) }
    catch (error) { this.ctx.logger.warn(`session projection cache: native write for "${agent.id}" failed (cache stays stale): ${String(error)}`) }
  }

  private project(event: HarnessEvent) {
    this.record('harness/event', { event })
    if (event.type === 'compaction/start') {
      this.state.compactCommand = event.data.sourceCommandId
      this.current = { ...this.current, phase: 'running', activity: 'compaction' }
      this.record('agent/status', { ...this.current })
    } else if (event.type === 'compaction/end') {
      // Command settlement follows the original maintenance drain and flush.
      if (event.data.turn === null && event.data.sourceCommandId) return
      const { activity: _activity, ...current } = this.current
      this.current = event.data.turn !== null ? current : {
        phase: current.phase === 'cancelling' ? 'cancelled' : event.data.error ? 'failed' : 'completed',
        ...(event.data.error ? { error: event.data.error } : {}),
      }
      this.record('agent/status', { ...this.current })
    } else if (event.type === 'command/done' && event.data.commandId === this.state.compactCommand) {
      this.state.compactCommand = undefined
      if (this.current.activity !== 'compaction') return // Waking queued work already owns the status.
      this.current = { phase: this.current.phase === 'cancelling' ? 'cancelled' : event.data.kind === 'error' ? 'failed' : 'completed',
        ...(event.data.kind === 'error' ? { error: event.data.text ?? 'Compaction failed' } : {}) }
      this.record('agent/status', { ...this.current })
    } else if (event.type === 'turn/start') {
      this.current = { phase: 'running', turnId: `${this.ctx.session.sessionId}:${event.data.turn}` }
      this.record('agent/status', { ...this.current })
    } else if (event.type === 'user/message') {
      this.record(event.data.source.kind === 'user' ? 'user/message' : 'agent/context', { text: textOf(event.data.content), message: event.data })
    } else if (event.type === 'assistant/message') {
      const text = textOf(event.data.message.content)
      if (text) this.record('assistant/message', { text, mode: 'model', provider: event.data.message.source.provider, model: event.data.message.source.model, interrupted: event.data.interrupted ?? false })
    } else if (event.type === 'tool/call') {
      let args: unknown = event.data.arguments
      try { args = JSON.parse(event.data.arguments) } catch { /* Preserve malformed model JSON for diagnostics. */ }
      this.record('agent/action', { phase: 'requested', tool: event.data.name, arguments: args, callId: event.data.callId,
        ...this.presentation(event.data.name, args) })
    } else if (event.type === 'turn/end') {
      const reason = event.data.reason
      this.current = {
        phase: reason.kind === 'aborted' || reason.kind === 'interrupted' ? 'cancelled' : reason.kind === 'error' ? 'failed' : 'completed',
        turnId: this.current.turnId,
        ...(reason.kind === 'error' ? { error: reason.error.message } : {}),
      }
      this.record('agent/status', { ...this.current, reason })
    }
  }

  async open(resume = false) {
    if (this.ctx.model.profile) await this.ctx.model.prepare(this.requestTimeoutMs)
    await this.ensure(this.ctx.session.selectedId, resume)
  }

  /** Use the original Agent factory and writer lease; selection never disposes another Agent. */
  private ensure(id: string, resume: boolean, agentPreset?: string): Promise<void> {
    if (this.closed) return Promise.reject(new Error('The agent has stopped'))
    if (typeof id !== 'string' || !id) return Promise.reject(new Error('Invalid session identifier'))
    const pending = this.opening.get(id)
    if (pending) return pending
    if (this.states.get(id)?.ready) return Promise.resolve()
    const task = this.openConversation(id, resume, agentPreset).finally(() => this.opening.delete(id))
    this.opening.set(id, task)
    return task
  }

  private async openConversation(id: string, resume: boolean, agentPreset?: string) {
    const state: ConversationState = { current: { phase: 'idle' }, localDone: Promise.resolve(), ready: false }
    this.states.set(id, state)
    try {
      let rootDir = this.ctx.workspace.rootDir
      if (resume) {
        const stored = await this.ctx.sessionPersistence.stat(SessionId(id))
        if (!stored) throw new Error(`Saved session not found: ${id}`)
        if (!stored.header.cwd) throw new Error('This session has no workspace directory')
        rootDir = stored.header.cwd
        if (stored.header.origin === 'subagent') throw new Error('Open this child through its parent conversation and subagent controls')
      }
      const controller = this.ctx.get('sessionController')
      if (controller) {
        // Session owns creation, composition and concurrent cold activation.
        const workspace = await this.ctx.workspaceRegistry.create(rootDir)
        if (!resume) await controller.create({ sessionId: SessionId(id), workspaceId: workspace.id, agentPreset })
        const found = await controller.resolveAgent(SessionId(id))
        if ('error' in found) throw found.error
        if (resume) await workspace.attachSession(SessionId(id))
        state.agent = found.agent
      } else if (resume) {
        state.handle = await this.ctx.agents.resume({ resumeSessionId: SessionId(id), setup: async (agentCtx, agent) => {
          this.bindStandaloneModel(agentCtx)
          const preset = this.ctx.sessionProjections.stateOf(agent.session, 'agentPreset')
          if (preset === undefined) throw new Error('Agent preset projection is unavailable')
          await this.ctx.agentPresets.mount(agentCtx, preset ?? undefined)
        } })
        state.agent = state.handle.agent
      } else {
        const preset = await this.ctx.agentPresets.resolve(agentPreset)
        state.handle = await this.ctx.agents.create({ sessionId: SessionId(id),
          meta: { cwd: rootDir, agentPreset: preset.id },
          setup: async agentCtx => { this.bindStandaloneModel(agentCtx); await this.ctx.agentPresets.mount(agentCtx, preset.id) },
        })
        state.agent = state.handle.agent
      }
      await this.ctx.agents.withInitiator(state.agent!, async () => {
        await this.ctx.session.open()
        if (resume) this.restoreHistory()
        if (state.agent!.status === 'running') state.current = { phase: 'running' }
        state.ready = true
        // The original Session supplies this project's directory. Existing
        // definitions retain their owners when another conversation opens it.
        await this.ctx.modules.openProject()
        await this.flush()
      })
    } catch (error) {
      await state.handle?.dispose()
      this.states.delete(id)
      this.ctx.session.discard(id)
      throw error
    }
  }

  /** Original scoped binding keeps persona variables and request routing together. */
  private bindStandaloneModel(agentCtx: Context) {
    const model = this.ctx.model
    installModelSelection(agentCtx, {
      get current() { return model.selection() ?? undefined },
      assembled: undefined,
    })
  }

  /** Open or create a conversation; an explicit preset applies only to a new conversation. */
  select(id?: string, agentPreset?: string): Promise<string> {
    if (id !== undefined && agentPreset !== undefined) return Promise.reject(new Error('Choose an Agent preset only when creating a new conversation'))
    const next = id ?? `session-${randomUUID()}`
    const selection = this.selection.then(async () => {
      await this.ensure(next, id !== undefined, agentPreset)
      if (this.closed) throw new Error('The agent has stopped')
      this.ctx.session.selectedId = next
      return next
    })
    this.selection = selection.catch(() => undefined)
    return selection
  }

  statusFor(id: string) { const state = this.states.get(id); return state?.ready ? { ...state.current } : undefined }
  hasRunningTasks() {
    return this.ctx.agents.list().some(agent => agent.status === 'running')
      || [...this.states.values()].some(state => state.local || state.current.phase === 'running' || state.current.phase === 'cancelling')
  }
  liveAgents() { return [...this.states.values()].flatMap(state => state.ready && state.agent ? [state.agent] : []) }

  async rename(id: string, title: string) {
    await this.ensure(id, true)
    const state = this.states.get(id)!
    const renamed = this.ctx.sessionTitle.rename(state.agent!.session, title)
    await this.flush(state, id)
    await this.checkpoint(state.agent!)
    return renamed.title
  }

  /** Display-only replay. The original AgentLoop restores model history itself. */
  private restoreHistory() {
    const history = projectSessionHistory(this.ctx.session.sessionId, this.activeAgent!.session.snapshotEvents(), this.ctx.session.events,
      (name, args, result) => this.presentation(name, args, result))
    if (history.status) this.current = history.status
    this.ctx.session.restore(history.events)
  }

  /** Retain the tool's original display descriptors even if its plugin is later removed. */
  private presentation(name: string, args: unknown, result?: ToolResult) {
    try {
      const definition = this.ctx.tools.get(name, this.activeAgent)
      return structuredClone({ callView: definition?.presentCall?.(args),
        ...(result ? { resultView: definition?.presentResult?.(args, result) } : {}) })
    } catch (error) {
      // A plugin's optional presenter must not change the outcome of its tool.
      return { presentationError: error instanceof Error ? error.message : String(error) }
    }
  }

  /** List original registry snapshots without consuming job output. */
  listJobs(): PublicJobSnapshot[] {
    return this.ctx.jobs.list(this.native()).map(({ id, kind, label, status, detail, startedAt, finishedAt }) => ({
      id, kind, label, status, ...(detail === undefined ? {} : { detail }), startedAt,
      ...(finishedAt === undefined ? {} : { finishedAt }),
    }))
  }

  /** Request an owned job stop and queue the user's action in the agent's logged inbox. */
  async stopJob(id: string) {
    const agent = this.native()
    const result = this.ctx.jobs.kill(JobId(id), agent, 'Stopped by the user')
    if (result === 'requested') {
      agent.inject(createUserMessage({ content: [{ type: 'text', text: `The user requested that background job ${id} stop. Do not restart it unless asked.` }],
        source: { kind: 'plugin', plugin: 'rove-jobs', form: 'notice', summary: `User stopped ${id}` } }))
      await this.ctx.session.append('session/status', { status: 'job-stop-requested', jobId: id })
    }
    return result
  }

  /** The real Harness Agent, used by plugin controls and ownership-aware tools. */
  native(id?: string): Agent {
    if (this.closed) throw new Error('The agent has stopped')
    // SDK, ACP and subagent owners publish through the same original registry.
    // Looking up their Agent does not adopt its handle or native UI state.
    const agent = this.ctx.agents.get(SessionId(id ?? this.ctx.session.sessionId))
    if (!agent) throw new Error('This conversation is not open')
    return agent
  }

  status() { return { ...this.current } }

  async cancel(keepInbox = false) {
    if (this.current.phase !== 'running') return false
    this.current = { ...this.current, phase: 'cancelling' }
    this.local?.abort(new Error('Agent turn cancelled. Completed changes were kept.'))
    this.activeAgent?.cancel({ kind: 'user' }, { keepInbox })
    await this.ctx.session.append('agent/status', { ...this.current })
    return true
  }

  async shutdown() {
    if (this.closed) return
    this.closed = true
    await this.selection
    await Promise.allSettled(this.opening.values())
    const results = await Promise.allSettled([...this.states].map(async ([id, state]) => {
      if (!state.agent) return
      await this.ctx.agents.withInitiator(state.agent!, async () => {
        await this.cancel()
        await state.localDone
        const agent = state.agent!
        await agent.whenIdle()
        for (const plugin of this.ctx.dynamicCordisRunner.listPlugins(agent)) await this.ctx.dynamicCordisRunner.undefine(agent, plugin.pluginId)
        await this.flush(state, id)
        await this.checkpoint(agent)
        await state.handle?.dispose()
        state.handle = undefined
        state.agent = undefined
        await this.ctx.session.document(id).flush()
      })
    }))
    const errors = results.flatMap(result => result.status === 'rejected' ? [result.reason] : [])
    if (errors.length) throw new AggregateError(errors, 'Some conversations could not close')
  }

  /** Admit a desktop message through the original inbox; completion follows Session events. */
  async submit(input: string, mode: 'queue' | 'steer', requestId: string, terminalContexts: readonly TerminalContext[] = [], content?: readonly PromptContentPart[]): Promise<{ accepted: true; local?: true }> {
    if (typeof input !== 'string' || input.length > 32000 || (!input.trim() && content === undefined)) throw new Error('Enter a message (up to 32000 characters)')
    if (mode !== 'queue' && mode !== 'steer') throw new Error('Invalid submission mode')
    if (typeof requestId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(requestId)) throw new Error('Invalid submission identity')
    const captures = parseTerminalContexts(terminalContexts)
    const agent = this.native()
    return this.ctx.agents.withInitiator(agent, async () => {
      if (!this.ctx.model.profile && !this.ctx.get('sessionController')) {
        if (content?.some(part => part.type !== 'text')) throw new Error('Connect a model to send images or files')
        await this.runConversation(input, captures)
        return { accepted: true, local: true }
      }
      if (this.local) throw new Error('Wait for the local preview to finish')
      const rpcId = requestId as SessionRequestId
      const controller = this.ctx.get('sessionController')
      if (controller) {
        // Reuse the original wire codec even on the native IPC path. Only
        // validated terminal evidence supplies additional source metadata.
        const codec = this.ctx.typert.local.get('session/prompt')?.parameters[0]?.codec
        if (codec?.mode !== 'strict') throw new Error('Session prompt schema is unavailable')
        const request = codec.schema.parse({ sessionId: agent.id, requestId: rpcId, mode,
          content: content ?? [{ type: 'text', text: input }] }) as SessionPromptRequest
        const result = await controller.promptFromApp(request, { kind: 'user', rpcId, terminalContexts: captures })
        await this.flush()
        return result
      }
      if (content?.some(part => part.type !== 'text')) throw new Error('Attachments require the desktop Session services')
      if (!hasPromptRequest(agent, rpcId)) {
        const message = createUserMessage({ content: [{ type: 'text', text: input }],
          source: { kind: 'user', rpcId, terminalContexts: captures } })
        if (mode === 'steer') agent.steer(message)
        else agent.followup(message)
      }
      await this.flush()
      return { accepted: true }
    })
  }

  async run(input: string, terminalContexts?: TerminalContext[]): Promise<AgentResult> {
    if (this.closed) throw new Error('The agent has stopped')
    const captures = parseTerminalContexts(terminalContexts)
    return this.ctx.agents.withInitiator(this.native(), () => this.runConversation(input, captures))
  }

  private async runConversation(input: string, captures: TerminalContext[]): Promise<AgentResult> {
    if (this.closed) throw new Error('The agent has stopped')
    const command = parseCommand(input)
    if (command && this.ctx.commands.find(this.native(), command.name)) {
      if (captures.length) throw new Error('Remove terminal attachments before running a command')
      const owner = this.native()
      // Commands are human input, even when the native adapter scopes the selected Agent.
      const execution = await this.ctx.agents.withoutInitiator(() => this.ctx.commands.execute(owner, input, [], new AbortController().signal))
      if (execution) {
        await this.flush()
        if (execution.result.kind === 'error') throw new Error(execution.result.text ?? 'The command failed')
        return { text: execution.result.text ?? 'Command completed.', provider: 'local', model: 'command', mode: 'local' }
      }
    }
    if (this.local || this.activeAgent?.status === 'running') throw new Error('An agent turn is already running')
    if (!input.trim()) throw new Error('Agent input cannot be empty')
    const profile = this.ctx.model.profile
    if (!profile && !this.ctx.get('sessionController')) {
      if (captures.length) throw new Error('Connect a model to use terminal context')
      return this.runPreview(input)
    }
    const agent = this.native()
    const firstSeq = agent.session.snapshotEvents().length
    for (const capture of captures) agent.inject(createUserMessage({
      content: [{ type: 'text', text: JSON.stringify(capture).replaceAll('<', '\\u003c') }],
      source: { kind: 'plugin', plugin: 'rove-terminal-context', form: 'notice', summary: `${capture.terminal.name} · ${capture.kind}` },
    }))
    agent.followup(createUserMessage({ content: [{ type: 'text', text: input }], source: { kind: 'user' } }))
    await agent.whenIdle()
    await this.flush()
    if (this.current.phase === 'cancelled') throw new Error('Agent turn cancelled. Completed changes were kept.')
    if (this.current.phase === 'failed') throw new Error(this.current.error)
    const response = agent.session.snapshotEvents().slice(firstSeq).findLast(event => event.type === 'assistant/message')
    const text = response?.type === 'assistant/message' ? textOf(response.data.message.content) : 'The agent completed the task.'
    const route = agent.session.requestHeader()?.config
    return { text, provider: route?.provider ?? profile?.provider ?? 'rove', model: route?.model ?? profile?.model ?? 'unconfigured', mode: 'model' }
  }

  private async runPreview(input: string): Promise<AgentResult> {
    const controller = new AbortController()
    this.local = controller
    let finish!: () => void
    this.localDone = new Promise<void>(resolve => { finish = resolve })
    this.current = { phase: 'running' }
    try {
      await this.ctx.session.append('user/message', { text: input })
      const result = await this.runLocalPreview(input, controller.signal)
      controller.signal.throwIfAborted()
      this.current = { phase: 'completed' }
      return result
    } catch (error) {
      this.current = { phase: controller.signal.aborted ? 'cancelled' : 'failed', error: String(error) }
      throw error
    } finally {
      await this.ctx.session.append('agent/status', { ...this.current })
      this.local = undefined
      finish()
    }
  }
  private async runLocalPreview(input: string, signal: AbortSignal): Promise<AgentResult> {
    signal.throwIfAborted()
    const moduleRequest = input.match(/\b(?:create|make|build)\s+(?:a\s+)?module(?:\s+(?:called|named))?\s+([a-z0-9][a-z0-9-]{1,48})(?:\s+(?:to|for)\s+(.+))?$/i)
    if (moduleRequest) {
      const name = moduleRequest[1]!.toLowerCase()
      const description = moduleRequest[2]?.trim() || 'A module created from a workspace request.'
      const result = await this.ctx.tools.execute({ name: 'module_create', arguments: { name, description },
        callId: ToolCallId(randomUUID()), signal, agent: this.native() })
      if (result.isError) throw new Error(result.error.message)
      const module = result.value as unknown as RoveModule
      signal.throwIfAborted()
      const text = `Mounted ${module.name}@${module.version} as a note. It displays the description only; it does not implement monitoring. Configure a model to write a custom module draft, or edit the saved module source.`
      await this.ctx.session.append('assistant/message', { text, mode: 'local', tool: 'module_create' })
      return { text, provider: 'local', model: 'preview', mode: 'local' }
    }

    const workspace = this.ctx.workspace.describe()
    const modules = this.ctx.modules.list().map((item) => `${item.name}: ${item.description}`).join('\n')
    const text = [
      `I received: ${input}`,
      '',
      `Workspace: ${workspace.rootDir}`,
      'Mode: local preview (configure ROVE_MODEL for a model-backed run).',
      '',
      'Available modules:',
      modules,
      '',
      'Preview command: “create a module named scratch-note for my workspace notes”. This creates a note; preview is not an AI model.',
    ].join('\n')
    await this.ctx.session.append('assistant/message', { text, mode: 'local' })
    return { text, provider: 'local', model: 'preview', mode: 'local' }
  }

}
