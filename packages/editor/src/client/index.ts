import { MemoRichText, MemoRichContent } from './memo-rich-text.js'
import { installEditorSearch } from './application-search.js'
import { createElement, useCallback, useSyncExternalStore } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-cordis-client-runner/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-theme/client'
import { DocumentPanel } from './document-panel.js'
import { EditorPresentation } from './document-context.js'
import { EditorService } from './service.js'
import { DocumentEditors } from './document-editors.js'
import { DocumentAgentContext } from './document-agent-dialog.js'
import { documentAgentBridge } from './document-agent-bridge.js'
import { CapturePanel, PreferencesPanel } from './panels.js'
import documentCss from 'rove:document-styles'
import type { EditorInfo } from './controller.js'
import type { LibraryQuery } from '../shared/library.js'
import { libraryQuerySchema } from '../shared/document-discovery.js'
import type { EditorSelection } from '../shared/editor-selection.js'
import { readEditorSelection, selectionActionTarget } from './selection-access.js'
import { SelectionActionReview } from './selection-action-review.js'
import { DocumentTerminalSource } from './document-terminal-source.js'
import { registerTerminalOutput } from './document-terminal.js'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { PdfPresentationContext } from './inline-pdf.js'
import type { PdfPresentationBinding } from './inline-pdf-session.js'
import { AttachmentPeerClient } from './attachment-peers.js'
import { DocumentDragPeerClient } from './document-drag-peers.js'
import { dragPeerUnavailable } from '../shared/document-drag-peer.js'
import { AttachmentWindowOwnership } from './attachment-window-ownership.js'
import { attachmentRecoveryIdentity } from './attachment-peer-identity.js'
import { TYPERT_REMOTE } from '@rove/editor/remote'
export type { DocumentBlockProvider, DocumentBlockRenderProps, DocumentBlockContext, DocumentBlockData, DocumentBlockChange } from './document-block-providers.js'
export type { EditorExtension, EditorExtensionInfo, EditorExtensionContext, EditorExtensionResult, EditorExtensionKind, EditorExtensionSurface } from './editor-extensions.js'
export type { SavedDocument } from '../shared/document-discovery.js'
export type { EditorSelection } from '../shared/editor-selection.js'
export type { LibraryQuery, LibraryResult } from '../shared/library.js'

declare module '@deepseek-ai/cordis' {
  interface Events { 'rove/client-flush'(): void | Promise<void>; 'rove/client-closing'(): void | Promise<void> }
}

export const inject = ['locale', 'theme']
export function apply(ctx: Context) {
  const pdf = createSnapshotStore<PdfPresentationBinding | undefined>(undefined)
  ctx.inject(['pdfPresentation'], scope => {
    const lifetime = new AbortController()
    const binding = { presentation: scope.pdfPresentation, signal: lifetime.signal }
    pdf.set(binding)
    scope.effect(() => () => { lifetime.abort(); if (pdf.getSnapshot() === binding) pdf.set(undefined) })
  })
  const agentBridge = { prepare: (root: string) => documentAgentBridge(ctx).prepare(root) }
  let preview: ((info: EditorInfo, path: string) => void) | undefined
  ctx.inject(['roveFiles'], scope => {
    const open = (info: EditorInfo, path: string) => {
      if (!info.sessionId) throw new Error('The attachment preview has no owning session.')
      scope.roveFiles.open({ sessionId: info.sessionId, workspaceRoot: info.root, path })
    }
    preview = open
    scope.effect(() => () => { if (preview === open) preview = undefined })
  })
  ctx.effect(() => {
    // Own the complete dependency stylesheet through the original lifecycle.
    const sheet = document.createElement('style')
    sheet.dataset.pluginCss = '@rove/editor/document-engine'
    sheet.textContent = documentCss
    document.head.appendChild(sheet)
    return () => sheet.remove()
  })
  const service = new EditorService(notes => { DocumentEditors.for(notes) })
  installEditorSearch(ctx, service)
  service.coordinatePeerTransfers(async () => { throw new Error(dragPeerUnavailable) })
  const selectionView = (editor: ReturnType<EditorService['get']>) => (id: string, epoch: number, slot: number) => DocumentEditors.for(editor.documents).peek(id, epoch, slot)?.editor
  const readSelection = (id: string) => { const editor = service.get(id); return readEditorSelection(editor, selectionView(editor)) }
  const attachmentOwnership = new AttachmentWindowOwnership(attachmentRecoveryIdentity())
  let peers: AttachmentPeerClient | undefined
  service.coordinateAttachmentCleanup(workspaceId => ({
    preview: signal => { if (!peers) throw new Error('Other editor windows could not be inspected. Reconnect and refresh the attachment review.'); return peers.previewCleanup(workspaceId, signal) },
    apply: (files, signal) => { if (!peers) throw new Error('Other editor windows could not be inspected. Reconnect and refresh the attachment review.'); return peers.cleanup(workspaceId, files, signal) },
    previewTrash: (days, signal) => { if (!peers) throw new Error('Other editor windows could not be inspected. Reconnect and refresh the attachment review.'); return peers.previewTrashDeletion(workspaceId, days, signal) },
    deleteTrash: (entries, signal) => { if (!peers) throw new Error('Other editor windows could not be inspected. Reconnect and refresh the attachment review.'); return peers.deleteTrash(workspaceId, entries, signal) },
  }))
  service.coordinateAttachmentPeers(workspaceId => {
    if (!peers) throw new Error('Other editor windows could not be inspected. Reconnect and refresh the attachment review.')
    return peers.review(workspaceId)
  })
  ctx.inject(['remote'], async scope => { await scope.remote.$mount(TYPERT_REMOTE) })
  ctx.inject(['remote', 'remote.roveEditorAttachments'], scope => {
    const owner = new AttachmentPeerClient(scope, service, attachmentOwnership); peers = owner
    scope.effect(() => async () => { if (peers === owner) peers = undefined; await owner.dispose() })
  })
  ctx.inject(['remote', 'remote.roveEditorDrag'], scope => {
    const owner = new DocumentDragPeerClient(scope, service, attachmentOwnership.pageId)
    scope.effect(() => () => owner.dispose())
  })
  const capability = Object.assign(service, {
    MemoRichText, MemoRichContent,
    readSelection,
    SelectionAction: (props: { selection: EditorSelection; actionId: string; close(): void }) => {
      const locale = useSyncExternalStore(listener => ctx.locale.subscribe(listener), () => ctx.locale.getSnapshot())
      const theme = useSyncExternalStore(listener => ctx.on('theme/change', listener), () => ctx.theme.getTheme())
      return createElement(SelectionActionReview, {
        resolve: () => { const editor = service.get(props.selection.editorId); return selectionActionTarget(editor, selectionView(editor), props.selection, props.actionId, locale.active, theme.active.colorScheme) },
        t: ctx.locale.bind('rove'), language: locale.active, theme: theme.active.colorScheme, close: props.close,
        previewAttachment: path => {
          if (!preview) throw new Error('The attachment preview service is unavailable.')
          preview(service.get(props.selection.editorId).info, path)
        },
      })
    },
    registerTerminalOutput: (scope: DocumentTerminalSource['scope'], request: ConstructorParameters<typeof DocumentTerminalSource>[1]) => {
      const source = new DocumentTerminalSource(scope, request), t = ctx.locale.bind('rove')
      try { return registerTerminalOutput(service, source, t('Terminal output') + ' · ' + scope.name, t) }
      catch (error) { source.dispose(); throw error }
    },
    Editor: (props: Omit<Parameters<typeof DocumentPanel>[0], 'language' | 'theme' | 'previewAttachment' | 'applicationSearch'>) => {
      const locale = useSyncExternalStore(listener => ctx.locale.subscribe(listener), () => ctx.locale.getSnapshot())
      const theme = useSyncExternalStore(listener => ctx.on('theme/change', listener), () => ctx.theme.getTheme())
      const previewAttachment = useCallback((path: string) => {
        if (!preview) throw new Error('The attachment preview service is unavailable.')
        preview(props.editor.info, path)
      }, [props.editor])
      return createElement(EditorPresentation.Provider, { value: { language: locale.active, theme: theme.active.colorScheme } }, createElement(PdfPresentationContext.Provider, { value: pdf }, createElement(DocumentAgentContext.Provider, { value: agentBridge }, createElement(DocumentPanel, { ...props, applicationSearch: ctx.get('roveSearch'), previewAttachment, language: locale.active, theme: theme.active.colorScheme }))))
    },
    Preferences: (props: Omit<Parameters<typeof PreferencesPanel>[0], 'service'>) => {
      const locale = useSyncExternalStore(listener => ctx.locale.subscribe(listener), () => ctx.locale.getSnapshot())
      const theme = useSyncExternalStore(listener => ctx.on('theme/change', listener), () => ctx.theme.getTheme())
      return createElement(EditorPresentation.Provider, { value: { language: locale.active, theme: theme.active.colorScheme } }, createElement(PdfPresentationContext.Provider, { value: pdf }, createElement(PreferencesPanel, { ...props, service })))
    },
    Capture: (props: Omit<Parameters<typeof CapturePanel>[0], 'service'>) => createElement(CapturePanel, { ...props, service }),
  })
  ctx.provide('roveEditor', capability)
  ctx.on('rove/client-flush', () => service.flush())
  ctx.on('rove/client-closing', async () => { await service.dispose(); await peers?.close(); await attachmentOwnership.dispose() })
  // Remote provider withdrawal must not release a window that still owns buffers.
  ctx.effect(() => async () => { await service.dispose(); await attachmentOwnership.dispose() })
  ctx.inject(['cordisInspect'], scope => scope.effect(() => scope.cordisInspect.register({
    manifest: { id: 'RoveEditor', description: 'Live Client editor buffers and version-checked, undoable changes.', methods: [
      { name: 'contract', description: 'Read the editor service contract.', inputSchema: { type: 'object', properties: {}, additionalProperties: false }, outputSchema: {} },
      { name: 'listEditors', description: 'List enabled editors and their library roots in one workspace, even before a document is opened. Read-only; excludes buffer contents.', inputSchema: { type: 'object', properties: { workspaceId: { type: 'string' } }, required: ['workspaceId'], additionalProperties: false }, outputSchema: {} },
      { name: 'listDocuments', description: 'List loaded structured documents in one workspace. Read-only.', inputSchema: { type: 'object', properties: { workspaceId: { type: 'string' } }, required: ['workspaceId'], additionalProperties: false }, outputSchema: {} },
      { name: 'searchDocuments', description: 'Search saved native and Markdown documents, including unopened files, through an enabled editor. Read-only; no tab changes or draft saves.', inputSchema: { type: 'object', properties: { editorId: { type: 'string' }, query: libraryQuerySchema }, required: ['editorId'], additionalProperties: false }, outputSchema: {} },
      { name: 'readSavedDocument', description: 'Read saved native content or exact Markdown source, path and version. Does not open a tab, include unsaved edits or provide a live edit target.', inputSchema: { type: 'object', properties: { editorId: { type: 'string' }, path: { type: 'string' } }, required: ['editorId', 'path'], additionalProperties: false }, outputSchema: {} },
      { name: 'readSelection', description: 'Read only selected text and its live editor/document/range identity, or null when no supported selection exists. Does not move the caret, open a view, save or invoke an extension.', inputSchema: { type: 'object', properties: { editorId: { type: 'string' } }, required: ['editorId'], additionalProperties: false }, outputSchema: {} },
      { name: 'listDocumentBlocks', description: 'List active module-defined content blocks in one workspace. Read-only.', inputSchema: { type: 'object', properties: { workspaceId: { type: 'string' } }, required: ['workspaceId'], additionalProperties: false }, outputSchema: {} },
      { name: 'listEditorExtensions', description: 'List active selection actions, document transforms and exporters. Read-only; never invokes providers.', inputSchema: { type: 'object', properties: { workspaceId: { type: 'string' } }, required: ['workspaceId'], additionalProperties: false }, outputSchema: {} },
      { name: 'readDocument', description: 'Read a structured document and its live identity/revision. Read-only.', inputSchema: { type: 'object', properties: { editorId: { type: 'string' }, documentId: { type: 'string' } }, required: ['editorId'], additionalProperties: false }, outputSchema: {} },
    ] },
    async query(method, input) {
      if (method !== 'contract') {
        if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid editor query.')
        if (method === 'listEditors' && typeof input.workspaceId === 'string') return service.listEditors(input.workspaceId)
        if (method === 'listDocuments' && typeof input.workspaceId === 'string') return service.listDocuments(input.workspaceId)
        if (method === 'searchDocuments' && typeof input.editorId === 'string' && (input.query === undefined || !!input.query && typeof input.query === 'object' && !Array.isArray(input.query))) return service.searchDocuments(input.editorId, input.query as LibraryQuery | undefined)
        if (method === 'readSavedDocument' && typeof input.editorId === 'string' && typeof input.path === 'string') return service.readSavedDocument(input.editorId, input.path)
        if (method === 'readSelection' && typeof input.editorId === 'string') return readSelection(input.editorId)
        if (method === 'listDocumentBlocks' && typeof input.workspaceId === 'string') return service.listDocumentBlocks(input.workspaceId)
        if (method === 'listEditorExtensions' && typeof input.workspaceId === 'string') return service.listEditorExtensions(input.workspaceId)
        if (method === 'readDocument' && typeof input.editorId === 'string' && (input.documentId === undefined || typeof input.documentId === 'string')) return JSON.parse(JSON.stringify(service.readDocument(input.editorId, input.documentId)))
        throw new Error('Invalid editor query.')
      }
      return { service: 'roveEditor', apiVersion: 8,
      methods: ['list(workspaceId): EditorSnapshot[]', 'get(id).getSnapshot(): EditorSnapshot', 'applyEdit(id, {instanceId, documentId, revision, from, to, text}): void',
        'get(id).reloadSettings(): Promise<Settings>', 'get(id).configure(value, revision): Promise<Settings>', 'get(id).open(path): Promise<void>', 'get(id).newDocument(): void', 'get(id).newMarkdown(title, folder?): Promise<void>', 'get(id).switchDocument(documentId): void', 'get(id).closeDocument(documentId, discard?): boolean', 'get(id).setMarkdownMode(source|live): void', 'get(id).save(path?): Promise<void>', 'get(id).flushDocument(documentId): Promise<void>', 'get(id).observe(): Promise<void>', 'get(id).resolveExternal(merge|local|disk, {documentId, revision, version}): Promise<void>', 'subscribe(listener): disposer'],
      snapshot: '{ id: string; instanceId: string; documentId: string; workspaceId: string; root: string; name: string; path: string; text: string; revision: number; from: number; to: number; dirty: boolean; busy: boolean; saving: boolean; conflict: boolean; error: string; external?: {text: string; version: string}; markdownMode: source|live; autoSave: boolean; active: boolean; durable: boolean; anyDirty: boolean; documents: {id: string; path: string; dirty: boolean}[]; settings: Settings }',
      settings: '{ revision: number; writable: boolean; value: { fontFamily: string; fontSize: number (10..28); documentFontFamily: string; documentFontSize: number (12..28); documentLineHeight: number (1.2..2.4); documentWidth: number (480..1400); propertyDefinitions: Record<name, {type:text|number|boolean|date|list|select; options?:string[]}> (up to 128 definitions; select needs 1–128 unique nonempty options; names are 1–128 characters; configure replaces this whole map, including removals; changes never coerce stored values; definitions belong to this editor, not the note files); libraryFolders: string[] (1–16 workspace-relative directories; first receives new documents and attachments; changing folders never moves files); markdownExcludedPaths: string[] (0–64 unique case-sensitive workspace-relative file or folder paths; descendants are excluded from Markdown library discovery/search; no globs; native notes, direct opening, link resolution, reference repair, attachments and sync remain unchanged); autoSave: boolean; lineWrapping: boolean; lineNumbers: boolean; tabSize: number (1..8); insertSpaces: boolean; highlightLine: boolean; foldGutter: boolean; background: empty or #RRGGBB; foreground: empty or #RRGGBB; language: auto|text|markdown|javascript|typescript|json|html|css|python|yaml|sql } }',
      synchronization: { methods: ['get(id).syncConfiguration()', 'get(id).configureSync(value, revision)', 'get(id).getSyncStatus()', 'get(id).subscribeSync(listener)', 'get(id).synchronize()', 'get(id).previewSync(path)', 'get(id).reviewSync(conflict): Promise<SyncReviewSession>', 'get(id).resolveSync({path,base,local,remote,choice:local|remote|both,reviewId?})', 'get(id).syncOriginals()', 'get(id).acquireSyncOriginal(entry)', 'get(id).restoreSyncOriginal(entry)'],
        configuration: 'Original secret-marked Settings. Reads return enabled, endpoint, username, intervalSeconds, hasPassword, revision and writable; never a password. Opt-in WebDAV synchronizes configured library folders and attachments. Drafts stay local until saved. Conflict choices require the reviewed content identities. reviewSync captures complete source and per-side immutable media; pass its value.id as reviewId when resolving. Always dispose the session after comparison. Associated asset changes invalidate reviewed choices.' },
      retention: { methods: ['get(id).retentionConfiguration()', 'get(id).configureRetention(value, revision)', 'get(id).retentionStatus()', 'get(id).runRetention()'],
        configuration: 'Original checked Settings: historyEnabled=false, historyDays=90, keepLatest=20, historyAllLocations=false, trashEnabled=false, trashDays=30, restoredEnabled=false, restoredDays=30. Ages are 1..36500 days and keepLatest is 1..1000. Policies run while this module is enabled. historyAllLocations explicitly includes histories at former locations and outside current library discovery; it defaults off. retainedHistories(offset) lists 50 owned history locations with validated titles and historical source paths, not a claim that a source still exists. retainedHistoryVersions(namespace, offset) browses snapshots. previewRetainedVersion({namespace,key,destination}) returns validated content and a version token. restoreRetainedVersion({namespace,key,destination,version}) creates a new local note without replacing an existing file; native identity is new and Markdown links use the original history relocation rules. Pass its namespace to previewHistoryRetention(namespace, options) and use the existing cleanHistory review and journal. Current files, attachments, drafts and undo remain intact. Pending cleanup requires explicit original recovery; changed or unverifiable copies stay available for manual review. Restoration age starts at completion; legacy copies without a completion date are never automatically removed. get(id).documents.previewTrashRetention(days, scope?:trash|restored) returns guarded copies, and retainedTrashFile(key, original|captured|restored, reviewedVersion) downloads exact reviewed bytes. cleanTrash(preview, selectedIds), pendingTrashCleanup() and resumeTrashCleanup(key) retain the original cleanup journal.' },
      library: {
        methods: ['listEditors(workspaceId): {editorId,instanceId,workspaceId,root,name,libraryFolders}[]', 'searchDocuments(editorId, query?): Promise<LibraryResult>', 'readSavedDocument(editorId, path): Promise<SavedDocument>', 'openDocument(editorId, path): Promise<{kind:document,current:DocumentRead}|{kind:markdown,current:EditorSnapshot}>'],
        query: '{text?,tag?,folder?,updatedAfter?,updatedBefore?,offset?,limit?,documentIds?,order?:updated|given,reuse?:template|fragment,property?,propertyValue?,propertyDate?:{after?,before?},match?:content|title}. Dates use YYYY-MM-DD. propertyDate filters valid calendar strings in native/Markdown properties; requires property and omits propertyValue. Modification dates are native-only. Default offset 0, limit 100, maximum 200.',
        search: '{notes:[{id,path,title,updatedAt,tags,excerpt,reuse?}],total,errors:[{path,message}]}. Searches saved native notes in configured library roots and ordinary workspace Markdown. Errors indicate incomplete discovery. Unsaved drafts are not indexed.',
        saved: '{origin:saved,editorId,workspaceId,kind:document,path,version,document} or {origin:saved,editorId,workspaceId,kind:markdown,path,version,source}. Reads never switch tabs, save drafts or create files. Native data preserves opaque blocks; Markdown source retains BOM and line endings. Original limits: 16 MiB native, 1 MiB Markdown.',
        behavior: 'Use listEditors(workspaceId) to select an enabled editor even before a document is opened. Original Inspect exposes listEditors/searchDocuments/readSavedDocument; openDocument is an explicit trusted Client action that changes navigation through the existing owners. It opens or selects the appropriate surface without discarding dirty buffers or undo. Saved results are not DocumentEditTarget values. Open a native document and read its fresh live identity/revision before proposing changes; use the returned live source target for Markdown edits. A stopped editor rejects pending read results. This does not cross workspaces or synchronize files.',
      },
      extensions: {
        methods: ['registerEditorExtension({workspaceId,id,kind,label,description?,surfaces,run}): disposer', 'listEditorExtensions(workspaceId): EditorExtensionInfo[]'],
        registration: 'Trusted Client modules inject roveEditor and use ctx.effect for registration disposal. IDs use a lowercase namespace, e.g. acme.uppercase. Kinds: action, transform, exporter. Surfaces: document, markdown. Discovery returns metadata without invoking run. Limits: 128/workspace, 512/service, eight active invocations. Labels are provider-owned; re-register on locale changes.',
        context: '{workspaceId,editorId,documentId,root,path,title,language,theme,surface,parts:[{id,text}],document?,source?}. Actions receive captured text only. Native transforms/exporters receive the canonical document; Markdown transforms/exporters receive exact raw source including BOM and mixed newlines. Markdown transforms also receive one complete-source passage.',
        result: 'run(context, AbortSignal) returns or resolves {kind:message,text}, {kind:replace,summary,parts}, {kind:operations,summary,operations}, or exporter-only {kind:file,name,mediaType,data:string|Uint8Array}. Actions replace exactly the captured passage IDs; native transforms return existing DocumentOperation[]. Markdown transforms replace the whole raw passage. Export names must be safe basenames; data is limited to 64 MiB. Source remains limited to 1 MiB and native documents to 16 MiB.',
        behavior: 'The UI captures context on opening and requires explicit review/acceptance or download. Original proposals, file guards, autosave preference and undo own changes. Cancellation, withdrawal and stale targets prevent late writes/downloads. Re-registering the same ID cannot revive a withdrawn invocation. Accepted content survives withdrawal. Pending calls must observe AbortSignal; this trusted Client contract is not a sandbox.',
      },
      selection: {
        methods: ['readSelection(editorId): EditorSelection|null', 'SelectionAction: React component accepting {selection:EditorSelection,actionId:string,close():void}'],
        snapshot: '{editorId,workspaceId,instanceId,documentId,revision,path,surface:document|markdown,from,to,parts:[{id,text}],epoch?:number,slot?:number}. Native selections include epoch/slot and use editor-model positions; Markdown ranges use LF-normalized UTF-16 offsets. Use the captured snapshot unchanged. Only selected text is returned, never the whole document. Reads do not change selection, navigation or files; no supported text selection returns null.',
        behavior: 'Original Inspect exposes readSelection only. A trusted Client module registers an action with registerEditorExtension, captures a selection on a user gesture and mounts SelectionAction in its own view. Capture the component function once during module activation. Keep one captured selection/action per mounted review and unmount it on close. The component revalidates the selection, workspace, format and native pane before using the existing extension review. Only selected passages reach the provider. Accepted changes use original proposals, saving preferences and undo; rejection/unmount/provider withdrawal cannot apply late results. Caret movement after capture does not retarget the review; document/surface/pane changes, edits, conflicts and outside writes refuse stale acceptance. Native opaque data and Markdown unselected source remain intact. This is a trusted Client component, not an Inspect action or a new runtime.',
      },
      structured: {
        references: 'Built-in rove.reference blocks use props {href: rove-note:<documentId>#<encodedBlockId>, scope: document|section|block, title, snapshot: DocumentBlock[]} and readable content. IDs remain stable through source rename/move. Views resolve live read-only content; missing sources use the saved snapshot. Update saved copy and Make independent copy are undoable local actions. Review and exports use saved copies. Cycles and expansion limits are explicit. This type is reserved. Ordinary Markdown also supports source-preserving document/section/paragraph embeds.',
        terminalOutput: 'registerTerminalOutput({workspaceId,root,type,name}, request): disposer registers an ordinary independent block provider backed by original list/commands/read RPC. Reads never execute commands. Connections pin terminal/command and optional filter instance identities. Visible non-review blocks share bounded polling; history/exports and local files keep the last explicitly saved capture. Disable retains readable fallback. Ordinary code-block snapshots retain provenance and are editable.',
        blocks: {
          methods: ['registerDocumentBlock({workspaceId, type, label, description?, create, render}): disposer', 'listDocumentBlocks(workspaceId): {workspaceId, type, label, description}[]'],
          create: 'Synchronous create({workspaceId, editorId, documentId, language, theme}) returns {props?: JSON object, text: nonempty readable fallback}.',
          render: 'React function/class component receiving {block: cloned DocumentBlock, workspaceId, editorId, documentId, language, theme, mode: edit|read|review, editable, update({props?, removeProps?, text}): boolean}. Props merge, removeProps deletes keys; text replaces the persisted fallback. ID, type, children and opaque fields are preserved.',
          behavior: 'Trusted original Client modules inject roveEditor; own registration via ctx.effect(() => service.registerDocumentBlock(provider)). Types use a lowercase namespace, e.g. acme.counter. One provider per workspace/type, up to 128 per workspace and 512 per service. The slash menu discovers active providers. Keep create synchronous; create/render effects belong to the module or React component. Render failures fall back locally with retry. This is not a sandbox. Updates enter ordinary local undo/autosave/peer synchronization and require current payload, registration, mounted editing pane and document epoch. Read/review updates return false. Reacquire update after every rendered payload change; never persist callbacks. Providers must honor editable and handle false. Summary text is required on create/update, limited to 65,536 characters; the canonical document remains bounded at 16 MiB. Disable/re-enable changes rendering only; saved data and readable fallback remain. Markdown/HTML exports use a static text fallback; native packages retain complete data. Discovery is read-only and never runs factories.',
        },
        methods: ['listDocuments(workspaceId)', 'readDocument(editorId, documentId?)', 'proposeDocumentEdit(editorId, {instanceId, documentId, epoch, revision, summary, operations})', 'listDocumentProposals(editorId, documentId?)', 'acceptDocumentEdit(editorId, proposalId): Promise<DocumentEditReceipt>', 'rejectDocumentEdit(editorId, proposalId)', 'undoDocumentEdit(editorId, receipt): Promise<void>'],
        read: '{ editorId, workspaceId, instanceId, documentId, epoch, revision, path, version, document: {format, schemaVersion, id, title, createdAt, updatedAt, blocks, tags, properties}, dirty, saving, conflict, editable }',
        operations: [
          '{kind: title, title}', '{kind: tags, tags: string[]}', '{kind: properties, values: JSON object, remove?: string[]}',
          '{kind: update, id: blockId, type?: string, props?: JSON object, removeProps?: string[], content?: JSON}',
          '{kind: insert, blocks: DocumentBlock[], parent?: blockId|null, after?: siblingId|null}',
          '{kind: move, ids: blockId[], parent?: blockId|null, after?: siblingId|null}', '{kind: remove, ids: blockId[]}',
        ],
        behavior: 'Original Inspect queries only read. Trusted Client modules inject roveEditor to propose edits. Proposals preserve opaque data and are not applied or saved until accepted. Review is available in the document footer/actions. All four target fields must match; pending operations, source drafts, uploads and conflicts block changes. Acceptance rechecks disk and uses ordinary autosave and undoable peer synchronization. A receipt undoes body/title/metadata together only before subsequent edits. Saving updatedAt alone does not invalidate a proposal. Operations are ordered; omitted/null parent means root, omitted after appends and null prepends. Up to 1,000 operations, eight proposals and 64 MiB total preview data per live editor. Pending proposals and undo receipts are withdrawn on stop; accepted documents remain saved. This is not a sandbox or a distributed transaction.',
      },
      behavior: 'Up to 12 documents, each at most 1 MiB UTF-8. Snapshot describes the active document; documents lists all open documents. Switching preserves individual undo histories. Client UTF-16 offsets in LF-normalized text. Edits enter the ordinary undo history; named files save automatically unless autoSave is disabled. Outside writes refresh clean files and retain conflicting drafts for review. Markdown live/source views share one exact file buffer. Document typography and page width apply to native documents and live/reading Markdown. Prose always wraps without source gutters or active-line shading; lineWrapping, lineNumbers, foldGutter and highlightLine control source/code views without changing saved content. All three identity/revision fields must match. Inspect enabled workspace modules; never use stale editor IDs. Settings writes persist after the configuring module stops. Stopping withdraws this instance; recovery uses the original Client Store on this device, without transferring live identities or undo history.' } }
  })))
  const warn = (event: BeforeUnloadEvent) => {
    if (service.hasUnstoredDrafts()) { event.preventDefault(); event.returnValue = '' }
  }
  window.addEventListener('beforeunload', warn)
  ctx.effect(() => () => window.removeEventListener('beforeunload', warn))
}
