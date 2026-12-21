export interface PublicationSettings { enabled: boolean; host: '127.0.0.1' | '0.0.0.0'; port: number }
export interface ReadingPublication {
  id: string; source: string; title: string; createdAt: string; updatedAt: string;
  expiresAt?: string; revoked: boolean; revision: string; version: string;
  pages: number; assets: number; bytes: number; linkPath: string;
}
export interface PublicationInput {
  source: string; title: string; hours: number; id?: string; version?: string;
}
export interface PublicationStatus { running: boolean; origins: string[]; port?: number; error?: string }
export interface PublicationList { entries: ReadingPublication[]; errors: { path: string; message: string }[] }
export const publicationHours = [0, 1, 24, 168, 720] as const
export const publicationExpired = 'This reading link is unavailable or has expired.'
export const publicationChanged = 'The publication changed. Refresh its details before updating it.'
export function validatePublicationSettings(value: PublicationSettings) {
  if (!value || typeof value.enabled !== 'boolean' || !['127.0.0.1', '0.0.0.0'].includes(value.host)
    || !Number.isSafeInteger(value.port) || value.port < 0 || value.port > 65535) throw new Error('Choose valid reading-link server settings.')
}

export interface PublicationConfiguration { value: PublicationSettings; revision: number; writable: boolean }
