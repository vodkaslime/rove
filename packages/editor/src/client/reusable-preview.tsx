import { useEffect, useMemo, useState } from 'react'
import type { Translate } from '@rove/runtime/i18n'
import type { DocumentBlock, NoteRecord } from '../shared/document.js'
import type { MarkdownFileRecord, MarkdownReusable } from '../shared/markdown-reuse.js'
import { libraryFileId, markdownSummary } from '../shared/markdown-library.js'
import { documentLink } from '../shared/document-links.js'
import { resolveMarkdownTransclusion } from '../shared/markdown-transclusion.js'
import type { EditorController } from './controller.js'
import type { DocumentSession } from './documents.js'
import { parseMarkdownReference } from './markdown-reference-views.js'
import { ReferencePreview } from './document-embed.js'
import { DocumentAppearance, DocumentMedia, DocumentSurface, DocumentTranslation } from './document-context.js'
import css from './document.module.css'

export interface ReusablePreviewOptions { notes: DocumentSession; t: Translate; language: string; theme: 'light' | 'dark'; preview(path: string): void }

export function SavedPreview({ blocks, id, notes, t, language, theme, preview }: ReusablePreviewOptions & { blocks: DocumentBlock[]; id: string }) {
  const media = useMemo(() => ({ notes, preview }), [notes, preview])
  return <div className={`${css.page} ${css.reviewPage} ${css.reusableContent}`} aria-label={t('Reusable content preview')} onClickCapture={event => {
    // Previewing a template must not navigate the destination behind its modal.
    if (event.target instanceof Element && event.target.closest('a[href]')) { event.preventDefault(); event.stopPropagation() }
  }}><DocumentTranslation.Provider value={t}><DocumentMedia.Provider value={media}><DocumentSurface.Provider value={{ documentId: id, epoch: -1, slot: -1, language, mode: 'review' }}><DocumentAppearance.Provider value={{ theme, editable: false }}>
    <ReferencePreview blocks={blocks} sourceId={id} notes={notes} />
  </DocumentAppearance.Provider></DocumentSurface.Provider></DocumentMedia.Provider></DocumentTranslation.Provider></div>
}

export function NativeReusablePreview({ record, ...options }: ReusablePreviewOptions & { record: NoteRecord }) {
  return <SavedPreview {...options} blocks={record.document.blocks} id={record.document.id} />
}

/** Display the captured version with the existing bounded Markdown/media reader.
 * Preview conversion never replaces or serializes the original reusable file. */
export function MarkdownReusablePreview({ record, editor, showSource = true, ...options }: ReusablePreviewOptions & { record: MarkdownFileRecord | MarkdownReusable; editor: EditorController; showSource?: boolean }) {
  const [value, setValue] = useState<{ record: MarkdownFileRecord; blocks?: DocumentBlock[]; incomplete?: boolean; limited?: boolean; error?: boolean }>()
  useEffect(() => {
    let live = true
    const summary = markdownSummary(record.path, record.text), href = documentLink({ documentId: summary.id })
    void resolveMarkdownTransclusion({ from: '.rove/preview/' + crypto.randomUUID() + '.md', href }, {
      resolve: input => input.href === href ? Promise.resolve({ documentId: summary.id, summary }) : options.notes.resolveLibraryLink(input),
      markdown: path => path === record.path ? Promise.resolve(record) : editor.readReferenceFile(path),
      native: id => options.notes.resolveLink(id), parse: source => parseMarkdownReference(source),
    }).then(result => { if (live) setValue({ record, blocks: result.blocks, incomplete: result.issues.some(issue => issue.kind !== 'limit'), limited: result.issues.some(issue => issue.kind === 'limit') }) })
      .catch(() => { if (live) setValue({ record, error: true }) })
    return () => { live = false }
  }, [record, editor, options.notes])
  const current = value?.record === record ? value : undefined
  return <>
    {!current && <p role="status">{options.t('Loading document preview…')}</p>}
    {current?.error && <p role="status">{options.t('Preview unavailable. Your source is retained.')}</p>}
    {current?.blocks && <SavedPreview {...options} blocks={current.blocks} id={libraryFileId(record.path)} />}
    {current?.incomplete && <p role="status">{options.t('Some embedded passages are unavailable. Their references are retained.')}</p>}
    {current?.limited && <p role="status">{options.t('This preview is shortened. The complete content is available in the document source.')}</p>}
    {showSource && <details><summary>{options.t('Markdown source')}</summary><pre>{record.text}</pre></details>}
  </>
}
