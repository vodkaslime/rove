import { createReactInlineContentSpec } from '@blocknote/react'
import { addInlineContentAttributes } from '@blocknote/core'
import { useContext, useEffect, useRef, useState } from 'react'
import { inlineImageConfig } from '../shared/document-schema.js'
import type { InlineImageProps } from '../shared/document-inline-images.js'
import { DocumentAppearance, DocumentImageActions, DocumentMedia, DocumentTranslation } from './document-context.js'
import { useDocumentResourceRevision } from './document-resource-hook.js'
import { allowedDocumentHref } from './document-link-policy.js'
import type { DocumentEditor } from './document-blocks.js'
import { inlineImageTarget } from './document-image-target.js'
import { documentImageResize } from './document-image-resize.js'
import { pendingInlineImage } from '../shared/document-attachments.js'
import css from './document.module.css'

const dimension = (value: string | null) => {
  const number = Number(value)
  return Number.isFinite(number) && number >= 1 && number <= 8000 ? number : 0
}

/** The maintained importer ignores block images inside inline-only cells.
 * Stage just those images as inert inline nodes, retaining text and links. */
export function prepareTableImages(container: ParentNode) {
  for (let image = container.querySelector('td img, th img'); image; image = container.querySelector('td img, th img')) {
    // External copies may carry the native serializer's inline wrapper. Rebuild
    // it from this image after resource staging, rather than restoring an old URL.
    const native = image.closest('span[data-inline-content-type="roveInlineImage"]')
    if (native) native.replaceWith(...native.childNodes)
    const node = document.createElement('span'), link = image.closest('a')
    node.dataset.roveInlineImage = ''; node.dataset.url = image.getAttribute('src') ?? ''
    node.dataset.alt = image.getAttribute('alt') ?? ''; node.dataset.caption = image.getAttribute('title') ?? ''
    node.dataset.width = String(dimension(image.getAttribute('width'))); node.dataset.height = String(dimension(image.getAttribute('height')))
    node.dataset.href = link?.getAttribute('href') ?? ''
    image.replaceWith(node)
    // A link node only accepts styled text. Keep its surrounding text linked,
    // and carry this image's destination on the inline image itself.
    if (link) {
      const before = document.createRange(), after = document.createRange()
      before.selectNodeContents(link); before.setEndBefore(node)
      after.selectNodeContents(link); after.setStartAfter(node)
      const leading = link.cloneNode(false), trailing = link.cloneNode(false)
      leading.appendChild(before.cloneContents()); trailing.appendChild(after.cloneContents())
      link.replaceWith(...(leading.hasChildNodes() ? [leading] : []), node, ...(trailing.hasChildNodes() ? [trailing] : []))
    }
  }
}

function InlineImage({ props, editor, getPos }: { props: InlineImageProps; editor: DocumentEditor; getPos(): number | undefined }) {
  const context = useContext(DocumentMedia), t = useContext(DocumentTranslation), host = useRef<HTMLSpanElement>(null)
  const { editable } = useContext(DocumentAppearance)
  const imageAction = useContext(DocumentImageActions), [actionError, setActionError] = useState<'' | 'The image changed. Close this panel and open it again.'>('')
  const pictureRef = useRef<HTMLImageElement>(null), resizeRef = useRef<HTMLButtonElement>(null)
  const position = useRef(getPos); position.current = getPos
  const [visible, setVisible] = useState(false), [loaded, setLoaded] = useState<{ source: string; url: string }>(), [error, setError] = useState(false), [attempt, setAttempt] = useState(0)
  const revision = useDocumentResourceRevision(context?.notes, props.url)
  const local = /^(rove-asset:|rove-file:|blob:|data:image\/)/.test(props.url)
  const pending = pendingInlineImage(props.url)
  useEffect(() => {
    const observer = new IntersectionObserver(entries => setVisible(entries.some(entry => entry.isIntersecting)), { rootMargin: '200px' })
    if (host.current) observer.observe(host.current)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    setLoaded(undefined); setError(false)
    if (!visible || !local) return
    if (/^(blob:|data:image\/)/.test(props.url)) { setLoaded({ source: props.url, url: props.url }); return }
    if (!context) return
    let live = true
    const lease = context.notes.acquireFileUrl(props.url, attempt > 0)
    void lease.url.then(url => { if (live) setLoaded({ source: props.url, url }) }).catch(() => { if (live) setError(true) })
    return () => { live = false; lease.release() }
  }, [context?.notes, props.url, visible, local, revision, attempt])
  const url = loaded?.source === props.url ? loaded.url : undefined
  const canResize = editable && editor.isEditable && !!imageAction && !!url && !error
  useEffect(() => {
    if (canResize && host.current && pictureRef.current && resizeRef.current)
      return documentImageResize(editor, host.current, pictureRef.current, resizeRef.current, () => position.current(), () => setActionError('The image changed. Close this panel and open it again.'))
  }, [editor, canResize, url, props.width, props.height])
  const picture = url ? <img ref={pictureRef} src={url} alt={props.alt} title={props.caption || undefined} width={props.width || undefined} height={props.height || undefined} style={{ maxWidth: '100%', height: props.height || 'auto', objectFit: 'contain', verticalAlign: 'middle' }} onError={() => setError(true)} />
    : <span title={pending ? t('Image import pending') : undefined}>{props.alt || props.caption || t(pending ? 'Image import pending' : local ? 'Loading attachment…' : 'Remote image')}</span>
  const open = (original: boolean) => {
    setActionError('')
    try { imageAction?.(inlineImageTarget(editor, getPos), original) }
    catch { setActionError('The image changed. Close this panel and open it again.') }
  }
  return <span ref={host} className={css.inlineImage} contentEditable={false} data-document-inline-image>
    {props.href && allowedDocumentHref(props.href) ? <a href={props.href}>{picture}</a> : picture}
    {editable && editor.isEditable && imageAction && <span className={css.inlineImageActions}>
      <button type="button" aria-label={t('Image details')} title={t('Image details')} onClick={() => open(false)}>···</button>
      {!pending && <button type="button" aria-label={t('View original image')} title={t('View original image')} onClick={() => open(true)}><svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" aria-hidden="true"><path d="M7 2h3v3M10 2 6 6M5 10H2V7M2 10l4-4" /></svg></button>}
    </span>}
    {canResize && <button ref={resizeRef} type="button" role="slider" className={css.inlineImageResize} aria-label={t('Resize image')} title={t('Resize image')}
      aria-valuemin={1} aria-valuemax={8000} aria-orientation="horizontal"><svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" aria-hidden="true"><path d="M3 9 9 3M6 9l3-3" /></svg></button>}
    {error && <button onClick={() => setAttempt(value => value + 1)}>{t('Retry attachment')}</button>}
    {actionError && <span role="alert">{t(actionError)}</span>}
  </span>
}

export function inlineImageSpec() {
  const spec = createReactInlineContentSpec(inlineImageConfig, {
    render: ({ inlineContent, editor, getPos }) => <InlineImage props={inlineContent.props} editor={editor as unknown as DocumentEditor} getPos={getPos} />,
    parse: element => element.matches('span[data-rove-inline-image]') ? {
      url: element.dataset.url ?? '', alt: element.dataset.alt ?? '', caption: element.dataset.caption ?? '',
      width: dimension(element.dataset.width ?? null), height: dimension(element.dataset.height ?? null), href: element.dataset.href ?? '',
    } : undefined,
  })

  // Detached conversion does not have a React renderer. Resource URLs are staged
  // by the original export owner before this static serializer is called.
  function externalImage({ props }: { props: InlineImageProps }) {
    const image = document.createElement('img'); image.src = props.url; image.alt = props.alt
    if (props.caption) image.title = props.caption
    if (props.width > 0 && props.width <= 8000) image.width = props.width
    if (props.height > 0 && props.height <= 8000) { image.height = props.height; image.style.height = props.height + 'px'; image.style.objectFit = 'contain' }
    if (!props.href) return { dom: image }
    const link = document.createElement('a'); link.setAttribute('href', props.href); link.append(image); return { dom: link }
  }
  return { ...spec, implementation: { ...spec.implementation, toExternalHTML: externalImage,
    // Table serialization uses the ProseMirror node's HTML hook directly. Keep
    // the original React node view, while making that hook equally independent
    // of a mounted React renderer.
    node: spec.implementation.node.extend({ renderHTML: ({ node }) => {
      // The maintained native parser recognizes a span with the inline type.
      // Keep a normal image inside it for external clipboard/HTML consumers.
      const dom = document.createElement('span')
      dom.append(externalImage({ props: node.attrs as InlineImageProps }).dom)
      return addInlineContentAttributes({ dom }, inlineImageConfig.type, node.attrs as InlineImageProps, inlineImageConfig.propSchema)
    } }),
  } }
}
