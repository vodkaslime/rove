import { createExtension, selectedFragmentToHTML } from '@blocknote/core'
import { FormattingToolbarExtension } from '@blocknote/core/extensions'
import { closeHistory } from 'prosemirror-history'
import { AllSelection, TextSelection } from 'prosemirror-state'
import type { DocumentSession } from './documents.js'

const limit = 64 * 1024 * 1024
const local = (value: string) => /^(rove-asset:|rove-file:)/.test(value)

/** Read the selected assets through their original resource leases. Serialized
 * external HTML becomes self-contained; the internal clipboard stays exact.
 */
export async function portableClipboardHtml(html: string, notes: Pick<DocumentSession, 'acquireFileBlob'>, signal: AbortSignal) {
  const template = document.createElement('template'); template.innerHTML = html
  const urls = new Set<string>()
  for (const element of template.content.querySelectorAll('[src], [href], [poster]')) for (const attribute of ['src', 'href', 'poster']) {
    const value = element.getAttribute(attribute); if (value && local(value)) urls.add(value)
  }
  if (!urls.size) return undefined
  const attributes = [...template.content.querySelectorAll('*')].flatMap(element => [...element.attributes])
  const occurrences = new Map<string, number>()
  for (const attribute of attributes) if (urls.has(attribute.value)) occurrences.set(attribute.value, (occurrences.get(attribute.value) ?? 0) + 1)
  const replacements = new Map<string, string>(); let bytes = new TextEncoder().encode(html).length
  for (const url of urls) {
    signal.throwIfAborted()
    const lease = notes.acquireFileBlob(url)
    try {
      const blob = await lease.blob; signal.throwIfAborted()
      // Count every occurrence before expanding repeated references into data
      // URLs. A single shared file can otherwise produce unbounded output.
      if ((bytes += (Math.ceil(blob.size / 3) * 4 + blob.type.length + 32) * occurrences.get(url)!) > limit) throw new Error('Clipboard content exceeds 64 MiB.')
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader(), stop = () => reader.abort()
        const finish = () => signal.removeEventListener('abort', stop)
        reader.onload = () => { finish(); resolve(String(reader.result)) }
        reader.onerror = () => { finish(); reject(reader.error ?? new Error('The clipboard image could not be read.')) }
        reader.onabort = () => { finish(); reject(new DOMException('Clipboard preparation cancelled.', 'AbortError')) }
        signal.addEventListener('abort', stop, { once: true }); reader.readAsDataURL(blob)
      })
      replacements.set(url, data)
    } finally { lease.release() }
  }
  signal.throwIfAborted()
  for (const attribute of attributes) {
    const value = replacements.get(attribute.value)
    if (value) attribute.value = value
  }
  return template.innerHTML
}

export function documentCopy(notes: DocumentSession, target: { id: string; epoch: number; clipboardOwner?: string }, slot: number,
  canCut: () => boolean = () => notes.canEditModuleBlock(target.id, target.epoch, slot)) {
  return createExtension(({ editor }) => ({ key: 'roveDocumentClipboard', mount({ dom, signal }) {
    let active: AbortController | undefined
    const selectAll = (event: KeyboardEvent) => {
      if (event.isComposing || event.altKey || event.shiftKey || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'a'
        || !(event.target instanceof Element) || event.target.closest('input, textarea, table, [contenteditable=false]')) return
      const { selection, doc, tr } = editor.prosemirrorState
      if (selection instanceof AllSelection) { event.preventDefault(); event.stopImmediatePropagation(); return }
      if (!(selection instanceof TextSelection) || selection.empty) return
      for (let depth = 1; depth <= selection.$from.depth; depth++) if (selection.$from.node(depth).type.spec.tableRole) return
      // Retain upstream's first press (select the current block). Its second
      // press uses a TextSelection which cannot include trailing media. Select
      // the complete original document after a full block or multi-block range.
      const same = selection.$from.sameParent(selection.$to)
      if (same && (selection.$from.parentOffset !== 0 || selection.$to.parentOffset !== selection.$to.parent.content.size)) return
      event.preventDefault(); event.stopImmediatePropagation()
      editor.prosemirrorView.dispatch(tr.setSelection(new AllSelection(doc)))
    }
    const copy = (event: ClipboardEvent) => {
      if (!window.rove?.documents?.completeClipboard || !event.clipboardData || editor.prosemirrorState.selection.empty) return
      const selection = window.getSelection()
      const focus = selection?.focusNode instanceof Element ? selection.focusNode : selection?.focusNode?.parentElement
      if (selection && !selection.isCollapsed && focus?.closest('[contenteditable=false]')) return
      const payload = selectedFragmentToHTML(editor.prosemirrorView, editor)
      // Retain the selection for retry, but leave clipboard feedback readable.
      editor.getExtension(FormattingToolbarExtension)?.store.setState(false)
      if (!/rove-(?:asset|file):/.test(payload.externalHTML)) return
      const cut = event.type === 'cut' && editor.isEditable
      // An unavailable origin must not fall through to the upstream immediate
      // cut while its retained view is still mounted and editable.
      if (cut && !canCut()) { event.preventDefault(); event.stopImmediatePropagation(); return }
      event.preventDefault(); event.stopImmediatePropagation()
      active?.abort(); const controller = active = new AbortController(), token = crypto.randomUUID()
      const stop = () => controller.abort(); signal.addEventListener('abort', stop, { once: true })
      const captured = editor.prosemirrorState, bookmark = captured.selection.getBookmark()
      event.clipboardData.clearData()
      event.clipboardData.setData('blocknote/html', payload.clipboardHTML)
      event.clipboardData.setData('text/html', payload.externalHTML + '<!--rove-copy:' + token + '-->')
      event.clipboardData.setData('text/plain', payload.markdown)
      void notes.prepareClipboard(target, token, async () => {
        const html = await portableClipboardHtml(payload.externalHTML, notes, controller.signal)
        controller.signal.throwIfAborted()
        if (!html || !await window.rove.documents.completeClipboard({ token, html })) return 'cancelled'
        if (cut) {
          // Workspace navigation can hide a retained canvas before its original
          // module disposer runs. Hidden views must not complete delayed cuts.
          if (controller.signal.aborted || !dom.isConnected || !dom.checkVisibility() || !canCut() || !editor.isEditable) return 'cancelled'
          if (!editor.prosemirrorState.doc.eq(captured.doc)) return 'changed'
          const transaction = closeHistory(editor.prosemirrorState.tr)
          editor.prosemirrorView.dispatch(transaction.setSelection(bookmark.resolve(transaction.doc)).deleteSelection())
          editor.prosemirrorView.dispatch(closeHistory(editor.prosemirrorState.tr))
        }
        return 'copied'
      }).finally(() => { signal.removeEventListener('abort', stop); if (active === controller) active = undefined })
    }
    dom.addEventListener('copy', copy, { capture: true, signal })
    dom.addEventListener('cut', copy, { capture: true, signal })
    dom.addEventListener('keydown', selectAll, { capture: true, signal })
    return () => active?.abort()
  } }))()
}
