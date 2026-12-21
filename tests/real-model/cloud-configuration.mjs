/** Resolve an explicitly selected cloud route without retaining its credential. */
export function cloudConfiguration(value, env) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('The cloud configuration must be an object.')
  if (value.wireApi !== 'responses') throw new Error('The selected cloud configuration must use Responses.')
  if (value.localInferenceAllowed !== false || value.modelDownloadsAllowed !== false || value.fallback !== null) {
    throw new Error('Cloud qualification requires local inference and downloads disabled, with no fallback.')
  }
  let endpoint
  try { endpoint = new URL(value.baseUrl) } catch { throw new Error('The cloud configuration needs an HTTPS API root.') }
  if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || endpoint.search || endpoint.hash
    || ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname)) {
    throw new Error('The cloud configuration needs a remote HTTPS API root without credentials, query parameters or fragments.')
  }
  if (typeof value.model !== 'string' || !value.model.trim()) throw new Error('The cloud configuration needs an explicit model.')
  if (typeof value.provider !== 'string' || !/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(value.provider)) throw new Error('The cloud configuration needs a provider identifier.')
  if (!['minimal', 'low', 'medium', 'high', 'xhigh', 'max'].includes(value.reasoningEffort)) throw new Error('The cloud configuration needs an explicit reasoning effort.')
  if (typeof value.apiKeyEnv !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(value.apiKeyEnv) || 'apiKey' in value) {
    throw new Error('The cloud configuration must name a credential environment variable and contain no API key.')
  }
  const apiKey = env[value.apiKeyEnv]?.trim()
  if (!apiKey) throw new Error(`The selected credential environment variable ${value.apiKeyEnv} is empty or unset.`)
  return { provider: value.provider, model: value.model.trim(), endpoint: endpoint.href, api: 'openai-responses',
    reasoningEffort: value.reasoningEffort, apiKeyEnv: value.apiKeyEnv, apiKey, keyless: false }
}

/** Ordinary Harness settings; only an environment reference, never the key, is persisted. */
export function cloudSettings(configuration) {
  const { provider, model, endpoint, reasoningEffort, apiKeyEnv } = configuration
  return {
    'llm-pi-ai': { providers: { [provider]: {
      displayName: 'Cloud qualification', api: 'openai-responses', baseURL: endpoint, apiKeyEnv,
      reasoning: reasoningEffort,
      // The original adapter then sends strict: false instead of omitting it,
      // preserving optional Tool arguments on Responses endpoints.
      compat: { supportsStrictMode: true },
      models: [{ id: model, reasoningEfforts: { [reasoningEffort]: reasoningEffort } }],
      retryPolicy: { mode: 'normal', maxRetries: 0 },
    } } },
    'agent-default-model': { provider, model, reasoningEffort },
  }
}
