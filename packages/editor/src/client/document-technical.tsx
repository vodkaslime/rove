import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import { createReactBlockSpec, createReactInlineContentSpec } from '@blocknote/react'
import { technicalConfig, inlineFormulaConfig } from '../shared/document-schema.js'
import type { MessageKey } from '@rove/runtime/i18n'
import type { DocumentEditor } from './document-blocks.js'
import { DocumentAppearance, DocumentTranslation } from './document-context.js'
import { inlineMathType, MAX_TECHNICAL_SOURCE, type TechnicalKind } from '../shared/document-technical.js'
import { formulaMarkup, technicalMarkup } from './technical-render.js'
import css from './document.module.css'

function resume(editor: { focus(): void; domElement: HTMLElement | undefined }) {
  requestAnimationFrame(() => { if (editor.domElement?.isConnected) editor.focus() })
}

function TechnicalBlock({ block, editor }: { block: { id: string; type: TechnicalKind; props: { source: string } }; editor: DocumentEditor }) {
  const t = useContext(DocumentTranslation), { theme, editable } = useContext(DocumentAppearance)
  const [editing, setEditing] = useState(!block.props.source), [visible, setVisible] = useState(false)
  const [rendered, setRendered] = useState<{ source: string; theme: string; html?: string; error?: string }>()
  const host = useRef<HTMLElement>(null), input = useRef<HTMLTextAreaElement>(null)
  const source = block.props.source
  useEffect(() => {
    const observer = new IntersectionObserver(entries => setVisible(entries.some(entry => entry.isIntersecting)), { rootMargin: '400px' })
    if (host.current) observer.observe(host.current)
    return () => observer.disconnect()
  }, [])
  useEffect(() => { if (editing && editable) input.current?.focus() }, [editing, editable])
  useEffect(() => {
    if (!visible || !source.trim()) return
    let live = true
    const timer = setTimeout(() => {
      void technicalMarkup({ kind: block.type, source }, theme).then(html => { if (live) setRendered({ source, theme, html }) })
        .catch(error => { if (live) setRendered({ source, theme, error: error instanceof Error ? error.message : String(error) }) })
    }, 160)
    return () => { live = false; clearTimeout(timer) }
  }, [visible, source, theme, block.type])
  const current = rendered?.source === source && rendered.theme === theme ? rendered : undefined
  const label = t(block.type === 'math' ? 'Math formula' : 'Mermaid diagram')
  return <figure ref={host} className={css.technicalBlock} contentEditable={false} data-technical-block={block.type} aria-label={label}>
    <div className={css.technicalHeading}><span>{label}</span>{editable && <button aria-expanded={editing} onClick={() => { setEditing(!editing); if (editing) resume(editor) }}>{t(editing ? 'Done' : block.type === 'math' ? 'Edit formula' : 'Edit diagram')}</button>}</div>
    {editing && editable && <textarea ref={input} spellCheck={false} aria-label={t(block.type === 'math' ? 'Formula source' : 'Diagram source')} value={source} maxLength={MAX_TECHNICAL_SOURCE} rows={block.type === 'math' ? 3 : 6}
      onChange={event => { if (editor.isEditable && editor.getBlock(block.id)) editor.updateBlock(block.id, { props: { source: event.target.value } }) }}
      onKeyDown={event => { event.stopPropagation(); if (event.key === 'Escape' && !event.nativeEvent.isComposing) { event.preventDefault(); setEditing(false); resume(editor) } }} />}
    {!source.trim() ? <p className={css.help}>{t(block.type === 'math' ? 'Write a formula using LaTeX.' : 'Write a diagram using Mermaid.')}</p>
      : current?.error ? <div className={css.technicalError} role="alert"><span>{t('Preview unavailable. Your source is retained.')}</span><details><summary>{t('Show error details')}</summary><pre>{t(current.error as MessageKey, {} as never)}</pre></details>{!editing && <pre>{source}</pre>}</div>
        : <div className={css.technicalPreview} aria-busy={!current} data-technical-preview={block.type}>
          {rendered?.html && <div dangerouslySetInnerHTML={{ __html: rendered.html }} />}
          {!current && <span role="status">{t('Rendering preview…')}</span>}
        </div>}
  </figure>
}

function mathExternal(source: string, inline: boolean) {
  try { return <span dangerouslySetInnerHTML={{ __html: formulaMarkup(source, inline) }} /> }
  catch { return <code>{source}</code> }
}

function sourceFromHTML(element: HTMLElement) {
  const source = element.getAttribute('data-rove-source')
  if (source === null) throw new Error('Technical content is missing its source.')
  if (element.getAttribute('data-source-encoding') !== 'uri') return source
  try { return decodeURIComponent(source) } catch { throw new Error('Invalid technical source encoding.') }
}

function blockSpec<T extends TechnicalKind>(type: T) {
  return createReactBlockSpec(technicalConfig(type), {
    render: props => <TechnicalBlock block={{ id: props.block.id, type, props: { source: String(props.block.props.source) } }} editor={props.editor as unknown as DocumentEditor} />,
    parse: element => element.matches('[data-rove-technical="' + type + '"]') ? { source: sourceFromHTML(element) } : undefined,
    toExternalHTML: ({ block }) => <figure data-rove-technical={type} data-source-encoding="uri" data-rove-source={encodeURIComponent(String(block.props.source))}>{type === 'math' ? mathExternal(String(block.props.source), false) : <pre><code className="language-mermaid">{String(block.props.source)}</code></pre>}</figure>,
  })()
}

export const documentTechnicalSpecs = () => ({ math: blockSpec('math'), mermaid: blockSpec('mermaid') })

export const inlineFormula = createReactInlineContentSpec(inlineFormulaConfig, {
  render: function InlineFormula({ inlineContent, updateInlineContent, editor }) {
    const t = useContext(DocumentTranslation), { editable } = useContext(DocumentAppearance)
    const [editing, setEditing] = useState(!inlineContent.props.source), dialog = useRef<HTMLDialogElement>(null)
    useEffect(() => { if (editing && editable) dialog.current?.showModal() }, [editing, editable])
    const source = inlineContent.props.source
    const preview = useMemo(() => mathExternal(source, true), [source])
    const close = () => { setEditing(false); resume(editor) }
    return <span className={css.inlineFormula} contentEditable={false} data-inline-formula>
      {editable ? <button aria-label={t('Edit inline formula')} aria-description={source} title={source} onClick={() => setEditing(true)}>{source ? preview : t('Inline formula')}</button> : preview}
      {editing && editable && <dialog ref={dialog} className={css.technicalDialog} aria-label={t('Inline formula')} onCancel={close} onKeyDown={event => event.stopPropagation()}>
        <header><strong>{t('Inline formula')}</strong><button aria-label={t('Close formula editor')} onClick={close}>×</button></header>
        <label>{t('Formula source')}<input autoFocus spellCheck={false} maxLength={MAX_TECHNICAL_SOURCE} value={source} onChange={event => updateInlineContent({ type: inlineMathType, props: { source: event.target.value } })} onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); close() } }} /></label>
        <div className={css.technicalPreview}>{preview}</div>
        <footer><button onClick={close}>{t('Done')}</button></footer>
      </dialog>}
    </span>
  },
  parse: element => element.matches('[data-rove-inline-math]') ? { source: sourceFromHTML(element) } : undefined,
  toExternalHTML: ({ inlineContent }) => <span data-rove-inline-math="" data-source-encoding="uri" data-rove-source={encodeURIComponent(inlineContent.props.source)}>{mathExternal(inlineContent.props.source, true)}</span>,
})
