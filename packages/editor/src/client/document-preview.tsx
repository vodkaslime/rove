import { useEffect, useMemo } from 'react'
import { BlockNoteEditor, createExtension } from '@blocknote/core'
import { BlockNoteView } from '@blocknote/mantine'
import { en, zh } from '@blocknote/core/locales'
import type { Plugin } from 'prosemirror-state'
import type { Translate } from '@rove/runtime/i18n'
import type { NoteDocument } from '../shared/document.js'
import type { DocumentSession } from './documents.js'
import { documentSchema, toEditorBlocks, type DocumentEditor } from './document-blocks.js'
import { DocumentSurface, type DocumentFileResources } from './document-context.js'
import { allowedDocumentHref } from './document-link-policy.js'
import css from './document.module.css'

export function createPreviewEditor(document: NoteDocument, notes: DocumentSession | undefined, language: string, plugins: Plugin[] = [], resources: DocumentFileResources | undefined = notes) {
  const schema = documentSchema(notes)
  return BlockNoteEditor.create({ schema, initialContent: (document.blocks.length ? toEditorBlocks(document.blocks) : undefined) as typeof schema.PartialBlock[] | undefined,
    dictionary: { ...(language === 'zh' ? zh : en) }, links: { isValidLink: allowedDocumentHref }, resolveFileUrl: url => resources?.resolveFileUrl(url).catch(() => '') ?? Promise.resolve(''),
    extensions: plugins.length ? [createExtension(() => ({ key: 'roveDocumentPreview', prosemirrorPlugins: plugins }))()] : [] })
}

export function DocumentPreview({ document, notes, t, language, theme, editor: supplied, includeTitle = true, resources = notes }: { editor?: DocumentEditor; document: NoteDocument; notes?: DocumentSession; resources?: DocumentFileResources; t: Translate; language: string; theme: 'dark' | 'light'; includeTitle?: boolean }) {
  const editor = useMemo(() => supplied ?? createPreviewEditor(document, notes, language, [], resources), [supplied, document, notes, language, resources])
  useEffect(() => () => { if (!supplied) editor.unmount() }, [editor, supplied])
  return <div className={`${css.page} ${css.reviewPage}`} data-reading="true" onClickCapture={event => { if ((event.target as HTMLElement).closest('a[href]:not([download])')) { event.preventDefault(); event.stopPropagation() } }}>{includeTitle && <h2>{document.title || t('Untitled')}</h2>}
    {(document.tags.length > 0 || Object.keys(document.properties).length > 0) && <dl className={css.reviewProperties}>
      {document.tags.length > 0 && <div><dt>{t('Tags')}</dt><dd>{document.tags.join(', ')}</dd></div>}
      {Object.entries(document.properties).map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{typeof value === 'string' ? value : JSON.stringify(value)}</dd></div>)}
    </dl>}
    <DocumentSurface.Provider value={{ documentId: document.id, epoch: -1, slot: -1, language, mode: 'review' }}><BlockNoteView editor={editor} editable={false} theme={theme} slashMenu={false} sideMenu={false} formattingToolbar={false} linkToolbar={false} tableHandles={false} filePanel={false} /></DocumentSurface.Provider>
  </div>
}

