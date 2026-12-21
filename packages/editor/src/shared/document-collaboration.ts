import type { DocumentAccessGrant, DocumentAccessResource } from './document-access.js'
import { documentAccessDenied, documentResourceDenied, documentResourceLimit, documentUploadInvalid } from './document-access.js'
import type { NoteAsset, NoteRecord } from './document.js'

export type SharedDocument = { kind: 'native'; record: NoteRecord }
  | { kind: 'markdown'; record: { path: string; text: string; version: string } }
export type SharedDocumentOpened = SharedDocument & { grant: DocumentAccessGrant }
export interface SharedDocumentUpload { asset: NoteAsset; resource: DocumentAccessResource }
export interface DocumentSharingHttps { hostname: string; certificateFile: string; privateKeyFile: string }
export interface DocumentSharingSettings { enabled: boolean; host: '127.0.0.1' | '0.0.0.0'; port: number; https?: DocumentSharingHttps | null }
export interface DocumentSharingConfiguration { value: DocumentSharingSettings; revision: number; writable: boolean }
export interface DocumentSharingStatus { running: boolean; origins: string[]; port?: number; error?: string }
export const documentSharingHttpsRequired = 'Local-network editing requires HTTPS. Configure a trusted certificate and its hostname, or choose This computer.'
export const documentSharingHttpsFailed = 'Document sharing could not start. Check the port, HTTPS certificate files and matching hostname, then try again.'
export function validateDocumentSharingSettings(value: DocumentSharingSettings) {
  if (!value || typeof value.enabled !== 'boolean' || !['127.0.0.1', '0.0.0.0'].includes(value.host)
    || !Number.isSafeInteger(value.port) || value.port < 0 || value.port > 65535) throw new Error('Choose valid document-sharing settings.')
  if (value.https != null) {
    const tls = value.https
    if (typeof tls !== 'object' || Object.keys(tls).some(key => !['hostname', 'certificateFile', 'privateKeyFile'].includes(key))
      || [tls.hostname, tls.certificateFile, tls.privateKeyFile].some(path => typeof path !== 'string' || !path.trim() || path.length > 4096 || path.includes('\0'))) throw new Error('Choose valid document-sharing settings.')
    let url: URL
    try { url = new URL('https://' + tls.hostname) } catch { throw new Error('Choose valid document-sharing settings.') }
    if (tls.hostname.startsWith('[') || /[\s/@?#\\]/.test(tls.hostname) || url.port || url.username || url.password || url.pathname !== '/' || url.search || url.hash
      || url.host !== tls.hostname.toLowerCase()) throw new Error('Choose a hostname or IPv4 address without a scheme, port or path.')
  }
}
export const sharedConnectionClosed = 'The shared document connection has closed. Your draft is retained.'
export const sharedConnectionFailed = 'Could not reach the shared document. Your draft is retained.'
export const sharedResponseInvalid = 'The shared document returned an invalid response. Your draft is retained.'

/** Only these original protocol failures cross the document-only carrier. */
export const documentCollaborationErrors = new Set([
  documentAccessDenied, documentResourceDenied, documentResourceLimit, documentUploadInvalid,
  'Live editing ended. Keep your draft and reconnect.',
  'Live editing history expired. Keep your draft and reconnect.',
  'The live document changed outside this session. Keep your draft and review the saved file.',
  'This live editing participant has read-only access.',
  'Invalid live editing update.',
  'Live editing updates exceed their message limit.',
  'Live document properties changed concurrently. Keep your draft and review the saved document.',
  'The document changed. Request a new proposal before applying changes.',
  'Close an inactive live document before joining another.',
  'This live document already has 32 participants.',
])
