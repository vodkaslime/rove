import { randomUUID } from 'node:crypto'
import { Context, Service } from '@deepseek-ai/cordis'
import AgentDefaultModel from '@deepseek-ai/dsh-agent-default-model'
import FileSettingsProvider from '@deepseek-ai/dsh-settings-file'
import z from '@deepseek-ai/schemastery'
import { credentialRef } from '@deepseek-ai/dsh-credentials'
import { validateModelProfile, redactModelError, modelRoute, type ModelProfile, type ModelCatalog } from '@rove/runtime/model-profile'
import { DesktopCredentials, type SecretEncryption } from './credentials.js'
import type { ModelProfilesSnapshot, SavedModelProfile, SaveModelProfile, ModelProfileSaveResult, ModelConnectionResult, ModelMigrationReview, ModelMigrationResult } from './model-types.js'

const namespace = 'rove-models'
const idPattern = /^model-[a-f0-9-]{36}$/
const ref = (id: string) => credentialRef(`ROVE_${id.replaceAll('-', '_').toUpperCase()}_API_KEY`)
const publicProfile = ({ provider, model, endpoint, contextWindow, maxTokens, imageInput }: ModelProfile) => ({ provider, model, endpoint,
  ...(imageInput === undefined ? {} : { imageInput }),
  ...(contextWindow === undefined ? {} : { contextWindow }), ...(maxTokens === undefined ? {} : { maxTokens }) })
type StoredProfile = Omit<SavedModelProfile, 'id'>
interface Settings { selected: string | null; profiles: Record<string, StoredProfile> }
interface Options {
  environment: NodeJS.ProcessEnv
  apply(profile: ModelProfile | null, catalog: ModelCatalog, selectCurrent: boolean, targetSessionId?: string): Promise<unknown>
  beforeChange?(): Promise<void>
  test(profile: ModelProfile): Promise<ModelConnectionResult>
  changed?(): void
  migration?: {
    review(id: string): Promise<ModelMigrationReview>
    move(id: string, profile: ModelProfile, revision: number): Promise<{ route: string }>
  }
}
declare module '@deepseek-ai/cordis' { interface Context { desktopModels: DesktopModels } }

/** Desktop profile controls over original Harness settings and credential seams. */
class DesktopModels extends Service {
  static inject = ['settings', 'credentials', 'agentDefaultModel']
  private active: ModelProfilesSnapshot['active'] = { source: 'unconfigured', hasKey: false }
  private warning?: string
  private activeProfile: ModelProfile | null = null
  private tail: Promise<unknown> = Promise.resolve()
  private readonly scope
  private readonly credentials: DesktopCredentials
  constructor(ctx: Context, private readonly options: Options) {
    super(ctx, 'desktopModels')
    this.credentials = ctx.credentials as DesktopCredentials
    const schema: z<Settings> = z.object({
      selected: z.union([z.string(), z.const(null)]).default(null),
      profiles: z.dict(z.object({ name: z.string().required(), provider: z.string().required(), model: z.string().required(), endpoint: z.string().required(), contextWindow: z.number().step(1).min(1), maxTokens: z.number().step(1).min(1), imageInput: z.boolean(), authentication: z.union(['key', 'none']).required() })).default({}),
    })
    this.scope = ctx.settings.register(namespace, schema, { base: { selected: null }, validate: settings => {
      if (Object.keys(settings.profiles).length > 100) throw new Error('At most 100 model profiles can be saved')
      for (const [id, profile] of Object.entries(settings.profiles)) {
        this.identifier(id)
        this.profileName(profile.name)
        if (Object.keys(profile).some(key => !['name', 'provider', 'model', 'endpoint', 'contextWindow', 'maxTokens', 'imageInput', 'authentication'].includes(key))) throw new Error('Model profiles may only contain model metadata; store API keys through the credential service')
        validateModelProfile(profile)
      }
      if (settings.selected !== null && !Object.hasOwn(settings.profiles, settings.selected)) throw new Error('Selected model profile does not exist')
    } })
    ctx.effect(() => this.scope.watch(() => this.options.changed?.()))
    ctx.on('settings/document-updated', () => this.options.changed?.())
    ctx.effect(() => () => this.tail.then(() => undefined))
  }
  private identifier(id: unknown): string {
    if (typeof id !== 'string' || !idPattern.test(id)) throw new Error('Invalid model profile identifier')
    return id
  }
  private profileName(value: unknown) {
    if (typeof value !== 'string' || !value.trim() || value.length > 100) throw new Error('Profile name must contain 1 to 100 characters')
    return value.trim()
  }
  private revision(value: unknown): number {
    if (!Number.isSafeInteger(value) || (value as number) < 0) throw new Error('Reload the model profiles before saving changes')
    return value as number
  }
  private serial<T>(work: () => Promise<T>) {
    const result = this.tail.then(work)
    this.tail = result.catch(() => undefined)
    return result
  }
  /** Finish admitted native writes while the Host still serves their original provider operations. */
  settled(): Promise<void> { return this.tail.then(() => undefined) }
  private async resolved(id: string): Promise<ModelProfile> {
    const profile = this.scope.get().profiles[this.identifier(id)]
    if (!profile) throw new Error('Model profile no longer exists; reload the list')
    const key = profile.authentication === 'key' ? await this.credentials.resolve(ref(id)) : undefined
    if (profile.authentication === 'key' && !key) throw new Error('The saved API key is missing. Edit this profile before using it.')
    return validateModelProfile({ ...publicProfile(profile), ...(key ? { apiKey: key.value } : {}) })
  }
  async initialize() {
    const environment = this.options.environment
    try {
      if (environment.ROVE_MODEL) {
        const profile = validateModelProfile({ provider: environment.ROVE_PROVIDER ?? 'openai-compatible', model: environment.ROVE_MODEL,
          endpoint: environment.ROVE_BASE_URL ?? 'https://api.openai.com/v1', apiKey: environment.ROVE_API_KEY,
          ...(environment.ROVE_CONTEXT_WINDOW ? { contextWindow: Number(environment.ROVE_CONTEXT_WINDOW) } : {}),
          ...(environment.ROVE_IMAGE_INPUT ? { imageInput: environment.ROVE_IMAGE_INPUT === '1' } : {}),
          ...(environment.ROVE_MAX_TOKENS ? { maxTokens: Number(environment.ROVE_MAX_TOKENS) } : {}),
        })
        await this.apply(profile, 'environment')
      } else if (this.startupProfileId()) {
        const id = (this.startupProfileId())!
        await this.apply(await this.resolved(id), 'saved', id)
      } else await this.apply(null, 'unconfigured')
    } catch (error) {
      // A locked keyring must leave the app usable, with a visible recovery path.
      await this.options.apply(null, await this.catalog(), false)
      this.warning = redactModelError(error, environment.ROVE_API_KEY)
    }
  }
  private async apply(profile: ModelProfile | null, source: ModelProfilesSnapshot['active']['source'], id?: string, selectCurrent = false, targetSessionId?: string) {
    await this.options.apply(profile, await this.catalog(id), selectCurrent, targetSessionId)
    this.activeProfile = profile
    this.active = { source, ...(id ? { id } : {}), ...(profile ? { profile: publicProfile(profile) } : {}), hasKey: Boolean(profile?.apiKey) }
    this.warning = undefined
  }
  private async catalog(selectedId?: string): Promise<ModelCatalog> {
    const profiles = await Promise.all(Object.entries(this.scope.get().profiles).map(async ([id, stored]) => {
      let profile = validateModelProfile(publicProfile(stored))
      try { profile = await this.resolved(id) }
      catch { /* The original adapter will report the unavailable named credential. */ }
      return { id, name: stored.name, profile, credentialRequired: stored.authentication === 'key' }
    }))
    return { profiles, ...(selectedId ? { selectedId } : {}) }
  }
  private async refreshCatalog() {
    const id = this.defaultProfileId() ?? this.active.id
    const profile = id ? await this.resolved(id).catch(() => null) : this.activeProfile
    await this.apply(profile, profile ? id ? 'saved' : this.active.source : 'unconfigured', profile ? id : undefined)
  }
  private defaultProfileId(): string | undefined {
    const selection = this.ctx.agentDefaultModel.currentSelection()
    return Object.keys(this.scope.get().profiles).find(id => modelRoute(id) === selection.provider)
  }
  private startupProfileId(): string | undefined {
    const original = this.ctx.agentDefaultModel.currentSelection()
    return this.defaultProfileId() ?? (original.provider.startsWith('rove-model-') ? undefined : this.scope.get().selected ?? undefined)
  }
  /** Rehydrate the original default before replacing a Host, preserving unsaved native credentials. */
  async configuration(): Promise<{ profile: ModelProfile | null; catalog: ModelCatalog }> {
    const id = this.defaultProfileId() ?? this.active.id
    const profile = id ? await this.resolved(id).catch(() => null) : this.activeProfile
    return { profile, catalog: await this.catalog(profile ? id : undefined) }
  }
  async snapshot(): Promise<ModelProfilesSnapshot> {
    const revision = this.ctx.settings.describe().find(row => row.ns === namespace)!.revision
    const profiles = await Promise.all(Object.entries(this.scope.get().profiles).map(async ([id, profile]) => {
      const metadata = { id, name: profile.name, authentication: profile.authentication, ...publicProfile(profile) }
      try { return { ...metadata, credential: await this.credentials.describe(ref(id)) } }
      catch (error) { return { ...metadata, credential: { configured: false, writable: false }, credentialError: redactModelError(error) } }
    }))
    const selected = this.defaultProfileId()
    const defaultProfile = selected ? profiles.find(profile => profile.id === selected) : undefined
    const active = defaultProfile ? { source: 'saved' as const, id: defaultProfile.id, profile: publicProfile(defaultProfile), hasKey: defaultProfile.authentication === 'key' && defaultProfile.credential.configured } : this.active
    return { revision, profiles: profiles.sort((a, b) => a.name.localeCompare(b.name)), active: structuredClone(active), storage: this.credentials.availability(), ...(this.warning ? { warning: this.warning } : {}) }
  }
  warningMessage() { return this.warning }
  /** Review native and original provider revisions without decrypting the saved key. */
  reviewMigration(id: string, revision: number): Promise<ModelMigrationReview> {
    return this.serial(async () => {
      this.checkMigration(id, revision)
      return this.options.migration!.review(id)
    })
  }
  private checkMigration(id: string, revision: number) {
    this.identifier(id); this.revision(revision)
    if (!this.options.migration) throw new Error('Model migration is unavailable')
    if (!Object.hasOwn(this.scope.get().profiles, id)) throw new Error('Model profile no longer exists; reload the list')
    if (this.ctx.settings.describe().find(row => row.ns === namespace)!.revision !== revision) throw new Error('Model profiles changed. Reload before moving this profile.')
  }
  /** Transfer a reviewed saved route to original Models, retaining the source on incomplete writes. */
  migrate(id: string, revision: number, providerRevision: number, confirmed: boolean): Promise<ModelMigrationResult> {
    return this.serial(async () => {
      if (confirmed !== true) throw new Error('Confirm the credential-storage change before moving this profile')
      await this.options.beforeChange?.()
      this.checkMigration(id, revision)
      const profile = await this.resolved(id)
      let route: string
      try { ({ route } = await this.options.migration!.move(id, profile, providerRevision)) }
      catch (error) { throw new Error(redactModelError(error, profile.apiKey)) }
      try {
        await this.ctx.settings.mutate(namespace, [
          ...(this.scope.get().selected === id ? [{ op: 'set' as const, path: ['selected'], value: null }] : []),
          { op: 'unset', path: ['profiles', id] },
        ], revision)
      } catch (error) {
        return { route, snapshot: await this.snapshot(), warning: `The Models provider was saved. The encrypted profile was retained because its list changed or could not be saved. Reload and retry the move. ${redactModelError(error, profile.apiKey)}` }
      }
      if (this.active.id === id) { this.activeProfile = null; this.active = { source: 'unconfigured', hasKey: false } }
      let warning: string | undefined
      try { await this.refreshCatalog() }
      catch (error) { warning = `The provider was moved. Restart Rove to refresh its model list. ${redactModelError(error, profile.apiKey)}` }
      try { await this.credentials.unset(ref(id)) }
      catch { warning = [warning, 'The provider was moved, but its unused encrypted key could not be removed.'].filter(Boolean).join(' ') }
      return { route, snapshot: await this.snapshot(), ...(warning ? { warning } : {}) }
    })
  }
  save(input: SaveModelProfile): Promise<ModelProfileSaveResult> {
    return this.serial(async () => {
      await this.options.beforeChange?.()
      if (!input || typeof input !== 'object') throw new Error('Provide a model profile')
      const expected = this.revision(input.revision)
      const id = input.id === undefined ? `model-${randomUUID()}` : this.identifier(input.id)
      const existing = this.scope.get().profiles[id]
      if (input.id && !existing) throw new Error('Model profile no longer exists; reload the list')
      if (!input.key || !['keep', 'replace', 'remove'].includes(input.key.action)) throw new Error('Choose how to handle the API key')
      const profile = validateModelProfile({ provider: input.provider, model: input.model, endpoint: input.endpoint, contextWindow: input.contextWindow, maxTokens: input.maxTokens, imageInput: input.imageInput, ...(input.key.action === 'replace' ? { apiKey: input.key.value } : {}) })
      if (input.key.action === 'replace' && !profile.apiKey) throw new Error('Enter an API key, or choose no API key')
      if (input.key.action === 'replace' && !this.credentials.availability().available) throw new Error(this.credentials.availability().message)
      const metadata: StoredProfile = { name: this.profileName(input.name), ...publicProfile(profile), authentication: input.key.action === 'replace' ? 'key' : input.key.action === 'remove' ? 'none' : existing?.authentication ?? 'none' }
      // Like Harness's model editor, commit settings before credentials. The
      // result distinguishes a saved row from an incomplete credential write.
      await this.ctx.settings.mutate(namespace, [{ op: 'set', path: ['profiles', id], value: metadata }], expected)
      let credentialError: string | undefined
      try {
        if (input.key.action === 'replace') await this.credentials.set(ref(id), profile.apiKey!)
        else if (input.key.action === 'remove') await this.credentials.unset(ref(id))
      } catch (error) { credentialError = redactModelError(error, profile.apiKey) }
      await this.refreshCatalog()
      return { id, snapshot: await this.snapshot(), ...(credentialError ? { credentialError } : {}) }
    })
  }
  select(id: string | null, revision: number, targetSessionId?: string) {
    return this.serial(async () => {
      this.revision(revision)
      if (this.ctx.settings.describe().find(row => row.ns === namespace)!.revision !== revision) throw new Error('Model profiles changed. Reload before selecting a profile.')
      const profile = id === null ? null : await this.resolved(id)
      await this.apply(profile, id === null ? 'unconfigured' : 'saved', id ?? undefined, true, targetSessionId)
      try { await this.ctx.settings.update(namespace, { selected: id }, revision) }
      catch (error) { this.warning = 'The model changed for this app run, but the startup selection could not be saved. Reload the profiles and select it again.'; throw error }
      return this.snapshot()
    })
  }
  temporary(profile: ModelProfile | null, targetSessionId?: string) {
    return this.serial(async () => {
      await this.apply(profile ? validateModelProfile(profile) : null, profile ? 'temporary' : 'unconfigured', undefined, true, targetSessionId)
      return this.snapshot()
    })
  }
  use(input: { id?: string; profile?: ModelProfile; useSavedKey?: boolean }, targetSessionId?: string) {
    return this.serial(async () => {
      await this.apply(await this.draft(input), 'temporary', undefined, true, targetSessionId)
      return this.snapshot()
    })
  }
  remove(id: string, revision: number) {
    return this.serial(async () => {
      await this.options.beforeChange?.()
      this.identifier(id); this.revision(revision)
      if (!Object.hasOwn(this.scope.get().profiles, id)) throw new Error('Model profile no longer exists; reload the list')
      if (this.ctx.settings.describe().find(row => row.ns === namespace)!.revision !== revision) throw new Error('Model profiles changed. Reload before deleting this profile.')
      const wasDefault = (this.defaultProfileId() ?? this.active.id) === id
      await this.credentials.unset(ref(id))
      const ops: Array<{ op: 'set'; path: string[]; value: null } | { op: 'unset'; path: string[] }> = [{ op: 'unset', path: ['profiles', id] }]
      if (wasDefault || this.scope.get().selected === id) ops.unshift({ op: 'set', path: ['selected'], value: null })
      try { await this.ctx.settings.mutate(namespace, ops, revision) }
      catch (error) { this.warning = 'The saved key was removed, but the profile could not be deleted. Reload the list and retry.'; throw error }
      if (wasDefault) {
        this.activeProfile = null
        this.active = { source: 'unconfigured', hasKey: false }
      }
      await this.refreshCatalog()
      return this.snapshot()
    })
  }
  private async draft(input: { id?: string; profile?: ModelProfile; useSavedKey?: boolean }): Promise<ModelProfile> {
    if (!input || typeof input !== 'object') throw new Error('Provide a model configuration')
    if (!input.profile) {
      if (input.id) return this.resolved(input.id)
      throw new Error('Provide a model configuration')
    }
    const profile = validateModelProfile(input.profile)
    if (!input.useSavedKey) return profile
    if (!input.id) throw new Error('Choose a saved profile to use its key')
    const stored = await this.resolved(input.id)
    if (stored.endpoint !== profile.endpoint) throw new Error('Save the new endpoint first, or enter a key to use it')
    return { ...profile, apiKey: stored.apiKey }
  }
  async test(input: { id?: string; profile?: ModelProfile; useSavedKey?: boolean }): Promise<ModelConnectionResult> {
    let profile: ModelProfile | undefined
    try {
      profile = await this.draft(input)
      return await this.options.test(profile)
    } catch (error) { return { ok: false, message: redactModelError(error, profile?.apiKey) } }
  }
}

export async function createDesktopModels(options: Options & { settingsPath: string; credentialsPath: string; encryption: SecretEncryption; platform?: string }) {
  const ctx = new Context()
  try {
    await ctx.plugin(FileSettingsProvider, { path: options.settingsPath })
    await ctx.plugin(DesktopCredentials, { path: options.credentialsPath, encryption: options.encryption, platform: options.platform, environment: options.environment })
    await ctx.plugin(AgentDefaultModel, { provider: 'rove', model: 'unconfigured' })
    await ctx.plugin(DesktopModels, options)
    await ctx.desktopModels.initialize()
    return { ctx, models: ctx.desktopModels, dispose: () => ctx.fiber.dispose() }
  } catch (error) { await ctx.fiber.dispose(); throw error }
}
