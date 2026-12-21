import { useEditorMounted, useEditorPortal } from './editor-portal.js'
import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { BlockNoteEditor, blockToNode } from '@blocknote/core'
import { Fragment } from 'prosemirror-model'
import { documentTableOptions } from '../shared/document-schema.js'
import { BlockNoteView } from '@blocknote/mantine'
import { FilePanelController, FormattingToolbarController, type FilePanelProps } from '@blocknote/react'
import { DocumentFilePanel } from './document-file-panel.js'
import { DocumentAccessibleName } from './document-accessibility.js'
import { DocumentFormatting, DocumentImages } from './document-image-tools.js'
import { DocumentTableCellHandle, DocumentTableHandles } from './document-table-controls.js'
import { documentTableImageIntake } from './document-table-image-intake.js'
import { documentPaste } from './document-clipboard.js'
import { documentCopy } from './document-copy.js'
import { DocumentClipboardProgress, DocumentClipboardFailure } from './document-clipboard-feedback.js'
import { en, zh } from '@blocknote/core/locales'
import { PlaceholderExtension } from '@blocknote/core/extensions'
import type { Translate } from '@rove/runtime/i18n'
import type { DocumentBlock } from '../shared/document.js'
import type { DocumentCommentDraft } from '../shared/document-comment-drafts.js'
import { DocumentBlockArchive } from '../shared/block-operations.js'
import { DocumentBlockConversion, toEditorBlocks } from './document-block-conversion.js'
import { documentSchema, type DocumentEditor } from './document-blocks.js'
import { DocumentAppearance, DocumentSurface, DocumentTranslation, documentSuggestionOptions } from './document-context.js'
import { allowedDocumentHref } from './document-link-policy.js'
import { hasPendingAttachments } from '../shared/document-attachments.js'
import { replaceDocumentTransaction } from '../shared/document-replacement.js'
import type { DocumentSession } from './documents.js'
import css from './document.module.css'

/** A private rich editor uses the same schema and conversion, but has no primary
 * editor tools, live module controls, document writes or shared undo owner. */
export function DocumentSuggestionEditor({ value, notes, epoch, language, editable, t, report }: {
  value: DocumentCommentDraft; notes: DocumentSession; epoch: number; language: string; editable: boolean; t: Translate; report(error: unknown): void
}) {
  const appearance = useContext(DocumentAppearance), latest = useRef(value), error = useRef(report)
  const session = useSyncExternalStore(notes.subscribe, notes.getSnapshot)
  latest.current = value; error.current = report
  const owner = useMemo(() => {
    const initial = value.blockSuggestion!.blocks, before = value.blockSuggestion!.before, clipboardOwner = crypto.randomUUID()
    const archive = new DocumentBlockArchive(initial), conversion = new DocumentBlockConversion(archive), schema = documentSchema()
    let suppress = false, rendered = initial
    const current = () => {
      const draft = notes.commentDraft(value.documentId, value.slot)
      if (!draft?.blockSuggestion || draft.blockSuggestion.before !== before) throw new Error('This comment draft changed. Reopen the document before continuing.')
      return draft
    }
    const editor: DocumentEditor = BlockNoteEditor.create({ schema, trailingBlock: false, tables: documentTableOptions,
      extensions: [documentTableImageIntake(notes, { id: value.documentId, epoch, commentSlot: value.slot }, value.slot),
        documentCopy(notes, { id: value.documentId, epoch, clipboardOwner }, value.slot, () =>
          notes.canComposeCommentDraft(value.documentId, epoch, value.slot)
          && notes.commentDraft(value.documentId, value.slot)?.blockSuggestion?.before === before)],
      pasteHandler: documentPaste(notes, { id: value.documentId, epoch, commentSlot: value.slot }),
      initialContent: (initial.length ? toEditorBlocks(initial) : undefined) as typeof schema.PartialBlock[] | undefined,
      dictionary: { ...(language === 'zh' ? zh : en) }, links: { isValidLink: allowedDocumentHref },
      resolveFileUrl: url => notes.resolveFileUrl(url).catch(() => ''),
      uploadFile: (file, blockId) => notes.uploadFile(file, { id: value.documentId, epoch, commentSlot: value.slot, blockId }, url => {
        if (blockId && editor.getBlock(blockId)) {
          archive.remember(current().blockSuggestion!.blocks)
          editor.transact(tr => { tr.setMeta('addToHistory', false); editor.updateBlock(blockId, { props: { url } }) })
        }
      }),
    })
    conversion.prime(editor.document as unknown as DocumentBlock[], initial)
    const stop = editor.onChange(() => {
      if (suppress) return
      try {
        const draft = current(); archive.remember(draft.blockSuggestion!.blocks)
        rendered = conversion.convert(editor.document as unknown as DocumentBlock[])
        notes.updateCommentDraftBlocks(draft, rendered)
        const clipboard = notes.document(value.documentId)?.clipboard
        if (clipboard?.owner === clipboardOwner && clipboard.status === 'copied') notes.clearClipboard(value.documentId)
      } catch (failure) { error.current(failure) }
    })
    const retained = notes.retainAttachmentOwner(() => {
      const held = archive.attachments(), current = notes.document(value.documentId)?.current
      return { references: held.references.map(reference => ({ reference, use: { documentId: value.documentId,
        path: current?.path ?? '', title: current?.document.title ?? '', source: 'session' as const, blockIds: reference.blockIds } })),
      errors: held.error ? [{ path: current?.path ?? '', message: held.error }] : [] }
    })
    return { editor, clipboardOwner, sync(blocks: DocumentBlock[]) {
      if (rendered === blocks) return
      archive.remember(blocks); suppress = true
      try {
        // Durable upload receipts can change without changing the visible
        // document. Replacing every block would erase the private undo history.
        const state = editor.prosemirrorState
        const content = blocks.length ? toEditorBlocks(blocks) : [{ id: 'rove-empty-document', type: 'paragraph', content: [] }]
        const nodes = content.map(block => blockToNode(block as Parameters<typeof blockToNode>[0], state.schema, editor.schema.styleSchema))
        const next = state.doc.copy(Fragment.from(state.doc.firstChild!.copy(Fragment.from(nodes))))
        next.check()
        const transaction = replaceDocumentTransaction(state, next, false)
        if (transaction) editor.prosemirrorView.dispatch(transaction)
        conversion.prime(editor.document as unknown as DocumentBlock[], blocks); rendered = blocks
      } finally { suppress = false }
    }, dispose() { stop(); retained(); editor.unmount() } }
  }, [notes, value.documentId, value.slot, value.blockSuggestion!.before, epoch])
  const portalElements = useEditorPortal(owner.editor), mounted = useEditorMounted(owner.editor)
  useEffect(() => () => owner.dispose(), [owner])
  useLayoutEffect(() => owner.sync(value.blockSuggestion!.blocks), [owner, value.blockSuggestion!.blocks])
  useEffect(() => {
    const dictionary = language === 'zh' ? zh : en
    Object.assign(owner.editor.dictionary, dictionary)
    owner.editor.replaceExtension('placeholder', PlaceholderExtension({ placeholders: dictionary.placeholders }))
  }, [owner, language])
  const change = (blocks: DocumentBlock[]) => {
    try { notes.updateCommentDraftBlocks(latest.current, blocks) } catch (failure) { report(failure) }
  }
  const filePanel = useCallback((props: FilePanelProps) => <DocumentFilePanel {...props} notes={notes} />, [notes])
  const formattingToolbar = useCallback(() => <DocumentFormatting editor={owner.editor} t={t} />, [owner.editor, t])
  const blocks = value.blockSuggestion!.blocks
  const activeClipboard = session.documents[value.documentId]?.clipboard
  const clipboard = activeClipboard?.owner === owner.clipboardOwner ? activeClipboard : undefined
  return <div className={`${css.page} ${css.reviewPage} ${css.blockSuggestionEditor}`}>
    <p className={css.commentHint}>{t('Edit these blocks privately. Posting sends a suggestion without changing the document.')}</p>
    {blocks.length ? <DocumentSurface.Provider value={{ documentId: value.documentId, epoch, slot: value.slot, language, mode: 'review' }}>
      <DocumentAppearance.Provider value={{ ...appearance, editable }}><DocumentTranslation.Provider value={t}>
        <DocumentImages editor={owner.editor} notes={notes} t={t}><BlockNoteView className="rove-editor-ui" portalElements={portalElements} editor={owner.editor} editable={editable} theme={appearance.theme} slashMenu={mounted} sideMenu={mounted} linkToolbar={mounted} comments={false} filePanel={false} formattingToolbar={false} tableHandles={false} data-suggestion-editor>
          <DocumentAccessibleName label={t('Suggested blocks')} />
          {mounted && <FilePanelController filePanel={filePanel} floatingUIOptions={documentSuggestionOptions} />}
          {mounted && <FormattingToolbarController formattingToolbar={formattingToolbar} floatingUIOptions={documentSuggestionOptions} />}
          <DocumentTableHandles tableCellHandle={DocumentTableCellHandle} />
        </BlockNoteView></DocumentImages>
      </DocumentTranslation.Provider></DocumentAppearance.Provider>
    </DocumentSurface.Provider> : <p role="status">{t('Delete selected blocks')}</p>}
    {clipboard && ['preparing', 'copied', 'failed', 'changed'].includes(clipboard.status) && <div className={css.privateClipboardFeedback}>
      <DocumentClipboardProgress clipboard={clipboard} t={t} />
      <DocumentClipboardFailure clipboard={clipboard} t={t} dismiss={() => notes.clearClipboard(value.documentId)} />
    </div>}
    <div className={css.commentActions}>
      {blocks.length > 0 && <button disabled={!editable} onClick={() => change([])}>{t('Suggest deleting these blocks')}</button>}
      <button disabled={!editable} onClick={() => change(structuredClone(value.blockSuggestion!.before))}>{t('Restore captured blocks')}</button>
      {hasPendingAttachments(blocks) && <button disabled={!editable} onClick={() => void notes.retryAttachments(value.documentId).catch(report)}>{t('Retry importing attachments')}</button>}
    </div>
  </div>
}
