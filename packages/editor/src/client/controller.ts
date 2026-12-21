import { markdownPassageLink } from './markdown-passage-link.js'
import type { PassageLink } from './passage-clipboard.js'
import { captureMarkdownPassage, markdownSuggestionIssue, readMarkdownComments, resolveMarkdownPassage, validateMarkdownCommentDraft, writeMarkdownComments, type MarkdownCommentDraft, type MarkdownComments, type MarkdownSuggestion } from '../shared/markdown-comments.js'
import { commentBodyIssue, commentDraftTarget } from '../shared/document-comment-drafts.js'
import { validateCommentBody } from '../shared/document-comments.js'
import { markdownCommentPresentation, openMarkdownCommentsEvent } from './markdown-comment-presentation.js'
import { markdownWebPresentation, type MarkdownWebRenderer } from './markdown-web-presentation.js'
import { markdownWebTarget, type MarkdownWebDetails, type MarkdownWebTarget } from '../shared/markdown-web.js'
import type { HistoryRetentionOptions, HistoryRetentionPreview, HistoryRetentionResult, HistoryRetentionList, RetainedHistoryList } from '../shared/history-retention.js'
import type { RetainedVersions, RetainedVersionRequest, RetainedVersionPreview, RetainedVersionRestore, RetainedVersionResult } from '../shared/retained-history.js'
import { Annotation, ChangeSet, Compartment, EditorSelection, EditorState, StateEffect, Text, Transaction, type TransactionSpec } from '@codemirror/state'
import { EditorView, drawSelection, highlightActiveLine, keymap, lineNumbers, highlightSpecialChars, rectangularSelection, crosshairCursor } from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, indentWithTab, isolateHistory, redo, undo, undoDepth, redoDepth, indentMore, indentLess, toggleComment } from '@codemirror/commands'
import { searchKeymap, search, highlightSelectionMatches, openSearchPanel, gotoLine } from '@codemirror/search'
import { HighlightStyle, syntaxHighlighting, bracketMatching, foldGutter, foldKeymap, indentOnInput, indentUnit } from '@codemirror/language'
import { tags } from '@lezer/highlight'
import { languageName, languageSupport, type Language } from './languages.js'
import { createSnapshotStore, shallowEqual } from '@deepseek-ai/dsh-client-store'
import { sourceText, fileText, changeRawSource, fileByteLength, sourceByteLength, normalizedSource, replaceRawSource, rawSourceOffset, sourceViewOffset } from './source-text.js'
import { markdownLanguage } from '@codemirror/lang-markdown'
import { markdownWritingState, markdownWritingTransaction, markdownWritingInsert } from './markdown-writing.js'
import type { WritingStyle } from './writing-toolbar.js'
import { markdownFormatTransaction, markdownFormattingState, type MarkdownFormat } from './markdown-format.js'
import { markdownFormatToolbar } from './markdown-format-toolbar.js'
import { markdownLinkTarget, markdownLinkTransaction, type MarkdownLinkTarget, type MarkdownLinkValue } from './markdown-link-edit.js'
import { readLinkPassages } from './link-passages.js'
import { markdownEmbedTarget, markdownEmbedEdit, type MarkdownEmbedTarget } from './markdown-embed-edit.js'
import { markdownImageTarget, markdownImageEdit, markdownImageAttachment, markdownImageLink, validateImageFile, resizedMarkdownImage, type MarkdownImageTarget, type MarkdownImageValue } from './markdown-image-edit.js'
import { sourceClipboardText } from './source-clipboard.js'
import { markdownTransferDestinations, type MarkdownTransferDestination } from '../shared/document-transfer-position.js'
import { sourceScroll, retainSourceScroll } from './source-scroll.js'
import { sourcePresentation, changeSourcePresentation, sourcePeerTransactions, type SourcePane, type SavedSourcePane } from './source-panes.js'
import { sourceViewport, keepSourceViewport, captureSourceViewport, mapSourceViewport, readingPosition, restoredViewport, type SourceReadingPosition } from './source-viewport.js'
import { mergeSource } from '../shared/source-files.js'
import { isSaveConflict } from '../shared/save-errors.js'
import { markdownResourcePath } from '../shared/markdown-resources.js'
import { createLiveMarkdown } from './markdown-live.js'
import { markdownFrontmatterEnd } from './markdown-media-index.js'
import { openMarkdownPropertiesEvent } from './markdown-properties.js'
import { DocumentResources } from './document-resources.js'
import { attachmentMediaType } from '../shared/media.js'
import { markdownLinkTools, markdownReferenceAt } from './markdown-link-tools.js'
import { markdownAnchor, type MarkdownReference, type ResolvedLibraryLink, type LibraryLinkPreview } from '../shared/markdown-links.js'
import { markdownFile, markdownSummary, libraryFileId } from '../shared/markdown-library.js'
import type { LibraryResult } from '../shared/library.js'
import { editMarkdownMetadata, frontmatterRegion, markdownMetadata, type MarkdownMetadata, type MetadataEdit } from '../shared/markdown-metadata.js'
import { libraryFolders } from '../shared/files.js'
import { sourceAttachments, changeSourceAttachment, consumeSourceReplacement, validateSourceAttachments, type SourceAttachment } from './source-attachments.js'
import { validSourceReplacement, type SourceReplacement } from '../shared/source-attachments.js'
import type { MarkdownBlockAction } from './markdown-block-menu.js'
import { markdownTableEditing } from './markdown-tables.js'
import { markdownWebEdit, markdownFragmentEdit } from './markdown-content-insertion.js'
import { markdownResourceLink, workspaceAsset } from '../shared/markdown-resources.js'
import { markdownAttachmentInsertion } from '../shared/markdown-attachment-insertion.js'
import type { DocumentSession, UploadAttachment } from './documents.js'
import { SyncReviewSession } from './document-sync-review.js'
import type { NoteAsset } from '../shared/document.js'
import { applyLinkEdits, type LinkEdit, type MarkdownMovePreview, type MarkdownMoveRecovery, type MarkdownMoveResult } from '../shared/markdown-relocation.js'
import type { TrashSelectionResult } from '../shared/files.js'
import type { LibraryMovePreview, LibraryMoveResult } from '../shared/library-moves.js'
import type { MarkdownReferenceRenderer } from './markdown-reference-widget.js'
import type { LibraryLinkRequest } from '../shared/markdown-links.js'
import type { SourceSelection } from './source-selection.js'
import { markMarkdownReuse, type MarkdownReusable, type MarkdownFileRecord } from '../shared/markdown-reuse.js'
import type { ReuseKind } from '../shared/document-reuse.js'
import type { SourceHistoryContext, SourceHistoryList, SourceHistoryRevision } from '../shared/source-history.js'
import { collectSourceAttachments, emptyAttachmentReferences } from './attachment-owners.js'
import type { SyncConfiguration, SyncConflict, SyncOriginal, SyncResolution, SyncReview, SyncSettings, SyncStatus } from '../shared/document-sync.js'
import { validatePropertyDefinitions, type PropertyDefinition, type PropertyDefinitions } from '../shared/property-definitions.js'
import type { RetentionConfiguration, RetentionSettings, RetentionStatus } from '../shared/document-retention.js'
import { LiveTextSession } from './live-text-session.js'
import type { LiveTextJoined, LiveTextResponse } from '../shared/live-text.js'
import { mapLivePeers, sameLivePeers, type LivePeer } from '../shared/live-presence.js'
import { changeSourceLivePeers, sourceLivePeers } from './live-presence-markdown.js'
import { liveDisplayName } from './live-presence-profile.js'

export interface MissingMarkdownLink { link: LibraryLinkRequest; path: string; documentId: string; revision: number; suggestion?: MarkdownCommentDraft }

export const MAX_BYTES = 1048576
export interface Preferences { libraryFolders?: string[]; markdownExcludedPaths?: string[]; propertyDefinitions?: PropertyDefinitions; fontFamily: string; fontSize: number; lineWrapping: boolean; lineNumbers: boolean; tabSize: number; insertSpaces?: boolean; highlightLine?: boolean; foldGutter?: boolean; background?: string; foreground?: string; language?: Language; documentFontFamily?: string; documentFontSize?: number; documentLineHeight?: number; documentWidth?: number; autoSave?: boolean }
export interface Settings { value: Preferences; revision: number; writable: boolean }
export interface EditorInfo { sessionId?: string; identity?: string; namespace?: string; root: string; workspaceId: string; name: string; maxBytes: number; settings: Settings; fileSync?: boolean; librarySync?: boolean; sharingSync?: boolean; documentOnly?: boolean; privateDraft?: boolean }
export type Request = <T = unknown>(method: string, args?: Record<string, unknown>) => Promise<T>
export interface Draft { previousPath?: string; commentDrafts?: Record<string, MarkdownCommentDraft>; id?: string; path: string; fileIdentity?: string; text: string; base: string; unbased?: boolean; version: string | null; anchor: number; head: number; eol: '\n' | '\r\n'; markdownMode?: 'source' | 'live'; reading?: boolean; readingPosition?: SourceReadingPosition; attachments?: SourceAttachment[]; others?: Draft[]; sourcePanes?: SavedSourcePane[]; activeSourcePane?: number }
export interface EditorSnapshot {
  liveEditing?: { role: 'read' | 'write'; pending: number; error: string; clientID: string; peers: readonly LivePeer[] };
  id: string; instanceId: string; documentId: string; name: string; workspaceId: string; root: string;
  path: string; previousPath?: string; revision: number; text: string; from: number; to: number; dirty: boolean;
  busy: boolean; saving: boolean; conflict: boolean; external?: { text: string; version: string }; markdownMode: 'source' | 'live'; autoSave: boolean; error: string; notice: string; recovery: boolean; durable: boolean; active: boolean; settings: Settings;
  reading: boolean; documents: { id: string; path: string; dirty: boolean }[]; historyWarning?: string; anyDirty: boolean; line: number; column: number; lines: number; bytes: number; eol: string; language: Language; canUndo: boolean; canRedo: boolean;
}
export interface Edit { instanceId: string; documentId: string; revision: number; from: number; to: number; text: string }
export interface MarkdownLinkCapture { selection: SourceSelection; target: MarkdownLinkTarget; state: EditorState; slot?: number; view?: EditorView; initialLabel?: string }
export interface MarkdownWebCapture { cursor: EditorSelection; selection: SourceSelection; target: MarkdownWebTarget; slot?: number; view?: EditorView }
export interface MarkdownEmbedCapture extends Omit<MarkdownWebCapture, 'target'> { target: MarkdownEmbedTarget }
export interface MarkdownImageCapture extends Omit<MarkdownWebCapture, 'target'> { target: MarkdownImageTarget }
export interface SourceTransferCheckpoint { id: string; path: string; text: string; state: EditorState; panes: { slot: number; pane: SourcePane; state: EditorState }[] }
export const editorHighlights = HighlightStyle.define([
  { tag: tags.keyword, color: 'var(--rove-editor-keyword)' },
  { tag: [tags.string, tags.regexp], color: 'var(--dsw-alias-brand-primary)' },
  { tag: [tags.number, tags.bool, tags.null, tags.typeName], color: 'var(--rove-editor-keyword)' },
  { tag: [tags.comment, tags.meta], color: 'var(--dsw-alias-label-secondary)' },
  { tag: tags.heading, fontWeight: '600' }, { tag: tags.strong, fontWeight: '600' },
  { tag: tags.emphasis, fontStyle: 'italic' }, { tag: tags.link, textDecoration: 'underline' },
])
const bytes = (value: string) => new TextEncoder().encode(value).length
const message = (error: unknown) => error instanceof Error ? error.message : String(error)
// Only existing file adoption and admitted attachment completion may update a
// reading buffer. Public edits and widget transactions never receive this token.
const retainedWrite = Annotation.define<boolean>()
const dropPassages = new WeakMap<EditorState, MarkdownTransferDestination[]>()
function specialCharacter(code: number, description: string | null, placeholder: string) {
  const span = document.createElement('span')
  span.textContent = placeholder
  span.className = 'cm-specialChar' + (code === 0xfeff ? ' rove-md-bom' : '')
  if (description) { span.title = description; span.setAttribute('aria-label', description) }
  return span
}
interface FileState { timer?: ReturnType<typeof setTimeout>; deadline?: ReturnType<typeof setTimeout>; work?: Promise<void>; error: string; conflict: boolean; historyWarning?: string; external?: { text: string; version: string } }
export function editorAppearance(prefs: Preferences) {
  return [prefs.highlightLine !== false ? highlightActiveLine() : [], prefs.foldGutter !== false ? foldGutter() : [], indentUnit.of(prefs.insertSpaces === false ? '\t' : ' '.repeat(prefs.tabSize)), prefs.lineNumbers ? lineNumbers() : [], prefs.lineWrapping ? EditorView.lineWrapping : [], EditorState.tabSize.of(prefs.tabSize),
    EditorView.theme({ '&': { height: '100%', fontSize: prefs.fontSize + 'px', color: prefs.foreground || 'var(--dsw-alias-label-primary)', backgroundColor: prefs.background || 'var(--dsw-alias-bg-base)' },
      '.cm-scroller': { fontFamily: prefs.fontFamily }, '.cm-content': { caretColor: prefs.foreground || 'var(--dsw-alias-label-primary)' },
      '.cm-gutters': { backgroundColor: prefs.background || 'var(--dsw-alias-bg-base)', color: 'var(--dsw-alias-label-secondary)', borderRight: '1px solid var(--dsw-alias-border-l1)' },
      '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'color-mix(in srgb, var(--dsw-alias-label-primary) 5%, transparent)' },
      '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': { backgroundColor: 'color-mix(in srgb, var(--dsw-alias-brand-primary) 22%, transparent) !important' },
      '&.cm-focused': { outline: 'none' }, '.cm-cursor': { borderLeftColor: prefs.foreground || 'var(--dsw-alias-label-primary)' },
      '.cm-panels': { backgroundColor: 'var(--dsw-alias-bg-base)', color: 'var(--dsw-alias-label-primary)' },
    })]
}
export function validateDraft(value: Draft): Draft {
  if (!value || typeof value.path !== 'string' || typeof value.text !== 'string' || typeof value.base !== 'string'
    || bytes(value.text) > MAX_BYTES || bytes(value.base) > MAX_BYTES || value.path.length > 4096
    || value.previousPath !== undefined && (typeof value.previousPath !== 'string' || value.previousPath.length > 4096)
    || value.version !== null && typeof value.version !== 'string'
    || value.markdownMode !== undefined && !['source', 'live'].includes(value.markdownMode)
    || value.reading !== undefined && typeof value.reading !== 'boolean'
    || value.unbased !== undefined && typeof value.unbased !== 'boolean'
    || !Number.isSafeInteger(value.anchor) || !Number.isSafeInteger(value.head)
    || value.others !== undefined && (!Array.isArray(value.others) || value.others.length > 11 || value.others.some(draft => draft.others !== undefined))
    || !validateSourceAttachments(value.attachments, normalizedSource(value.text).length)
    || value.anchor < 0 || value.head < 0 || !['\n', '\r\n'].includes(value.eol)) throw new Error('The saved editor draft is invalid; its recovery data has been preserved.')
  if (value.commentDrafts !== undefined) {
    if (!value.commentDrafts || typeof value.commentDrafts !== 'object' || Array.isArray(value.commentDrafts)) throw new Error('The recovered comment draft is invalid. Its data is retained.')
    for (const [slot, draft] of Object.entries(value.commentDrafts)) {
      validateMarkdownCommentDraft(draft)
      if (String(draft.slot) !== slot || draft.documentId !== value.id) throw new Error('The recovered comment draft is invalid. Its data is retained.')
    }
  }
  value.others?.forEach(validateDraft)
  return value
}

/** Presentation transactions can rebuild CodeMirror state without changing any
 * recovery data. Compare the small view records and immutable content values. */
function sameDraft(left: Draft, right: Draft): boolean {
  const { others: leftOthers = [], sourcePanes: leftPanes = [], attachments: leftAttachments = [], ...leftValue } = left
  const { others: rightOthers = [], sourcePanes: rightPanes = [], attachments: rightAttachments = [], ...rightValue } = right
  return shallowEqual(leftValue, rightValue) && shallowEqual(leftAttachments, rightAttachments)
    && leftOthers.length === rightOthers.length && leftOthers.every((draft, index) => sameDraft(draft, rightOthers[index]!))
    && leftPanes.length === rightPanes.length && leftPanes.every((pane, index) => shallowEqual(pane, rightPanes[index]))
}

/** A module-owned collection of documents. CodeMirror owns edits/history; original Client Store owns recovery. */
export class EditorController {
  readonly id: string
  readonly instanceId = crypto.randomUUID()
  private documentId: string = crypto.randomUUID()
  private readonly key: string
  private readonly draft
  private draftEncoding?: { value: Draft; json: string }
  private readonly snapshot
  private readonly appearance = new Compartment()
  private readonly language = new Compartment()
  private readonly phrases = new Compartment()
  private readonly markdown = new Compartment()
  private readonly liveMarkdown = createLiveMarkdown()
  private readonly linkTools = new Map<string, ReturnType<typeof markdownLinkTools>>()
  private readonly readMode = new Compartment()
  private transferHistory?: { available(id: string, redo: boolean): boolean; run(id: string, redo: boolean): Promise<void> }
  private readonly resources: DocumentResources
  private readonly syncOriginalResources: DocumentResources
  private readonly syncReviews = new Set<SyncReviewSession>()
  private readonly historyCleanupWork = new Set<Promise<unknown>>()
  private readonly syncReviewWork = new Set<Promise<SyncReviewSession>>()
  declare documents?: DocumentSession
  private translations: Record<string, string> = {}
  private colorScheme: 'dark' | 'light' = 'dark'
  private referenceRenderer?: MarkdownReferenceRenderer
  private linkNavigator?: (target: ResolvedLibraryLink) => Promise<void>
  private webLinkNavigator?: (href: string) => void
  private linkFailure?: (message: string, missing?: MissingMarkdownLink) => void
  private readonly linkEditors = new Map<number, (target: MarkdownLinkCapture) => void>()
  private readonly webEditors = new Map<number, (target: MarkdownWebCapture) => void>()
  private readonly embedEditors = new Map<number, (target: MarkdownEmbedCapture) => void>()
  private readonly imageEditors = new Map<number, (target: MarkdownImageCapture) => void>()
  private readonly blockActions = new Map<number, Partial<Record<MarkdownBlockAction, (replace: SourceReplacement) => void>>>()
  private webRenderer?: MarkdownWebRenderer
  private webPresentation?: ReturnType<typeof markdownWebPresentation>
  private readonly buffers = new Map<string, { draft: Draft; state: EditorState; revision: number }>()
  private readonly suggestionStates = new WeakMap<MarkdownCommentDraft, EditorState>()
  private state: EditorState
  private view?: EditorView
  private viewportTimer?: ReturnType<typeof setTimeout>
  private readonly sourcePanes = new Map<number, SourcePane>()
  private readonly paneSnapshots = new Map<number, EditorSnapshot>()
  private activeSourcePane?: number
  private active = true
  private busy = false
  private revision = 0
  private error = ''
  private notice = ''
  private settings: Settings
  private generation = 0
  private readonly files = new Map<string, FileState>()
  private readonly liveTexts = new Map<string, LiveTextSession>()
  private observing = false
  private observationTimer?: ReturnType<typeof setInterval>
  private syncTimer?: ReturnType<typeof setInterval>
  private syncReading = false
  private readonly syncState = createSnapshotStore<SyncStatus | undefined>(undefined)
  private stopping = false
  private metadataCache?: { header: string; value: MarkdownMetadata }
  private metadataTyping?: { documentId: string; revision: number; field: string; time: number }
  private readonly preparedAttachments = new Map<string, NoteAsset>()
  private readonly attachmentWork = new Map<string, Promise<void>>()
  private attachmentTail: Promise<void> = Promise.resolve()
  private resourcePreview?: (path: string) => void
  private movePreview?: { plan: MarkdownMovePreview; id: string; revision: number; version: string }
  private moveWork?: Promise<MarkdownMoveResult>
  private fileEditWork?: Promise<unknown>
  private moving = false
  private holdingAttachments = false
  private adoptingMove = false
  private moveCoordinator?: { guard<T>(paths: string[], work: () => Promise<T>): Promise<T>; moved(from: string, to: string): void }

  constructor(readonly info: EditorInfo, private readonly request: Request, private readonly removed: () => void, retained?: Draft, private readonly upload?: UploadAttachment) {
    this.id = info.workspaceId + ':' + (info.identity ?? info.name)
    this.key = 'rove.editor.draft.v1.' + this.id
    this.settings = info.settings
    this.resources = new DocumentResources(request, workspaceAsset, 'files.resource')
    this.syncOriginalResources = new DocumentResources(request, value => {
      const { key, version, name } = JSON.parse(value) as { key: string; version: string; name: string }
      return { path: JSON.stringify({ key, version }), name, mediaType: attachmentMediaType(name, '') }
    }, 'sync.originalFile')
    this.draft = createSnapshotStore<Draft>({ path: '', text: '', base: '', version: null, anchor: 0, head: 0, eol: '\n' }, { persist: { name: this.key } })
    if (retained) this.draft.set(retained)
    const draft = validateDraft(this.draft.getSnapshot())
    const identities = new Set<string>()
    const identity = (value?: string) => { const id = value && /^[\da-f-]{36}$/.test(value) && !identities.has(value) ? value : crypto.randomUUID(); identities.add(id); return id }
    this.documentId = identity(draft.id)
    this.state = this.createState(draft)
    this.buffers.set(this.documentId, { draft, state: this.state, revision: 0 })
    for (const other of draft.others ?? []) this.buffers.set(identity(other.id), { draft: other, state: this.createState(other), revision: 0 })
    if (Array.isArray(draft.sourcePanes)) for (const saved of draft.sourcePanes.slice(0, 2)) {
      if (!saved || ![0, 1].includes(saved.slot) || this.sourcePanes.has(saved.slot) || !this.buffers.has(saved.documentId)
        || !Number.isSafeInteger(saved.anchor) || saved.anchor < 0 || !Number.isSafeInteger(saved.head) || saved.head < 0
        || !['source', 'live'].includes(saved.markdownMode) || typeof saved.reading !== 'boolean') continue
      const buffer = this.buffers.get(saved.documentId)!
      const state = saved.documentId === this.documentId && saved.slot === draft.activeSourcePane ? this.state : this.createState({ ...buffer.draft, ...saved })
      this.sourcePanes.set(saved.slot, { documentId: saved.documentId, states: new Map([[saved.documentId, state]]) })
      if (saved.slot === draft.activeSourcePane && saved.documentId === this.documentId) this.activeSourcePane = saved.slot
    }
    this.snapshot = createSnapshotStore<EditorSnapshot>(this.describe())
    this.persist()
    if (info.librarySync) {
      this.syncTimer = setInterval(() => { void this.refreshSyncStatus().catch(() => {}) }, 2000)
      void this.refreshSyncStatus().catch(() => {})
    }
    if (info.fileSync) {
      this.observationTimer = setInterval(() => { void this.observe() }, 2000)
      queueMicrotask(() => { void this.observe().then(async () => { if (!this.active || this.stopping) return; for (const [id, buffer] of this.buffers) { await this.resumeShared(id); this.schedule(id); for (const item of buffer.state.field(sourceAttachments)) if (item.ref && item.at !== null) void this.runAttachment(id, item.id); for (const draft of Object.values(buffer.draft.commentDrafts ?? {})) for (const item of draft.attachments ?? []) if (item.ref && item.at !== null) void this.runAttachment(id, item.id, undefined, true) } }) })
    }
  }
  getSnapshot = () => this.snapshot.getSnapshot()
  getPaneSnapshot = (slot: number) => this.paneSnapshots.get(slot) ?? this.getSnapshot()
  /** A peer of the same file accepts the exact selection at a text caret. */
  sourceDropPoint(slot: number, x: number, y: number) {
    const view = this.sourcePanes.get(slot)?.view, snapshot = this.getPaneSnapshot(slot)
    if (!view?.dom.isConnected || !snapshot.active || snapshot.reading || snapshot.busy || snapshot.conflict || snapshot.error) return
    const box = view.contentDOM.getBoundingClientRect()
    if (x < box.left || x > box.right) return
    const at = view.posAtCoords({ x, y }, false)
    if (at === null) return
    const caret = view.coordsAtPos(at)
    if (!caret) return
    return { snapshot, at, left: caret.left, top: caret.top, height: caret.bottom - caret.top }
  }
  dropSourceSelection(source: EditorSnapshot, sourceSlot: number, target: EditorSnapshot, targetSlot: number, at: number, copy: boolean) {
    this.assertActive()
    if (this.busy || this.holdingAttachments || this.fileEditWork || this.moveWork) throw new Error('Wait for the current document operation.')
    for (const [expected, slot] of [[source, sourceSlot], [target, targetSlot]] as const) {
      const pane = this.sourcePanes.get(slot), current = this.getPaneSnapshot(slot)
      if (!pane || pane.documentId !== expected.documentId || expected.instanceId !== this.instanceId || !current.active || current.reading || current.busy
        || current.conflict || current.error || current.documentId !== expected.documentId || current.revision !== expected.revision || current.path !== expected.path)
        throw new Error('The document changed. Preview the transfer again.')
    }
    const current = this.getPaneSnapshot(sourceSlot), sourceState = this.sourcePanes.get(sourceSlot)!.states.get(source.documentId)!
    const targetState = this.sourcePanes.get(targetSlot)!.states.get(target.documentId)!, { from, to } = source
    if (sourceSlot === targetSlot || source.documentId !== target.documentId || source.path !== target.path || source.revision !== target.revision
      || current.from !== from || current.to !== to || from === to || !Number.isSafeInteger(at) || at < 0 || at > targetState.doc.length
      || fileText(sourceState) !== fileText(targetState)) throw new Error('The document changed. Preview the transfer again.')
    const raw = fileText(sourceState), rawFrom = rawSourceOffset(raw, from), rawTo = rawSourceOffset(raw, to), rawAt = rawSourceOffset(raw, at)
    const selected = raw.slice(rawFrom, rawTo), within = at >= from && at <= to
    const text = copy ? raw.slice(0, rawAt) + selected + raw.slice(rawAt)
      : within ? raw : at < from ? raw.slice(0, rawAt) + selected + raw.slice(rawAt, rawFrom) + raw.slice(rawTo)
      : raw.slice(0, rawFrom) + raw.slice(rawTo, rawAt) + selected + raw.slice(rawAt)
    if (bytes(text) > MAX_BYTES) throw new Error('Editor content is limited to 1 MiB.')
    if (!this.activateSourcePane(targetSlot)) throw new Error('The document changed. Preview the transfer again.')
    if (!copy && within) { this.view?.focus(); return }
    const anchor = !copy && at > to ? at - (to - from) : at
    this.dispatch({ changes: [...(copy ? [] : [{ from, to }]), { from: at, insert: sourceState.doc.slice(from, to) }],
      selection: EditorSelection.single(anchor, anchor + to - from), effects: replaceRawSource.of(text),
      annotations: isolateHistory.of('full'), userEvent: copy ? 'input.drop.copy' : 'move.drop', scrollIntoView: true })
    this.view?.focus()
  }
  /** Locate a full Markdown passage without changing the active pane/selection. */
  markdownDropPoint(slot: number | undefined, x: number, y: number) {
    const view = slot === undefined ? this.view : this.sourcePanes.get(slot)?.view
    const snapshot = slot === undefined ? this.getSnapshot() : this.getPaneSnapshot(slot)
    if (!view?.dom.isConnected || !snapshot.active || snapshot.reading || snapshot.busy || snapshot.conflict || snapshot.error || snapshot.language !== 'markdown' || !snapshot.path) return
    const box = view.contentDOM.getBoundingClientRect()
    if (x < box.left || x > box.right) return
    const point = view.posAtCoords({ x, y }, false)
    if (point === null) return
    const text = fileText(view.state), at = rawSourceOffset(text, point)
    let passages = dropPassages.get(view.state)
    if (!passages) { passages = markdownTransferDestinations(text); dropPassages.set(view.state, passages) }
    const containing = passages.filter(row => row.from <= at && row.to >= at).sort((a, b) => b.depth - a.depth)
    const row = containing[0] ?? passages.find(row => row.from >= at) ?? passages.at(-1)
    if (!row) return { snapshot, text, position: { mode: 'end' as const }, left: box.left, top: Math.min(Math.max(y, box.top), box.bottom), width: box.width }
    const from = sourceViewOffset(text, row.from), to = sourceViewOffset(text, row.to)
    const first = view.lineBlockAt(from), last = view.lineBlockAt(to)
    const top = first.top + view.documentTop, bottom = last.bottom + view.documentTop
    // Horizontal whitespace can resolve to the end of a short line even when
    // the pointer is above its midpoint. Placement follows vertical geometry.
    const before = at < row.from || y < (top + bottom) / 2
    return { snapshot, text, position: { mode: before ? 'before' as const : 'after' as const, passage: row.key }, left: box.left, top: before ? top : bottom, width: box.width }
  }
  transferFile(expected: EditorSnapshot, slot?: number) {
    this.assertActive()
    const current = slot === undefined ? this.getSnapshot() : this.getPaneSnapshot(slot), buffer = this.buffers.get(expected.documentId)
    if (!buffer || slot !== undefined && !this.sourcePanes.has(slot) || current.instanceId !== expected.instanceId || current.reading || current.documentId !== expected.documentId || current.revision !== expected.revision || current.path !== expected.path || current.language !== 'markdown' || current.conflict || current.error)
      throw new Error('The document changed. Preview the transfer again.')
    const text = fileText(buffer.state), status = this.status(expected.documentId)
    if (!buffer.draft.path || !buffer.draft.version || text !== buffer.draft.base || status.work || buffer.state.field(sourceAttachments).length)
      throw new Error('Save or resolve the affected documents before moving this file.')
    return { path: buffer.draft.path, version: buffer.draft.version, text }
  }
  async prepareTransferFile(expected: EditorSnapshot, slot?: number) {
    this.requireLocalFiles([expected.path])
    this.assertActive()
    if (this.busy || this.fileEditWork || this.moveWork) throw new Error('Wait for the current document operation.')
    if (this.autoSave()) await this.flushDocument(expected.documentId)
    return this.transferFile(expected, slot)
  }
  transferCheckpoint(paths: Set<string>): SourceTransferCheckpoint[] {
    return [...this.buffers].filter(([, buffer]) => paths.has(buffer.draft.path)).map(([id, buffer]) => ({ id, path: buffer.draft.path, text: fileText(buffer.state), state: buffer.state,
      panes: [...this.sourcePanes].flatMap(([slot, pane]) => pane.states.has(id) ? [{ slot, pane, state: pane.states.get(id)! }] : []) }))
  }
  matchesTransferCheckpoint(checkpoint: SourceTransferCheckpoint) {
    const buffer = this.buffers.get(checkpoint.id), status = this.status(checkpoint.id)
    if (!this.active || this.stopping || this.busy || !buffer || status.conflict || status.error || status.work || buffer.state.field(sourceAttachments).length
      || buffer.draft.path !== checkpoint.path || fileText(buffer.state) !== checkpoint.text || undoDepth(buffer.state) !== undoDepth(checkpoint.state)) return false
    return checkpoint.panes.every(saved => this.sourcePanes.get(saved.slot) !== saved.pane || !saved.pane.states.has(checkpoint.id)
      || undoDepth(saved.pane.states.get(checkpoint.id)!) === undoDepth(saved.state))
  }
  restoreTransferCheckpoint(checkpoints: SourceTransferCheckpoint[]) {
    if (!this.active || this.stopping) return
    for (const checkpoint of checkpoints) {
      const buffer = this.buffers.get(checkpoint.id)
      if (!buffer || buffer.draft.path !== checkpoint.path || fileText(buffer.state) !== checkpoint.text || buffer.draft.base !== checkpoint.text || this.status(checkpoint.id).conflict) continue
      const configure = (saved: EditorState, current: EditorState) => {
        const presentation = current.field(sourcePresentation), draft = { ...this.paneDraft(buffer.draft, saved), ...presentation }
        return saved.update({ effects: [changeSourcePresentation.of(presentation), this.appearance.reconfigure(this.options(draft)), this.phrases.reconfigure(EditorState.phrases.of(this.translations)),
          this.language.reconfigure(languageSupport(draft.path, this.settings.value.language ?? 'auto')), this.markdown.reconfigure(this.presentation(draft)), this.readMode.reconfigure(this.readingOptions(draft))],
          annotations: [Transaction.addToHistory.of(false), isolateHistory.of('full')] }).state
      }
      buffer.state = configure(checkpoint.state, buffer.state)
      for (const saved of checkpoint.panes) {
        const current = saved.pane.states.get(checkpoint.id)
        if (this.sourcePanes.get(saved.slot) !== saved.pane || !current || fileText(current) !== checkpoint.text) continue
        const restored = configure(saved.state, current); saved.pane.states.set(checkpoint.id, restored)
        if (saved.pane.documentId === checkpoint.id) {
          saved.pane.view?.setState(restored)
          if (saved.slot === this.activeSourcePane) buffer.state = restored
        }
      }
      if (checkpoint.id === this.documentId) { this.state = buffer.state; this.view?.setState(this.state) }
    }
    this.persist()
  }
  focusTransfer(slot: number | undefined, path: string, rawOffset: number) {
    if (slot !== undefined && !this.activateSourcePane(slot)) return
    if (!this.active || this.getSnapshot().path !== path || this.state.readOnly) return
    const position = sourceViewOffset(fileText(this.state), rawOffset)
    if (position < 0 || position > this.state.doc.length) return
    this.dispatch({ selection: { anchor: position }, scrollIntoView: true }); this.view?.focus()
  }
  subscribe = (listener: () => void) => this.snapshot.subscribe(listener)
  coordinateTransferHistory(owner: NonNullable<EditorController['transferHistory']>) {
    this.transferHistory = owner; this.refreshTransferHistory()
    return () => { if (this.transferHistory === owner) { this.transferHistory = undefined; this.refreshTransferHistory() } }
  }
  refreshTransferHistory() { if (this.active && !this.stopping) this.publish() }
  private paneDraft(draft: Draft, state: EditorState): Draft {
    return { ...draft, ...state.field(sourcePresentation), anchor: state.selection.main.anchor, head: state.selection.main.head, readingPosition: state.field(sourceViewport)?.saved }
  }
  prepareSourcePane(slot: number, documentId = this.documentId) {
    if (![0, 1].includes(slot)) throw new Error('This document view is no longer active. Reopen it before editing.')
    const buffer = this.buffers.get(documentId)
    if (!buffer) throw new Error('This document view is no longer active. Reopen it before editing.')
    let pane = this.sourcePanes.get(slot)
    if (!pane) { pane = { documentId, states: new Map() }; this.sourcePanes.set(slot, pane) }
    if (this.activeSourcePane === slot && documentId !== this.documentId) { this.switchDocument(documentId); return }
    if (pane.documentId !== documentId) this.keepViewport()
    if (!pane.states.has(documentId)) {
      const duplicate = [...this.sourcePanes.values()].some(other => other !== pane && other.documentId === documentId)
      pane.states.set(documentId, duplicate ? this.createState(this.paneDraft(buffer.draft, buffer.state)) : buffer.state)
    }
    pane.documentId = documentId
    if (this.activeSourcePane === undefined && documentId === this.documentId) this.activeSourcePane = slot
    if (pane.view && pane.view.state !== pane.states.get(documentId)) {
      const state = pane.states.get(documentId)!
      pane.view.setState(state)
      retainSourceScroll(pane.view, state.field(sourceViewport)?.effect ?? EditorView.scrollIntoView(state.selection.main))
    }
    this.publish()
  }
  activateSourcePane(slot: number): boolean {
    const pane = this.sourcePanes.get(slot)
    if (!pane || !this.active || this.stopping || this.busy && slot !== this.activeSourcePane) return false
    if (slot !== this.activeSourcePane) {
      this.keepViewport(); this.persist()
      const buffer = this.buffers.get(pane.documentId)
      if (!buffer) return false
      this.activeSourcePane = slot; this.documentId = pane.documentId; this.state = pane.states.get(pane.documentId)!
      this.view = pane.view; this.revision = buffer.revision; this.draft.set(this.paneDraft(buffer.draft, this.state))
      this.error = ''; this.notice = ''; this.persist()
    }
    const index = this.documents?.getSnapshot().paneSlots.indexOf(slot)
    if (index !== undefined && index >= 0) this.documents!.activatePane(index)
    return true
  }
  getSyncStatus = () => this.syncState.getSnapshot()
  subscribeSync = (listener: () => void) => this.syncState.subscribe(listener)
  async refreshSyncStatus() {
    this.assertActive()
    if (this.syncReading) return this.getSyncStatus()
    this.syncReading = true
    try {
      const status = await this.request<SyncStatus>('sync.status')
      if (this.active && !this.stopping) this.syncState.set(status)
      return status
    } finally { this.syncReading = false }
  }
  syncConfiguration() { this.assertActive(); return this.request<SyncConfiguration>('sync.configuration') }
  retentionConfiguration() { this.assertActive(); return this.request<RetentionConfiguration>('retention.configuration') }
  configureRetention(value: RetentionSettings, revision: number) { this.assertActive(); return this.request<RetentionConfiguration>('retention.configure', { value, revision }) }
  retentionStatus() { this.assertActive(); return this.request<RetentionStatus>('retention.status') }
  runRetention() { this.assertActive(); return this.request<RetentionStatus>('retention.run') }
  async configureSync(value: Partial<SyncSettings>, revision: number) {
    this.assertActive()
    const result = await this.request<SyncConfiguration>('sync.configure', { value, revision })
    this.assertActive(); await this.refreshSyncStatus(); return result
  }
  async synchronize() {
    this.assertActive(); const status = await this.request<SyncStatus>('sync.run')
    this.assertActive(); this.syncState.set(status); return status
  }
  async resolveSync(value: SyncResolution) {
    this.assertActive(); const status = await this.request<SyncStatus>('sync.resolve', value as unknown as Record<string, unknown>)
    this.assertActive(); this.syncState.set(status); return status
  }
  previewSync(path: string) { this.assertActive(); return this.request<{ local?: string; remote?: string; truncated?: boolean }>('sync.preview', { path }) }
  reviewSync(conflict: SyncConflict) {
    this.assertActive()
    const work = (async () => {
      const value = await this.request<SyncReview>('sync.review', conflict as unknown as Record<string, unknown>)
      if (!this.active || this.stopping) { await this.request('sync.releaseReview', { id: value.id }).catch(() => {}); throw new Error('The editor stopped.') }
      const review = new SyncReviewSession(value, this.request, () => this.syncReviews.delete(review))
      this.syncReviews.add(review); return review
    })()
    this.syncReviewWork.add(work)
    void work.finally(() => this.syncReviewWork.delete(work)).catch(() => {})
    return work
  }
  syncOriginals() { this.assertActive(); return this.request<SyncOriginal[]>('sync.originals') }
  acquireSyncOriginal(entry: SyncOriginal) {
    this.assertActive()
    if (!entry.preserved) throw new Error('Attachment unavailable.')
    return this.syncOriginalResources.acquire(JSON.stringify({ key: entry.key, version: entry.preserved.version, name: entry.path.split('/').at(-1) }), true)
  }
  async restoreSyncOriginal(entry: SyncOriginal) {
    this.assertActive()
    if (!entry.preserved) throw new Error('Attachment unavailable.')
    const result = await this.request<{ path: string }>('sync.restoreOriginal', { key: entry.key, version: entry.preserved.version })
    this.assertActive(); return result
  }
  holdAttachments() {
    this.assertActive()
    if (this.busy || this.observing || this.fileEditWork || this.moveWork || this.attachmentWork.size || this.hasAttachmentImports()
      || [...this.files.values()].some(file => file.work)) throw new Error('Wait for the current document operation.')
    this.holdingAttachments = this.busy = this.moving = true
    for (const id of this.buffers.keys()) this.cancelSave(id)
    this.publish()
    let released = false
    return () => {
      if (released) return
      released = true; this.holdingAttachments = this.busy = this.moving = false
      if (this.active) { this.publish(); for (const id of this.buffers.keys()) this.schedule(id) }
    }
  }
  recoveryDraft = () => this.draft.getSnapshot()
  private status(id = this.documentId) {
    let status = this.files.get(id)
    if (!status) { status = { error: '', conflict: false }; this.files.set(id, status) }
    return status
  }
  private autoSave() { return !this.info.privateDraft && this.info.fileSync === true && this.settings.value.autoSave !== false }
  private sharingOpening?: Promise<void>
  private sharingDocument?: string
  private resumeShared(id = this.documentId): Promise<void> {
    if (this.sharingOpening) return this.sharingOpening
    const buffer = this.buffers.get(id), status = this.status(id)
    if (!this.info.sharingSync || this.info.documentOnly || !this.active || this.stopping || this.busy || this.liveTexts.has(id)
      || !buffer?.draft.version || !markdownFile(buffer.draft.path) || status.conflict || status.error || status.work) return Promise.resolve()
    const dirty = fileText(buffer.state) !== buffer.draft.base
    if (id !== this.documentId && !dirty) return Promise.resolve()
    const revision = buffer.revision, path = buffer.draft.path
    this.busy = true; this.sharingDocument = id; this.cancelSave(id); this.publish()
    const work = (async () => {
      try {
        const shared = await this.request<boolean>('sharing.document', { path })
        if (!this.active || this.stopping || !shared) return
        if (dirty) {
          status.conflict = true; status.error = 'Review the recovered shared draft before joining live editing.'
          return
        }
        if (id !== this.documentId || this.buffers.get(id)?.revision !== revision || this.buffers.get(id)?.draft.path !== path)
          throw new Error('Shared editing could not resume. Your draft is retained. Open Live editing to reconnect.')
        await this.joinLiveText('write', undefined, true)
      } catch (error) {
        if (this.active && this.buffers.has(id)) {
          status.error = message(error)
          if (fileText(this.buffers.get(id)!.state) !== this.buffers.get(id)!.draft.base) status.conflict = true
        }
      } finally {
        const current = this.buffers.get(id)
        if (this.stopping && current && fileText(current.state) !== current.draft.base && !this.liveTexts.has(id)) {
          status.conflict = true; status.error = 'Shared editing could not resume. Your draft is retained. Open Live editing to reconnect.'
        }
        this.sharingDocument = undefined; this.busy = false
        if (this.active) { this.publish(); this.schedule(id) }
      }
    })()
    this.sharingOpening = work.finally(() => { this.sharingOpening = undefined })
    return this.sharingOpening
  }
  async joinLiveText(role: 'read' | 'write' = 'write', reviewed?: { revision: number; version: string }, automatic = false) {
    this.assertActive()
    const id = this.documentId
    if (this.liveTexts.has(id)) return
    if (this.draft.getSnapshot().unbased || automatic && (this.getSnapshot().dirty || this.status(id).conflict || this.status(id).error))
      throw new Error('Review the recovered shared draft before joining live editing.')
    const opening = automatic && this.sharingDocument === id
    if (this.busy && !opening || this.moveWork || this.fileEditWork) throw new Error('Wait for the current document operation.')
    // Refresh through the original observer before capturing the join version.
    // Any edits made while it reads keep their existing conflict protection.
    if (!reviewed) { await this.observe(opening); if (!automatic) await this.flushDocument(id, true) }
    this.assertActive()
    const buffer = this.buffers.get(id), status = this.status(id)
    if (!buffer || id !== this.documentId || this.busy && !opening || !markdownFile(buffer.draft.path) || !buffer.draft.version
      || !reviewed && (fileText(buffer.state) !== buffer.draft.base || status.error) || buffer.state.field(sourceAttachments).length || status.conflict)
      throw new Error('Save and resolve this Markdown file before joining live editing.')
    if (reviewed && (role !== 'write' || buffer.revision !== reviewed.revision || buffer.draft.version !== reviewed.version))
      throw new Error('The file comparison is stale. Review the current versions again.')
    const revision = buffer.revision; this.busy = true; this.publish(); this.cancelSave(id)
    try {
      const joined = await this.request<LiveTextJoined>('liveText.join', { path: buffer.draft.path, fileVersion: buffer.draft.version, role })
      const leave = () => this.request('liveText.leave', { room: joined.room, clientID: joined.clientID, token: joined.token })
      if (!this.active || this.stopping || id !== this.documentId || this.buffers.get(id)?.revision !== revision
        || joined.text !== (reviewed ? buffer.draft.base : fileText(this.state)) || joined.fileVersion !== buffer.draft.version) {
        await leave().catch(() => {}); throw new Error('The document changed while joining live editing. Your draft is retained.')
      }
      const session: LiveTextSession = new LiveTextSession(joined, {
        state: () => this.active && this.liveTexts.get(id) === session ? this.buffers.get(id)?.state : undefined,
        exchange: request => this.request<LiveTextResponse>('liveText.exchange', { ...request }), leave,
        changed: () => { if (this.active) { this.renderLiveTextPresence(id); this.publish() } },
        presence: () => {
          const view = [...this.sourcePanes.values()].find(pane => pane.documentId === id && pane.view?.hasFocus)?.view
            ?? (id === this.documentId && this.view?.hasFocus ? this.view : undefined)
          const selection = view?.state.selection.main, raw = view ? fileText(view.state) : ''
          return { name: liveDisplayName(), selection: selection ? { anchor: rawSourceOffset(raw, selection.anchor), head: rawSourceOffset(raw, selection.head) } : null }
        },
        apply: (transaction, saved) => {
          const current = this.buffers.get(id)
          if (!current || this.liveTexts.get(id) !== session) return
          const changed = fileText(transaction.startState) !== fileText(transaction.state)
          current.state = transaction.state; if (changed) current.revision++
          current.draft = { ...current.draft, text: fileText(current.state), ...(saved ? { base: saved.text, version: saved.version } : {}) }
          if (saved) this.status(id).historyWarning = saved.historyWarning
          if (id === this.documentId) {
            this.state = current.state; this.revision = current.revision; this.draft.set(current.draft); this.view?.update([transaction])
          }
          this.syncSourcePanes(id, [transaction], id === this.documentId ? this.activeSourcePane : undefined); this.persist()
        },
      }, reviewed ? fileText(buffer.state) : undefined)
      this.liveTexts.set(id, session)
      status.error = ''; status.conflict = false
      this.state = this.state.update({ effects: this.readMode.reconfigure(this.readingOptions(this.draft.getSnapshot())) }).state
      this.showState(); this.persist(); this.configureSourcePanes(); session.start(0)
    } finally { this.busy = false; if (this.active) this.publish() }
  }
  async retryLiveText(id = this.documentId) { this.assertActive(); await this.liveTexts.get(id)?.flush(true) }
  /** Explicit review boundary for a retained draft, including an unchanged file. */
  async reviewLiveRecovery() {
    this.assertActive(); this.requireLocalFiles([this.draft.getSnapshot().path])
    const id = this.documentId, buffer = this.buffers.get(id)!, revision = buffer.revision
    const disk = await this.request<{ text: string; version: string }>('open', { path: buffer.draft.path })
    this.assertActive()
    if (id !== this.documentId || this.buffers.get(id)?.revision !== revision || this.status(id).work)
      throw new Error('The file comparison is stale. Review the current versions again.')
    this.status(id).external = disk; this.status(id).conflict = true; this.publish()
  }
  async leaveLiveText(id = this.documentId) {
    this.assertActive()
    const session = this.liveTexts.get(id)
    if (!session) return
    await session.flush()
    await session.stop()
    if (!this.active || this.liveTexts.get(id) !== session) return
    this.liveTexts.delete(id)
    this.renderLiveTextPresence(id)
    const buffer = this.buffers.get(id)
    if (buffer) {
      // A disconnected draft must go through the existing compare/recovery
      // flow before any ordinary whole-file save can resume.
      if (session.error || session.client.pending || !session.client.caughtUp) {
        this.status(id).error = session.error || 'Live editing ended. Keep your draft and reconnect.'
        this.status(id).conflict = true
      }
      if (id === this.documentId) {
        this.state = this.state.update({ effects: this.readMode.reconfigure(this.readingOptions(this.draft.getSnapshot())) }).state
        this.showState(); this.persist()
      }
      this.configureSourcePanes()
    }
    await this.observe(); this.publish()
  }
  private requireLocalFiles(paths: Iterable<string>) {
    const selected = new Set(paths)
    if ([...this.liveTexts.keys()].some(id => selected.has(this.buffers.get(id)?.draft.path ?? '')))
      throw new Error('Leave live editing before moving, replacing or closing this file.')
  }
  private cancelSave(id: string) { const status = this.files.get(id); if (status) { clearTimeout(status.timer); clearTimeout(status.deadline); status.timer = status.deadline = undefined } }
  private schedule(id: string) {
    if (this.liveTexts.has(id) || this.sharingDocument === id) return
    const buffer = this.buffers.get(id), status = this.status(id)
    if (!this.active || this.stopping || !this.autoSave() || !buffer?.draft.path || status.error || status.conflict || fileText(buffer.state) === buffer.draft.base && buffer.draft.version !== null) return
    clearTimeout(status.timer)
    status.timer = setTimeout(() => { void this.flushDocument(id) }, 400)
    status.deadline ??= setTimeout(() => { void this.flushDocument(id) }, 2000)
  }
  async flushDocument(id: string, retry = false): Promise<void> {
    if (!this.active) return
    if (this.info.privateDraft) { this.persist(); return }
    const live = this.liveTexts.get(id)
    if (live) { await live.flush(retry); return }
    if (this.sharingDocument === id) return
    this.cancelSave(id)
    const status = this.status(id)
    if (status.work) { await status.work; return this.flushDocument(id, retry) }
    const buffer = this.buffers.get(id)
    if (!buffer?.draft.path || status.conflict || status.error && !retry || fileText(buffer.state) === buffer.draft.base && buffer.draft.version !== null) return
    const path = buffer.draft.path, text = fileText(buffer.state), version = buffer.draft.version
    status.error = ''
    const work = Promise.resolve().then(async () => {
      try {
        const saved = await this.request<{ version: string; fileIdentity?: string; historyWarning?: string }>('save', { path, text, version })
        if (!saved || typeof saved.version !== 'string' || !saved.version) throw new Error('The file save did not return a version. Your draft is retained.')
        const latest = this.buffers.get(id)
        if (!this.active || !latest || latest.draft.path !== path || latest.draft.version !== version) return
        latest.draft = { ...latest.draft, base: text, version: saved.version, fileIdentity: saved.fileIdentity }
        status.historyWarning = saved.historyWarning
        if (id === this.documentId) { this.draft.set(latest.draft); this.notice = saved.historyWarning || 'File saved.' }
        this.persist()
      } catch (error) {
        if (this.active && this.buffers.has(id)) { status.error = message(error); status.conflict = isSaveConflict(status.error) }
      } finally { status.work = undefined; if (this.active) { this.publish(); this.schedule(id) } }
    })
    status.work = work; this.publish(); await work
  }
  async flushAll() {
    this.keepViewport()
    this.persist()
    await Promise.all([...this.buffers.keys()].filter(id => this.autoSave() || this.liveTexts.has(id)).map(id => this.flushDocument(id)))
  }
  async prepareStop() { this.keepViewport(); this.stopping = true; for (const id of this.files.keys()) this.cancelSave(id); await Promise.allSettled([...this.historyCleanupWork, ...this.syncReviewWork, ...[...this.syncReviews].map(review => review.dispose()), ...this.attachmentWork.values(), ...(this.moveWork ? [this.moveWork] : []), ...(this.fileEditWork ? [this.fileEditWork] : []), ...(this.sharingOpening ? [this.sharingOpening] : [])]); await this.flushAll() }
  private observationWork?: Promise<void>
  observe(sharing = false): Promise<void> {
    return this.observationWork ??= this.observeOnce(sharing).finally(() => { this.observationWork = undefined })
  }
  private async observeOnce(sharing = false) {
    if (!this.active || this.stopping || this.info.privateDraft || this.observing || this.busy && !(sharing && this.sharingDocument === this.documentId) || !this.info.fileSync) return
    const documents = [...this.buffers].filter(([id, buffer]) => !this.liveTexts.has(id) && buffer.draft.path && buffer.draft.version && !this.status(id).work).map(([id, buffer]) => ({ id, path: buffer.draft.path, version: buffer.draft.version!, ...(buffer.draft.fileIdentity ? { fileIdentity: buffer.draft.fileIdentity } : {}), follow: !buffer.state.field(sourceAttachments).length }))
    if (!documents.length) return
    this.observing = true
    try {
      const rows = await this.request<{ path: string; version: string; fileIdentity?: string; file?: { path?: string; text: string; version: string; fileIdentity?: string }; error?: string; historyWarning?: string }[]>('files.observe', { documents: documents.map(({ id, ...record }) => record) })
      if (!this.active || this.stopping || this.moving) return
      for (const row of rows) {
        const requested = documents.find(record => record.path === row.path && record.version === row.version)
        let buffer = requested && this.buffers.get(requested.id)
        if (!requested || !buffer || buffer.draft.path !== row.path || buffer.draft.version !== row.version) continue
        const status = this.status(requested.id)
        if (status.work) continue
        if (row.error) { status.error = row.error; status.conflict = true; this.cancelSave(requested.id) }
        else if (row.file) {
          if (typeof row.file.text !== 'string' || bytes(row.file.text) > MAX_BYTES || typeof row.file.version !== 'string') throw new Error('Invalid file observation.')
          const moved = row.file.path && row.file.path !== row.path
          if (moved) {
            // Imports retain their original destination until their receipts
            // settle. Ordinary outside edits must still map pending anchors.
            if (buffer.state.field(sourceAttachments).length) continue
            if ([...this.buffers].some(([id, other]) => id !== requested.id && other.draft.path === row.file!.path)) {
              status.conflict = true; status.error = 'The moved file is already open in another tab. Both editor drafts are retained.'; this.cancelSave(requested.id); continue
            }
            this.cancelSave(requested.id)
            if (requested.id === this.documentId) {
              this.keepViewport()
              // Viewport retention is an original editor transaction and
              // replaces the persisted buffer. Reconfigure that current state.
              buffer = this.buffers.get(requested.id)!
              if (buffer.draft.path !== row.path || buffer.draft.version !== row.version) continue
            }
            buffer.draft = { ...buffer.draft, previousPath: buffer.draft.previousPath ?? row.path, path: row.file.path!, fileIdentity: row.file.fileIdentity }
            buffer.revision++
            const transaction = buffer.state.update({ effects: [this.language.reconfigure(languageSupport(buffer.draft.path, this.settings.value.language ?? 'auto')), this.markdown.reconfigure(this.presentation(buffer.draft)), this.readMode.reconfigure(this.readingOptions(buffer.draft))] })
            buffer.state = transaction.state
            if (requested.id === this.documentId) { this.state = buffer.state; this.revision = buffer.revision; this.draft.set(this.paneDraft(buffer.draft, this.state)); this.view?.update([transaction]) }
            this.syncSourcePanes(requested.id, [transaction], requested.id === this.documentId ? this.activeSourcePane : undefined)
            this.moveCoordinator?.moved(row.path, row.file.path!)
            status.historyWarning = row.historyWarning
            if (row.file.text === buffer.draft.base) {
              buffer.draft = { ...buffer.draft, version: row.file.version }
              status.error = ''; status.conflict = false; status.external = undefined
              if (requested.id === this.documentId) this.draft.set(buffer.draft)
              this.schedule(requested.id); continue
            }
          }
          if (fileText(buffer.state) !== buffer.draft.base || status.conflict) { status.external = row.file; status.conflict = true; status.error = 'This file changed outside the editor. Both versions are retained.'; this.cancelSave(requested.id) }
          else this.adoptFile(requested.id, row.file, false)
        } else if (row.fileIdentity && row.fileIdentity !== buffer.draft.fileIdentity) {
          buffer.draft = { ...buffer.draft, fileIdentity: row.fileIdentity }
          if (requested.id === this.documentId) this.draft.set(buffer.draft)
        }
      }
      this.persist()
    } catch (error) { if (this.active) { this.error = message(error); this.publish() } }
    finally { this.observing = false; if (this.active) this.publish() }
  }
  private adoptFile(id: string, file: { text: string; version: string; fileIdentity?: string }, undoable: boolean, content = file.text, edits?: readonly LinkEdit[]) {
    if (id === this.documentId) this.keepViewport()
    const buffer = this.buffers.get(id)!
    const before = buffer.state.doc.toString(), next = normalizedSource(content)
    let from = 0, to = before.length, end = next.length
    while (from < to && from < end && before[from] === next[from]) from++
    while (to > from && end > from && before[to - 1] === next[end - 1]) { to--; end-- }
    let changes: TransactionSpec['changes'] = { from, to, insert: Text.of(next.slice(from, end).split('\n')) }
    if (edits) {
      const raw = fileText(buffer.state)
      try {
        if (applyLinkEdits(raw, edits) === content) {
          let offset = 0, normalized = 0
          changes = edits.map(edit => {
            normalized += normalizedSource(raw.slice(offset, edit.from)).length
            const from = normalized
            normalized += normalizedSource(raw.slice(edit.from, edit.to)).length; offset = edit.to
            return { from, to: normalized, insert: Text.of(normalizedSource(edit.after).split('\n')) }
          })
        }
      } catch { /* An outside update may no longer match the reviewed spans. */ }
    }
    const transaction = buffer.state.update({ changes, effects: replaceRawSource.of(content), annotations: [retainedWrite.of(true), Transaction.addToHistory.of(undoable), isolateHistory.of('full')] })
    buffer.state = transaction.state; buffer.revision++; buffer.draft = { ...buffer.draft, text: content, base: file.text, unbased: undefined, version: file.version, fileIdentity: file.fileIdentity,
      attachments: [...transaction.state.field(sourceAttachments)],
      anchor: transaction.state.selection.main.anchor, head: transaction.state.selection.main.head, eol: content.includes('\r\n') ? '\r\n' : '\n' }
    const status = this.status(id); status.external = undefined; status.error = ''; status.conflict = false
    if (id === this.documentId) { this.state = buffer.state; this.revision = buffer.revision; this.draft.set(this.paneDraft(buffer.draft, this.state)); this.view?.update([transaction]) }
    this.syncSourcePanes(id, [transaction], id === this.documentId ? this.activeSourcePane : undefined)
    this.persist(); this.schedule(id)
  }
  async resolveExternal(choice: 'merge' | 'local' | 'disk', expected: { documentId: string; revision: number; version: string }) {
    this.assertActive()
    this.requireLocalFiles([this.buffers.get(expected.documentId)?.draft.path ?? ''])
    const buffer = this.buffers.get(expected.documentId), status = this.status(expected.documentId)
    if (!buffer || buffer.revision !== expected.revision || status.external?.version !== expected.version || status.work) throw new Error('The file comparison is stale. Review the current versions again.')
    const disk = await this.request<{ text: string; version: string }>('open', { path: buffer.draft.path })
    this.assertActive()
    if (this.buffers.get(expected.documentId)?.revision !== expected.revision || this.buffers.get(expected.documentId)?.draft.path !== buffer.draft.path || disk.version !== expected.version || status.work) throw new Error('The file comparison is stale. Review the current versions again.')
    if (choice === 'merge' && buffer.draft.unbased) throw new Error('This copy has no common saved version. Review and choose one complete file version.')
    const content = choice === 'disk' ? disk.text : choice === 'local' ? fileText(buffer.state) : mergeSource(buffer.draft.base, fileText(buffer.state), disk.text)
    this.adoptFile(expected.documentId, disk, true, content)
  }
  private options(draft = this.draft.getSnapshot()) {
    const prefs = this.settings.value
    const writing = languageName(draft.path, prefs.language ?? 'auto') === 'markdown' && (draft.reading || draft.markdownMode !== 'source')
    return editorAppearance(writing
      ? { ...prefs, lineNumbers: false, foldGutter: false, highlightLine: false, lineWrapping: true } : prefs)
  }
  private markdownLinks(path: string) {
    // Keep the original completion sources across presentation updates. A path
    // change receives distinct sources, so pending relative-link queries cannot
    // cross documents or file moves. Only current buffer paths remain cached.
    const retained = new Set([...this.buffers.values()].map(buffer => buffer.draft.path)); retained.add(path)
    for (const key of this.linkTools.keys()) if (!retained.has(key)) this.linkTools.delete(key)
    let tools = this.linkTools.get(path)
    if (!tools) {
      tools = markdownLinkTools({ path,
        search: async text => { try { return await this.searchMarkdownLinks(text) } catch { this.reportLinkError('Document links could not be searched. Try again.'); return [] } },
        resolve: link => this.request<LibraryLinkPreview>('library.previewLink', { from: path, href: link.href, wiki: link.wiki }),
        follow: (position, view, path) => { void this.followMarkdownLink(position, view, path) }, text: key => this.translations[key] ?? key,
        blockActions: {
          available: (action, view) => { const slot = [...this.sourcePanes].find(([, pane]) => pane.view === view)?.[0]; return slot !== undefined && !!this.blockActions.get(slot)?.[action] },
          run: (action, view, replace) => {
            const slot = [...this.sourcePanes].find(([, pane]) => pane.view === view)?.[0], open = slot === undefined ? undefined : this.blockActions.get(slot)?.[action]
            if (slot === undefined || !open || !this.activateSourcePane(slot) || view.state.readOnly) return
            try {
              this.assertWritable()
              if (!validSourceReplacement(replace, view.state.doc.length) || view.state.doc.sliceString(replace.from, replace.to) !== replace.text) throw new Error('The document changed. Preview the edit again.')
              // The receipt owns replacement. Keep an empty caret so asynchronous
              // completion does not select the imported media for later typing.
              view.dispatch({ selection: { anchor: action === 'attachments' ? replace.to : replace.from, head: replace.to } }); open(replace)
            } catch (error) { this.reportLinkError(error) }
          },
        },
      })
      this.linkTools.set(path, tools)
    }
    return tools
  }
  private presentation(draft = this.draft.getSnapshot()) {
    if (languageName(draft.path, this.settings.value.language ?? 'auto') !== 'markdown') return []
    const prefs = this.settings.value, translations = this.translations
    return [this.webPresentation && (draft.markdownMode !== 'source' || draft.reading) ? this.webPresentation : [], markdownCommentPresentation(this.translations['Document comments'] ?? 'Document comments', draft.markdownMode !== 'source' || draft.reading === true), this.markdownLinks(draft.path), draft.markdownMode === 'source' && !draft.reading ? [] : this.liveMarkdown({ fontFamily: prefs.documentFontFamily ?? 'system-ui, sans-serif', fontSize: prefs.documentFontSize ?? 16, lineHeight: prefs.documentLineHeight ?? 1.65, width: prefs.documentWidth ?? 850,
      text: key => translations[key] ?? key,
      technical: { theme: this.colorScheme, text: key => translations[key] ?? key },
      path: draft.path, resource: (path, refresh) => this.acquireResource(path, refresh),
      preview: path => this.resourcePreview?.(path), pdf: this.pdfRenderer,
      editLink: view => { this.requestMarkdownLink(view) },
      editImage: (view, resource) => { this.requestMarkdownImage(view, resource.from) },
      resizeImage: (view, resource, width, expected) => {
        if (view.state.doc !== expected.doc || !view.state.selection.eq(expected.selection)) return
        const slot = [...this.sourcePanes].find(([, pane]) => pane.view === view)?.[0]
        if (slot === undefined || !this.activateSourcePane(slot)) return
        try { const capture = this.captureMarkdownImage(resource.from); return this.applyMarkdownImage(capture, resizedMarkdownImage(resource, width)).catch(error => this.reportLinkError(error)) }
        catch (error) { this.reportLinkError(error) }
      },
      followLink: (at, view) => { void this.followMarkdownLink(at, view) },
      attachFiles: (files, view, at) => {
        const slot = [...this.sourcePanes].find(([, pane]) => pane.view === view)?.[0]
        if (slot !== undefined && !this.activateSourcePane(slot)) return
        try { this.attachFiles(files, this.getSnapshot(), at) } catch (error) { this.reportLinkError(error) }
      },
      reference: this.referenceRenderer, followReference: (at, view) => { void this.followMarkdownLink(at, view) },
      editReference: (view, at) => { this.requestMarkdownEmbed(view, at) },
    })]
  }
  private reportLinkError(error: unknown) {
    if (this.linkFailure) this.linkFailure(message(error))
    else { this.error = message(error); this.publish() }
  }
  navigateLinks(navigate: (target: ResolvedLibraryLink) => Promise<void>, failed?: (message: string, missing?: MissingMarkdownLink) => void, web?: (href: string) => void) {
    this.linkNavigator = navigate; this.linkFailure = failed; this.webLinkNavigator = web
    return () => { if (this.linkNavigator === navigate) { this.linkNavigator = undefined; this.linkFailure = undefined; this.webLinkNavigator = undefined } }
  }
  renderReferences(render: MarkdownReferenceRenderer) {
    this.referenceRenderer = render
    this.dispatch({ effects: this.markdown.reconfigure(this.presentation()) }); this.configureSourcePanes()
    return () => { if (this.referenceRenderer === render) { this.referenceRenderer = undefined; if (this.active && !this.stopping) this.dispatch({ effects: this.markdown.reconfigure(this.presentation()) }); this.configureSourcePanes() } }
  }
  renderWebCards(render: MarkdownWebRenderer) {
    this.webRenderer = render
    // Keep the original field and its mounted players through appearance and
    // locale reconfiguration. Renderer disposal still removes the presentation.
    this.webPresentation = markdownWebPresentation(render, (view, at) => this.requestMarkdownWeb(view, at))
    this.dispatch({ effects: this.markdown.reconfigure(this.presentation()) }); this.configureSourcePanes()
    return () => { if (this.webRenderer === render) { this.webRenderer = undefined; this.webPresentation = undefined; if (this.active && !this.stopping) this.dispatch({ effects: this.markdown.reconfigure(this.presentation()) }); this.configureSourcePanes() } }
  }
  private pdfRenderer?: import('./markdown-media.js').MarkdownPdfRenderer
  renderPdf(render: import('./markdown-media.js').MarkdownPdfRenderer) {
    this.pdfRenderer = render
    this.dispatch({ effects: this.markdown.reconfigure(this.presentation()) }); this.configureSourcePanes()
    return () => { if (this.pdfRenderer === render) { this.pdfRenderer = undefined; if (this.active && !this.stopping) this.dispatch({ effects: this.markdown.reconfigure(this.presentation()) }); this.configureSourcePanes() } }
  }
  async readReferenceFile(path: string) {
    this.assertActive()
    if (!markdownFile(path)) throw new Error('Choose a Markdown file location in the document library.')
    const saved = await this.request<{ text: string; version: string }>('open', { path })
    this.assertActive()
    const pending = [...this.buffers.values()].find(buffer => buffer.draft.path === path)
    return pending && fileText(pending.state) !== pending.draft.base ? { text: fileText(pending.state), version: saved.version + ':' + pending.revision } : saved
  }
  async followReferenceLink(input: LibraryLinkRequest, suggestion?: MarkdownCommentDraft) {
    const origin = this.getSnapshot(), navigator = this.linkNavigator
    const current = () => !suggestion || this.markdownCommentDraft(suggestion.documentId, suggestion.slot) === suggestion
      && this.documentId === suggestion.documentId && (this.activeSourcePane === undefined || this.activeSourcePane === suggestion.slot)
    try {
      this.assertActive()
      if (!current()) throw new Error('The document changed. Preview the edit again.')
      const target = await this.request<ResolvedLibraryLink>('library.resolveLink', { ...input })
      this.assertActive()
      if (!current() || this.documentId !== origin.documentId || this.revision !== origin.revision || navigator !== this.linkNavigator) return
      if (navigator) await navigator(target)
      else if (markdownFile(target.summary.path)) { await this.open(target.summary.path); this.revealMarkdown(target.blockId) }
    } catch (error) { this.reportLinkError(error) }
  }
  async followMarkdownLink(position = this.state.selection.main.head, view?: EditorView, createPath?: string) {
    if (view) {
      const slot = [...this.sourcePanes].find(([, pane]) => pane.view === view)?.[0]
      if (slot === undefined || !this.activateSourcePane(slot)) return
    }
    return this.followMarkdownTarget(this.getSnapshot(), markdownReferenceAt(this.state.doc.toString(), position), createPath)
  }
  async followMarkdownSuggestionLink(expected: MarkdownCommentDraft, position: number) {
    return this.followMarkdownTarget(this.getSnapshot(), markdownReferenceAt(normalizedSource(expected.replacement ?? ''), position), undefined, expected)
  }
  private async followMarkdownTarget(origin: EditorSnapshot, link: MarkdownReference | undefined, createPath?: string, suggestion?: MarkdownCommentDraft) {
    const navigator = this.linkNavigator
    const current = () => !suggestion || this.markdownCommentDraft(suggestion.documentId, suggestion.slot) === suggestion
      && this.documentId === suggestion.documentId && (this.activeSourcePane === undefined || this.activeSourcePane === suggestion.slot)
    if (!link) return
    try {
      this.assertActive()
      if (!current()) throw new Error('The document changed. Preview the edit again.')
      if (!link.wiki && /^https?:\/\//i.test(link.href)) {
        if (!this.webLinkNavigator) throw new Error('Open this link from the document editor.')
        this.webLinkNavigator(new URL(link.href).href); return
      }
      const path = markdownResourcePath(origin.path, link.href, link.wiki)
      if (path) {
        if (this.resourcePreview && !/\.(?:txt|json|js|jsx|ts|tsx|css|html|py|sql|ya?ml|toml|sh|rs|go|c|cpp|h)$/i.test(path)) this.resourcePreview(path)
        else await this.open(path)
        return
      }
      const request = { from: origin.path, href: link.href, wiki: link.wiki }
      const preview = await this.request<LibraryLinkPreview>('library.previewLink', request)
      this.assertActive()
      if (!current() || this.documentId !== origin.documentId || this.getSnapshot().path !== origin.path || this.revision !== origin.revision || this.busy || navigator !== this.linkNavigator) throw new Error('The document changed. Preview the edit again.')
      if (preview.kind === 'missing') {
        const missing = { link: request, path: preview.path, documentId: origin.documentId, revision: origin.revision, ...(suggestion ? { suggestion } : {}) }
        if (createPath === preview.path) await this.createMissingMarkdown(missing)
        else if (this.linkFailure) this.linkFailure('This note does not exist yet.', missing)
        else this.reportLinkError('This note does not exist yet.')
        return
      }
      const target = preview.target
      if (navigator) await navigator(target)
      else if (markdownFile(target.summary.path)) { await this.open(target.summary.path); if (this.getSnapshot().path === target.summary.path) this.revealMarkdown(target.blockId) }
      else throw new Error('Open this link from the document editor.')
    } catch (error) { this.reportLinkError(error) }
  }
  async createMissingMarkdown(missing: MissingMarkdownLink) {
    this.assertActive()
    if (this.documentId !== missing.documentId || this.revision !== missing.revision || this.getSnapshot().path !== missing.link.from
      || missing.suggestion && this.markdownCommentDraft(missing.suggestion.documentId, missing.suggestion.slot) !== missing.suggestion) throw new Error('The document changed. Open the link again before creating its note.')
    if (this.busy || this.fileEditWork) throw new Error('Wait for the editor file operation to finish.')
    const work = this.loadFile(() => this.request<MarkdownFileRecord>('library.createLinkedMarkdown', { link: missing.link, path: missing.path }), false, true)
    this.fileEditWork = work
    try { await work } finally { if (this.fileEditWork === work) this.fileEditWork = undefined }
    this.linkFailure?.('')
    if (this.linkNavigator) await this.linkNavigator({ documentId: libraryFileId(missing.path), summary: markdownSummary(missing.path, '') })
    this.view?.focus()
  }
  /** Read normalized live text without switching panes, saving, or moving selection. */
  searchBuffers() {
    this.assertActive()
    return [...this.buffers].map(([id, buffer]) => ({ id, path: buffer.draft.path, text: (id === this.documentId ? this.state : buffer.state).doc.toString() }))
  }
  revealSearchMatch(id: string, text: string, from: number, to: number) {
    this.assertActive()
    if (this.documentId !== id || this.state.doc.toString() !== text || from < 0 || to > text.length || from > to)
      throw new Error('This content changed. Refresh the search and try again.')
    this.dispatch({ selection: { anchor: from, head: to }, effects: EditorView.scrollIntoView(from, { y: 'center' }), annotations: Transaction.addToHistory.of(false) })
    this.view?.focus()
  }
  revealMarkdown(anchor?: string, passage?: { offset: number; text: string }, align: 'nearest' | 'start' = 'nearest') {
    this.assertActive()
    if (!anchor && !passage) return
    const raw = fileText(this.state)
    let offset = anchor ? markdownAnchor(raw, anchor) : undefined
    if (passage) {
      if (raw.slice(passage.offset, passage.offset + passage.text.length) === passage.text) offset = passage.offset
      else {
        const first = raw.indexOf(passage.text)
        if (first >= 0 && raw.indexOf(passage.text, first + 1) < 0) offset = first
      }
    }
    if (offset === undefined) throw new Error('The linked passage no longer exists.')
    const at = normalizedSource(raw.slice(0, offset)).length
    // Hidden heading markers have zero-height coordinates in Live Markdown.
    // Align the actual heading text while retaining the authored selection offset.
    const visible = align === 'start' && anchor ? markdownAnchor(raw, anchor, true) ?? offset : offset
    this.dispatch({ selection: { anchor: at }, effects: EditorView.scrollIntoView(normalizedSource(raw.slice(0, visible)).length, { y: align, yMargin: 12 }), annotations: Transaction.addToHistory.of(false) }); this.view?.focus()
  }
  setMarkdownMode(mode: 'source' | 'live') {
    this.assertActive()
    if ((this.draft.getSnapshot().markdownMode ?? 'live') === mode) return
    this.keepViewport()
    const draft = { ...this.draft.getSnapshot(), markdownMode: mode }, target = this.state.field(sourceViewport)?.effect
    this.draft.set(draft)
    this.dispatch({ effects: [changeSourcePresentation.of({ markdownMode: mode, reading: draft.reading === true }), this.appearance.reconfigure(this.options(draft)), this.markdown.reconfigure(this.presentation(draft)), ...(target ? [target] : [])], annotations: Transaction.addToHistory.of(false) })
    if (this.view && target) retainSourceScroll(this.view, target)
  }
  setReading(reading: boolean) {
    this.assertActive()
    if (this.getSnapshot().language !== 'markdown' || this.getSnapshot().reading === reading) return
    this.keepViewport()
    const draft = { ...this.draft.getSnapshot(), reading }, target = this.state.field(sourceViewport)?.effect
    this.draft.set(draft)
    this.dispatch({ effects: [changeSourcePresentation.of({ reading, markdownMode: draft.markdownMode ?? 'live' }), this.readMode.reconfigure(this.readingOptions(draft)), this.appearance.reconfigure(this.options(draft)), this.markdown.reconfigure(this.presentation(draft)), ...(target ? [target] : [])], annotations: Transaction.addToHistory.of(false) })
    if (this.view && target) retainSourceScroll(this.view, target)
  }
  private readingOptions(draft: Draft) {
    const live = [...this.liveTexts].find(([id]) => this.buffers.get(id)?.draft.path === draft.path)?.[1]
    const reading = live?.client.joined.role === 'read' || draft.reading === true && languageName(draft.path, this.settings.value.language ?? 'auto') === 'markdown'
    return [EditorState.readOnly.of(reading), EditorView.editable.of(!reading), EditorView.contentAttributes.of({ tabindex: '0', 'aria-readonly': String(reading) })]
  }
  private assertWritable(id = this.documentId) {
    this.assertActive()
    if ((id === this.documentId ? this.state : this.buffers.get(id)?.state)?.readOnly) throw new Error('Switch to editing to change this document.')
  }
  insertMarkdownTable() {
    this.assertWritable()
    if (this.getSnapshot().language !== 'markdown') return
    const { from, to } = this.state.selection.main
    const prefix = from && this.state.doc.sliceString(Math.max(0, from - 2), from) !== '\n\n' ? '\n\n' : ''
    const insert = prefix + '|  |  |\n| --- | --- |\n|  |  |\n\n'
    this.dispatch({ changes: { from, to, insert: Text.of(insert.split('\n')) }, selection: { anchor: from + insert.length }, annotations: isolateHistory.of('full'), userEvent: 'input.table' })
    this.view?.focus()
  }
  formatMarkdown(kind: MarkdownFormat, origin?: EditorView) {
    this.assertActive()
    if (origin) {
      const slot = [...this.sourcePanes].find(([, pane]) => pane.view === origin)?.[0]
      if (slot === undefined || !this.activateSourcePane(slot)) return false
    }
    if (this.state.readOnly || this.getSnapshot().language !== 'markdown') return false
    const transaction = markdownFormatTransaction(this.state, kind)
    if (!transaction) {
      this.notice = 'Select complete words or prose to apply this Markdown format.'; this.publish(); return true
    }
    this.dispatch(transaction); this.view?.focus(); return true
  }
  writingState(slot = this.activeSourcePane ?? 0) {
    const pane = this.sourcePanes.get(slot), state = pane?.states.get(pane.documentId) ?? this.state
    if (this.getPaneSnapshot(slot).language !== 'markdown') return { style: '', blockDisabled: true, inlineDisabled: true, insertDisabled: true, bold: false, italic: false }
    return { ...markdownWritingState(state), ...markdownFormattingState(state) }
  }
  styleMarkdown(style: WritingStyle) {
    this.assertWritable()
    if (this.getSnapshot().language !== 'markdown') return
    const transaction = markdownWritingTransaction(this.state, style)
    if (transaction) this.dispatch(transaction)
    this.view?.focus()
  }
  insertMarkdownBlock(id: string) {
    this.assertWritable()
    if (this.getSnapshot().language !== 'markdown') return
    const transaction = markdownWritingInsert(this.state, id)
    if (transaction) this.dispatch(transaction)
    this.view?.focus()
  }
  focusSourcePane(slot = this.activeSourcePane ?? 0, expected?: Pick<EditorSnapshot, 'documentId' | 'revision' | 'from' | 'to'>) {
    const pane = this.sourcePanes.get(slot)
    if (!pane?.view || !this.active || this.stopping) return
    if (expected && pane.documentId === expected.documentId && this.buffers.get(expected.documentId)?.revision === expected.revision)
      pane.view.dispatch({ selection: { anchor: expected.from, head: expected.to }, userEvent: 'select' })
    pane.view.focus()
  }
  onMarkdownLink(slot: number, open: (target: MarkdownLinkCapture) => void) {
    this.linkEditors.set(slot, open)
    return () => { if (this.linkEditors.get(slot) === open) this.linkEditors.delete(slot) }
  }
  onMarkdownBlocks(slot: number, actions: Partial<Record<MarkdownBlockAction, (replace: SourceReplacement) => void>>) {
    this.blockActions.set(slot, actions)
    return () => { if (this.blockActions.get(slot) === actions) this.blockActions.delete(slot) }
  }
  onMarkdownWeb(slot: number, open: (target: MarkdownWebCapture) => void) {
    this.webEditors.set(slot, open)
    return () => { if (this.webEditors.get(slot) === open) this.webEditors.delete(slot) }
  }
  /** Copy is an explicit persistence action: a new identity must exist on disk
   * before its link leaves this document. Preferences and history stay intact. */
  async copyMarkdownPassageLink(write: (link: PassageLink) => Promise<void>) {
    this.assertActive()
    const snapshot = this.getSnapshot(), slot = this.activeSourcePane, view = this.view
    if (snapshot.language !== 'markdown' || !snapshot.path) throw new Error('Save this Markdown document before copying a passage link.')
    const plan = markdownPassageLink(this.state, snapshot.path)
    let cursor = this.state.selection
    const capture = (): SourceSelection => ({ instanceId: this.instanceId, documentId: this.documentId, revision: this.revision,
      path: this.getSnapshot().path, from: 0, to: this.state.doc.length, text: this.state.doc.toString() })
    let selection = capture()
    const check = () => {
      this.requireSelection(selection)
      if (this.documentId !== selection.documentId || this.activeSourcePane !== slot || this.view !== view || !this.state.selection.eq(cursor))
        throw new Error('The document changed. Select the text again.')
    }
    check(); await this.prepareSelection(selection); check()
    if (plan.edit) { this.assertWritable(); this.dispatch(plan.edit); selection = capture(); cursor = this.state.selection }
    await this.flushDocument(selection.documentId); check()
    const buffer = this.requireSelection(selection)
    if (buffer.draft.version === null || buffer.draft.base !== fileText(buffer.state)) throw new Error('Save this Markdown document before copying a passage link.')
    await write({ href: plan.href, label: plan.label })
    // Clipboard completion cannot restore focus or notices into another pane.
    try { check(); this.notice = 'Passage link copied.'; this.publish(); this.view?.focus() } catch { /* The copied link retains its captured identity. */ }
  }
  onMarkdownEmbed(slot: number, open: (target: MarkdownEmbedCapture) => void) {
    this.embedEditors.set(slot, open)
    return () => { if (this.embedEditors.get(slot) === open) this.embedEditors.delete(slot) }
  }
  onMarkdownImage(slot: number, open: (target: MarkdownImageCapture) => void) {
    this.imageEditors.set(slot, open)
    return () => { if (this.imageEditors.get(slot) === open) this.imageEditors.delete(slot) }
  }
  captureMarkdownImage(at?: number): MarkdownImageCapture {
    this.assertWritable()
    const snapshot = this.getSnapshot(), text = this.state.doc.toString()
    if (snapshot.busy || snapshot.conflict || snapshot.error || snapshot.language !== 'markdown') throw new Error('The image changed. Close this panel and open it again.')
    return { target: markdownImageTarget(this.state, snapshot.path, at), cursor: this.state.selection, slot: this.activeSourcePane, view: this.view,
      selection: { instanceId: this.instanceId, documentId: this.documentId, revision: this.revision, path: snapshot.path, from: 0, to: text.length, text } }
  }
  requestMarkdownImage(origin?: EditorView, at?: number) {
    if (origin) {
      const slot = [...this.sourcePanes].find(([, pane]) => pane.view === origin)?.[0]
      if (slot === undefined || !this.activateSourcePane(slot)) return false
    }
    const open = this.imageEditors.get(this.activeSourcePane ?? 0)
    if (!open) return false
    try { open(this.captureMarkdownImage(at)) } catch (error) { this.reportLinkError(error) }
    return true
  }
  async applyMarkdownImage(capture: MarkdownImageCapture, value: MarkdownImageValue, file?: File) {
    const check = () => {
      this.assertWritable(); this.requireSelection(capture.selection)
      if (this.documentId !== capture.selection.documentId || this.activeSourcePane !== capture.slot || this.view !== capture.view || !this.state.selection.eq(capture.cursor))
        throw new Error('The image changed. Close this panel and open it again.')
    }
    check(); await this.prepareSelection(capture.selection); check()
    if (file) {
      const replacement = markdownImageAttachment(this.state, capture.target, value)
      this.attachFiles([file], this.getSnapshot(), replacement.replace.to, replacement.replace, replacement.image)
    } else this.dispatch(markdownImageEdit(this.state, capture.target, value))
  }
  captureMarkdownEmbed(at?: number, replace?: SourceReplacement): MarkdownEmbedCapture {
    this.assertWritable()
    const state = this.getSnapshot(), text = this.state.doc.toString()
    if (state.busy || state.conflict || state.error || state.language !== 'markdown') throw new Error('The embedded reference changed. Open it again before applying changes.')
    return { target: markdownEmbedTarget(this.state, at, replace), cursor: this.state.selection, slot: this.activeSourcePane, view: this.view,
      selection: { instanceId: this.instanceId, documentId: this.documentId, revision: this.revision, path: state.path, from: 0, to: text.length, text } }
  }
  requestMarkdownEmbed(origin?: EditorView, at?: number, replace?: SourceReplacement) {
    if (origin) {
      const slot = [...this.sourcePanes].find(([, pane]) => pane.view === origin)?.[0]
      if (slot === undefined || !this.activateSourcePane(slot)) return false
    }
    const open = this.embedEditors.get(this.activeSourcePane ?? 0)
    if (!open) return false
    try { open(this.captureMarkdownEmbed(at, replace)) }
    catch (error) { this.notice = message(error); this.publish() }
    return true
  }
  async applyMarkdownEmbed(capture: MarkdownEmbedCapture, value: MarkdownLinkValue) {
    const check = () => {
      this.assertWritable(); this.requireSelection(capture.selection)
      if (this.documentId !== capture.selection.documentId || this.activeSourcePane !== capture.slot || this.view !== capture.view
        || !this.state.selection.eq(capture.cursor)) throw new Error('The embedded reference changed. Open it again before applying changes.')
    }
    check(); await this.prepareSelection(capture.selection); check()
    const edit = markdownEmbedEdit(this.state, capture.target, value)
    this.dispatch(edit)
    if (edit.selection) this.dispatch({ selection: edit.selection, userEvent: 'select' })
    this.view?.focus()
  }
  captureMarkdownWeb(at?: number, replace?: SourceReplacement): MarkdownWebCapture {
    this.assertWritable()
    const state = this.getSnapshot()
    if (state.busy || state.conflict || state.error || state.language !== 'markdown') throw new Error('The link card changed. Open it again before applying changes.')
    const text = this.state.doc.toString()
    if (replace && (!validSourceReplacement(replace, text.length) || text.slice(replace.from, replace.to) !== replace.text)) throw new Error('The link card changed. Open it again before applying changes.')
    const target: MarkdownWebTarget = replace ? { from: replace.from, to: replace.to, existing: false, details: { href: '', title: '', description: '', siteName: '', display: 'bookmark' } } : markdownWebTarget(text, at ?? state.from, at ?? state.to)
    return { target, cursor: this.state.selection, slot: this.activeSourcePane, view: this.view,
      selection: { instanceId: this.instanceId, documentId: this.documentId, revision: this.revision, path: state.path, from: 0, to: text.length, text } }
  }
  requestMarkdownWeb(origin?: EditorView, at?: number, replace?: SourceReplacement) {
    if (origin) {
      const slot = [...this.sourcePanes].find(([, pane]) => pane.view === origin)?.[0]
      if (slot === undefined || !this.activateSourcePane(slot)) return false
    }
    const open = this.webEditors.get(this.activeSourcePane ?? 0)
    if (!open) return false
    try { open(this.captureMarkdownWeb(at, replace)) }
    catch (error) { this.notice = message(error); this.publish() }
    return true
  }
  async applyMarkdownWeb(capture: MarkdownWebCapture, value: MarkdownWebDetails) {
    const check = () => {
      this.assertWritable(); this.requireSelection(capture.selection)
      if (this.documentId !== capture.selection.documentId || this.activeSourcePane !== capture.slot || this.view !== capture.view)
        throw new Error('The link card changed. Open it again before applying changes.')
    }
    check(); await this.prepareSelection(capture.selection); check()
    const edit = markdownWebEdit(this.state, capture.target, value)
    this.dispatch(edit)
    this.dispatch({ selection: edit.selection, userEvent: 'select' })
    this.view?.focus()
  }
  async searchMarkdownLinks(text: string) {
    this.assertActive()
    return (await this.request<LibraryResult>('library.search', { text: text.trim().slice(0, 1000), match: 'title', limit: 20 })).notes
  }
  async markdownLinkPassages(note: import('../shared/document.js').NoteSummary) {
    this.assertActive()
    const result = await readLinkPassages(note, {
      markdown: path => this.readReferenceFile(path),
      native: id => this.documents ? this.documents.resolveLink(id) : this.request<import('../shared/document.js').NoteRecord>('notes.resolveLink', { id }),
    })
    this.assertActive()
    return result
  }
  captureMarkdownLink(): MarkdownLinkCapture {
    this.assertWritable()
    const state = this.getSnapshot()
    if (state.busy || state.conflict || state.language !== 'markdown') throw new Error('The link target changed. Close this panel and try again.')
    const target = markdownLinkTarget(this.state)
    return { target, state: this.state, slot: this.activeSourcePane, view: this.view,
      selection: { instanceId: this.instanceId, documentId: this.documentId, revision: this.revision, path: state.path,
        from: target.from, to: target.to, text: this.state.doc.sliceString(target.from, target.to) } }
  }
  requestMarkdownLink(origin?: EditorView, blankLabel = false) {
    if (origin) {
      const slot = [...this.sourcePanes].find(([, pane]) => pane.view === origin)?.[0]
      if (slot === undefined || !this.activateSourcePane(slot)) return false
    }
    if (this.state.readOnly || this.getSnapshot().language !== 'markdown') return false
    const open = this.linkEditors.get(this.activeSourcePane ?? 0)
    if (!open) return false
    try { open({ ...this.captureMarkdownLink(), ...(blankLabel ? { initialLabel: '' } : {}) }) }
    catch (error) { this.notice = message(error); this.publish() }
    return true
  }
  async applyMarkdownLink(capture: MarkdownLinkCapture, value: MarkdownLinkValue) {
    const check = () => {
      this.assertWritable(); this.requireSelection(capture.selection)
      if (this.documentId !== capture.selection.documentId || this.activeSourcePane !== capture.slot || this.view !== capture.view
        || !this.state.selection.eq(capture.state.selection) || this.state.doc !== capture.state.doc)
        throw new Error('The link target changed. Close this panel and try again.')
    }
    check()
    await this.prepareSelection(capture.selection)
    check()
    this.dispatch(markdownLinkTransaction(this.state, capture.target, value)); this.view?.focus()
  }
  private createState(draft: Draft) {
    const length = normalizedSource(draft.text).length
    const savedPosition = readingPosition(draft.readingPosition, length)
    return EditorState.create({ doc: Text.of(normalizedSource(draft.text).split('\n')),
      selection: EditorSelection.single(Math.min(draft.anchor, length), Math.min(draft.head, length)),
      extensions: [sourceText(draft.text), sourceLivePeers, sourcePresentation.init(() => ({ markdownMode: draft.markdownMode ?? 'live', reading: draft.reading === true })), sourceViewport.init(() => savedPosition && restoredViewport(savedPosition)), sourceScroll, sourceAttachments.init(() => draft.attachments ?? []), history(), drawSelection(), markdownFormatToolbar((kind, view) => this.formatMarkdown(kind, view), state => markdownLanguage.isActiveAt(state, state.selection.main.head), view => this.requestMarkdownLink(view)), search({ top: true }), highlightSelectionMatches(), highlightSpecialChars({ render: specialCharacter }), rectangularSelection(), crosshairCursor(), indentOnInput(), bracketMatching(), syntaxHighlighting(editorHighlights),
        EditorView.clipboardOutputFilter.of(sourceClipboardText),
        EditorView.domEventHandlers({ focus: (_event, view) => {
          // Read-only content is focusable but not contenteditable. Restore its
          // model selection through CodeMirror before the next copy keystroke;
          // a bare DOM focus leaves the browser selection in the previous menu.
          if (view.state.readOnly) view.focus()
          return false
        }, scroll: (event, view) => {
          const pane = [...this.sourcePanes.values()].find(pane => pane.view === view)
          if (event.target === view.scrollDOM && pane && this.active && !this.stopping) {
            const value = captureSourceViewport(view)
            if (value) pane.pendingViewport = value
            if (!this.viewportTimer) this.viewportTimer = setTimeout(() => this.keepViewport(), 500)
          }
          return false
        }, paste: (event, view) => this.receiveAttachments(event.clipboardData, view, undefined, event), drop: (event, view) => this.receiveAttachments(event.dataTransfer, view, view.posAtCoords({ x: event.clientX, y: event.clientY }) ?? undefined, event), dragover: event => {
          if (this.state.readOnly || this.getSnapshot().language !== 'markdown' || !event.dataTransfer?.types.includes('Files')) return false
          event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; return true
        } }),
        this.language.of(languageSupport(draft.path, this.settings.value.language ?? 'auto')), EditorView.incrementalPhrases.of(true), this.phrases.of(EditorState.phrases.of(this.translations)), this.markdown.of(this.presentation(draft)),
        // Keep logical lines normalized for native input. sourceText owns the
        // file's exact separators, including mixed endings and history restore.
        this.appearance.of(this.options(draft)), this.readMode.of(this.readingOptions(draft)),
        keymap.of([{ key: 'Mod-s', run: () => { void this.save(); return true } }, { key: 'Mod-k', run: view => this.requestMarkdownLink(view) }, { key: 'Mod-b', run: view => this.formatMarkdown('bold', view) }, { key: 'Mod-i', run: view => this.formatMarkdown('italic', view) }, { key: 'Mod-e', run: view => this.formatMarkdown('code', view) }, { key: 'Mod-Shift-x', run: view => this.formatMarkdown('strike', view) }, ...defaultKeymap, ...historyKeymap, ...searchKeymap, ...foldKeymap, indentWithTab]),
        EditorState.transactionFilter.of(transaction => {
          if (transaction.startState.readOnly && !transaction.annotation(retainedWrite)
            && (transaction.docChanged || transaction.effects.some(effect => effect.is(replaceRawSource)))) return []
          if (transaction.docChanged && this.moving && !this.adoptingMove) return []
          if (transaction.docChanged && sourceByteLength(transaction.newDoc) > MAX_BYTES) {
            this.error = 'Editor content is limited to 1 MiB.'; queueMicrotask(() => this.publish()); return []
          }
          return transaction
        }),
      ] })
  }
  private durableDraft() {
    const value = this.draft.getSnapshot()
    try {
      if (this.draftEncoding?.value !== value) this.draftEncoding = { value, json: JSON.stringify(value) }
      // Read storage afresh even when the expected bytes are unchanged. Another
      // window or a denied write must never leave a cached durable claim.
      return localStorage.getItem(this.key) === this.draftEncoding.json
    } catch { return false }
  }
  private describeDocuments(): Pick<EditorSnapshot, 'documents' | 'anyDirty' | 'durable'> {
    const documents = [...this.buffers].map(([id, buffer]) => ({ id, path: buffer.draft.path, dirty: !!buffer.draft.unbased || fileText(buffer.state) !== buffer.draft.base || !!buffer.draft.path && buffer.draft.version === null || buffer.state.field(sourceAttachments).length > 0 }))
    return { documents, anyDirty: documents.some(doc => doc.dirty) || [...this.buffers.values()].some(buffer => Object.keys(buffer.draft.commentDrafts ?? {}).length > 0), durable: this.durableDraft() }
  }
  private describe(documentId = this.documentId, state = this.state, shared = this.describeDocuments()): EditorSnapshot {
    const stored = this.draft.getSnapshot(), buffer = this.buffers.get(documentId)
    const draft = this.paneDraft(documentId === this.documentId ? stored : buffer!.draft, state), selection = state.selection.main
    const status = this.status(documentId)
    const live = this.liveTexts.get(documentId)
    const line = state.doc.lineAt(selection.head)
    return { ...shared, line: line.number, column: selection.head - line.from + 1, lines: state.doc.lines, bytes: fileByteLength(state), eol: draft.eol, language: languageName(draft.path, this.settings.value.language ?? 'auto'), canUndo: undoDepth(state) > 0 || !!this.transferHistory?.available(documentId, false), canRedo: redoDepth(state) > 0 || !!this.transferHistory?.available(documentId, true), id: this.id, instanceId: this.instanceId, documentId, name: this.info.name, workspaceId: this.info.workspaceId, root: this.info.root,
      path: draft.path, ...(draft.previousPath ? { previousPath: draft.previousPath } : {}), revision: documentId === this.documentId ? this.revision : buffer!.revision, text: state.doc.toString(), from: selection.from, to: selection.to,
      dirty: !!draft.unbased || fileText(state) !== draft.base || !!draft.path && draft.version === null, busy: this.busy, saving: !!status.work || !!live?.saving && !!live.client.pending, conflict: status.conflict, external: status.external,
      ...(live ? { liveEditing: { role: live.client.joined.role, pending: live.client.pending, error: live.error, clientID: live.client.joined.clientID, peers: live.error ? [] : live.client.peers } } : {}),
      markdownMode: draft.markdownMode ?? 'live', reading: state.readOnly, autoSave: !!live || this.autoSave(), error: status.error || (documentId === this.documentId ? this.error : ''), notice: documentId === this.documentId ? this.notice : '', historyWarning: status.historyWarning,
      recovery: draft.text !== draft.base, active: this.active, settings: this.settings }
  }
  private publish() {
    const shared = this.describeDocuments()
    for (const [slot, pane] of this.sourcePanes) {
      const state = pane.states.get(pane.documentId)
      if (state && this.buffers.has(pane.documentId)) this.paneSnapshots.set(slot, this.describe(pane.documentId, state, shared))
    }
    this.snapshot.set(this.describe(this.documentId, this.state, shared))
  }
  private persist() {
    const selection = this.state.selection.main
    const { others: _, sourcePanes: _panes, activeSourcePane: _activePane, ...previous } = this.draft.getSnapshot()
    const draft = { ...previous, id: this.documentId, ...this.state.field(sourcePresentation), text: fileText(this.state), anchor: selection.anchor, head: selection.head, readingPosition: this.state.field(sourceViewport)?.saved, attachments: [...this.state.field(sourceAttachments)] }
    this.buffers.set(this.documentId, { draft, state: this.state, revision: this.revision })
    for (const buffer of this.buffers.values()) buffer.draft = { ...buffer.draft, readingPosition: buffer.state.field(sourceViewport)?.saved }
    if (this.preparedAttachments.size) {
      const retained = new Set([...this.buffers.values()].flatMap(buffer => [...buffer.state.field(sourceAttachments), ...Object.values(buffer.draft.commentDrafts ?? {}).flatMap(draft => draft.attachments ?? [])]).map(item => item.id))
      for (const id of this.preparedAttachments.keys()) if (!retained.has(id)) this.preparedAttachments.delete(id)
    }
    const activePane = this.activeSourcePane === undefined ? undefined : this.sourcePanes.get(this.activeSourcePane)
    if (activePane) { activePane.documentId = this.documentId; activePane.states.set(this.documentId, this.state) }
    const sourcePanes: SavedSourcePane[] = []
    for (const [slot, pane] of this.sourcePanes) {
      for (const id of pane.states.keys()) if (!this.buffers.has(id)) pane.states.delete(id)
      if (!this.buffers.has(pane.documentId)) {
        pane.documentId = this.documentId; pane.states.set(this.documentId, this.createState(draft))
        pane.view?.setState(pane.states.get(this.documentId)!)
      }
      const state = pane.states.get(pane.documentId)!
      sourcePanes.push({ slot, documentId: pane.documentId, ...state.field(sourcePresentation), anchor: state.selection.main.anchor, head: state.selection.main.head, readingPosition: state.field(sourceViewport)?.saved })
    }
    const next = { ...draft, others: [...this.buffers].filter(([id]) => id !== this.documentId).map(([id, buffer]) => ({ ...buffer.draft, id })),
      ...(sourcePanes.length ? { sourcePanes, activeSourcePane: this.activeSourcePane } : {}) }
    // Real edits still reach the original Store synchronously. An unchanged
    // transaction retries missing/corrupted/denied storage through that owner.
    if (!sameDraft(this.draft.getSnapshot(), next) || !this.durableDraft()) this.draft.set(next)
    this.publish()
  }
  private assertActive() { if (!this.active || this.stopping) throw new Error('The selected editor is no longer enabled.') }
  private renderLiveTextPresence(id: string) {
    const buffer = this.buffers.get(id), live = this.liveTexts.get(id)
    if (!buffer) return
    const raw = fileText(buffer.state), peers = live && !live.error
      ? mapLivePeers(live.client.peers.filter(peer => peer.clientID !== live.client.joined.clientID), position => sourceViewOffset(raw, position)) : []
    const updates = new Map<EditorState, Transaction>()
    const update = (state: EditorState) => {
      if (sameLivePeers(state.field(sourceLivePeers), peers)) return state
      let transaction = updates.get(state)
      if (!transaction) { transaction = state.update({ effects: changeSourceLivePeers.of(peers), annotations: Transaction.addToHistory.of(false) }); updates.set(state, transaction) }
      return transaction.state
    }
    buffer.state = update(buffer.state)
    if (id === this.documentId) this.state = update(this.state)
    for (const pane of this.sourcePanes.values()) {
      const state = pane.states.get(id)
      if (state) pane.states.set(id, update(state))
      if (pane.documentId === id && pane.view) { update(pane.view.state); const transaction = updates.get(pane.view.state); if (transaction) pane.view.update([transaction]) }
    }
    if (id === this.documentId && this.view) { update(this.view.state); const transaction = updates.get(this.view.state); if (transaction) this.view.update([transaction]) }
  }
  private syncSourcePanes(id: string, transactions: readonly Transaction[], originSlot?: number) {
    for (const [slot, pane] of this.sourcePanes) {
      const state = pane.states.get(id)
      if (!state) continue
      const updates = slot === originSlot ? transactions : sourcePeerTransactions(state, transactions)
      if (!updates.length) continue
      const next = updates.at(-1)!.state
      pane.states.set(id, next)
      for (const transaction of updates) if (pane.documentId === id && transaction.docChanged && pane.pendingViewport) pane.pendingViewport = mapSourceViewport(pane.pendingViewport, transaction.changes)
      if (pane.documentId !== id || slot === originSlot) continue
      pane.view?.update(updates)
      if (slot === this.activeSourcePane) this.state = next
    }
  }
  private acceptPane(slot: number, transactions: readonly Transaction[], view: EditorView) {
    const pane = this.sourcePanes.get(slot)
    if (!pane || pane.view !== view || !this.active || this.stopping) return
    if (slot === this.activeSourcePane) { this.accept(transactions); return }
    const id = pane.documentId, buffer = this.buffers.get(id)
    if (!buffer) return
    const changed = transactions.some(transaction => transaction.docChanged || fileText(transaction.startState) !== fileText(transaction.state))
    if (changed && this.holdingAttachments) return
    if (changed) this.liveTexts.get(id)?.local(transactions)
    const next = transactions.at(-1)?.state ?? view.state
    if (changed || transactions.some(transaction => transaction.effects.some(effect => effect.is(changeSourceAttachment)))) {
      buffer.state = next; if (changed) buffer.revision++
      buffer.draft = { ...buffer.draft, text: fileText(next), attachments: [...next.field(sourceAttachments)] }
      if (id === this.documentId) this.revision = buffer.revision
    }
    this.syncSourcePanes(id, transactions, slot); view.update(transactions); this.persist()
    if (changed) this.schedule(id)
  }
  private configureSourcePanes() {
    if (!this.active || this.stopping) return
    for (const pane of this.sourcePanes.values()) for (const [id, state] of pane.states) {
      if (state === this.state) continue
      const buffer = this.buffers.get(id)
      if (!buffer) continue
      const draft = this.paneDraft(buffer.draft, state), target = state.field(sourceViewport)?.effect
      const transaction = state.update({ effects: [this.appearance.reconfigure(this.options(draft)), this.phrases.reconfigure(EditorState.phrases.of(this.translations)),
        this.language.reconfigure(languageSupport(draft.path, this.settings.value.language ?? 'auto')), this.markdown.reconfigure(this.presentation(draft)),
        this.readMode.reconfigure(this.readingOptions(draft)), ...(target ? [target] : [])], annotations: Transaction.addToHistory.of(false) })
      pane.states.set(id, transaction.state)
      if (pane.documentId === id && pane.view) {
        pane.view.update([transaction])
        if (target) { retainSourceScroll(pane.view, target); pane.view.dispatch({ effects: target, annotations: Transaction.addToHistory.of(false) }) }
      }
    }
    this.publish()
  }
  private accept(transactions: readonly Transaction[], internal = false) {
    if (!internal) this.assertActive()
    else if (!this.active) throw new Error('The editor has stopped.')
    // Restoring a version can change only raw line endings. That still changes
    // the file, its revision, recovery state and automatic save responsibility.
    const changed = transactions.some(transaction => transaction.docChanged || transaction.effects.length > 0 && fileText(transaction.startState) !== fileText(transaction.state))
    if (changed && this.holdingAttachments) return
    if (changed) this.liveTexts.get(this.documentId)?.local(transactions)
    if (changed) { this.revision++; this.notice = '' }
    this.state = transactions.at(-1)?.state ?? this.state
    this.syncSourcePanes(this.documentId, transactions, this.activeSourcePane)
    this.view?.update(transactions)
    this.persist()
    if (changed) this.schedule(this.documentId)
  }
  private dispatch = (spec: TransactionSpec) => this.accept([this.state.update(spec)])
  private keepViewport() {
    clearTimeout(this.viewportTimer); this.viewportTimer = undefined
    if (this.stopping || !this.active) return
    let changed = false
    for (const [slot, pane] of this.sourcePanes) {
      const view = pane.view
      if (!view) continue
      const viewport = captureSourceViewport(view) ?? pane.pendingViewport
      pane.pendingViewport = undefined
      if (!viewport) continue
      const before = view.state, transaction = before.update({ effects: keepSourceViewport.of(viewport), annotations: Transaction.addToHistory.of(false) })
      pane.states.set(pane.documentId, transaction.state); view.update([transaction]); retainSourceScroll(view, viewport.effect)
      if (slot === this.activeSourcePane) this.state = transaction.state
      const buffer = this.buffers.get(pane.documentId)
      if (buffer?.state === before) buffer.state = transaction.state
      changed = true
    }
    if (changed) this.persist()
  }
  private showState() {
    const pane = this.activeSourcePane === undefined ? undefined : this.sourcePanes.get(this.activeSourcePane)
    if (pane) { pane.documentId = this.documentId; pane.states.set(this.documentId, this.state); pane.pendingViewport = undefined }
    if (!this.view) return
    this.view.setState(this.state)
    if (!this.stopping) {
      const target = this.state.field(sourceViewport)?.effect ?? EditorView.scrollIntoView(this.state.selection.main)
      retainSourceScroll(this.view, target)
      this.dispatch({ effects: target, annotations: Transaction.addToHistory.of(false) })
    }
  }
  attach(parent: HTMLElement, label: string, slot = this.activeSourcePane ?? 0, onProperties?: () => void, onComments?: () => void) {
    this.assertActive(); this.keepViewport()
    if (!this.sourcePanes.has(slot)) this.prepareSourcePane(slot)
    const pane = this.sourcePanes.get(slot)!
    const previous = pane.view; pane.view = undefined; previous?.destroy()
    if (this.view === previous) this.view = undefined
    const state = pane.states.get(pane.documentId)!
    const view = new EditorView({ state, parent, scrollTo: state.field(sourceViewport)?.effect ?? EditorView.scrollIntoView(state.selection.main),
      dispatchTransactions: (transactions, origin) => this.acceptPane(slot, transactions, origin) })
    pane.view = view
    if (slot === this.activeSourcePane) this.view = view
    const activate = () => { this.activateSourcePane(slot) }
    const properties = () => { if (!view.state.readOnly && this.activateSourcePane(slot)) onProperties?.() }
    view.dom.addEventListener(openMarkdownPropertiesEvent, properties)
    view.dom.addEventListener(openMarkdownCommentsEvent, () => { if (this.activateSourcePane(slot)) onComments?.() })
    view.dom.addEventListener('pointerdown', activate, true); view.dom.addEventListener('focus', activate, true)
    retainSourceScroll(view, state.field(sourceViewport)?.effect ?? EditorView.scrollIntoView(state.selection.main))
    view.contentDOM.setAttribute('aria-label', label)
    this.publish()
    return () => {
      if (pane.view === view) { this.keepViewport(); pane.view = undefined; pane.pendingViewport = undefined }
      if (this.view === view) this.view = undefined
      view.dom.removeEventListener('pointerdown', activate, true); view.dom.removeEventListener('focus', activate, true); view.destroy()
      view.dom.removeEventListener(openMarkdownPropertiesEvent, properties)
    }
  }
  localize(phrases: Record<string, string>) {
    // Pane remounts supply a new dictionary object with the same translations.
    // Avoid resetting the still-mounted previous canvas before attach captures it.
    if (Object.keys(phrases).length === Object.keys(this.translations).length && Object.keys(phrases).every(key => phrases[key] === this.translations[key])) return
    this.keepViewport()
    const target = this.state.field(sourceViewport)?.effect
    this.translations = phrases
    this.dispatch({ effects: [this.phrases.reconfigure(EditorState.phrases.of(phrases)), this.markdown.reconfigure(this.presentation()), ...(target ? [target] : [])] })
    this.configureSourcePanes()
    if (this.view && target) retainSourceScroll(this.view, target)
  }
  presentationTheme(theme: 'dark' | 'light') {
    if (this.colorScheme === theme) return
    this.colorScheme = theme
    this.dispatch({ effects: this.markdown.reconfigure(this.presentation()) }); this.configureSourcePanes()
  }
  find = () => { if (this.view) openSearchPanel(this.view) }
  goToLine = () => { if (this.view) gotoLine(this.view) }
  command(name: 'indent' | 'outdent' | 'comment') {
    if (this.state.readOnly) return
    const commands = { indent: indentMore, outdent: indentLess, comment: toggleComment }
    commands[name]({ state: this.state, dispatch: this.dispatch }); this.view?.focus()
  }
  async browse(path = '.') { return this.request<{ entries: { name: string; type: string }[]; truncated: boolean }>('browse', { path }) }
  coordinateFileMoves(coordinator: NonNullable<EditorController['moveCoordinator']>) { this.moveCoordinator = coordinator }
  async prepareFileRemoval(paths: string[]) {
    this.assertActive()
    this.requireLocalFiles(paths)
    if (this.busy || this.fileEditWork || this.moveWork) throw new Error('Wait for the current document operation.')
    const affected = [...this.buffers].filter(([, buffer]) => paths.includes(buffer.draft.path))
    for (const [id] of affected) if (this.autoSave()) await this.flushDocument(id)
    this.assertActive()
    if (this.busy || this.fileEditWork || this.moveWork) throw new Error('Wait for the current document operation.')
    for (const [id, buffer] of affected) if (buffer.state.field(sourceAttachments).length || fileText(buffer.state) !== buffer.draft.base || this.status(id).work || this.status(id).conflict || this.status(id).error)
      throw new Error('Save or resolve the selected documents before moving them to Trash.')
  }
  async guardFileRemoval(paths: string[], operation: () => Promise<TrashSelectionResult>): Promise<TrashSelectionResult> {
    await this.prepareFileRemoval(paths)
    this.busy = this.moving = true; this.publish()
    const work = Promise.resolve().then(operation).then(result => {
      const removed = new Set(result.removed.map(file => file.path))
      const activeRemoved = removed.has(this.draft.getSnapshot().path)
      for (const [id, buffer] of this.buffers) if (removed.has(buffer.draft.path)) { this.cancelSave(id); this.files.delete(id); this.buffers.delete(id) }
      if (activeRemoved) {
        const next = this.buffers.entries().next().value
        if (next) { this.documentId = next[0]; this.state = next[1].state; this.revision = next[1].revision; this.draft.set(next[1].draft) }
        else { const draft: Draft = { path: '', text: '', base: '', version: null, anchor: 0, head: 0, eol: '\n' }; this.documentId = crypto.randomUUID(); this.draft.set(draft); this.state = this.createState(draft); this.revision = 0 }
        this.error = ''; this.notice = ''; this.showState()
      }
      this.persist(); return result
    }).finally(() => { this.fileEditWork = undefined; this.busy = this.moving = false; if (this.active) this.persist() })
    this.fileEditWork = work
    return work
  }
  /** Native block moves can rewrite Markdown backlinks. Retain the original
   * source buffers, saving preference, input lock and exact-byte adoption. */
  async guardFileEdits<T>(paths: string[], operation: () => Promise<T>): Promise<T> {
    this.assertActive()
    this.requireLocalFiles(paths)
    if (this.busy || this.fileEditWork || this.moveWork) throw new Error('Wait for the current document operation.')
    // An untitled buffer is not an on-disk file. Preview retries must not try
    // to reload it as an empty path and leave a false external-write conflict.
    const affected = [...this.buffers].filter(([, buffer]) => !!buffer.draft.path && paths.includes(buffer.draft.path))
    for (const [id] of affected) if (this.autoSave()) await this.flushDocument(id)
    this.assertActive()
    if (this.busy || this.fileEditWork || this.moveWork) throw new Error('Wait for the current document operation.')
    for (const [id, buffer] of affected) if (buffer.state.field(sourceAttachments).length || fileText(buffer.state) !== buffer.draft.base || this.status(id).work || this.status(id).conflict || this.status(id).error)
      throw new Error('Save or resolve the affected documents before moving this file.')
    this.busy = this.moving = true; this.publish()
    for (const [id] of affected) this.cancelSave(id)
    const work = Promise.resolve().then(operation).finally(async () => {
      for (const [id, buffer] of affected) {
        try {
          const file = await this.request<{ text: string; version: string }>('open', { path: buffer.draft.path })
          if (!this.active) continue
          if (typeof file.text !== 'string' || bytes(file.text) > MAX_BYTES || !file.version) throw new Error('The file could not be opened. Your current document is retained.')
          this.adoptingMove = true
          try { this.adoptFile(id, file, false) } finally { this.adoptingMove = false }
        } catch (error) { this.status(id).error = message(error); this.status(id).conflict = true }
      }
      this.fileEditWork = undefined; this.busy = this.moving = false
      if (this.active) { this.persist(); for (const [id] of affected) this.schedule(id) }
    })
    this.fileEditWork = work
    return work
  }
  async previewExternalLinks(from: string, rebase: boolean) {
    this.assertWritable()
    const state = this.getSnapshot(), draft = this.draft.getSnapshot()
    if (!this.documents || this.busy || state.dirty || state.conflict || state.error || this.hasAttachmentImports() || !draft.version)
      throw new Error('Save or resolve the affected documents before moving this file.')
    const plan = await this.documents.previewExternalMove(from, draft.path, draft.version, rebase)
    if (this.documentId !== state.documentId || this.revision !== state.revision || this.draft.getSnapshot().path !== draft.path) throw new Error('The file changed. Refresh the move preview.')
    return plan
  }
  async previewMove(destination: string) {
    this.assertActive()
    if (this.busy) throw new Error('Wait for the current document operation.')
    const id = this.documentId, revision = this.revision, path = this.draft.getSnapshot().path
    if (!markdownFile(path)) throw new Error('Choose a Markdown file location in the document library.')
    if (this.state.field(sourceAttachments).length) throw new Error('Finish or cancel attachment imports before moving this file.')
    if (this.autoSave()) await this.flushDocument(id)
    this.assertActive()
    if (this.documentId !== id || this.revision !== revision || this.busy) throw new Error('The file changed. Refresh the move preview.')
    const draft = this.draft.getSnapshot()
    if (fileText(this.state) !== draft.base || !draft.version || this.status(id).conflict || this.status(id).error) throw new Error('Save or resolve the affected documents before moving this file.')
    const plan = await this.request<MarkdownMovePreview>('files.previewMove', { path, version: draft.version, destination })
    this.assertActive()
    if (this.documentId !== id || this.revision !== revision || this.draft.getSnapshot().version !== draft.version) throw new Error('The file changed. Refresh the move preview.')
    this.movePreview = { plan, id, revision, version: draft.version }
    return plan
  }
  async guardLibraryMove(plan: LibraryMovePreview, operation: () => Promise<LibraryMoveResult>, resume = false): Promise<LibraryMoveResult> {
    this.assertActive()
    if (this.busy || this.fileEditWork || this.moveWork) throw new Error('Wait for the current document operation.')
    const paths = new Set([...plan.files.map(row => row.path), ...plan.locations.map(row => row.to), ...plan.folder?.entries.flatMap(row => [row.path, row.destination]) ?? [], ...plan.attachment ? [plan.attachment.from, plan.attachment.to] : []])
    const affected = [...this.buffers].filter(([, buffer]) => paths.has(buffer.draft.path))
    this.requireLocalFiles(paths)
    for (const move of plan.locations) if (affected.some(([, buffer]) => buffer.draft.path === move.from) && affected.some(([, buffer]) => buffer.draft.path === move.to)) throw new Error('Close the destination file before continuing this move.')
    for (const [id, buffer] of affected) {
      if (buffer.state.field(sourceAttachments).length) throw new Error('Finish or cancel attachment imports before moving this file.')
      if (plan.external && Object.keys(buffer.draft.commentDrafts ?? {}).length) throw new Error('Finish or discard the current comment first.')
      if (fileText(buffer.state) !== buffer.draft.base || this.status(id).work || !resume && (this.status(id).conflict || this.status(id).error)) throw new Error('Save or resolve the affected documents before moving this file.')
    }
    const rewrites = new Map(affected.map(([id, buffer]) => [id, plan.files.find(row => row.path === buffer.draft.path)?.edits]))
    this.busy = this.moving = true; this.publish()
    for (const [id] of affected) this.cancelSave(id)
    const work = Promise.resolve().then(operation).then(async result => {
      for (const [id] of affected) {
        const buffer = this.buffers.get(id)!
        const move = [...result.moved, ...result.relocatedFiles ?? []].find(row => row.from === buffer.draft.path)
        if (move) this.relocateBuffer(id, move.to)
        try {
          const file = await this.request<{ text: string; version: string }>('open', { path: this.buffers.get(id)!.draft.path })
          if (typeof file.text !== 'string' || bytes(file.text) > MAX_BYTES || !file.version) throw new Error('The file could not be opened. Your current document is retained.')
          this.adoptingMove = true
          try { this.adoptFile(id, file, false, file.text, rewrites.get(id)) } finally { this.adoptingMove = false }
          const current = this.buffers.get(id)!, transaction = current.state.update({ effects: [this.language.reconfigure(languageSupport(current.draft.path, this.settings.value.language ?? 'auto')), this.appearance.reconfigure(this.options(current.draft)), this.markdown.reconfigure(this.presentation(current.draft)), this.readMode.reconfigure(this.readingOptions(current.draft))] })
          current.state = transaction.state
          if (id === this.documentId) { this.state = current.state; this.view?.update([transaction]) }
          this.syncSourcePanes(id, [transaction], id === this.documentId ? this.activeSourcePane : undefined)
        } catch (error) { this.status(id).error = message(error); this.status(id).conflict = true }
      }
      if (plan.external && result.complete) for (const [id] of affected) {
        const buffer = this.buffers.get(id)!
        if ((plan.external.folder ? !buffer.draft.path.startsWith(plan.external.to + '/') : buffer.draft.path !== plan.external.to) || this.status(id).conflict) continue
        buffer.draft = { ...buffer.draft }; delete buffer.draft.previousPath
        if (id === this.documentId) this.draft.set(buffer.draft)
      }
      if (plan.folder && this.active && !this.stopping) await this.reloadSettings()
      this.persist(); return result
    }).finally(() => {
      this.fileEditWork = undefined; this.busy = this.moving = false
      if (this.active) { this.persist(); for (const [id] of affected) this.schedule(id) }
    })
    this.fileEditWork = work
    return work
  }
  private relocateBuffer(id: string, path: string) {
    const buffer = this.buffers.get(id)!, draft = { ...buffer.draft, path }
    // Refreshing a sibling calls persist(), which replaces the active map entry.
    // Update the current owner, not an earlier captured buffer object.
    this.buffers.set(id, { ...buffer, draft })
    this.status(id).conflict = true
    this.status(id).error = 'The moved file could not be refreshed. Reload it or open file move recovery.'
    if (id === this.documentId) this.draft.set(draft)
  }
  moveRecoveries() { return this.request<{ entries: MarkdownMoveRecovery[]; errors: string[] }>('files.moveRecoveries') }
  moveOriginal(key: string, index: number) { return this.request<{ path: string; text: string; captured: boolean }>('files.moveOriginal', { key, index }) }
  async capturedMoveFile(key: string) {
    const chunks: Uint8Array<ArrayBuffer>[] = []; let offset = 0, version: string | undefined
    do {
      const result = await this.request<{ data: string; bytes: number; version: string }>('files.moveCaptured', { key, offset, length: 512 * 1024 })
      if (version && result.version !== version) throw new Error('The captured original changed while reading. Try again.')
      version = result.version
      const data = Uint8Array.from(atob(result.data), char => char.charCodeAt(0)); chunks.push(data); offset += data.length
      if (offset >= result.bytes) return new Blob(chunks, { type: 'application/octet-stream' })
      if (!data.length) throw new Error('The captured original changed while reading. Try again.')
    } while (true)
  }
  applyMove(plan: MarkdownMovePreview, resume = false): Promise<MarkdownMoveResult> {
    this.assertActive()
    if (this.busy || this.moveWork) throw new Error('Wait for the current document operation.')
    if (!resume) {
      const preview = this.movePreview
      if (preview?.plan.key !== plan.key || preview.id !== this.documentId || preview.revision !== this.revision || preview.version !== this.draft.getSnapshot().version) throw new Error('The file changed. Refresh the move preview.')
      plan = preview.plan
    }
    const paths = [...plan.files.map(row => row.path), plan.to], affected = [...this.buffers].filter(([, buffer]) => paths.includes(buffer.draft.path))
    this.requireLocalFiles(paths)
    const rewrites = new Map(affected.map(([id, buffer]) => [id, plan.files.find(row => row.path === buffer.draft.path)?.edits]))
    if (affected.some(([, buffer]) => buffer.draft.path === plan.from) && affected.some(([, buffer]) => buffer.draft.path === plan.to)) throw new Error('Close the destination file before continuing this move.')
    for (const [id, buffer] of affected) {
      if (buffer.state.field(sourceAttachments).length) throw new Error('Finish or cancel attachment imports before moving this file.')
      if (fileText(buffer.state) !== buffer.draft.base || this.status(id).work || !resume && (this.status(id).conflict || this.status(id).error)) throw new Error('Save or resolve the affected documents before moving this file.')
    }
    this.busy = this.moving = true; this.publish()
    for (const [id] of affected) this.cancelSave(id)
    const operation = async () => {
      const result = await this.request<MarkdownMoveResult>(resume ? 'files.resumeMove' : 'files.applyMove', { key: plan.key })
      if (!this.active) return result
      if (result.complete) {
        for (const [id] of affected) if (this.buffers.get(id)?.draft.path === result.from) this.relocateBuffer(id, result.to)
        this.moveCoordinator?.moved(result.from, result.to)
      }
      for (const [id] of affected) {
        try {
          const file = await this.request<{ text: string; version: string }>('open', { path: this.buffers.get(id)!.draft.path })
          if (!this.active) return result
          if (typeof file.text !== 'string' || bytes(file.text) > MAX_BYTES || !file.version) throw new Error('The file could not be opened. Your current document is retained.')
          this.adoptingMove = true
          try { this.adoptFile(id, file, false, file.text, rewrites.get(id)) } finally { this.adoptingMove = false }
          const current = this.buffers.get(id)!
          const transaction = current.state.update({ effects: [this.language.reconfigure(languageSupport(current.draft.path, this.settings.value.language ?? 'auto')), this.appearance.reconfigure(this.options(current.draft)), this.markdown.reconfigure(this.presentation(current.draft)), this.readMode.reconfigure(this.readingOptions(current.draft))] })
          current.state = transaction.state
          if (id === this.documentId) { this.state = current.state; this.view?.update([transaction]) }
          this.syncSourcePanes(id, [transaction], id === this.documentId ? this.activeSourcePane : undefined)
        } catch (error) { this.status(id).error = message(error); this.status(id).conflict = true }
      }
      this.persist()
      return result
    }
    const work = Promise.resolve().then(() => this.moveCoordinator ? this.moveCoordinator.guard(paths, operation) : operation()).finally(() => {
      this.moveWork = undefined; this.busy = this.moving = false
      if (this.active) { this.persist(); for (const [id] of affected) this.schedule(id) }
    })
    this.moveWork = work
    return work
  }
  switchDocument(id: string) {
    this.assertActive(); if (this.busy || id === this.documentId) return
    this.keepViewport()
    this.persist()
    const buffer = this.buffers.get(id); if (!buffer) return
    const pane = this.activeSourcePane === undefined ? undefined : this.sourcePanes.get(this.activeSourcePane)
    const duplicate = [...this.sourcePanes.values()].some(other => other !== pane && other.documentId === id)
    this.documentId = id; this.state = pane?.states.get(id) ?? (duplicate ? this.createState(this.paneDraft(buffer.draft, buffer.state)) : buffer.state)
    const draft = this.paneDraft(buffer.draft, this.state)
    this.revision = buffer.revision; this.draft.set(draft)
    this.state = this.state.update({ effects: [this.appearance.reconfigure(this.options(draft)), this.phrases.reconfigure(EditorState.phrases.of(this.translations)), this.language.reconfigure(languageSupport(draft.path, this.settings.value.language ?? 'auto')), this.markdown.reconfigure(this.presentation(draft)), this.readMode.reconfigure(this.readingOptions(draft))] }).state
    this.error = ''; this.notice = ''; this.showState(); this.persist()
    void this.resumeShared()
  }
  newDocument() {
    this.assertActive(); if (this.busy) return
    if (this.buffers.size >= 12) throw new Error('Close a document before opening another. Up to 12 documents can be open.')
    this.keepViewport(); this.persist(); this.documentId = crypto.randomUUID()
    const draft: Draft = { path: '', text: '', base: '', version: null, anchor: 0, head: 0, eol: '\n' }
    this.draft.set(draft); this.state = this.createState(draft); this.revision = 0; this.error = ''; this.notice = ''
    this.showState(); this.persist()
  }
  async newMarkdown(title: string, folder = libraryFolders(this.settings.value.libraryFolders)[0]!) {
    this.assertActive()
    if (this.busy || this.fileEditWork) throw new Error('Wait for the editor file operation to finish.')
    const work = this.loadFile(() => this.request<MarkdownFileRecord>('files.createMarkdown', { title, folder }), false, true)
    this.fileEditWork = work
    try { await work } finally { if (this.fileEditWork === work) this.fileEditWork = undefined }
  }
  closeDocument(id: string, discard = false) {
    this.assertActive(); if (this.busy) return false
    this.requireLocalFiles([this.buffers.get(id)?.draft.path ?? ''])
    this.persist()
    const buffer = this.buffers.get(id); if (!buffer) return true
    if (buffer.state.field(sourceAttachments).length) throw new Error('Finish or cancel attachment imports before closing this file.')
    if (this.status(id).work || !discard && (Object.keys(buffer.draft.commentDrafts ?? {}).length > 0 || this.status(id).conflict || fileText(buffer.state) !== buffer.draft.base || !!buffer.draft.path && buffer.draft.version === null)) return false
    if (id === this.documentId) {
      const next = [...this.buffers.keys()].find(key => key !== id)
      if (next) this.switchDocument(next)
      else { this.discardDraft(); return true }
    }
    this.cancelSave(id); this.files.delete(id); this.buffers.delete(id)
    for (const pane of this.sourcePanes.values()) pane.states.delete(id)
    this.persist(); return true
  }
  label(value: string) { for (const pane of this.sourcePanes.values()) pane.view?.contentDOM.setAttribute('aria-label', value) }
  attachmentPrepared(id: string) { return this.preparedAttachments.has(id) }
  attachmentImports(id = this.documentId) { return (this.buffers.get(id)?.state ?? this.state).field(sourceAttachments).map(item => ({ ...item, busy: this.attachmentWork.has(item.id), prepared: this.preparedAttachments.has(item.id) })) }
  hasAttachmentImports() { return [...this.buffers.values()].some(buffer => buffer.state.field(sourceAttachments).length > 0 || Object.values(buffer.draft.commentDrafts ?? {}).some(draft => draft.attachments?.length)) }
  sourceDrafts() { return [...this.buffers.values()].filter(buffer => fileText(buffer.state) !== buffer.draft.base || buffer.state.field(sourceAttachments).length).map(buffer => ({ path: buffer.draft.path, text: fileText(buffer.state) })) }
  editingAttachments(checkpoints?: SourceTransferCheckpoint[]) {
    const result = emptyAttachmentReferences()
    let inspected = 0, steps = 0
    const buffers = checkpoints ? checkpoints.map(checkpoint => [checkpoint.id, { state: checkpoint.state, draft: { path: checkpoint.path, base: checkpoint.text },
      retained: [checkpoint.state, ...checkpoint.panes.map(pane => pane.state)] }] as const)
      : [...this.buffers].map(([id, buffer]) => [id, { ...buffer, retained: [buffer.state, ...[...this.sourcePanes.values()].flatMap(pane => pane.states.has(id) ? [pane.states.get(id)!] : [])] }] as const)
    for (const [id, buffer] of buffers) {
      const { path, base } = buffer.draft
      if (!markdownFile(path)) continue
      const add = (text: string, source: 'session' | 'draft') => {
        inspected += text.length
        if (inspected > 16 * 1024 * 1024 || steps > 2000) throw new Error('Editing-session attachment discovery reached its limit.')
        collectSourceAttachments(result, path, text, source)
      }
      try {
        const text = fileText(buffer.state)
        const retained = new Set(buffer.retained)
        add(text, text !== base ? 'draft' : 'session'); add(base, 'session')
        const external = checkpoints ? undefined : this.files.get(id)?.external
        if (external) add(external.text, 'session')
        if (!checkpoints) for (const draft of Object.values(this.buffers.get(id)?.draft.commentDrafts ?? {})) {
          if (draft.replacement !== undefined) add(draft.replacement, 'draft')
          if (draft.passage) add(draft.passage.text, 'draft')
          if (draft.attachments?.length) result.errors.push({ path, message: 'Attachment imports are still pending. Finish or cancel them before reviewing storage again.' })
          const suggestion = this.suggestionStates.get(draft)
          if (suggestion) { add(fileText(suggestion), 'session'); retained.add(suggestion) }
        }
        // Preserve original immutable history while dropping view extensions and live filters.
        for (const original of retained) {
          const detached = original.update({ filter: false, effects: StateEffect.reconfigure.of([history(), sourceText(fileText(original))]) }).state
          for (const command of [undo, redo]) {
            let state = detached
            for (;;) {
              let next = state
              if (!command({ state, dispatch: transaction => { next = transaction.state } })) break
              if (next === state) throw new Error('Undo history did not advance.')
              steps++; state = next; add(fileText(state), 'session')
            }
          }
        }
      } catch { result.errors.push({ path, message: 'Some editing-session attachments could not be inspected.' }) }
      if (buffer.state.field(sourceAttachments).length) result.errors.push({ path, message: 'Attachment imports are still pending. Finish or cancel them before reviewing storage again.' })
    }
    return result
  }
  acquireResource(path: string, refresh = false) {
    const url = 'rove-file:' + encodeURIComponent(path)
    return { ...this.resources.acquire(url, refresh), subscribe: (listener: () => void) => this.resources.subscribe(url, listener) }
  }
  invalidateResource(path: string) { this.resources.invalidate(path); this.dispatch({ effects: this.markdown.reconfigure(this.presentation()) }); this.configureSourcePanes() }
  navigateResources(preview: (path: string) => void) { this.resourcePreview = preview; return () => { if (this.resourcePreview === preview) this.resourcePreview = undefined } }
  private attachmentTransaction(id: string, spec: TransactionSpec) {
    const buffer = this.buffers.get(id)
    if (!buffer || !this.active) throw new Error('The attachment document is no longer open.')
    // A move refuses pending imports in affected files. Background imports in
    // other buffers still own their completion and must pass the input lock.
    const previous = this.adoptingMove
    let transaction: Transaction
    this.adoptingMove = true
    try { transaction = buffer.state.update({ ...spec, annotations: [retainedWrite.of(true), ...(Array.isArray(spec.annotations) ? spec.annotations : spec.annotations ? [spec.annotations] : [])] }) } finally { this.adoptingMove = previous }
    if (id === this.documentId) this.accept([transaction], true)
    else {
      buffer.state = transaction.state; if (transaction.docChanged) buffer.revision++
      buffer.draft = { ...buffer.draft, text: fileText(buffer.state), attachments: [...buffer.state.field(sourceAttachments)], anchor: buffer.state.selection.main.anchor, head: buffer.state.selection.main.head }
      this.syncSourcePanes(id, [transaction]); this.persist(); if (transaction.docChanged) this.schedule(id)
    }
  }
  private receiveAttachments(data: DataTransfer | null, view: EditorView, at: number | undefined, event: Event) {
    const slot = [...this.sourcePanes].find(([, pane]) => pane.view === view)?.[0]
    if (slot !== undefined && !this.activateSourcePane(slot)) return false
    if (!data || this.getSnapshot().language !== 'markdown') return false
    const files = [...data.files]
    if (!files.length) return false
    event.preventDefault()
    try { this.attachFiles(files, this.getSnapshot(), at ?? view.state.selection.main.head) }
    catch (error) { this.reportLinkError(error) }
    return true
  }
  attachFiles(files: readonly File[], expected = this.getSnapshot(), at = expected.to, replace?: SourceReplacement, image?: SourceAttachment['image']) {
    this.assertWritable()
    if (this.busy) throw new Error('Wait for the editor file operation to finish.')
    if (expected.instanceId !== this.instanceId || expected.documentId !== this.documentId || expected.revision !== this.revision) throw new Error('The document changed. Preview the edit again.')
    if (!this.draft.getSnapshot().path || this.getSnapshot().language !== 'markdown') throw new Error('Save this Markdown file before adding attachments.')
    if (!this.upload) throw new Error('The original file upload service is unavailable.')
    if (!Number.isSafeInteger(at) || at < 0 || at > this.state.doc.length) throw new Error('Invalid editor change.')
    if (replace && (!validSourceReplacement(replace, this.state.doc.length) || at !== replace.to || this.state.doc.sliceString(replace.from, replace.to) !== replace.text)) throw new Error('The document changed. Preview the edit again.')
    // A BOM is a file signature, not a position before which attachments belong.
    if (at === 0 && this.state.doc.sliceString(0, 1) === '\ufeff') at = 1
    if (!files.length || files.length + this.state.field(sourceAttachments).length > 32) throw new Error('Import up to 32 attachments at a time.')
    if (files.some(file => file.size > 256 * 1024 * 1024)) throw new Error('Choose an attachment up to 256 MiB.')
    if (image) { if (files.length !== 1) throw new Error('Choose an image file.'); validateImageFile(files[0]!) }
    const id = this.documentId, folder = libraryFolders(this.settings.value.libraryFolders)[0]!
    const batch = files.length > 1 ? crypto.randomUUID() : undefined
    const items: SourceAttachment[] = files.map(file => ({ id: crypto.randomUUID(), name: file.name.slice(0, 512), mediaType: attachmentMediaType(file.name, file.type), at, folder, ...(batch ? { batch } : {}), ...(replace ? { replace } : {}), ...(image ? { image } : {}) }))
    if (!validateSourceAttachments(items, this.state.doc.length)) throw new Error('The document changed. Preview the edit again.')
    this.attachmentTransaction(id, { effects: items.map(item => changeSourceAttachment.of({ id: item.id, value: item })) })
    items.forEach((item, index) => { void this.runAttachment(id, item.id, files[index]) })
  }
  retryAttachment(id: string, file?: File, atCaret = false) {
    this.assertWritable()
    if (this.busy) throw new Error('Wait for the editor file operation to finish.')
    const item = this.state.field(sourceAttachments).find(item => item.id === id)
    if (!item || this.attachmentWork.has(id)) return
    const value = { ...item, ...(atCaret ? { at: this.state.selection.main.head, replace: undefined, batch: undefined } : {}), error: undefined }
    if (value.at === 0 && this.state.doc.sliceString(0, 1) === '\ufeff') value.at = 1
    if (file) { if (item.image) validateImageFile(file); if (file.size > 256 * 1024 * 1024) throw new Error('Choose an attachment up to 256 MiB.'); value.name = file.name.slice(0, 512); value.mediaType = attachmentMediaType(file.name, file.type); value.ref = undefined; this.preparedAttachments.delete(id) }
    this.attachmentTransaction(this.documentId, { effects: changeSourceAttachment.of({ id, value }) })
    if (atCaret) this.finishAttachmentPeers(this.documentId, item, false)
    return this.runAttachment(this.documentId, id, file)
  }
  cancelAttachment(id: string, batch = false) {
    this.assertActive()
    const item = this.state.field(sourceAttachments).find(item => item.id === id)
    if (!item) return
    const members = batch && item.batch ? this.state.field(sourceAttachments).filter(row => row.batch === item.batch) : [item]
    this.attachmentTransaction(this.documentId, { effects: members.map(row => changeSourceAttachment.of({ id: row.id })) })
    for (const row of members) this.preparedAttachments.delete(row.id)
    if (!batch) this.finishAttachmentPeers(this.documentId, item, false)
  }
  private commentAttachment(documentId: string, id: string) {
    for (const draft of Object.values(this.buffers.get(documentId)?.draft.commentDrafts ?? {})) {
      const item = draft.attachments?.find(item => item.id === id)
      if (item) return { draft, item }
    }
  }
  /** Completion uses the original draft Store and attachment transaction field.
   * It locates its receipt again after each await, including a withdrawn pane. */
  private commentAttachmentTransaction(documentId: string, id: string, spec: TransactionSpec) {
    if (!this.active) return
    const owner = this.commentAttachment(documentId, id), buffer = this.buffers.get(documentId)
    if (!owner || !buffer) return
    const state = EditorState.create({ doc: normalizedSource(owner.draft.replacement!), extensions: [sourceText(owner.draft.replacement!), sourceAttachments.init(() => owner.draft.attachments ?? [])] }).update(spec).state
    const next = { ...owner.draft, replacement: fileText(state), attachments: [...state.field(sourceAttachments)] }
    validateMarkdownCommentDraft(next)
    this.inheritMarkdownSuggestionState(owner.draft, next)
    buffer.draft = { ...buffer.draft, commentDrafts: { ...buffer.draft.commentDrafts, [String(next.slot)]: next } }
    if (documentId === this.documentId) this.draft.set({ ...this.draft.getSnapshot(), commentDrafts: buffer.draft.commentDrafts })
    this.persist()
  }
  attachMarkdownCommentFiles(files: readonly File[], expected: MarkdownCommentDraft, at: number, replace?: SourceReplacement, image?: SourceAttachment['image']) {
    this.commentContext(expected.documentId, expected.slot)
    if (!this.upload) throw new Error('The original file upload service is unavailable.')
    if (!this.draft.getSnapshot().path) throw new Error('Save this Markdown file before adding attachments.')
    if (expected.replacement === undefined || !Number.isSafeInteger(at) || at < 0 || at > normalizedSource(expected.replacement).length) throw new Error('Invalid editor change.')
    const text = normalizedSource(expected.replacement)
    if (replace && (!validSourceReplacement(replace, text.length) || at !== replace.to || text.slice(replace.from, replace.to) !== replace.text)) throw new Error('The document changed. Preview the edit again.')
    if (!files.length || files.length + (expected.attachments?.length ?? 0) > 32) throw new Error('Import up to 32 attachments at a time.')
    if (files.some(file => file.size > 256 * 1024 * 1024)) throw new Error('Choose an attachment up to 256 MiB.')
    if (image) { if (files.length !== 1) throw new Error('Choose an image file.'); validateImageFile(files[0]!) }
    const folder = libraryFolders(this.settings.value.libraryFolders)[0]!
    const batch = files.length > 1 ? crypto.randomUUID() : undefined
    const items: SourceAttachment[] = files.map(file => ({ id: crypto.randomUUID(), name: file.name.slice(0, 512), mediaType: attachmentMediaType(file.name, file.type), at, folder, ...(batch ? { batch } : {}), ...(replace ? { replace } : {}), ...(image ? { image } : {}) }))
    if (!validateSourceAttachments(items, text.length)) throw new Error('The document changed. Preview the edit again.')
    const next = this.keepMarkdownCommentDraft({ ...expected, attachments: [...expected.attachments ?? [], ...items] }, expected)
    items.forEach((item, index) => { void this.runAttachment(expected.documentId, item.id, files[index], true) })
    return next
  }
  retryMarkdownCommentAttachment(expected: MarkdownCommentDraft, id: string, file?: File, at?: number) {
    const item = expected.attachments?.find(item => item.id === id)
    if (!item || this.attachmentWork.has(id)) return expected
    if (file && file.size > 256 * 1024 * 1024) throw new Error('Choose an attachment up to 256 MiB.')
    if (file && item.image) validateImageFile(file)
    const value = { ...item, error: undefined, ...(at === undefined ? {} : { at, replace: undefined, batch: undefined }), ...(file ? { ref: undefined, name: file.name.slice(0, 512), mediaType: attachmentMediaType(file.name, file.type) } : {}) }
    if (file) this.preparedAttachments.delete(id)
    this.keepMarkdownCommentDraft({ ...expected, attachments: expected.attachments!.map(entry => entry.id === id ? value : entry) }, expected)
    if (at !== undefined) this.finishAttachmentPeers(expected.documentId, item, true)
    void this.runAttachment(expected.documentId, id, file, true); return this.markdownCommentDraft(expected.documentId, expected.slot)!
  }
  cancelMarkdownCommentAttachment(expected: MarkdownCommentDraft, id: string, batch = false) {
    const item = expected.attachments?.find(item => item.id === id)
    const members = batch && item?.batch ? expected.attachments!.filter(row => row.batch === item.batch) : item ? [item] : []
    this.keepMarkdownCommentDraft({ ...expected, attachments: expected.attachments?.filter(row => !members.some(member => member.id === row.id)) }, expected)
    for (const row of members) this.preparedAttachments.delete(row.id)
    if (item && !batch) this.finishAttachmentPeers(expected.documentId, item, true)
    return this.markdownCommentDraft(expected.documentId, expected.slot)!
  }
  private finishAttachmentPeers(documentId: string, removed: SourceAttachment, comment: boolean) {
    if (!removed.batch) return
    const buffer = this.buffers.get(documentId)
    const rows = comment ? Object.values(buffer?.draft.commentDrafts ?? {}).flatMap(draft => draft.attachments ?? []) : buffer?.state.field(sourceAttachments) ?? []
    const peer = rows.find(item => item.id !== removed.id && item.batch === removed.batch)
    if (peer) this.finishAttachmentBatch(documentId, peer.id, comment)
  }
  /** Prepared members enter through one original source transaction. No partial
   * batch or synthetic placeholder becomes saved Markdown while files upload. */
  private finishAttachmentBatch(documentId: string, id: string, comment: boolean) {
    if (!this.active) return
    const buffer = this.buffers.get(documentId), owner = comment ? this.commentAttachment(documentId, id) : undefined
    const rows = comment ? owner?.draft.attachments : buffer?.state.field(sourceAttachments)
    const item = rows?.find(item => item.id === id)
    if (!buffer || !rows || !item) return
    const members = item.batch ? rows.filter(row => row.batch === item.batch) : [item]
    if (members.some(row => !this.preparedAttachments.has(row.id))) return
    const transaction = (spec: TransactionSpec) => comment ? this.commentAttachmentTransaction(documentId, id, spec) : this.attachmentTransaction(documentId, spec)
    let imageChanged = false
    try {
      const raw = comment ? owner!.draft.replacement! : fileText(buffer.state), text = normalizedSource(raw), replace = item.replace
      if (item.at === null || members.some(row => row.at !== item.at || JSON.stringify(row.replace) !== JSON.stringify(replace))
        || replace && text.slice(replace.from, replace.to) !== replace.text) throw new Error('The insertion point changed. Choose where to insert this attachment.')
      const from = replace?.from ?? item.at, to = replace?.to ?? item.at
      let destination = text.slice(0, from) + text.slice(to), insert = '', at = from
      if (item.image && replace) {
        const state = comment ? EditorState.create({ doc: text, extensions: [sourceText(raw)] }) : buffer.state
        imageChanged = true
        const target = markdownImageTarget(state, buffer.draft.path, from), previous = item.image.previous
        if (target.resource.to !== to || target.resource.path !== previous.path || target.resource.href !== previous.href || target.resource.title !== previous.title)
          throw new Error('The image changed. Close this panel and open it again.')
        imageChanged = false
        const next = state.update({ ...markdownImageEdit(state, target, item.image.value, this.preparedAttachments.get(item.id)!.path), filter: false }).state
        insert = next.doc.sliceString(from, next.doc.length - (text.length - to)); at += insert.length
      } else for (const member of members) {
        const asset = this.preparedAttachments.get(member.id)!
        const link = member.image ? markdownImageLink(buffer.draft.path, asset.path, member.image.value)
          : markdownResourceLink(buffer.draft.path, asset.path, asset.name, asset.mediaType === 'application/pdf' || /^(?:image|audio|video)\//.test(asset.mediaType))
        const fragment = markdownAttachmentInsertion(destination, at, link)
        destination = destination.slice(0, at) + fragment + destination.slice(at); insert += fragment; at += fragment.length
      }
      const changes = { from, to, insert: Text.of(insert.split('\n')) }
      const result = changeRawSource(raw, ChangeSet.of(changes, text.length), raw.includes('\r\n') ? '\r\n' : '\n')
      if (comment && result.length > 65536) throw new Error('Markdown suggestions support up to 65,536 replacement characters without null bytes.')
      if (bytes(result) > MAX_BYTES) throw new Error('Editor content is limited to 1 MiB.')
      const caret = buffer.state.selection
      const selection = !comment && !markdownTableEditing(buffer.state) && caret.ranges.length === 1 && caret.main.empty && caret.main.head === item.at ? { anchor: at } : undefined
      transaction({ changes, selection, effects: [...members.map(row => changeSourceAttachment.of({ id: row.id })), ...(replace ? [consumeSourceReplacement.of(replace)] : [])],
        annotations: isolateHistory.of('full'), userEvent: 'input.attachment' })
      const retained = comment ? this.commentAttachment(documentId, id)?.draft.attachments : this.buffers.get(documentId)?.state.field(sourceAttachments)
      if (retained?.some(row => members.some(member => member.id === row.id))) throw new Error('The document changed. Preview the edit again.')
      for (const member of members) this.preparedAttachments.delete(member.id)
    } catch (error) {
      transaction({ effects: members.map(row => changeSourceAttachment.of({ id: row.id, value: { ...row, ...(imageChanged ? { at: null, replace: undefined } : {}), error: message(error) } })) })
    }
  }
  private runAttachment(documentId: string, id: string, file?: File, comment = false): Promise<void> {
    const existing = this.attachmentWork.get(id)
    if (existing) return existing
    const transaction = (spec: TransactionSpec) => comment ? this.commentAttachmentTransaction(documentId, id, spec) : this.attachmentTransaction(documentId, spec)
    const current = () => this.active && comment ? this.commentAttachment(documentId, id)?.item : this.active ? this.buffers.get(documentId)?.state.field(sourceAttachments).find(item => item.id === id) : undefined
    const work = this.attachmentTail.then(async () => {
      let item = current()
      if (!item) return
      try {
        if (!item.ref) {
          if (!file || !this.upload) throw new Error('Choose the file again to finish this attachment import.')
          const ref = await this.upload(file)
          item = current(); if (!item) return
          item = { ...item, ref, error: undefined }
          transaction({ effects: changeSourceAttachment.of({ id, value: item }) })
        }
        if (item.at === null) throw new Error('The insertion point changed. Choose where to insert this attachment.')
        const asset = this.preparedAttachments.get(id) ?? await this.request<NoteAsset>('notes.importAsset', { ref: item.ref, mediaType: item.mediaType, folder: item.folder })
        item = current(); if (!item) return
        this.preparedAttachments.set(id, asset)
        this.finishAttachmentBatch(documentId, id, comment)
      } catch (error) {
        const pending = current()
        if (pending) transaction({ effects: changeSourceAttachment.of({ id, value: { ...pending, error: message(error) } }) })
      }
    }).finally(() => { this.attachmentWork.delete(id); if (this.active) this.publish() })
    this.attachmentWork.set(id, work); this.attachmentTail = work.catch(() => undefined); this.publish()
    return work
  }
  undo = () => !this.state.readOnly && (this.transferHistory?.available(this.documentId, false) ? this.transferHistory.run(this.documentId, false) : undo({ state: this.state, dispatch: this.dispatch }))
  redo = () => !this.state.readOnly && (this.transferHistory?.available(this.documentId, true) ? this.transferHistory.run(this.documentId, true) : redo({ state: this.state, dispatch: this.dispatch }))
  retainedHistories(offset = 0) { this.assertActive(); return this.request<RetainedHistoryList>('history.retained', { offset }) }
  retainedHistoryVersions(namespace: string, offset = 0) { this.assertActive(); return this.request<RetainedVersions>('history.retainedVersions', { namespace, offset }) }
  previewRetainedVersion(input: RetainedVersionRequest) { this.assertActive(); return this.request<RetainedVersionPreview>('history.previewRetained', { ...input }) }
  restoreRetainedVersion(input: RetainedVersionRestore) {
    this.assertActive()
    const work = this.request<RetainedVersionResult>('history.restoreRetained', { ...input })
    this.historyCleanupWork.add(work)
    return work.finally(() => this.historyCleanupWork.delete(work))
  }
  previewHistoryRetention(path: string, options: HistoryRetentionOptions) { this.assertActive(); return this.request<HistoryRetentionPreview>('history.previewCleanup', { path, options }) }
  pendingHistoryCleanup() { this.assertActive(); return this.request<HistoryRetentionList>('history.pendingCleanup') }
  private historyCleanup(method: string, args: Record<string, unknown>) {
    this.assertActive()
    const work = this.request<HistoryRetentionResult>(method, args)
    this.historyCleanupWork.add(work)
    return work.finally(() => this.historyCleanupWork.delete(work))
  }
  cleanHistory(preview: HistoryRetentionPreview, selected: string[]) { return this.historyCleanup('history.clean', { preview, selected }) }
  resumeHistoryCleanup(key: string) { return this.historyCleanup('history.resumeCleanup', { key }) }
  historyContext(): SourceHistoryContext {
    this.assertActive()
    const state = this.getSnapshot(), draft = this.draft.getSnapshot()
    if (state.language !== 'markdown' || !draft.path || !draft.version) throw new Error('Save a Markdown file before opening version history.')
    if (state.busy || state.saving || state.conflict || state.error || this.state.field(sourceAttachments).length) throw new Error('Finish file operations and resolve conflicts before using history.')
    return { documentId: this.documentId, revision: this.revision, path: draft.path, version: draft.version, text: fileText(this.state) }
  }
  matchesHistory(expected: SourceHistoryContext) {
    const draft = this.draft.getSnapshot()
    const status = this.status()
    return this.active && !this.stopping && !this.busy && !this.error && !status.error && !status.work && this.documentId === expected.documentId && this.revision === expected.revision && draft.path === expected.path && draft.version === expected.version && fileText(this.state) === expected.text && !status.conflict && !this.state.field(sourceAttachments).length
  }
  private requireHistory(expected: SourceHistoryContext) {
    this.assertActive()
    if (!this.matchesHistory(expected)) throw new Error('The file history comparison changed. Select the version again.')
  }
  async prepareHistoryContext() {
    const expected = this.getSnapshot()
    if (this.autoSave()) await this.flushDocument(expected.documentId)
    this.assertActive()
    if (expected.documentId !== this.documentId || expected.revision !== this.revision) throw new Error('The file history comparison changed. Select the version again.')
    return this.historyContext()
  }
  sourceHistory(path: string, offset = 0) { return this.request<SourceHistoryList>('files.history', { path, offset }) }
  async historyRevision(key: string) {
    const expected = await this.prepareHistoryContext(), revision = await this.request<SourceHistoryRevision>('files.historyRevision', { path: expected.path, key })
    this.requireHistory(expected)
    return { revision, expected }
  }
  async keepHistory() {
    const expected = await this.prepareHistoryContext()
    await this.request('files.checkpointHistory', { path: expected.path, text: expected.text, version: expected.version })
    this.requireHistory(expected)
    this.status().historyWarning = undefined
    this.notice = 'Current content kept in version history.'; this.publish()
  }
  async restoreHistory(revision: SourceHistoryRevision, expected: SourceHistoryContext) {
    this.assertWritable()
    this.requireHistory(expected)
    const prepared = await this.request<{ text: string }>('files.prepareHistoryRestore', { path: expected.path, key: revision.key, historyVersion: revision.version, version: expected.version, text: expected.text, expectedText: revision.text })
    this.requireHistory(expected)
    await this.prepareSelection({ ...this.getSnapshot(), text: this.getSnapshot().text.slice(this.getSnapshot().from, this.getSnapshot().to) })
    this.requireHistory(expected)
    if (prepared.text !== revision.text || bytes(prepared.text) > MAX_BYTES) throw new Error('The file history comparison changed. Select the version again.')
    this.assertWritable()
    const before = this.state.doc.toString(), next = normalizedSource(prepared.text)
    let from = 0, to = before.length, end = next.length
    while (from < to && from < end && before[from] === next[from]) from++
    while (to > from && end > from && before[to - 1] === next[end - 1]) { to--; end-- }
    this.dispatch({ changes: { from, to, insert: Text.of(next.slice(from, end).split('\n')) }, effects: replaceRawSource.of(prepared.text), userEvent: 'input.history', annotations: isolateHistory.of('full') })
    if (this.autoSave()) {
      await this.flushDocument(expected.documentId)
      if (this.status(expected.documentId).error) throw new Error('The version is restored in the editor, but saving failed. Close history to retry the save.')
    }
    if (this.active) { this.notice = 'Document version restored.'; this.publish(); this.view?.focus() }
  }
  private reusableSelection(expected: EditorSnapshot): SourceSelection {
    if (this.documentId !== expected.documentId || this.revision !== expected.revision) throw new Error('The insertion document changed. Open the fragment picker again.')
    if (expected.language !== 'markdown' || !expected.path) throw new Error('Save a Markdown file before using reusable content.')
    const selection = { ...expected, text: expected.text.slice(expected.from, expected.to) }
    this.requireSelection(selection)
    if (this.state.field(sourceAttachments).length) throw new Error('Finish or cancel attachment imports before reusing this content.')
    return selection
  }
  searchReusable(kind: ReuseKind, text: string, offset = 0) { return this.request<LibraryResult>('files.searchReuse', { reuse: kind, text, offset, limit: 30 }) }
  async reusableFile(path: string, version?: string) {
    this.assertActive()
    const loaded = [...this.buffers].find(([, buffer]) => buffer.draft.path === path)
    if (loaded) {
      if (this.autoSave()) await this.flushDocument(loaded[0])
      const buffer = this.buffers.get(loaded[0])
      if (!buffer || fileText(buffer.state) !== buffer.draft.base || this.status(loaded[0]).conflict || buffer.state.field(sourceAttachments).length) throw new Error('Save or resolve this reusable document before using it.')
    }
    const record = await this.request<MarkdownReusable>('files.openReuse', { path, ...(version === undefined ? {} : { version }) })
    this.assertActive(); return record
  }
  private rawOffset(position: number) {
    const source = fileText(this.state)
    let raw = 0
    for (let normalized = 0; normalized < position; normalized++) raw += source[raw] === '\r' && source[raw + 1] === '\n' ? 2 : 1
    return raw
  }
  async saveReusable(kind: ReuseKind, title: string, expected: EditorSnapshot) {
    const selection = this.reusableSelection(expected)
    if (this.autoSave()) await this.flushDocument(expected.documentId)
    await this.prepareSelection(selection)
    this.reusableSelection(expected)
    const buffer = this.requireSelection(selection), raw = fileText(buffer.state), region = frontmatterRegion(raw)
    if (!buffer.draft.version) throw new Error('Save a Markdown file before using reusable content.')
    const from = expected.from === expected.to ? region.present ? region.end : raw.startsWith('\ufeff') ? 1 : 0 : this.rawOffset(expected.from)
    const to = expected.from === expected.to ? raw.length : this.rawOffset(expected.to)
    const result = await this.request<MarkdownReusable>('files.captureReuse', { path: expected.path, text: raw, version: buffer.draft.version, from, to, kind, title })
    this.assertActive(); return result
  }
  async newFromTemplate(source: MarkdownReusable, title: string) {
    const expected = this.getSnapshot()
    await this.reusableFile(source.path, source.version)
    const result = await this.request<MarkdownFileRecord>('files.useTemplate', { path: source.path, version: source.version, title })
    this.assertActive()
    if (this.documentId !== expected.documentId || this.revision !== expected.revision) throw new Error('The new file was saved. Open it from the document library.')
    await this.open(result.path)
    if (this.getSnapshot().path !== result.path) throw new Error('The new file was saved. Open it from the document library.')
  }
  async newFromConvertedTemplate(source: { path: string; version: string }, text: string, title: string) {
    this.assertActive()
    const expected = this.getSnapshot()
    const result = await this.request<MarkdownFileRecord>('files.useConvertedTemplate', { source: source.path, version: source.version, text, title })
    this.assertActive()
    if (this.documentId !== expected.documentId || this.revision !== expected.revision) throw new Error('The new file was saved. Open it from the document library.')
    await this.open(result.path)
    if (this.getSnapshot().path !== result.path) throw new Error('The new file was saved. Open it from the document library.')
  }
  async insertReusableFragment(source: MarkdownReusable, expected: EditorSnapshot) {
    this.assertWritable()
    const selection = this.reusableSelection(expected)
    await this.prepareSelection(selection); await this.reusableFile(source.path, source.version)
    const result = await this.request<{ text: string }>('files.prepareFragment', { path: source.path, version: source.version, destination: expected.path })
    await this.prepareSelection(selection)
    this.reusableSelection(expected)
    this.requireSelection(selection)
    this.insertFragmentText(result.text, expected)
  }
  async prepareReusableFragment(source: MarkdownReusable, destination: string) {
    this.assertActive(); await this.reusableFile(source.path, source.version)
    const result = await this.request<{ text: string }>('files.prepareFragment', { path: source.path, version: source.version, destination })
    this.assertActive(); return result.text
  }
  previewResource(path: string) {
    this.assertActive()
    if (!this.resourcePreview) throw new Error('Open this link from the document editor.')
    this.resourcePreview(path)
  }
  async insertConvertedFragment(text: string, expected: EditorSnapshot, validate: () => Promise<void>, check?: () => void) {
    this.assertWritable()
    const selection = this.reusableSelection(expected)
    await this.prepareSelection(selection); await validate(); await this.prepareSelection(selection)
    this.reusableSelection(expected)
    check?.()
    this.insertFragmentText(text, expected)
  }
  private insertFragmentText(text: string, expected: EditorSnapshot) {
    this.assertWritable()
    this.dispatch(markdownFragmentEdit(this.state, expected.from, expected.to, text))
    this.view?.focus()
  }
  removeReuseMarker() {
    this.assertWritable()
    this.reusableSelection(this.getSnapshot())
    const raw = fileText(this.state), next = markMarkdownReuse(raw), normalized = normalizedSource(next), previous = this.state.doc.toString()
    let from = 0, to = previous.length, end = normalized.length
    while (from < to && from < end && previous[from] === normalized[from]) from++
    while (to > from && end > from && previous[to - 1] === normalized[end - 1]) { to--; end-- }
    this.dispatch({ changes: { from, to, insert: Text.of(normalized.slice(from, end).split('\n')) }, effects: replaceRawSource.of(next), userEvent: 'input.reuse', annotations: isolateHistory.of('full') })
  }
  markdownCommentDraft(documentId: string, slot: number) { return this.buffers.get(documentId)?.draft.commentDrafts?.[String(slot)] }
  markdownSuggestionState(expected: MarkdownCommentDraft) {
    return this.active && expected.replacement !== undefined && this.markdownCommentDraft(expected.documentId, expected.slot) === expected ? this.suggestionStates.get(expected) : undefined
  }
  retainMarkdownSuggestionState(expected: MarkdownCommentDraft, state: EditorState) {
    if (!this.active || expected.replacement === undefined || this.markdownCommentDraft(expected.documentId, expected.slot) !== expected || fileText(state) !== expected.replacement) return
    // Retain original history and selection without holding a destroyed view's
    // presentation callbacks, portals, closures or resource owners.
    this.suggestionStates.set(expected, state.update({ filter: false,
      effects: StateEffect.reconfigure.of([history(), sourceText(fileText(state)), sourceAttachments]) }).state)
  }
  private inheritMarkdownSuggestionState(previous: MarkdownCommentDraft | undefined, next: MarkdownCommentDraft) {
    const state = previous && this.suggestionStates.get(previous)
    if (state && next.replacement !== undefined) this.suggestionStates.set(next, state)
  }
  otherMarkdownCommentDraft(documentId: string, slot: number) {
    const other = 1 - slot, pane = this.sourcePanes.get(other)
    const visible = this.documents ? this.documents.getSnapshot().sourceSlots.includes(other) : !!pane?.view
    return visible && pane?.documentId === documentId ? undefined : this.markdownCommentDraft(documentId, other)
  }
  continueMarkdownCommentDraft(expected: MarkdownCommentDraft, slot: number) {
    this.commentContext(expected.documentId, slot)
    if (this.markdownCommentDraft(expected.documentId, slot) || this.otherMarkdownCommentDraft(expected.documentId, slot) !== expected)
      throw new Error('Finish or discard the current comment first.')
    const next = { ...expected, slot }, draft = this.draft.getSnapshot(), drafts = { ...draft.commentDrafts }
    this.inheritMarkdownSuggestionState(expected, next)
    delete drafts[String(expected.slot)]; drafts[String(slot)] = next
    this.draft.set({ ...draft, commentDrafts: drafts }); this.persist(); return next
  }
  private commentContext(documentId: string, slot: number, publish = false) {
    this.assertWritable()
    const pane = this.sourcePanes.get(slot), state = this.getSnapshot()
    if (state.documentId !== documentId || pane && pane.documentId !== documentId || this.activeSourcePane !== undefined && this.activeSourcePane !== slot
      || state.busy || this.moving || this.holdingAttachments || state.language !== 'markdown'
      || publish && (state.conflict || state.error)) throw new Error('This document is not available for comments. Return to an editable pane and resolve pending changes.')
    return state
  }
  beginMarkdownComment(documentId: string, slot: number, options: Pick<MarkdownCommentDraft, 'threadId' | 'edit' | 'body'>) {
    const state = this.commentContext(documentId, slot)
    const previous = this.markdownCommentDraft(documentId, slot)
    if (previous) throw new Error('Finish or discard the current comment first.')
    return this.keepMarkdownCommentDraft({ documentId, slot, ...options,
      ...(options.threadId ? {} : { passage: captureMarkdownPassage(state.text, state.from, state.to) }) })
  }
  keepMarkdownCommentDraft(value: MarkdownCommentDraft, expected?: MarkdownCommentDraft) {
    this.commentContext(value.documentId, value.slot)
    if (this.markdownCommentDraft(value.documentId, value.slot) !== expected) throw new Error('This comment changed while you were editing. Your draft has been kept.')
    validateMarkdownCommentDraft(value)
    const next = structuredClone(value), draft = this.draft.getSnapshot()
    this.inheritMarkdownSuggestionState(expected, next)
    this.draft.set({ ...draft, commentDrafts: { ...draft.commentDrafts, [String(value.slot)]: next } })
    this.persist(); return next
  }
  discardMarkdownCommentDraft(expected: MarkdownCommentDraft) {
    this.assertActive()
    if (this.documentId !== expected.documentId || this.markdownCommentDraft(expected.documentId, expected.slot) !== expected)
      throw new Error('This comment changed while you were editing. Your draft has been kept.')
    const drafts = { ...this.draft.getSnapshot().commentDrafts }; delete drafts[String(expected.slot)]
    this.draft.set({ ...this.draft.getSnapshot(), commentDrafts: drafts }); this.persist()
  }
  retargetMarkdownComment(expected: MarkdownCommentDraft) {
    const state = this.commentContext(expected.documentId, expected.slot)
    return this.keepMarkdownCommentDraft({ documentId: expected.documentId, slot: expected.slot, body: expected.body,
      ...(expected.replacement !== undefined ? { replacement: expected.replacement, attachments: expected.attachments } : {}),
      passage: captureMarkdownPassage(state.text, state.from, state.to) }, expected)
  }
  async postMarkdownComment(expected: MarkdownCommentDraft, userId: string) {
    if (expected.attachments?.length) throw new Error('Finish importing suggested attachments before posting.')
    const issue = commentBodyIssue(expected.body); if (issue) throw new Error(issue)
    validateCommentBody(expected.body)
    if (expected.replacement !== undefined) {
      const issue = markdownSuggestionIssue(expected.passage!, expected.replacement); if (issue) throw new Error(issue)
    }
    await this.changeMarkdownComments(expected.documentId, expected.slot, threads => {
      if (this.markdownCommentDraft(expected.documentId, expected.slot) !== expected) throw new Error('This comment changed while you were editing. Your draft has been kept.')
      const target = commentDraftTarget(expected, threads), at = new Date().toISOString()
      if (expected.threadId) {
        if (target === 'missing-thread') throw new Error('This discussion is no longer available.')
        const thread = threads[expected.threadId]!
        if (expected.edit) {
          if (target !== 'edit') throw new Error('This comment changed while you were editing. Your draft has been kept.')
          const comment = thread.comments[expected.edit.id]!
          comment.body = structuredClone(expected.body); comment.updatedAt = at
        } else {
          const id = crypto.randomUUID(); thread.comments[id] = { id, userId, createdAt: at, updatedAt: at, body: structuredClone(expected.body) }
        }
      } else {
        if (!expected.passage || !resolveMarkdownPassage(this.state.doc.toString(), expected.passage)) throw new Error('The selected passage changed. Select it again before commenting.')
        const id = crypto.randomUUID(), commentId = crypto.randomUUID()
        threads[id] = { id, initialCommentId: commentId, createdAt: at, passage: structuredClone(expected.passage), quote: expected.passage.text,
          comments: { [commentId]: { id: commentId, userId, createdAt: at, updatedAt: at, body: structuredClone(expected.body),
            ...(expected.replacement !== undefined ? { suggestion: { passage: structuredClone(expected.passage), replacement: normalizedSource(expected.replacement) } } : {}) } } }
      }
    })
    this.discardMarkdownCommentDraft(expected)
  }
  async changeMarkdownDiscussion(documentId: string, slot: number, threadId: string, action: 'resolve' | 'reopen' | 'delete', userId: string, commentId?: string) {
    return this.changeMarkdownComments(documentId, slot, threads => {
      const thread = threads[threadId], at = new Date().toISOString()
      if (!thread || thread.deletedAt) throw new Error('This discussion is no longer available.')
      if (action === 'delete') {
        const comment = commentId && thread.comments[commentId]
        if (!comment || comment.deletedAt) throw new Error('This comment is no longer available.')
        comment.deletedAt = comment.updatedAt = at; delete comment.body
      } else thread.resolution = { resolved: action === 'resolve', at, by: userId }
    })
  }
  async decideMarkdownSuggestion(documentId: string, slot: number, threadId: string, commentId: string, expected: MarkdownSuggestion, accepted: boolean, userId: string) {
    return this.changeMarkdownComments(documentId, slot, (threads, source) => {
      const thread = threads[threadId], comment = thread?.comments[commentId], suggestion = comment?.suggestion
      if (!thread || thread.deletedAt || !comment || comment.deletedAt || !suggestion || suggestion.decision
        || JSON.stringify(suggestion) !== JSON.stringify(expected)) throw new Error('This suggestion changed. Review it again before deciding.')
      let next = source
      if (accepted) {
        const target = resolveMarkdownPassage(source, suggestion.passage)
        if (!target) throw new Error('The suggested passage changed. Post a new suggestion for the current text.')
        const eol = /\r?\n/.exec(source)?.[0] ?? '\n'
        next = source.slice(0, rawSourceOffset(source, target.from)) + normalizedSource(suggestion.replacement).replace(/\n/g, eol) + source.slice(rawSourceOffset(source, target.to))
        // A source replacement must not hide, introduce or swallow metadata.
        const before = readMarkdownComments(source), after = readMarkdownComments(next)
        if (after.warning || !after.region || next.slice(after.region.from, after.region.to) !== source.slice(before.region!.from, before.region!.to))
          throw new Error('This replacement would hide or change the discussion record. Revise the Markdown suggestion.')
      }
      suggestion.decision = { accepted, by: userId, at: new Date().toISOString() }
      comment.updatedAt = suggestion.decision.at
      return next
    })
  }
  private async changeMarkdownComments(documentId: string, slot: number, work: (threads: MarkdownComments, source: string) => string | void) {
    const before = this.commentContext(documentId, slot, true)
    const selection: SourceSelection = { ...before, from: 0, to: this.state.doc.length, text: this.state.doc.toString() }
    await this.prepareSelection(selection)
    this.commentContext(documentId, slot, true); this.requireSelection(selection)
    const source = fileText(this.state), data = readMarkdownComments(source)
    if (data.warning) throw new Error(data.warning)
    const threads = structuredClone(data.threads), body = work(threads, source)
    const raw = writeMarkdownComments(body ?? source, threads)
    if (bytes(raw) > MAX_BYTES) throw new Error('Editor content is limited to 1 MiB.')
    // Map the writing caret through the body edit, independently of the saved
    // discussion record. A combined body/metadata diff would otherwise send a
    // nearby caret into JSON and reveal that record in the live writing view.
    let previous = this.state.doc.toString(), cursor = this.state.selection.main.head
    for (const [value, association] of [[body ?? source, 1], [raw, -1]] as const) {
      const next = normalizedSource(value)
      let from = 0, to = previous.length, end = next.length
      while (from < to && from < end && previous[from] === next[from]) from++
      while (to > from && end > from && previous[to - 1] === next[end - 1]) { to--; end-- }
      // An EOF writing caret stays before newly appended discussion metadata.
      cursor = ChangeSet.of({ from, to, insert: Text.of(next.slice(from, end).split('\n')) }, previous.length).mapPos(cursor, association)
      previous = next
    }
    this.applySourceTransform(selection, raw, cursor)
  }
  revealMarkdownComment(documentId: string, slot: number, threadId: string) {
    this.assertActive()
    if (this.documentId !== documentId || this.activeSourcePane !== undefined && this.activeSourcePane !== slot) return
    const thread = readMarkdownComments(this.state.doc.toString()).threads[threadId]
    const passage = thread && resolveMarkdownPassage(this.state.doc.toString(), thread.passage)
    if (!passage) throw new Error('The referenced passage is no longer attached.')
    this.dispatch({ selection: { anchor: passage.from, head: passage.to }, scrollIntoView: true }); this.view?.focus()
  }
  metadata(): MarkdownMetadata {
    const raw = fileText(this.state), region = frontmatterRegion(raw), header = region.present ? raw.slice(0, region.end) : ''
    if (this.metadataCache?.header !== header) this.metadataCache = { header, value: markdownMetadata(raw) }
    return this.metadataCache.value
  }
  showMetadataSource() {
    this.setMarkdownMode('source')
    const from = frontmatterRegion(fileText(this.state)).from
    this.dispatch({ selection: { anchor: normalizedSource(fileText(this.state).slice(0, from)).length }, scrollIntoView: true })
    this.view?.focus()
  }
  editMetadata(expected: Pick<Edit, 'instanceId' | 'documentId' | 'revision'>, edit: MetadataEdit, typing = '') {
    this.assertWritable()
    if (this.busy) throw new Error('Wait for the editor file operation to finish.')
    if (expected.instanceId !== this.instanceId || expected.documentId !== this.documentId || expected.revision !== this.revision) throw new Error('The document changed. Preview the edit again.')
    if (this.getSnapshot().language !== 'markdown') throw new Error('Document properties require a Markdown file.')
    const raw = editMarkdownMetadata(fileText(this.state), edit)
    if (bytes(raw) > MAX_BYTES) throw new Error('Editor content is limited to 1 MiB.')
    const before = this.state.doc.toString(), next = normalizedSource(raw)
    let from = 0, to = before.length, end = next.length
    while (from < to && from < end && before[from] === next[from]) from++
    while (to > from && end > from && before[to - 1] === next[end - 1]) { to--; end-- }
    if (before === next) return
    const time = Date.now(), previous = this.metadataTyping
    const grouped = typing && previous?.field === typing && previous.documentId === this.documentId && previous.revision === this.revision && time - previous.time < 1000
    this.dispatch({ changes: { from, to, insert: Text.of(next.slice(from, end).split('\n')) }, effects: replaceRawSource.of(raw), userEvent: 'input.type', annotations: grouped ? [] : isolateHistory.of(typing ? 'before' : 'full') })
    this.metadataTyping = typing ? { documentId: this.documentId, revision: this.revision, field: typing, time } : undefined
  }
  /** External edits share exactly the same CodeMirror transaction and undo history. */
  requireSelection(selection: SourceSelection) {
    this.assertActive()
    const buffer = this.buffers.get(selection.documentId), status = this.status(selection.documentId)
    if (this.stopping || this.busy || selection.instanceId !== this.instanceId || !buffer || buffer.revision !== selection.revision || buffer.draft.path !== selection.path
      || status.conflict || status.error || buffer.state.doc.sliceString(selection.from, selection.to) !== selection.text)
      throw new Error('The document changed. Select the text again.')
    return buffer
  }
  async prepareSelection(selection: SourceSelection): Promise<void> {
    this.requireSelection(selection)
    await this.status(selection.documentId).work
    const buffer = this.requireSelection(selection)
    if (selection.path && buffer.draft.version !== null) {
      const expected = { version: buffer.draft.version, base: buffer.draft.base }
      const file = await this.request<{ text: string; version: string }>('open', { path: selection.path })
      const latest = this.requireSelection(selection)
      // An admitted autosave may complete during the read. Wait for that same
      // write and compare again, including when it has already cleared its
      // in-flight marker. Never mistake our own save for an outside edit.
      if (this.status(selection.documentId).work || latest.draft.version !== expected.version || latest.draft.base !== expected.base) {
        await this.status(selection.documentId).work
        return this.prepareSelection(selection)
      }
      if (file.version !== latest.draft.version || file.text !== latest.draft.base) throw new Error('The document changed. Select the text again.')
    }
    this.requireSelection(selection)
  }
  applyEdit(edit: Edit) {
    this.assertWritable()
    if (this.busy) throw new Error('Wait for the editor file operation to finish.')
    if (edit.instanceId !== this.instanceId || edit.documentId !== this.documentId || edit.revision !== this.revision) throw new Error('The document changed. Preview the edit again.')
    if (!Number.isSafeInteger(edit.from) || !Number.isSafeInteger(edit.to) || edit.from < 0 || edit.to < edit.from || edit.to > this.state.doc.length || typeof edit.text !== 'string') throw new Error('Invalid editor change.')
    const text = edit.text.replace(/\r\n/g, '\n')
    if (bytes(this.state.doc.sliceString(0, edit.from) + text + this.state.doc.sliceString(edit.to)) > MAX_BYTES) throw new Error('Editor content is limited to 1 MiB.')
    this.dispatch({ changes: { from: edit.from, to: edit.to, insert: Text.of(text.split('\n')) }, selection: { anchor: edit.from + text.length }, userEvent: 'input.external', annotations: isolateHistory.of('full') })
  }
  /** Whole-source transforms retain the returned raw text and the original undo owner. */
  applySourceTransform(selection: SourceSelection, raw: string, cursor?: number) {
    this.assertWritable(selection.documentId)
    this.requireSelection(selection)
    if (selection.documentId !== this.documentId || selection.from !== 0 || selection.to !== this.state.doc.length || typeof raw !== 'string' || bytes(raw) > MAX_BYTES) throw new Error('Invalid editor change.')
    const before = this.state.doc.toString(), next = normalizedSource(raw)
    if (cursor !== undefined && (!Number.isSafeInteger(cursor) || cursor < 0 || cursor > next.length)) throw new Error('Invalid editor change.')
    let from = 0, to = before.length, end = next.length
    while (from < to && from < end && before[from] === next[from]) from++
    while (to > from && end > from && before[to - 1] === next[end - 1]) { to--; end-- }
    this.dispatch({ changes: { from, to, insert: Text.of(next.slice(from, end).split('\n')) }, effects: replaceRawSource.of(raw), selection: cursor === undefined ? undefined : { anchor: cursor }, userEvent: 'input.external', annotations: isolateHistory.of('full') })
    // CodeMirror records the post-change selection through selection history.
    // Without this, Redo derives a range from the originally selected source.
    if (cursor !== undefined) this.dispatch({ selection: { anchor: cursor }, userEvent: 'select' })
  }
  async open(path: string, create = false, discard = false) {
    this.assertActive()
    if (this.busy) throw new Error('Wait for the editor file operation to finish.')
    const existing = [...this.buffers].find(([, buffer]) => buffer.draft.path === path)
    if (existing && !discard && !create) {
      this.switchDocument(existing[0])
      // Match newly loaded files: opening includes the original sharing lookup
      // and join started by the switch, so callers can use the selected buffer.
      await this.sharingOpening
      return
    }
    await this.loadFile(() => this.request<{ path: string; text: string; version: string | null }>('open', { path, create }), discard)
  }
  private async loadFile(read: () => Promise<{ path: string; text: string; version: string | null }>, discard = false, creating = false) {
    if (discard) this.requireLocalFiles([this.draft.getSnapshot().path])
    if (discard && Object.keys(this.draft.getSnapshot().commentDrafts ?? {}).length) throw new Error('Finish or discard the current comment first.')
    if (discard && this.state.field(sourceAttachments).length) throw new Error('Finish or cancel attachment imports before closing this file.')
    if (discard) { if (this.status().work) throw new Error('Wait for the editor file operation to finish.'); this.cancelSave(this.documentId) }
    if (!discard && this.buffers.size >= 12) throw new Error('Close a document before opening another. Up to 12 documents can be open.')
    const ticket = ++this.generation, startingRevision = this.revision; this.busy = true; this.error = ''; this.publish()
    try {
      const file = await read()
      if (!this.active || this.stopping || ticket !== this.generation) {
        if (creating) throw new Error('The new file was saved. Open it from the document library.')
        return
      }
      // A read must not replace typing that happened while it was pending.
      if (this.revision !== startingRevision) throw new Error(creating ? 'The new file was saved. Open it from the document library.' : 'The document changed while opening. Your draft has been kept.')
      const previous = this.draft.getSnapshot()
      const draft: Draft = { ...file, base: file.text, anchor: 0, head: 0, eol: file.text.includes('\r\n') ? '\r\n' : '\n',
        ...(discard && previous.path === file.path ? { reading: previous.reading, markdownMode: previous.markdownMode } : {}) }
      if (draft.markdownMode !== 'source' && languageName(file.path, this.settings.value.language ?? 'auto') === 'markdown') {
        const end = markdownFrontmatterEnd(Text.of(normalizedSource(file.text).split('\n')))
        // Only a newly opened file receives an initial body caret. Returning to
        // an existing buffer or restoring a draft retains its exact selection.
        draft.anchor = draft.head = end
      }
      const replace = discard || !this.draft.getSnapshot().path && !this.getSnapshot().dirty && !Object.keys(this.draft.getSnapshot().commentDrafts ?? {}).length
      this.keepViewport(); this.persist(); if (replace) { this.cancelSave(this.documentId); this.files.delete(this.documentId); this.buffers.delete(this.documentId) }
      this.draft.set(draft); this.state = this.createState(draft); this.documentId = crypto.randomUUID(); this.revision++
      this.showState(); this.notice = ''; this.persist()
    } catch (error) { if (creating) throw error; if (this.active) this.error = message(error) }
    finally { if (this.active && ticket === this.generation) { this.busy = false; this.publish(); await this.resumeShared() } }
  }
  async save(path = this.draft.getSnapshot().path) {
    this.assertActive()
    if (this.info.privateDraft) {
      this.persist()
      this.error = this.durableDraft() ? '' : 'Draft recovery is unavailable. Save your file before closing or disabling this module.'
      this.publish(); return
    }
    if (path !== this.draft.getSnapshot().path) this.requireLocalFiles([this.draft.getSnapshot().path])
    if (this.busy) return
    if (path !== this.draft.getSnapshot().path && this.state.field(sourceAttachments).length) throw new Error('Finish or cancel attachment imports before moving this file.')
    if (!path.trim()) { this.error = 'Choose a file path before saving.'; this.publish(); return }
    if (this.info.fileSync && path === this.draft.getSnapshot().path) { await this.flushDocument(this.documentId, true); return }
    if ([...this.buffers].some(([id, buffer]) => id !== this.documentId && buffer.draft.path === path)) { this.error = 'This path is already open in another document.'; this.publish(); return }
    const documentId = this.documentId
    this.cancelSave(documentId)
    const ticket = ++this.generation; this.busy = true; this.error = ''; this.publish()
    try {
      if (this.status(documentId).work) await this.status(documentId).work
      if (!this.active || ticket !== this.generation) return
      const draft = this.draft.getSnapshot(), text = fileText(this.state)
      const saved = await this.request<{ version: string; fileIdentity?: string; historyWarning?: string }>('save', { path, text, version: path === draft.path ? draft.version : null })
      if (!this.active || ticket !== this.generation || this.documentId !== documentId) return
      this.keepViewport(); this.draft.set({ ...this.draft.getSnapshot(), path, base: text, version: saved.version, fileIdentity: saved.fileIdentity })
      this.files.set(documentId, { error: '', conflict: false, historyWarning: saved.historyWarning })
      this.state = this.state.update({ effects: [this.language.reconfigure(languageSupport(path, this.settings.value.language ?? 'auto')), this.appearance.reconfigure(this.options()), this.markdown.reconfigure(this.presentation()), this.readMode.reconfigure(this.readingOptions(this.draft.getSnapshot()))] }).state
      this.showState(); this.notice = saved.historyWarning || 'File saved.'; this.persist(); this.configureSourcePanes()
    } catch (error) { if (this.active) this.error = message(error) }
    finally { if (this.active && ticket === this.generation) { this.busy = false; this.publish(); this.schedule(documentId) } }
  }
  discardDraft() {
    this.assertActive()
    this.requireLocalFiles([this.draft.getSnapshot().path])
    if (this.state.field(sourceAttachments).length) throw new Error('Finish or cancel attachment imports before closing this file.')
    if (this.busy || this.status().work) return
    const draft: Draft = { path: '', text: '', base: '', version: null, anchor: 0, head: 0, eol: '\n' }
    this.cancelSave(this.documentId); this.files.delete(this.documentId)
    this.buffers.delete(this.documentId)
    this.draft.set(draft); this.state = this.createState(draft); this.documentId = crypto.randomUUID(); this.revision++
    this.error = ''; this.notice = ''; this.showState(); this.persist()
  }
  async reloadSettings() {
    this.assertActive()
    const settings = await this.request<Settings>('settings')
    this.assertActive(); this.adoptSettings(settings)
    return settings
  }
  async configure(value: Partial<Preferences>, revision: number) {
    this.assertActive()
    const settings = await this.request<Settings>('configure', { value, revision })
    this.assertActive(); this.adoptSettings(settings); return this.settings
  }
  async defineProperty(name: string, definition: PropertyDefinition, revision = this.settings.revision) {
    this.assertActive()
    if (revision !== this.settings.revision) throw new Error('Editor settings changed. Close and reopen Add property before trying again.')
    const definitions = this.settings.value.propertyDefinitions ?? {}
    const next = { ...definitions, [name]: definition }
    validatePropertyDefinitions(next)
    if (JSON.stringify(definitions[name]) === JSON.stringify(definition)) return
    if (!this.settings.writable) {
      if (!Object.hasOwn(definitions, name) && !['date', 'select'].includes(definition.type)) return
      throw new Error('Editor settings are read-only.')
    }
    await this.configure({ propertyDefinitions: next }, this.settings.revision)
  }
  /** Accept the original Settings mirror without replacing a newer RPC response. */
  adoptSettings(settings: Settings) {
    if (!this.active || this.stopping || settings.revision < this.settings.revision
      || settings.revision === this.settings.revision && settings.writable === this.settings.writable) return
    this.keepViewport()
    const target = this.state.field(sourceViewport)?.effect
    this.settings = settings
    if (this.view && target) retainSourceScroll(this.view, target)
    this.dispatch({ effects: [this.appearance.reconfigure(this.options()), this.language.reconfigure(languageSupport(this.draft.getSnapshot().path, this.settings.value.language ?? 'auto')), this.markdown.reconfigure(this.presentation()), this.readMode.reconfigure(this.readingOptions(this.draft.getSnapshot())), ...(target ? [target] : [])] })
    this.configureSourcePanes()
    for (const id of this.buffers.keys()) { if (this.autoSave()) this.schedule(id); else this.cancelSave(id) }
  }
  dispose() {
    if (!this.active) return
    this.keepViewport()
    clearInterval(this.observationTimer); clearInterval(this.syncTimer); for (const id of this.files.keys()) this.cancelSave(id)
    this.preparedAttachments.clear(); this.resources.dispose(); this.syncOriginalResources.dispose(); this.linkEditors.clear(); this.webEditors.clear(); this.embedEditors.clear(); this.imageEditors.clear(); this.blockActions.clear()
    for (const review of this.syncReviews) void review.dispose().catch(() => {})
    this.persist(); this.active = false; this.generation++; for (const pane of this.sourcePanes.values()) { pane.view?.destroy(); pane.view = undefined }; this.view = undefined; this.publish(); this.removed()
    for (const live of this.liveTexts.values()) void live.stop()
    this.liveTexts.clear()
  }
}
