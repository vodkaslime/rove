import { useEffect, useRef, useState } from 'react'
import { useEditorState } from '@blocknote/react'
import type { Translate } from '@rove/runtime/i18n'
import type { DocumentEditor } from './document-blocks.js'
import { WritingToolbar, type WritingStyle } from './writing-toolbar.js'
import { WritingInsertMenu, type WritingInsertItem } from './writing-insert-menu.js'
import { allowedDocumentHref } from './document-link-policy.js'
import css from './editor.module.css'

const blockTypes = { paragraph: 'paragraph', h1: 'heading', h2: 'heading', h3: 'heading', bullet: 'bulletListItem', number: 'numberedListItem', check: 'checkListItem', quote: 'quote' } as const
export function DocumentWritingToolbar({ editor, t, disabled, items }: { editor: DocumentEditor; t: Translate; disabled: boolean; items: WritingInsertItem[] }) {
  const state = useEditorState({ editor, selector: ({ editor }) => {
    const blocks = editor.getSelection()?.blocks ?? [editor.getTextCursorPosition().block]
    const styles = editor.getActiveStyles()
    const types = blocks.map(block => block.type === 'heading' ? 'h' + block.props.level : Object.entries(blockTypes).find(([, type]) => type === block.type)?.[0] ?? '')
    return { style: types.every(type => type === types[0]) ? types[0]! : '', bold: !!styles.bold, italic: !!styles.italic,
      blockDisabled: blocks.some(block => !Object.values(blockTypes).includes(block.type as typeof blockTypes[WritingStyle])),
      inlineDisabled: !editor.prosemirrorState.selection.$from.parent.inlineContent || editor.prosemirrorState.selection.$from.parent.type.spec.code === true,
      insertDisabled: editor.prosemirrorState.selection.$from.parent.type.isInGroup('tableContent') }
  } })
  const [link, setLink] = useState<ReturnType<typeof editorSnapshot>>()
  const focus = () => { if (editor.domElement?.isConnected) editor.focus() }
  const setStyle = (style: WritingStyle) => {
    if (disabled || !editor.isEditable) return
    focus()
    editor.transact(() => {
      for (const block of editor.getSelection()?.blocks ?? [editor.getTextCursorPosition().block]) {
        if (style === 'h1' || style === 'h2' || style === 'h3') editor.updateBlock(block, { type: 'heading', props: { level: Number(style.slice(1)) as 1 | 2 | 3 } })
        else editor.updateBlock(block, { type: blockTypes[style] })
      }
    })
  }
  return <><WritingToolbar t={t} {...state} disabled={disabled} setStyle={setStyle} focus={focus}
    format={kind => { if (!disabled && editor.isEditable) { focus(); editor.toggleStyles({ [kind]: true }) } }}
    link={() => setLink(editorSnapshot(editor))} insert={<WritingInsertMenu t={t} items={items} disabled={disabled || state.insertDisabled} />} />
    {link && <DocumentWritingLink editor={editor} capture={link} t={t} close={() => { setLink(undefined); requestAnimationFrame(focus) }} />}
  </>
}
function editorSnapshot(editor: DocumentEditor) {
  const state = editor.prosemirrorState, link = editor.getLinkMarkAtPos(state.selection.from)
  return { state, href: link?.href ?? '', text: link?.text ?? editor.getSelectedText() }
}
function DocumentWritingLink({ editor, capture, t, close }: { editor: DocumentEditor; capture: ReturnType<typeof editorSnapshot>; t: Translate; close(): void }) {
  const dialog = useRef<HTMLDialogElement>(null), [href, setHref] = useState(capture.href), [text, setText] = useState(capture.text)
  const [error, setError] = useState<'The link target changed. Close this panel and try again.' | 'Enter a supported web address or local document link.'>()
  useEffect(() => { dialog.current?.showModal() }, [])
  return <dialog ref={dialog} className={`${css.fileDestination} ${css.linkDialog}`} aria-label={t(capture.href ? 'Edit link' : 'Insert link')}
    onKeyDown={event => { if (event.key === 'Escape' && event.nativeEvent.isComposing) event.preventDefault() }}
    onCancel={event => { event.preventDefault(); close() }}>
    <header><strong>{t(capture.href ? 'Edit link' : 'Insert link')}</strong><button type="button" aria-label={t('Close editor panel')} onClick={close}>×</button></header>
    <form onSubmit={event => {
      event.preventDefault()
      if (!allowedDocumentHref(href.trim()) || /[\u0000-\u001f\u007f]/.test(href)) { setError('Enter a supported web address or local document link.'); return }
      if (!editor.isEditable || editor.prosemirrorState.doc !== capture.state.doc || !editor.prosemirrorState.selection.eq(capture.state.selection)) { setError('The link target changed. Close this panel and try again.'); return }
      editor.focus()
      if (capture.href) editor.editLink(href.trim(), text || capture.text || href.trim(), capture.state.selection.from)
      else editor.createLink(href.trim(), text === capture.text && text ? undefined : text || href.trim())
      close()
    }}>
      <label>{t('Link URL')}<input autoFocus required maxLength={4096} value={href} onChange={event => { setHref(event.target.value); setError(undefined) }} /></label>
      <label>{t('Link text')}<input maxLength={65536} value={text} onChange={event => setText(event.target.value)} /></label>
      {error && <p role="alert">{t(error)}</p>}
      <footer><button type="button" onClick={close}>{t('Cancel')}</button><button disabled={!href.trim()}>{t('Apply link')}</button></footer>
    </form>
  </dialog>
}
