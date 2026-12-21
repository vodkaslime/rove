import type { Json, NoteSummary } from './document.js'
import type { LibraryQuery, LibraryResult } from './library.js'
import { validLibraryId } from './markdown-library.js'
import { calendarDate } from './property-definitions.js'

export interface SearchDocument { summary: NoteSummary; text: string; folded: string; properties: Record<string, Json> }

/** Shared ranking and pagination for the complete saved-document corpus. */
export function searchDocuments(result: { notes: SearchDocument[]; errors: LibraryResult['errors'] }, query: LibraryQuery = {}): LibraryResult {
    if (!query || typeof query !== 'object') throw new Error('Invalid document search.')
    for (const key of ['text', 'tag', 'folder', 'updatedAfter', 'updatedBefore', 'property', 'propertyValue'] as const)
      if (query[key] !== undefined && (typeof query[key] !== 'string' || query[key].length > 1000)) throw new Error('Invalid document search filter.')
    if (query.reuse !== undefined && !['template', 'fragment'].includes(query.reuse)) throw new Error('Invalid document search filter.')
    if (query.match !== undefined && !['content', 'title'].includes(query.match)) throw new Error('Invalid document search filter.')
    const offset = query.offset ?? 0, limit = query.limit ?? 100
    if (query.documentIds !== undefined && (!Array.isArray(query.documentIds) || query.documentIds.length > 10000 || query.documentIds.some(id => typeof id !== 'string' || !validLibraryId(id)))) throw new Error('Invalid document search identities.')
    if (query.order !== undefined && !['updated', 'given'].includes(query.order)) throw new Error('Invalid document search order.')
    const selected = query.documentIds ? new Map(query.documentIds.map((id, index) => [id, index])) : undefined
    if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > 200) throw new Error('Invalid document search page.')
    const boundary = (date: string | undefined) => {
      if (!date) return undefined
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) throw new Error('Use an ISO date for document search.')
      return date
    }
    const after = boundary(query.updatedAfter), before = boundary(query.updatedBefore)
    const date = query.propertyDate
    if (date !== undefined) {
      if (!date || typeof date !== 'object' || Array.isArray(date) || !query.property || query.propertyValue
        || Object.keys(date).some(key => !['after', 'before'].includes(key))) throw new Error('Choose a property and calendar date bounds without a text filter.')
      for (const value of [date.after, date.before]) {
        if (value !== undefined && (typeof value !== 'string' || value !== '' && !calendarDate(value))) throw new Error('Use valid calendar dates for the property filter.')
      }
      if (date.after && date.before && date.after > date.before) throw new Error('The property date range starts after it ends.')
    }
    const propertyMatches = (properties: Record<string, Json>) => {
      if (!query.property) return true
      if (!Object.hasOwn(properties, query.property)) return false
      const value = properties[query.property]
      if (date !== undefined) return typeof value === 'string' && calendarDate(value)
        && (!date.after || value >= date.after) && (!date.before || value <= date.before)
      return !query.propertyValue || String(typeof value === 'string' ? value : JSON.stringify(value)).toLocaleLowerCase().includes(query.propertyValue.toLocaleLowerCase())
    }
    if (query.literal !== undefined && typeof query.literal !== 'boolean') throw new Error('Invalid document search filter.')
    const tokens = query.literal ? [(query.text ?? '').toLocaleLowerCase()].filter(Boolean) : [...(query.text ?? '').toLocaleLowerCase().matchAll(/"([^"]+)"|(\S+)/g)].map(match => match[1] ?? match[2]!).filter(Boolean)
    const tag = query.tag?.toLocaleLowerCase().replace(/^#/, ''), folder = query.folder?.replace(/\/$/, '')
    const matches = result.notes.filter(note => (!selected || selected.has(note.summary.id)) && tokens.every(token => (query.match === 'title' ? (note.summary.title + '\n' + note.summary.path).toLocaleLowerCase() : note.folded).includes(token))
      && (!query.reuse || note.summary.reuse === query.reuse)
      && propertyMatches(note.properties)
      && (!tag || note.summary.tags.some(value => value.toLocaleLowerCase() === tag))
      && (!folder || (folder === '.' ? !note.summary.path.includes('/') : note.summary.path.startsWith(folder + '/')))
      && (!after || note.summary.updatedAt.slice(0, 10) >= after) && (!before || !!note.summary.updatedAt && note.summary.updatedAt.slice(0, 10) <= before))
    const score = (note: SearchDocument) => tokens.reduce((score, token) => score + (note.summary.title.toLocaleLowerCase().includes(token) ? 10 : 0), 0)
    matches.sort((a, b) => (query.order === 'given' && selected ? selected.get(a.summary.id)! - selected.get(b.summary.id)! : score(b) - score(a)) || b.summary.updatedAt.localeCompare(a.summary.updatedAt) || a.summary.path.localeCompare(b.summary.path))
    return { total: matches.length, errors: result.errors, notes: matches.slice(offset, offset + limit).map(note => {
      const folded = note.text.toLocaleLowerCase(), positions = tokens.map(token => folded.indexOf(token)).filter(position => position >= 0)
      // Keep the matched words near the start of compact library rows while
      // retaining the following passage for inspection and accessible text.
      const start = positions.length ? Math.max(0, Math.min(...positions) - 16) : 0, end = start + 240
      return { ...note.summary, tags: [...note.summary.tags], excerpt: (start ? '…' : '') + note.text.slice(start, end) + (end < note.text.length ? '…' : '') }
    }) }
}
