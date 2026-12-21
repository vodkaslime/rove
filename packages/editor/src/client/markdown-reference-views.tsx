import { parseMarkdownReference } from './markdown-parse.js'
export { parseMarkdownReference } from './markdown-parse.js'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import type { Translate } from '@rove/runtime/i18n'
import type { EditorController } from './controller.js'
import type { DocumentSession } from './documents.js'
import { DocumentReferenceSource } from './document-reference-source.js'
import { ReferencePreview } from './document-embed.js'
import { DocumentAppearance, DocumentMedia, DocumentSurface, DocumentTranslation } from './document-context.js'
import { resolveMarkdownTransclusion, type MarkdownTransclusion } from '../shared/markdown-transclusion.js'
import { parseDocumentLink } from '../shared/document-links.js'
import { libraryFilePath, markdownFile } from '../shared/markdown-library.js'
import type { DocumentBlock } from '../shared/document.js'
import type { MarkdownReferenceMount, MarkdownReferenceRenderer } from './markdown-reference-widget.js'
import type { LibraryLinkRequest } from '../shared/markdown-links.js'
import css from './document.module.css'


interface ReferenceViewOptions { editor: EditorController; notes: DocumentSession; t: Translate; language: string; theme: 'light' | 'dark'; preview(path: string): void; follow?(input: LibraryLinkRequest): void }
function MarkdownReferenceView({ mount, editor, notes, t, language, theme, preview, follow }: ReferenceViewOptions & { mount: MarkdownReferenceMount }) {
  const source = useMemo(() => DocumentReferenceSource.for(notes), [notes]), revision = useSyncExternalStore(source.subscribe, source.getSnapshot)
  const [result, setResult] = useState<MarkdownTransclusion>(), [error, setError] = useState(false)
  const media = useMemo(() => ({ notes, preview }), [notes, preview])
  useEffect(() => {
    let live = true
    void resolveMarkdownTransclusion({ from: mount.path, href: mount.reference.href, wiki: mount.reference.wiki }, {
      resolve: source.link, native: source.read, markdown: path => source.file(path, () => editor.readReferenceFile(path)), parse: source => parseMarkdownReference(source),
    }).then(value => {
      if (live) {
        setResult(previous => {
          // Parsing allocates display-only block IDs. An unchanged source must
          // not recreate its preview, selection or media every polling interval.
          const content = (rows: DocumentBlock[]): unknown => rows.map(({ id: _id, children, ...block }) => ({ ...block, ...(children ? { children: content(children) } : {}) }))
          if (previous && JSON.stringify(content(previous.blocks)) === JSON.stringify(content(value.blocks))) value = { ...value, blocks: previous.blocks }
          return JSON.stringify(previous) === JSON.stringify(value) ? previous : value
        }); setError(false)
      }
    }).catch(() => { if (live) setError(true) })
    return () => { live = false }
  }, [source, revision, mount, editor])
  return <section className={`${css.page} ${css.reviewPage} ${css.reference} ${css.markdownReference}`} aria-label={t('Embedded content')}>
    <header><button className={css.referenceTitle} onClick={mount.open} title={t('Open source passage')}>{result?.target.summary.title || mount.reference.href}</button><span>{t('Linked content')}</span></header>
    {!result && !error && <p role="status">{t('Loading document preview…')}</p>}
    {error && <p role="status">{t(result ? 'Source unavailable. Showing the last displayed content.' : 'The embedded source could not be opened.')}</p>}
    {result?.issues.some(issue => issue.kind === 'cycle') && <p role="status">{t('A circular reference was stopped.')}</p>}
    {result?.issues.some(issue => issue.kind === 'limit') && <p role="status">{t('This reference is too large to expand completely. Open its source.')}</p>}
    {result?.issues.some(issue => issue.kind === 'missing' || issue.kind === 'invalid') && <p role="status">{t('Some embedded passages are unavailable. Their references are retained.')}</p>}
    {result && <div onClickCapture={event => {
      const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null, href = anchor?.getAttribute('href')
      const target = href && parseDocumentLink(href), path = target && libraryFilePath(target.documentId)
      if (target && href) {
        event.preventDefault(); event.stopPropagation()
        if (path && !markdownFile(path)) preview(path)
        else if (follow) follow({ from: result.target.summary.path, href })
        else void editor.followReferenceLink({ from: result.target.summary.path, href })
      }
    }}><DocumentTranslation.Provider value={t}><DocumentMedia.Provider value={media}><DocumentSurface.Provider value={{ documentId: result.target.documentId, epoch: -1, slot: -1, language, mode: 'read' }}><DocumentAppearance.Provider value={{ theme, editable: false }}>
      <ReferencePreview blocks={result.blocks} sourceId={result.target.documentId} notes={notes} />
    </DocumentAppearance.Provider></DocumentSurface.Provider></DocumentMedia.Provider></DocumentTranslation.Provider></div>}
    <footer>{mount.change && <button onClick={mount.change}>{t('Edit document embed')}</button>}<button onClick={mount.edit}>{t('Edit embed source')}</button>{error && <button onClick={source.refresh}>{t('Retry link')}</button>}</footer>
  </section>
}

/** Portals remain in the original module React tree. CodeMirror owns mounting,
 * viewport changes and teardown; no separate React roots or runtimes are added.
 */
export function MarkdownReferenceViews(props: ReferenceViewOptions) {
  const { render, portals } = useMarkdownReferenceViews(props)
  useEffect(() => props.editor.renderReferences(render), [props.editor, render])
  return portals
}

/** Private drafts use independent mounts while retaining the same source cache,
 * preview renderer and original module tree as primary references. */
export function useMarkdownReferenceViews(props: Omit<ReferenceViewOptions, 'notes'> & { notes?: DocumentSession }) {
  const [mounts, setMounts] = useState<(MarkdownReferenceMount & { id: string })[]>([])
  const live = useRef(false)
  useLayoutEffect(() => { live.current = true; setMounts([]); return () => { live.current = false } }, [])
  const render = useCallback<MarkdownReferenceRenderer>(mount => {
    const item = { ...mount, id: crypto.randomUUID() }
    if (live.current) setMounts(values => [...values, item])
    return () => { if (live.current) setMounts(values => values.filter(value => value !== item)) }
  }, [])
  const portals = props.notes ? mounts.map(mount => createPortal(<MarkdownReferenceView {...props} notes={props.notes!} mount={mount} />, mount.element, mount.id)) : []
  return { render, portals }
}
