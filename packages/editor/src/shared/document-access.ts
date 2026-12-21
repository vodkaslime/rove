export type DocumentAccessRole = 'read' | 'write'
export const documentAccessHours = [1, 24, 168, 720] as const
export const documentAccessDenied = 'This document invitation is unavailable, expired or revoked.'
export const documentAccessChanged = 'Document access changed. Refresh before updating it.'
export const documentAccessInvalid = 'Choose a document, a name, a role and a valid invitation lifetime.'
export const documentAccessDamaged = 'Document access records are unavailable. Existing invitations remain closed.'
export const documentAccessLimit = 'This workspace already has 64 document invitations. Remove revoked invitations before creating another.'
export const documentResourceDenied = 'This shared attachment is unavailable or its access changed.'
export const documentResourceChanged = 'Shared attachments changed. Review the document and its files again.'
export const documentResourceLimit = 'Choose up to 256 shared attachments within the workspace access record limit.'
export const documentUploadInvalid = 'Choose a named attachment up to 256 MiB with a valid media type.'

export interface DocumentAccessResource {
  id: string;
  path: string;
  version: string;
  bytes: number;
  name: string;
  mediaType: string;
}
export interface DocumentAccessUpload { name: string; bytes: number; mediaType: string }
export interface DocumentAccessPreview { path: string; fileVersion: string; resources: DocumentAccessResource[]; errors: { path: string; message: string }[] }

/** A named, path-scoped invitation is not a verified personal account. */
export interface DocumentAccessGrant {
  id: string;
  path: string;
  documentId?: string;
  name: string;
  role: DocumentAccessRole;
  createdAt: number;
  expiresAt: number;
  revoked: boolean;
  version: string;
  resources?: DocumentAccessResource[];
}
export interface DocumentAccessInput {
  path: string;
  name: string;
  role: DocumentAccessRole;
  hours: number;
  resources?: DocumentAccessResource[];
}
export interface DocumentAccessInvitation { grant: DocumentAccessGrant; token: string }
export interface DocumentAccessIdentity { id: string; name: string }
