/** OAuth application values are supplied by the release build, not by each user. */
export type OAuthProvider = 'gmail' | 'microsoft'

export interface OAuthProviderConfig {
  clientId?: string
  source: 'rove' | 'environment'
}

// These identifiers are replaced by the mail build when a release pipeline
// supplies them. `typeof` keeps source checkouts and local tests safe when the
// build constants are not defined.
declare const __ROVE_GMAIL_CLIENT_ID__: string | undefined
declare const __ROVE_GMAIL_CLIENT_SECRET__: string | undefined
declare const __ROVE_MICROSOFT_CLIENT_ID__: string | undefined
declare const __ROVE_MICROSOFT_CLIENT_SECRET__: string | undefined

const bundled = (value: unknown) => typeof value === 'string' ? value.trim() || undefined : undefined
const BUNDLED_VALUES: Record<string, string | undefined> = {
  ROVE_GMAIL_CLIENT_ID: bundled(typeof __ROVE_GMAIL_CLIENT_ID__ === 'undefined' ? undefined : __ROVE_GMAIL_CLIENT_ID__),
  ROVE_GMAIL_CLIENT_SECRET: bundled(typeof __ROVE_GMAIL_CLIENT_SECRET__ === 'undefined' ? undefined : __ROVE_GMAIL_CLIENT_SECRET__),
  ROVE_MICROSOFT_CLIENT_ID: bundled(typeof __ROVE_MICROSOFT_CLIENT_ID__ === 'undefined' ? undefined : __ROVE_MICROSOFT_CLIENT_ID__),
  ROVE_MICROSOFT_CLIENT_SECRET: bundled(typeof __ROVE_MICROSOFT_CLIENT_SECRET__ === 'undefined' ? undefined : __ROVE_MICROSOFT_CLIENT_SECRET__),
}

function envValue(name: string) {
  const value = process.env[name]?.trim()
  return value || BUNDLED_VALUES[name]
}

export function builtInOAuthClientSecret(provider: OAuthProvider) {
  const envName = provider === 'gmail' ? 'ROVE_GMAIL_CLIENT_SECRET' : 'ROVE_MICROSOFT_CLIENT_SECRET'
  return envValue(envName)
}

export function builtInOAuthConfig(provider: OAuthProvider): OAuthProviderConfig {
  const envName = provider === 'gmail' ? 'ROVE_GMAIL_CLIENT_ID' : 'ROVE_MICROSOFT_CLIENT_ID'
  const clientId = envValue(envName)
  return { ...(clientId ? { clientId } : {}), source: clientId ? 'environment' : 'rove' }
}

export function resolveOAuthClientId(provider: OAuthProvider, override?: string) {
  return override?.trim() || builtInOAuthConfig(provider).clientId
}
