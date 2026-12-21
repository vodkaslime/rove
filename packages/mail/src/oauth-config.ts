/** Public OAuth application identifiers belong to the app, not to the user. */
export type OAuthProvider = 'gmail' | 'microsoft'

export interface OAuthProviderConfig {
  clientId?: string
  source: 'rove' | 'environment'
}

function envValue(name: string) {
  const value = process.env[name]?.trim()
  return value || undefined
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
