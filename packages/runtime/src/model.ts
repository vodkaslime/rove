import { Context, Service, type Fiber } from '@deepseek-ai/cordis'
import LlmRuntime, { createUserMessage } from '@deepseek-ai/dsh-llm'
import * as PiAi from '@deepseek-ai/dsh-llm-pi-ai'
import type { CredentialRef } from '@deepseek-ai/dsh-credentials'
import { LocalCredentialProvider, type Config as CredentialConfig } from '@deepseek-ai/dsh-credentials-local'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { validateModelProfile, redactModelError, modelRoute, type ModelProfile, type ModelCatalog } from './model-profile.js'

export class ModelProfileService extends Service {
  private readonly selfCtx: Context
  private adapter?: Fiber
  private configuration?: PiAi.Config
  private keys = new Map<string, string>()
  private preparation: Promise<unknown> = Promise.resolve()
  private timeoutMs: number | undefined
  private catalog: ModelCatalog = { profiles: [] }
  profile: ModelProfile | null

  constructor(ctx: Context, config: { profile?: ModelProfile | null } = {}) {
    super(ctx, 'model')
    this.selfCtx = ctx
    const profile = config.profile === undefined ? ModelProfileService.fromEnvironment() : config.profile
    this.profile = profile ? validateModelProfile(profile) : null
  }

  static fromEnvironment(): ModelProfile | null {
    const model = process.env.ROVE_MODEL
    if (!model) return null
    return {
      provider: process.env.ROVE_PROVIDER ?? 'openai-compatible', model,
      endpoint: process.env.ROVE_BASE_URL ?? 'https://api.openai.com/v1', apiKey: process.env.ROVE_API_KEY,
      ...(process.env.ROVE_CONTEXT_WINDOW ? { contextWindow: Number(process.env.ROVE_CONTEXT_WINDOW) } : {}),
      ...(process.env.ROVE_IMAGE_INPUT ? { imageInput: process.env.ROVE_IMAGE_INPUT === '1' } : {}),
      ...(process.env.ROVE_MAX_TOKENS ? { maxTokens: Number(process.env.ROVE_MAX_TOKENS) } : {}),
    }
  }

  /** Project native profiles onto one original pi-ai plugin; selections do not replace other routes. */
  configure(profile: ModelProfile | null, catalog: ModelCatalog = { profiles: [] }) {
    const operation = this.preparation.then(async () => {
      const next = profile ? validateModelProfile(profile) : null
      const profiles = catalog.profiles.map(entry => ({ ...entry, profile: validateModelProfile(entry.profile) }))
      const selected = catalog.selectedId
      if (selected !== undefined && !profiles.some(entry => entry.id === selected)) throw new Error('Selected model profile is missing')
      await this.install(next, { profiles, ...(selected ? { selectedId: selected } : {}) }, this.timeoutMs)
      this.profile = next
      this.catalog = { profiles, ...(selected ? { selectedId: selected } : {}) }
    })
    this.preparation = operation.catch(() => undefined)
    return operation
  }

  /** Prepare the default route; omitted timeouts retain the original provider policy. */
  prepare(timeoutMs?: number) {
    const operation = this.preparation.then(async () => {
      this.timeoutMs = timeoutMs
      if (!this.profile) throw new Error('Configure a model before running the agent')
      await this.install(this.profile, this.catalog, timeoutMs)
      return this.selection()!
    })
    this.preparation = operation.catch(() => undefined)
    return operation
  }

  /** Current native default; session-specific selections remain owned by Harness. */
  selection() {
    return this.profile ? { provider: this.catalog.selectedId ? modelRoute(this.catalog.selectedId) : 'rove', model: this.profile.model } : null
  }

  /** Remove every configured native key before errors reach logs or the Client. */
  redactError(error: unknown, maxChars = 2000): string {
    let message = redactModelError(error, this.profile?.apiKey, Infinity)
    for (const key of this.keys.values()) message = redactModelError(message, key, Infinity)
    return message.slice(0, maxChars)
  }
  private keyRef(provider: string) { if (provider === 'rove') return 'ROVE_ACTIVE_MODEL_API_KEY'; return `ROVE_ROUTE_${provider.replaceAll('-', '_').toUpperCase()}_API_KEY` }

  /** Native credential references are read-only through the original credential service. */
  credential(ref: string): { owned: boolean; value?: string } {
    return { owned: ref === 'ROVE_ACTIVE_MODEL_API_KEY' || ref.startsWith('ROVE_ROUTE_'), value: this.keys.get(ref) }
  }

  private async install(profile: ModelProfile | null, catalog: ModelCatalog, timeoutMs?: number) {
    const providers: PiAi.Config['providers'] = {}
    const keys = new Map<string, string>()
    const add = (route: string, label: string, value: ModelProfile, required: boolean) => {
      if (Object.hasOwn(providers, route)) throw new Error('Duplicate model profile identifier')
      const key = this.keyRef(route)
      if (value.apiKey || !required) keys.set(key, value.apiKey || 'rove-local')
      providers[route] = {
        displayName: label, api: 'openai-completions', baseURL: value.endpoint,
        models: [{ id: value.model,
          ...(value.imageInput === undefined ? {} : { input: value.imageInput ? ['text', 'image'] : ['text'] }),
          ...(value.contextWindow === undefined ? {} : { contextWindow: value.contextWindow }),
          ...(value.maxTokens === undefined ? {} : { maxTokens: value.maxTokens }),
        }],
        apiKeyEnv: key,
        ...(timeoutMs === undefined ? {} : { timeoutMs, streamIdleTimeoutMs: timeoutMs }),
        retryPolicy: { mode: 'normal', maxRetries: 0 }, compat: { supportsStore: false, supportsDeveloperRole: false },
      }
    }
    for (const entry of catalog.profiles) add(modelRoute(entry.id), entry.name, entry.profile, entry.credentialRequired)
    // Environment and unsaved configurations retain their original process-local route.
    if (profile && !catalog.selectedId) add('rove', profile.provider, profile, Boolean(profile.apiKey))
    const config = { providers }
    if (JSON.stringify(config) !== JSON.stringify(this.configuration)) {
      if (this.adapter) {
        const previous = this.configuration!
        try { await this.adapter.update(config, true) }
        catch (error) { await this.adapter.update(previous, true); throw error }
      } else {
        // Retain the application Context, not a caller-traced service Context.
        const adapter = this.selfCtx.plugin(PiAi, config)
        try { await adapter } catch (error) { await adapter.dispose(); throw error }
        this.adapter = adapter
      }
      this.configuration = config
    }
    this.keys = keys
  }

  status() {
    if (!this.profile) return this.ctx.get('llm')?.listProviders().length ? 'Models available' : 'not configured'
    return `${this.profile.provider}/${this.profile.model} @ ${this.profile.endpoint}`
  }
}

/** Original credential records, with the active model key supplied by the native app. */
export class ModelCredentials extends LocalCredentialProvider {
  static inject = ['model']
  constructor(ctx: Context, config: CredentialConfig = {}) { super(ctx, { dshHome: join(homedir(), '.rove'), ...config }) }
  override async resolve(ref: CredentialRef) {
    const key = this.ctx.model.credential(ref)
    if (!key.owned) return super.resolve(ref)
    return key.value === undefined ? undefined : { value: key.value, source: 'app' }
  }
  override async describe(ref: CredentialRef) {
    const key = this.ctx.model.credential(ref)
    if (!key.owned) return super.describe(ref)
    return { configured: key.value !== undefined, writable: false, ...(key.value === undefined ? {} : { source: 'app' }) }
  }
  override async set(ref: CredentialRef, value: string): Promise<void> {
    if (this.ctx.model.credential(ref).owned) throw new Error('Change credentials through model configuration')
    return super.set(ref, value)
  }
  override async unset(ref: CredentialRef): Promise<void> {
    if (this.ctx.model.credential(ref).owned) throw new Error('Change credentials through model configuration')
    return super.unset(ref)
  }
}

function connectionError(message: string) {
  if (/401|403|unauthori[sz]ed|authentication|invalid.*(?:api.?key|key)/i.test(message)) return 'Authentication failed. Check your API key and access to this model.'
  if (/404|model.*not found|not_found/i.test(message)) return 'The model or API endpoint was not found. Check the model ID and API base URL.'
  if (/429|rate.limit|quota/i.test(message)) return 'The provider refused the request because of a rate limit or quota. Check your account and try again.'
  if (/timeout|timed out/i.test(message)) return 'The model did not respond in time. Check the endpoint and try again.'
  if (/ECONNREFUSED|ENOTFOUND|fetch failed|connection error|network/i.test(message)) return 'Could not connect to the model endpoint. Check the URL, network, and whether the local server is running.'
  return message
}

/** One small original-adapter request, with no agent, tools, or session history. */
export async function testModelProfile(input: unknown, signal?: AbortSignal, timeoutMs = 15000): Promise<{ ok: true; latencyMs: number } | { ok: false; message: string }> {
  const ctx = new Context()
  let profile: ModelProfile | undefined
  let timeout: AbortSignal | undefined
  const started = performance.now()
  try {
    profile = validateModelProfile(input)
    await ctx.plugin(LlmRuntime)
    await ctx.plugin(ModelProfileService, { profile })
    await ctx.plugin(ModelCredentials)
    const route = await ctx.model.prepare(timeoutMs)
    timeout = AbortSignal.timeout(timeoutMs)
    const cancellation = signal ? AbortSignal.any([signal, timeout]) : timeout
    for await (const chunk of ctx.llm.stream({ ...route, messages: [createUserMessage({ content: [{ type: 'text', text: 'Reply with OK.' }], source: { kind: 'user' } })], maxTokens: 16, signal: cancellation })) {
      if (chunk.type !== 'finish') continue
      if (chunk.reason.kind === 'error' || chunk.reason.kind === 'aborted') throw new Error(chunk.reason.failure.message)
      return { ok: true, latencyMs: Math.round(performance.now() - started) }
    }
    throw new Error('The endpoint closed without completing a model response')
  } catch (error) {
    return { ok: false, message: signal?.aborted ? 'Connection test cancelled.' : timeout?.aborted ? 'The model did not respond in time. Check the endpoint and try again.' : connectionError(redactModelError(error, profile?.apiKey)) }
  } finally { await ctx.fiber.dispose() }
}
