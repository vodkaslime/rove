import type { Context } from '@deepseek-ai/cordis'
import { credentialRef } from '@deepseek-ai/dsh-credentials'
import { modelRoute, validateModelProfile, type ModelProfile } from '@rove/runtime/model-profile'
import { isDeepStrictEqual } from 'node:util'

const namespace = 'llm-pi-ai'

/** Preserve the adapter's exact composed profile when transferring it to original Models settings. */
function candidate(ctx: Context, id: string) {
  const route = modelRoute(id)
  const section = ctx.settings.describe().find(section => section.ns === namespace)
  if (!section) throw new Error('Models settings are unavailable in this configuration')
  const base = (section.base as { providers?: Record<string, Record<string, unknown>> } | undefined)?.providers?.[route]
  if (!base) throw new Error('This saved profile is unavailable in the running Host. Reload the profiles and retry.')
  const ref = credentialRef(`${route.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}_API_KEY`)
  const profile: Record<string, unknown> = { ...structuredClone(base), apiKeyEnv: ref }
  const existing = (section.user as { providers?: Record<string, unknown> } | undefined)?.providers?.[route]
  if (existing !== undefined && !isDeepStrictEqual(existing, profile)) {
    throw new Error('This profile has custom Models settings. Review or reset its override in Settings → Models before moving it.')
  }
  return { route, section, profile, ref, alreadySaved: existing !== undefined }
}

/** Read the original revision before the user confirms a credential-storage change. */
export function prepareModelMigration(ctx: Context, id: string) {
  return { providerRevision: candidate(ctx, id).section.revision }
}

/** Use original credential writes and revisioned Settings; no history or default selection changes. */
export async function migrateModelProfile(ctx: Context, id: string, input: ModelProfile, revision: number) {
  if (!Number.isSafeInteger(revision) || revision < 0) throw new Error('Review the migration again before continuing')
  const source = validateModelProfile(input)
  const next = candidate(ctx, id)
  if (next.section.revision !== revision) throw new Error('Models settings changed. Review the migration again before continuing.')
  const models = next.profile.models as Array<{ id: string }>
  if (next.profile.baseURL !== source.endpoint || models.length !== 1 || models[0]?.id !== source.model) {
    throw new Error('The running profile changed. Reload the profiles before moving it.')
  }
  const info = await ctx.credentials.describe(next.ref)
  if (!info.writable) throw new Error('The shared credential is read-only. Remove its environment override before moving this profile.')
  const value = source.apiKey ?? 'rove-local'
  const existing = await ctx.credentials.resolve(next.ref)
  if (existing && existing.value !== value) throw new Error('A different shared credential already uses this profile name. Review Settings → Models before continuing.')
  // The new reference is unused by the native route. A failed Settings write
  // leaves that route and its encrypted source usable; retry reuses this key.
  await ctx.credentials.set(next.ref, value)
  if (!next.alreadySaved) await ctx.settings.mutate(namespace, [{ op: 'set', path: ['providers', next.route], value: next.profile }], revision)
  return { route: next.route }
}
