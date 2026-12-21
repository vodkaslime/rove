import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Translate } from '@rove/runtime/i18n'
import type { EditorController } from './controller.js'
import type { DocumentSession } from './documents.js'
import type { MarkdownPdfMount, MarkdownPdfRenderer } from './markdown-media.js'
import type { DocumentFileResources } from './document-context.js'
import { resourceUrl } from '../shared/markdown-resources.js'
import { pdfInitialPage } from './inline-pdf-session.js'
import { InlinePdf } from './inline-pdf.js'

/** The source view owns widget DOM; the original module tree owns React context. */
export function MarkdownPdfViews({ editor, notes, t }: { editor: EditorController; notes: DocumentSession; t: Translate }) {
  const { render, portals } = useMarkdownPdfViews(notes, t)
  useEffect(() => render && editor.renderPdf(render), [editor, render])
  return portals
}

/** Private source surfaces reuse the original reader and resource leases, with
 * their own mounts rather than replacing the primary controller's renderer. */
export function useMarkdownPdfViews(notes: DocumentFileResources | undefined, t: Translate) {
  const [mounts, setMounts] = useState<(MarkdownPdfMount & { id: string })[]>([])
  const live = useRef(false)
  useLayoutEffect(() => { live.current = true; setMounts([]); return () => { live.current = false } }, [])
  const render = useCallback<MarkdownPdfRenderer>(mount => {
    const item = { ...mount, id: crypto.randomUUID() }
    if (live.current) setMounts(values => [...values, item])
    return () => { if (live.current) setMounts(values => values.filter(value => value !== item)) }
  }, [])
  const portals = notes ? mounts.map(({ id, element, resource }) => createPortal(<InlinePdf notes={notes} url={resourceUrl(resource.path)} name={resource.alt || resource.name} initialPage={pdfInitialPage(resource.fragment)} t={t} />, element, id)) : []
  return { render: notes ? render : undefined, portals }
}
