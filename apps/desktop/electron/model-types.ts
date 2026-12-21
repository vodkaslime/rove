import type { ModelProfile } from '@rove/runtime'

export interface SavedModelProfile extends Omit<ModelProfile, 'apiKey'> {
  id: string
  name: string
  authentication: 'key' | 'none'
}
export interface ModelProfilesSnapshot {
  revision: number
  profiles: Array<SavedModelProfile & { credential: { configured: boolean; writable: boolean; source?: string }; credentialError?: string }>
  active: { source: 'unconfigured' | 'environment' | 'temporary' | 'saved'; id?: string; profile?: Omit<ModelProfile, 'apiKey'>; hasKey: boolean }
  storage: { available: boolean; backend: string; message?: string }
  warning?: string
}
export interface SaveModelProfile {
  id?: string
  revision: number
  name: string
  provider: string
  model: string
  endpoint: string
  contextWindow?: number
  maxTokens?: number
  imageInput?: boolean
  key: { action: 'keep' | 'remove' } | { action: 'replace'; value: string }
}
export interface ModelProfileSaveResult { id: string; snapshot: ModelProfilesSnapshot; credentialError?: string }
export interface ModelMigrationReview { providerRevision: number; settingsPath: string; credentialsPath: string }
export interface ModelMigrationResult { route: string; snapshot: ModelProfilesSnapshot; warning?: string }
export type ModelConnectionResult = { ok: true; latencyMs: number } | { ok: false; message: string }
