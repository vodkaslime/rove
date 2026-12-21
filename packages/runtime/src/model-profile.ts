import { normalizeApiKey } from '@deepseek-ai/dsh-llm'

export interface ModelProfile {
  provider: string
  model: string
  endpoint: string
  apiKey?: string
  /** Adapter-owned capacity; omission retains the original provider default. */
  contextWindow?: number
  /** Optional provider output cap. */
  maxTokens?: number
  /** Explicit image capability for endpoints absent from the provider catalog. */
  imageInput?: boolean
}

/** One native saved profile projected into the original adapter directory. */
export interface ModelRouteProfile {
  /** Stable saved identity; independent of the model or endpoint label. */
  id: string
  name: string
  profile: ModelProfile
  /** Missing/locked saved keys must never become keyless requests. */
  credentialRequired: boolean
}

/** Native model state delivered privately to the Host before session activation. */
export interface ModelCatalog {
  profiles: ModelRouteProfile[]
  selectedId?: string
}

/** Stable original provider route for a saved native profile. */
export function modelRoute(id: string): string {
  if (!/^model-[a-f0-9-]{36}$/.test(id)) throw new Error('Invalid model profile identifier')
  return `rove-${id}`
}

/** Validate model configuration without including credentials in errors. */
export function validateModelProfile(value: unknown): ModelProfile {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Provide a model profile')
  const input = value as Record<string, unknown>
  const field = (key: string, limit: number) => {
    const value = input[key]
    if (typeof value !== 'string' || !value.trim() || value.length > limit) throw new Error(`Provide a valid ${key}`)
    return value.trim()
  }
  const provider = field('provider', 128), model = field('model', 256), endpoint = field('endpoint', 2048)
  let url: URL
  try { url = new URL(endpoint) } catch { throw new Error('Endpoint must be an absolute HTTP or HTTPS API URL') }
  if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password || url.search || url.hash) {
    throw new Error('Endpoint must be an HTTP or HTTPS API URL without embedded credentials, query parameters, or a fragment')
  }
  let apiKey: string | undefined
  if (input.apiKey !== undefined) {
    if (typeof input.apiKey !== 'string' || input.apiKey.length > 8192) throw new Error('Provide a valid API key')
    if (input.apiKey.trim()) {
      const checked = normalizeApiKey(input.apiKey)
      if (!checked.ok) throw new Error('API key must contain printable characters without spaces or line breaks')
      apiKey = checked.value
    }
  }
  const capacities: Pick<ModelProfile, 'contextWindow' | 'maxTokens'> = {}
  for (const key of ['contextWindow', 'maxTokens'] as const) {
    const value = input[key]
    if (value === undefined) continue
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) throw new Error(`${key} must be a positive whole number`)
    capacities[key] = value
  }
  if (input.imageInput !== undefined && typeof input.imageInput !== 'boolean') throw new Error('Image input must be enabled or disabled')
  return { ...(input.imageInput === undefined ? {} : { imageInput: input.imageInput }), provider, model, endpoint: url.href.replace(/\/+$/, ''), ...(apiKey ? { apiKey } : {}), ...capacities }
}

/** Provider responses can echo authorization values; keep those off UI/log surfaces. */
export function redactModelError(error: unknown, key?: string, maxChars = 2000): string {
  let text = error instanceof Error ? error.message : String(error)
  if (key) text = text.replaceAll(key, '[redacted]')
  return text.replace(/Bearer\s+[^\s"'<>]+/gi, 'Bearer [redacted]').slice(0, maxChars)
}
