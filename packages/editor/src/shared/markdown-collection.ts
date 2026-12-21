import type { BundleNote, DocumentBundle } from './document-bundle.js'
import { MAX_TRANSFER_BYTES, portablePath } from './document-portability.js'
import { markdownFile, MARKDOWN_LIBRARY_BYTES } from './markdown-library.js'
import { markdownLocation, rewriteMarkdownDestinations } from './markdown-relocation.js'
import { notePath } from './files.js'

export const MAX_COLLECTION_FILES = 2047
export const invalidCollection = 'Choose a Markdown collection with portable, unique file paths.'
export const collectionFileLimit = 'Markdown collections are limited to 2,047 files including attachments.'
export type CollectionIssueKind = 'missing' | 'ambiguous' | 'outside' | 'excluded'
export interface CollectionIssue { path: string; kind: CollectionIssueKind; target?: string }
export interface MarkdownCollectionPreview { bundle: DocumentBundle; issues: CollectionIssue[] }
const generated = new Set(['node_modules', 'vendor', 'dist', 'build', 'coverage', 'target', '__pycache__', '__MACOSX'])
export const excludedCollectionPath = (path: string) => path.split('/').some(part => part.startsWith('.') || generated.has(part)) || /\.rove\.json$/i.test(path)
const encode = (value: string) => encodeURIComponent(value).replace(/[!'()*]/g, char => '%' + char.charCodeAt(0).toString(16).toUpperCase())
const withoutExtension = (path: string) => path.replace(/\.(md|markdown)$/i, '')

/** Explicit relative paths keep Wiki links scoped to the imported collection,
 * even beside existing notes with the same title or basename. */
function relative(from: string, target: string, wiki: boolean) {
  const base = from.split('/').slice(0, -1), parts = target.split('/')
  while (base.length && parts.length && base[0] === parts[0]) { base.shift(); parts.shift() }
  const value = [...base.map(() => '..'), ...parts.map(part => wiki ? part : encode(part))].join('/')
  return wiki && !value.startsWith('../') ? './' + value : value
}
function contained(from: string, target: string) {
  if (target.startsWith('/') || /[\\\x00-\x1f]/.test(target)) return
  const parts = from.split('/').slice(0, -1)
  for (const part of target.split('/')) {
    if (part === '..') { if (!parts.length) return; parts.pop() }
    else if (part && part !== '.') parts.push(part)
  }
  const result = parts.join('/')
  return portablePath(result) ? result : undefined
}
export function validateMarkdownCollection(bundle: DocumentBundle) {
  if (bundle.notes.some(note => note.kind !== 'markdown') || [...bundle.notes.map(note => note.path), ...bundle.assets.keys()].some(excludedCollectionPath)) throw new Error(invalidCollection)
  for (const note of bundle.notes) markdownLocation(note.path)
  for (const path of bundle.assets.keys()) notePath(path, true)
}

/** Raw files remain raw files. This intake neither executes external app config
 * nor converts unknown formats into invented native blocks. */
export function prepareMarkdownCollection(files: Record<string, Uint8Array>): MarkdownCollectionPreview {
  const entries = Object.entries(files), paths = new Set<string>(), issues: CollectionIssue[] = []
  if (entries.length > MAX_COLLECTION_FILES) throw new Error(collectionFileLimit)
  if (entries.reduce((sum, [, bytes]) => sum + bytes.length, 0) > MAX_TRANSFER_BYTES) throw new Error('Document transfers are limited to 64 MiB including attachments.')
  for (const [path] of entries) {
    if (!portablePath(path) || paths.has(path.toLowerCase())) throw new Error(invalidCollection)
    paths.add(path.toLowerCase())
  }
  for (const path of paths) for (let at = path.indexOf('/'); at >= 0; at = path.indexOf('/', at + 1)) if (paths.has(path.slice(0, at))) throw new Error(invalidCollection)
  const notes: BundleNote[] = [], assets = new Map<string, Uint8Array>()
  for (const [path, bytes] of entries.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) {
    if (excludedCollectionPath(path)) { issues.push({ path, kind: 'excluded' }); continue }
    if (markdownFile(path)) {
      if (bytes.length > MARKDOWN_LIBRARY_BYTES) throw new Error('Editor content is limited to 1 MiB.')
      let source: string
      try { source = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes) }
      catch { throw new Error('Markdown collections require UTF-8 text. Convert the source encoding before importing.') }
      if (source.includes('\0')) throw new Error('Expected UTF-8 text up to 1 MiB.')
      notes.push({ path, kind: 'markdown', source })
    } else assets.set(path, bytes)
  }
  if (!notes.length) throw new Error('No importable Markdown files were found in this selection.')
  const root = notes.find(note => /(?:^|\/)(?:index|readme)\.md$/i.test(note.path))?.path ?? notes[0]!.path
  const bundle: DocumentBundle = { root, notes, assets, collection: true }
  validateMarkdownCollection(bundle)
  issues.push(...collectionReferences(bundle).issues)
  return { bundle, issues }
}

/** Resolve only selected files. Missing and ambiguous Wiki destinations become
 * explicitly relative, retaining aliases/anchors and preventing library fallback.
 * Ordinary links, code, frontmatter and unknown extension syntax stay intact. */
export function collectionReferences(bundle: DocumentBundle) {
  const files = [...bundle.notes.map(note => note.path), ...bundle.assets.keys()], paths = new Set(files)
  const issues: CollectionIssue[] = [], notes = bundle.notes.map(note => {
    const encoder = new TextEncoder(); let sourceBytes = encoder.encode(note.source).length
    const reported = new Set<string>()
    const report = (target: string, kind: CollectionIssueKind) => {
      if (!reported.has(kind + '\0' + target)) { reported.add(kind + '\0' + target); issues.push({ path: note.path, target, kind }) }
    }
    const result = rewriteMarkdownDestinations(note.source, (href, wiki, embedded, aliased) => {
      if (!href || href.startsWith('#') || /^[a-z][a-z\d+.-]*:/i.test(href) || href.startsWith('//')) return
      const at = href.search(wiki ? /#/ : /[?#]/), fragment = at < 0 ? '' : href.slice(at), raw = at < 0 ? href : href.slice(0, at)
      let target: string
      try { target = wiki ? raw : decodeURIComponent(raw) } catch { report(href, 'outside'); return }
      const local = contained(note.path, target)
      if (!local) { report(href, 'outside'); return }
      if (!wiki) { if (!paths.has(local)) report(href, 'missing'); return }
      const explicit = /^\.\.?\//.test(target), rooted = contained('root.md', target)
      const match = (path: string | undefined) => path ? files.filter(file => file === path || markdownFile(file) && withoutExtension(file) === withoutExtension(path)) : []
      let candidates = match(local)
      if (!explicit && !candidates.length) candidates = match(rooted)
      if (!explicit && !candidates.length && !target.includes('/')) candidates = files.filter(file => {
        const name = file.split('/').at(-1)!
        return name === target || markdownFile(file) && withoutExtension(name) === withoutExtension(target)
      })
      if (candidates.length !== 1) report(href, candidates.length ? 'ambiguous' : 'missing')
      const destination = relative(note.path, candidates.length === 1 ? candidates[0]! : local, true) + fragment
      // Unaliased Wiki links display their destination. Keep that visible label
      // when making its path explicit, without touching an authored rich alias.
      const replacement = destination + (!embedded && !aliased && destination !== href ? '|' + href : '')
      sourceBytes += encoder.encode(replacement).length - encoder.encode(href).length
      if (sourceBytes > MARKDOWN_LIBRARY_BYTES) throw new Error('Editor content is limited to 1 MiB.')
      return replacement
    })
    return { ...note, source: result.text }
  })
  return { notes, issues }
}
