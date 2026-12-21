import { useEffect, useMemo, useRef, useState } from 'react'
import { BlockNoteEditor, BlockNoteSchema, defaultBlockSpecs } from '@blocknote/core'
import { en, zh } from '@blocknote/core/locales'
import { useCreateBlockNote } from '@blocknote/react'
import { BlockNoteView } from '@blocknote/mantine'
import DOMPurify from 'dompurify'
import type { Translate } from '@rove/runtime/i18n'

const schema = BlockNoteSchema.create({ blockSpecs: {
  paragraph: defaultBlockSpecs.paragraph, heading: defaultBlockSpecs.heading,
  bulletListItem: defaultBlockSpecs.bulletListItem, numberedListItem: defaultBlockSpecs.numberedListItem,
  checkListItem: defaultBlockSpecs.checkListItem, codeBlock: defaultBlockSpecs.codeBlock, quote: defaultBlockSpecs.quote,
} })
let parser: ReturnType<typeof makeParser> | undefined
const makeParser = () => BlockNoteEditor.create({ schema })
const engine = () => parser ??= makeParser()
const parse = (text: string, format: 'plain' | 'markdown') => format === 'plain'
  ? text.split('\n').map(line => ({ type: 'paragraph' as const, content: line }))
  : engine().tryParseMarkdownToBlocks(text)
export interface MemoRichTextProps {
  value: string; format: 'plain' | 'markdown'; language: string; theme: 'dark' | 'light'; t: Translate;
  label: string; placeholder: string; onChange(text: string): void; onBlur?(): void; autoFocus?: boolean;
}
/** Shared BlockNote primitive: no document session, filesystem or separate editing engine. */
export function MemoRichText(props: MemoRichTextProps) {
  const initial = useMemo(() => parse(props.value, props.format), [])
  const current = useRef(props); current.current = props
  const dictionary = props.language.startsWith('zh') ? zh : en
  const editor = useCreateBlockNote({ schema, initialContent: initial.length ? initial : undefined, trailingBlock: false,
    dictionary: { ...dictionary, placeholders: { ...dictionary.placeholders, default: props.placeholder, emptyDocument: props.placeholder } } })
  const [link, setLink] = useState<string>(), [linkError, setLinkError] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const toolbar = (label: string, content: string, act: () => void) => <button type="button" aria-label={label} title={label} onMouseDown={event => event.preventDefault()} onClick={() => { editor.focus(); act() }}>{content}</button>
  const block = (type: 'bulletListItem' | 'checkListItem' | 'codeBlock' | 'paragraph') => { const current = editor.getTextCursorPosition().block; editor.updateBlock(current, { type: current.type === type ? 'paragraph' : type }) }
  useEffect(() => {
    const editable = root.current?.querySelector<HTMLElement>('[contenteditable=true]')
    editable?.setAttribute('role', 'textbox'); editable?.setAttribute('aria-label', props.label); editable?.setAttribute('aria-multiline', 'true')
    if (props.autoFocus) editor.focus()
  }, [editor, props.label])
  return <div ref={root} className="memo-rich-editor" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) props.onBlur?.() }}>
    <BlockNoteView editor={editor} theme={props.theme} slashMenu={false} sideMenu={false} formattingToolbar={false} linkToolbar={false} tableHandles={false} filePanel={false}
      onChange={() => current.current.onChange(editor.blocksToMarkdownLossy())} />
    <div className="memo-format-toolbar" role="toolbar" aria-label={props.t('Text formatting')}>
      {toolbar(props.t('Bold'), 'B', () => editor.toggleStyles({ bold: true }))}
      {toolbar(props.t('Italic'), 'I', () => editor.toggleStyles({ italic: true }))}
      {toolbar(props.t('Bulleted list'), '≡', () => block('bulletListItem'))}
      {toolbar(props.t('Checklist'), '☑', () => block('checkListItem'))}
      {toolbar(props.t('Code block'), '</>', () => block('codeBlock'))}
      {toolbar(props.t('Insert link'), '↗', () => { setLink(''); setLinkError(false) })}
      <span />
      {toolbar(props.t('Undo'), '↶', () => editor.undo())}
      {toolbar(props.t('Redo'), '↷', () => editor.redo())}
    </div>
    {link !== undefined && <form className="memo-link-form" onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setLink(undefined); editor.focus() } }} onSubmit={event => {
      event.preventDefault()
      if (!/^(https?:\/\/|mailto:)/i.test(link)) { setLinkError(true); return }
      editor.createLink(link, editor.getSelectedText() || link); setLink(undefined); editor.focus()
    }}><input autoFocus type="url" aria-label={props.t('Link URL')} value={link} onChange={event => setLink(event.target.value)} placeholder={props.t('Link URL')} /><button type="submit">{props.t('Insert link')}</button><button type="button" onClick={() => setLink(undefined)}>{props.t('Cancel')}</button>{linkError && <small role="alert">{props.t('Use an HTTP, HTTPS or email link.')}</small>}</form>}
  </div>
}
export function MemoRichContent({ text, format, onChange }: { text: string; format: 'plain' | 'markdown'; onChange?(text: string): void }) {
  const html = useMemo(() => {
    if (format === 'plain') { const element = document.createElement('div'); element.textContent = text; return element.innerHTML }
    const result = engine().blocksToHTMLLossy(parse(text, format))
    const safe = DOMPurify.sanitize(result, { ALLOWED_TAGS: ['p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'del', 'a', 'ul', 'ol', 'li', 'pre', 'code', 'blockquote', 'h1', 'h2', 'h3', 'h4', 'input', 'label', 'div', 'span'],
      ALLOWED_ATTR: ['href', 'type', 'checked', 'disabled', 'start'], ALLOW_DATA_ATTR: false })
    const template = document.createElement('template'); template.innerHTML = safe
    for (const input of template.content.querySelectorAll<HTMLInputElement>('input')) {
      if (input.type !== 'checkbox') { input.remove(); continue }
      input.disabled = !onChange
      input.closest('li')?.classList.add('memo-check-item')
      input.setAttribute('aria-label', input.closest('li')?.textContent?.trim() || text.slice(0, 80))
    }
    for (const link of template.content.querySelectorAll('a')) { link.target = '_blank'; link.rel = 'noopener noreferrer' }
    return template.innerHTML
  }, [text, format, !!onChange])
  return <div className="memo-rich-content" data-format={format} dangerouslySetInnerHTML={{ __html: html }} onClick={event => {
    const target = event.target as HTMLElement
    const anchor = target.closest('a')
    if (anchor && !/^(https?:\/\/|mailto:)/i.test(anchor.getAttribute('href') ?? '')) event.preventDefault()
    if (!(target instanceof HTMLInputElement) || target.type !== 'checkbox' || !onChange) return
    const index = [...event.currentTarget.querySelectorAll('input[type=checkbox]')].indexOf(target)
    const blocks = engine().tryParseMarkdownToBlocks(text)
    let cursor = 0
    const visit = (items: typeof blocks): typeof blocks => items.map(item => {
      const changed = item.type === 'checkListItem' && cursor++ === index ? { ...item, props: { ...item.props, checked: target.checked } } : item
      return { ...changed, children: visit(item.children) }
    })
    onChange(engine().blocksToMarkdownLossy(visit(blocks)))
  }} />
}
