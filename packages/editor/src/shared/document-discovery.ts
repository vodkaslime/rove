import type { JsonSchemaNode } from '@deepseek-ai/dsh-tools'
import type { NoteRecord } from './document.js'
import { isNotePath } from './files.js'
import { libraryFileId, libraryFilePath, markdownFile } from './markdown-library.js'

/** Original Inspect subset; the existing Host search enforces bounds and paths. */
export const libraryQuerySchema = { type: 'object', additionalProperties: false, properties: {
  text: { type: 'string', description: 'Search text, at most 1,000 characters.' },
  literal: { type: 'boolean', description: 'Match the complete text literally instead of splitting it into tokens.' },
  tag: { type: 'string', description: 'Tag filter, at most 1,000 characters.' },
  folder: { type: 'string', description: 'Workspace-relative folder filter, at most 1,000 characters.' },
  updatedAfter: { type: 'string', description: 'Inclusive native document modification date, YYYY-MM-DD. Markdown modification dates are unavailable.' },
  updatedBefore: { type: 'string', description: 'Inclusive native document modification date, YYYY-MM-DD. Markdown modification dates are unavailable.' },
  offset: { type: 'integer', description: 'Non-negative result offset. Defaults to 0.' },
  limit: { type: 'integer', description: 'Page size from 1 to 200. Defaults to 100.' },
  documentIds: { type: 'array', items: { type: 'string' }, description: 'At most 10,000 native or Markdown library identities.' },
  order: { type: 'string', enum: ['updated', 'given'] },
  reuse: { type: 'string', enum: ['template', 'fragment'] },
  property: { type: 'string', description: 'Property name, at most 1,000 characters.' },
  propertyValue: { type: 'string', description: 'Property value filter, at most 1,000 characters.' },
  propertyDate: { type: 'object', additionalProperties: false, description: 'Match valid calendar-date strings in the named native or Markdown property. Inclusive optional bounds; omit propertyValue. An empty object matches any valid calendar date.', properties: {
    after: { type: 'string', description: 'Inclusive lower calendar date, YYYY-MM-DD.' },
    before: { type: 'string', description: 'Inclusive upper calendar date, YYYY-MM-DD.' },
  } },
  match: { type: 'string', enum: ['content', 'title'] },
} } satisfies JsonSchemaNode

/** Saved bytes never provide the live identity/revision required to edit a buffer. */
export type SavedDocument = { origin: 'saved'; editorId: string; workspaceId: string } & (
  | { kind: 'document' } & NoteRecord
  | { kind: 'markdown'; path: string; version: string; source: string }
)

export function documentStorageKind(path: string): 'document' | 'markdown' {
  if (isNotePath(path)) return 'document'
  if (typeof path === 'string' && markdownFile(path) && libraryFilePath(libraryFileId(path)) === path) return 'markdown'
  throw new Error('Choose a valid location inside this workspace.')
}
