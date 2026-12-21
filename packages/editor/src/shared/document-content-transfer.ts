import { selectedRoots } from './block-operations.js'
import { attachmentBlockReferences } from './attachment-library.js'
import type { BlockTransferConversion, BlockTransferFile, BlockTransferPlan, BlockTransferRequest, MarkdownTransferFile, NativeTransferFile } from './document-block-transfer.js'
import { documentJson, editDocument } from './document-edits.js'
import { documentLink, parseDocumentLink, type DocumentLink } from './document-links.js'
import { rewriteNativeReferences } from './document-link-rewrite.js'
import { documentSource, sameDocumentContent } from './document-source.js'
import { documentText, MAX_DOCUMENT_BYTES, validateDocument, type DocumentBlock, type NoteDocument, type NoteSummary } from './document.js'
import { notePath } from './files.js'
import { documentStorageKind } from './document-discovery.js'
import { libraryReference, markdownAnchors, type MarkdownAnchor } from './markdown-links.js'
import { libraryFileId, markdownFile, MARKDOWN_LIBRARY_BYTES } from './markdown-library.js'
import { frontmatterRegion } from './markdown-metadata.js'
import { applyLinkEdits, markdownLocation, rewriteMarkdownDestinations, type LinkEdit } from './markdown-relocation.js'
import { copyMarkdownContent } from './markdown-reuse.js'
import { markdownAttachmentReferences } from './markdown-resources.js'
import { invalidTransferPosition, markdownTransferOffset, markdownTransferTree } from './document-transfer-position.js'
import { insertMarkdownList, markdownListPosition } from './markdown-list-transfer.js'
import { captureTransferredMarkdown, markdownTransferRange, removeTransferredMarkdownResult, unchangedMarkdownTransfer } from './markdown-source-transfer.js'
export { markdownTransferRange } from './markdown-source-transfer.js'

const stale = 'The document changed. Preview the transfer again.'
const invalid = 'Choose complete Markdown blocks to transfer, outside document properties.'
const conversionError = 'The converted content does not preserve its selected passage targets. Preview the transfer again.'
const anchors = (text: string) => markdownAnchors(text).filter(row => row.anchor)
const size = (text: string) => new TextEncoder().encode(text).length
const contentText = (text: unknown): text is string => typeof text === 'string' && !text.includes('\0') && size(text) <= MARKDOWN_LIBRARY_BYTES
export function blockTransferPath(path: string) {
  // Discovery has already admitted configured hidden library roots. Recovery
  // validates a contained document path without reapplying discovery defaults.
  documentStorageKind(path)
  return markdownFile(path) ? markdownLocation(path, path.includes('/') ? [path.split('/').slice(0, -1).join('/')] : []) : notePath(path)
}
const collect = (rows: DocumentBlock[]): string[] => rows.flatMap(row => [row.id, ...collect(row.children ?? [])])

function uniqueAnchors(text: string) {
  const seen = new Set<string>()
  for (const row of anchors(text)) { if (seen.has(row.anchor)) throw new Error('Resolve duplicate Markdown block anchors before transferring content.'); seen.add(row.anchor) }
}

function conversion(value: BlockTransferConversion | undefined, format: 'document' | 'markdown', expected: string[], base?: NoteDocument, sourceAnchors: readonly MarkdownAnchor[] = []) {
  if (!value || value.format !== format || Object.keys(value).some(key => !['format', 'blocks', 'text', 'anchors', 'warnings'].includes(key))
    || !Array.isArray(value.anchors) || value.anchors.length !== expected.length || !Array.isArray(value.warnings) || value.warnings.length > 100
    || value.warnings.some(warning => typeof warning !== 'string' || !warning.trim() || warning.length > 2000)) throw new Error(conversionError)
  let targets: string[]
  if (value.format === 'markdown') {
    if ('blocks' in value || !contentText(value.text) || !value.text.trim() || frontmatterRegion(value.text).present) throw new Error(conversionError)
    uniqueAnchors(value.text); targets = anchors(value.text).map(row => row.anchor)
  } else {
    if ('text' in value || !Array.isArray(value.blocks) || !value.blocks.length || !base) throw new Error(conversionError)
    validateDocument({ ...base, blocks: value.blocks }); documentJson(value.blocks); targets = collect(value.blocks)
  }
  const sources = new Set<string>(), destinations = new Set<string>()
  for (const row of value.anchors) {
    if (!row || Object.keys(row).some(key => !['source', 'target'].includes(key)) || !expected.includes(row.source) || !targets.includes(row.target)
      || sources.has(row.source) || destinations.has(row.target) && !(value.format === 'document' && value.anchors.filter(other => other.target === row.target).every(other => sourceAnchors.find(anchor => anchor.anchor === other.source)?.from === sourceAnchors.find(anchor => anchor.anchor === row.source)?.from))) throw new Error(conversionError)
    sources.add(row.source); destinations.add(row.target)
  }
  return value
}

/** Insert only at a reviewed complete-block boundary, after YAML/BOM at the start.
 * Neither untouched source nor existing destination line endings are rebuilt. */
function insertMarkdown(before: string, fragment: string, at: number, list?: number): { text: string; from: number; to: number; list?: number } {
  if (list !== undefined) return insertMarkdownList(before, fragment, list, at)
  const region = frontmatterRegion(before)
  if (region.warning) throw new Error(region.warning)
  const left = before.slice(0, at), right = before.slice(at), eol = region.eol
  const padding = (text: string, end: boolean) => !text || text === '\ufeff' ? '' : (end ? /(?:\r?\n){2}$/.test(text) : /^(?:\r?\n){2}/.test(text)) ? '' : (end ? /\r?\n$/.test(text) : /^\r?\n/.test(text)) ? eol : eol + eol
  const prefix = padding(left, true), suffix = padding(right, false)
  const text = left + prefix + fragment + suffix + right, from = at + prefix.length, to = from + fragment.length
  const rows = markdownTransferTree(text).children ?? []
  if (rows.some(row => row.position!.start.offset! < from && row.position!.end.offset! > from || row.position!.start.offset! < to && row.position!.end.offset! > to)
    || !rows.some(row => row.position!.start.offset! >= from && row.position!.end.offset! <= to && row.type !== 'definition'))
    throw new Error('Finish the open Markdown block before inserting transferred content.')
  return { text, from, to }
}

function diff(before: string, after: string): LinkEdit[] {
  if (before === after) return []
  let from = 0, end = 0
  while (from < before.length && from < after.length && before[from] === after[from]) from++
  while (end < before.length - from && end < after.length - from && before[before.length - end - 1] === after[after.length - end - 1]) end++
  return [{ from, to: before.length - end, before: before.slice(from, before.length - end), after: after.slice(from, after.length - end) }]
}

/** Shared planning for Markdown on either side. Conversion supplies only a
 * reviewed fragment; this owner derives source removal, destination insertion,
 * link repair and recoverable file ordering from exact versioned originals. */
export function planContentTransfer(request: BlockTransferRequest, native: readonly NativeTransferFile[], markdown: readonly MarkdownTransferFile[], identity: () => string): BlockTransferPlan {
  if (!['copy', 'move'].includes(request.kind) || Object.keys(request).some(key => !['kind', 'source', 'sourceVersion', 'destination', 'destinationVersion', 'ids', 'range', 'parent', 'after', 'conversion', 'destinationOffset', 'destinationList'].includes(key))
    || !Array.isArray(request.ids) || request.ids.length > 10000 || request.ids.some(id => typeof id !== 'string' || !id || id.length > 200)
    || new Set(request.ids).size !== request.ids.length) throw new Error('Choose the blocks to transfer.')
  blockTransferPath(request.source); blockTransferPath(request.destination)
  const sameFile = request.source === request.destination
  const paths = new Set<string>(), ids = new Set<string>(), summaries: NoteSummary[] = []
  for (const file of native) {
    notePath(file.record.path); validateDocument(file.record.document); documentJson(file.record.document)
    if (paths.has(file.record.path) || ids.has(file.record.document.id)) throw new Error('Resolve duplicate document identities before transferring blocks.')
    if (!file.record.version || !sameDocumentContent(validateDocument(JSON.parse(file.text)), file.record.document)) throw new Error(stale)
    paths.add(file.record.path); ids.add(file.record.document.id)
    summaries.push({ id: file.record.document.id, path: file.record.path, title: file.record.document.title, tags: file.record.document.tags,
      updatedAt: file.record.document.updatedAt, excerpt: documentText(file.record.document.blocks).slice(0, 240) })
  }
  for (const file of markdown) {
    blockTransferPath(file.summary.path)
    if (paths.has(file.summary.path) || file.summary.id !== libraryFileId(file.summary.path) || !file.version || !contentText(file.text)) throw new Error(stale)
    paths.add(file.summary.path); summaries.push(file.summary)
  }
  const sourceNative = native.find(file => file.record.path === request.source), targetNative = native.find(file => file.record.path === request.destination)
  const sourceMarkdown = markdown.find(file => file.summary.path === request.source), targetMarkdown = markdown.find(file => file.summary.path === request.destination)
  if ((!sourceNative && !sourceMarkdown) || (!targetNative && !targetMarkdown) || !request.sourceVersion || !request.destinationVersion
    || (sourceNative?.record.version ?? sourceMarkdown?.version) !== request.sourceVersion || (targetNative?.record.version ?? targetMarkdown?.version) !== request.destinationVersion) throw new Error(stale)
  if (targetMarkdown && (request.parent !== undefined || request.after !== undefined && request.after !== null || request.destinationOffset !== undefined && request.after !== undefined
      || request.destinationList !== undefined && (request.destinationOffset === undefined || request.after !== undefined))
    || targetNative && (request.destinationOffset !== undefined || request.destinationList !== undefined)) throw new Error(invalidTransferPosition)
  if (targetMarkdown && request.destinationList !== undefined) markdownListPosition(targetMarkdown.text, request.destinationList, request.destinationOffset)
  const insertionAt = targetMarkdown ? request.destinationList === undefined ? markdownTransferOffset(targetMarkdown.text, request.destinationOffset, request.after === null) : request.destinationOffset : undefined
  const sourceId = sourceNative?.record.document.id ?? sourceMarkdown!.summary.id, targetId = targetNative?.record.document.id ?? targetMarkdown!.summary.id
  let selected: DocumentBlock[] = [], selectedIds: string[] = [], range: ReturnType<typeof markdownTransferRange> | undefined
  let originalAnchors: MarkdownAnchor[] = [], selectedAnchors: MarkdownAnchor[] = []
  if (sourceNative) {
    const available = new Set(collect(sourceNative.record.document.blocks))
    if (request.range || !request.ids.length || request.ids.some(id => !available.has(id))) throw new Error('A selected block no longer exists. Select the content again.')
    selected = selectedRoots(sourceNative.record.document.blocks, new Set(request.ids)); selectedIds = collect(selected)
  } else {
    if (request.ids.length || !request.range) throw new Error(invalid)
    range = markdownTransferRange(sourceMarkdown!.text, request.range); uniqueAnchors(sourceMarkdown!.text)
    originalAnchors = anchors(sourceMarkdown!.text); selectedAnchors = originalAnchors.filter(row => row.from >= range!.from && row.to <= range!.to)
    selectedIds = selectedAnchors.map(row => row.anchor)
  }
  if (targetMarkdown) uniqueAnchors(targetMarkdown.text)
  if (sameFile && request.kind === 'move' && insertionAt! > range!.from && insertionAt! < range!.to) throw new Error(invalidTransferPosition)
  const converted = sourceNative || targetNative ? conversion(request.conversion, targetNative ? 'document' : 'markdown', selectedIds, targetNative?.record.document, selectedAnchors) : undefined
  if (!converted && request.conversion) throw new Error(conversionError)
  if (sameFile && request.kind === 'move' && unchangedMarkdownTransfer(sourceMarkdown!.text, range!, insertionAt!, request.destinationList))
    return { kind: request.kind, source: request.source, destination: request.destination, blockIds: selectedIds, files: [] }
  const warnings = [...converted?.warnings ?? []], resources = new Set<string>()
  let fragment = '', blocks: DocumentBlock[] = []
  if (targetMarkdown) {
    fragment = converted?.format === 'markdown' ? converted.text.replace(/\r?\n/g, frontmatterRegion(targetMarkdown.text).eol)
      : captureTransferredMarkdown(sourceMarkdown!.text, { from: range!.from, to: range!.to }, identity())
    if (!converted) {
      // Block markers are independent identities when copying. A moved marker
      // also receives a new identity when its destination already owns that ID.
      const occupied = new Set(anchors(targetMarkdown.text).filter(row => !sameFile || request.kind === 'copy' || row.from < range!.from || row.to > range!.to).map(row => row.anchor)), changes: LinkEdit[] = []
      for (const row of anchors(fragment)) if (row.anchor.startsWith('^') && (request.kind === 'copy' || occupied.has(row.anchor))) {
        const token = '^rove-' + identity().replace(/[^\w-]/g, ''), from = row.markerFrom
        if (from === undefined || occupied.has(token) || token.length > 200) throw new Error(conversionError)
        changes.push({ from, to: row.markerTo!, before: row.anchor, after: token }); occupied.add(token)
      }
      fragment = applyLinkEdits(fragment, changes.sort((a, b) => a.from - b.from))
      fragment = copyMarkdownContent(fragment, request.source, request.destination, summaries, true)
    }
    for (const ref of markdownAttachmentReferences(request.destination, fragment)) resources.add(ref.path)
  } else {
    blocks = structuredClone((converted as Extract<BlockTransferConversion, { format: 'document' }>).blocks)
    for (const ref of attachmentBlockReferences(blocks)) resources.add(ref.path)
  }
  if (sourceNative) for (const ref of attachmentBlockReferences(selected)) resources.add(ref.path)
  else for (const ref of markdownAttachmentReferences(request.source, captureTransferredMarkdown(sourceMarkdown!.text, { from: range!.from, to: range!.to }, identity()))) resources.add(ref.path)

  const fragmentAnchors = anchors(fragment), targetAnchors = targetMarkdown ? anchors(targetMarkdown.text).filter(row => !sameFile || request.kind === 'copy' || row.from < range!.from || row.to > range!.to) : []
  const anchorIndex = (rows: readonly MarkdownAnchor[]) => {
    const exact = new Map(rows.map(row => [row.anchor, row])), titles = new Map<string, MarkdownAnchor>()
    for (const row of rows) if (row.title !== undefined && !titles.has(row.title.toLocaleLowerCase())) titles.set(row.title.toLocaleLowerCase(), row)
    return (anchor: string) => exact.get(anchor) ?? (anchor.startsWith('^') ? undefined : titles.get(anchor.toLocaleLowerCase()))
  }
  const sourceAnchor = anchorIndex(originalAnchors), targetAnchor = anchorIndex(targetAnchors)
  if (!converted && fragmentAnchors.length !== selectedAnchors.length) throw new Error(conversionError)
  const sourceAfter = (rewritten: { text: string; edits: LinkEdit[] }) => {
    if (!range || request.kind !== 'move') return { text: rewritten.text, map: (position: number) => position }
    const offset = (at: number) => at + rewritten.edits.filter(edit => edit.to <= at).reduce((sum, edit) => sum + edit.after.length - (edit.to - edit.from), 0)
    return removeTransferredMarkdownResult(rewritten.text, { from: offset(range.from), to: offset(range.to) })
  }
  const untouchedSource = sourceMarkdown ? sourceAfter({ text: sourceMarkdown.text, edits: [] }) : undefined
  let inserted = targetMarkdown ? insertMarkdown(sameFile ? untouchedSource!.text : targetMarkdown.text, fragment, sameFile ? untouchedSource!.map(insertionAt!) : insertionAt!,
    request.destinationList === undefined ? undefined : sameFile ? untouchedSource!.map(request.destinationList) : request.destinationList) : undefined, remainingSource = untouchedSource?.text ?? ''
  let completed: BlockTransferFile[] = [], finalIds: string[] = [], previous = ''
  // Rewriting a wiki target inside a heading can change that heading's slug.
  // Derive references from originals on each pass, never chain rewritten URLs.
  // Unstable identities are refused before a single filesystem write.
  for (let attempt = 0; attempt < 8; attempt++) {
    const selectedTargets = new Map<string, DocumentLink>(), sourceTargets = new Map<string, DocumentLink>(), destinationTargets = new Map<string, DocumentLink>()
    const currentDestination = inserted ? anchors(inserted.text) : [], insertedAnchors = inserted ? currentDestination.filter(row => row.from >= inserted!.from && row.to <= inserted!.to) : []
    if (inserted && (insertedAnchors.length !== fragmentAnchors.length || currentDestination.length !== targetAnchors.length + fragmentAnchors.length))
      throw new Error('Finish the open Markdown block before inserting transferred content.')
    if (converted) for (const mapping of converted.anchors) {
      const target = converted.format === 'document' ? mapping.target : insertedAnchors[fragmentAnchors.findIndex(row => row.anchor === mapping.target)]?.anchor
      if (!target) throw new Error(conversionError)
      selectedTargets.set(mapping.source, { documentId: targetId, blockId: target })
    } else selectedAnchors.forEach((row, index) => selectedTargets.set(row.anchor, { documentId: targetId, blockId: insertedAnchors[index]!.anchor }))
    if (sourceMarkdown && !sameFile) {
      const preserved = originalAnchors.filter(row => request.kind !== 'move' || row.from < range!.from || row.to > range!.to), next = anchors(remainingSource)
      if (preserved.length !== next.length) throw new Error(conversionError)
      preserved.forEach((row, index) => sourceTargets.set(row.anchor, { documentId: sourceId, blockId: next[index]!.anchor }))
      if (request.kind === 'move') selectedAnchors.forEach(row => sourceTargets.set(row.anchor, selectedTargets.get(row.anchor)!))
    }
    if (targetMarkdown) {
      const preserved = currentDestination.filter(row => row.from < inserted!.from || row.to > inserted!.to)
      targetAnchors.forEach((row, index) => destinationTargets.set(row.anchor, { documentId: targetId, blockId: preserved[index]!.anchor }))
      if (sameFile) {
        for (const [anchor, target] of destinationTargets) sourceTargets.set(anchor, target)
        if (request.kind === 'move') for (const [anchor, target] of selectedTargets) sourceTargets.set(anchor, target)
      }
    }
    const remap = (link: DocumentLink | undefined, local = false) => {
      if (!link?.blockId) return
      if (link.documentId === sourceId) {
        if (sourceNative) return request.kind === 'move' || local ? selectedTargets.get(link.blockId) : undefined
        const row = sourceAnchor(link.blockId)
        if (local && row && selectedTargets.has(row.anchor)) return selectedTargets.get(row.anchor)
        return row && sourceTargets.get(row.anchor)
      }
      if (link.documentId === targetId && targetMarkdown) {
        const row = targetAnchor(link.blockId); return row && destinationTargets.get(row.anchor)
      }
    }
    const href = (link: DocumentLink | undefined, local = false) => { const next = remap(link, local); return next && documentLink(next) !== (link && documentLink(link)) ? documentLink(next) : undefined }
    const rewrite = (path: string, text: string, local = false) => {
      const result = rewriteMarkdownDestinations(text, (value, wiki) => {
        try { return href(libraryReference({ from: path, href: value, wiki }, summaries), local) } catch { return null }
      })
      if (result.unresolved.length) throw new Error('Resolve ambiguous document links before moving blocks.')
      return result
    }
    const nextFragment = targetMarkdown ? rewrite(request.destination, fragment, true).text : ''
    const nextBlocks = targetNative ? rewriteNativeReferences({ ...targetNative.record.document, blocks }, value => href(parseDocumentLink(value), true)).document.blocks : []
    const files: BlockTransferFile[] = []
    for (const file of native) {
      // Inserted links were already mapped from their original identities.
      // Rewriting the base before insertion avoids remapping them a second time.
      const original = rewriteNativeReferences(file === sourceNative && request.kind === 'move' ? editDocument(file.record.document, [{ kind: 'remove', ids: selected.map(row => row.id) }]) : file.record.document,
        value => href(parseDocumentLink(value)))
      const next = file === targetNative ? editDocument(original.document, [{ kind: 'insert', blocks: nextBlocks, ...(request.parent !== undefined ? { parent: request.parent } : {}), ...(request.after !== undefined ? { after: request.after } : {}) }]) : original.document
      if (!sameDocumentContent(file.record.document, next)) files.push({ path: file.record.path, kind: 'document', version: file.record.version, before: file.text, after: documentSource(next), links: original.changes.length })
    }
    for (const file of markdown) {
      const result = rewrite(file.summary.path, file.text)
      const removed = file === sourceMarkdown ? sourceAfter(result) : undefined
      let after = removed?.text ?? result.text
      if (file === sourceMarkdown) remainingSource = after
      if (file === targetMarkdown) {
        // Link repair may change text before the chosen passage. Map the frozen
        // original boundary through those edits, never reuse its old offset.
        const map = (position: number) => { const rewritten = position + result.edits.filter(edit => edit.to <= position).reduce((sum, edit) => sum + edit.after.length - (edit.to - edit.from), 0); return sameFile ? removed!.map(rewritten) : rewritten }
        const at = map(insertionAt!)
        const list = request.destinationList === undefined ? undefined : map(request.destinationList)
        inserted = insertMarkdown(after, nextFragment, at, list); after = inserted.text
      }
      if (file.text !== after) files.push({ path: file.summary.path, kind: 'markdown', version: file.version, before: file.text, after, links: result.edits.length, edits: diff(file.text, after) })
    }
    const current = JSON.stringify(files.map(file => [file.path, file.after]))
    if (current === previous) {
      completed = files; finalIds = targetNative ? nextBlocks.map(row => row.id) : [...selectedTargets.values()].map(row => row.blockId!); break
    }
    previous = current
  }
  if (!completed.length) throw new Error('The transferred links change their own heading targets. Use stable block anchors before transferring this content.')
  if (targetMarkdown) uniqueAnchors(completed.find(file => file.path === request.destination)!.after)
  const priority = (path: string) => path === request.destination ? 0 : path === request.source ? 2 : 1
  completed.sort((a, b) => priority(a.path) - priority(b.path) || a.path.localeCompare(b.path))
  if (completed[0]?.path !== request.destination || !sameFile && request.kind === 'move' && completed.at(-1)?.path !== request.source) throw new Error(conversionError)
  if (completed.length > 10000 || completed.some(file => size(file.after) > (file.kind === 'document' ? MAX_DOCUMENT_BYTES : MARKDOWN_LIBRARY_BYTES))
    || completed.reduce((sum, file) => sum + size(file.before) + size(file.after), 0) > 128 * 1024 * 1024) throw new Error('This block transfer exceeds the document library operation limit.')
  return { kind: request.kind, source: request.source, destination: request.destination, blockIds: finalIds, files: completed, warnings, resources: [...resources].sort(),
    ...(inserted ? { markdownInsertion: { from: inserted.from, to: inserted.to, ...(inserted.list === undefined ? {} : { list: inserted.list }) } } : {}) }
}
