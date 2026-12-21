import { normalizeOfficeHTML } from '@blocknote/core'
import { EditorView } from '@codemirror/view'
import { syntaxTree } from '@codemirror/language'
import { documentAsset } from '../shared/media.js'
import { parseDocumentLink } from '../shared/document-links.js'
import { mapDocumentStrings, MAX_TRANSFER_BYTES } from '../shared/document-portability.js'
import { markdownResourceLink, workspaceAsset } from '../shared/markdown-resources.js'
import { embeddedImage } from '../shared/embedded-image.js'
import { clipboardImageDownloads } from './clipboard-images.js'
import { digest, previewDocumentImport, renderDocumentFile } from './document-transfer.js'
import type { EditorController, EditorSnapshot } from './controller.js'
import type { DocumentSession } from './documents.js'

/** Prepare clipboard content through the original import parser. Temporary OS
 * images use the desktop clipboard bridge; workspace assets use existing leases.
 * Web images use the existing anonymous Host download; ordinary links are kept. */
async function clipboardDocument(source: string, notes: DocumentSession, check: () => void) {
  if (new TextEncoder().encode(source).length > MAX_TRANSFER_BYTES) throw new Error('Clipboard content exceeds 64 MiB.')
  const template = document.createElement('template')
  template.innerHTML = normalizeOfficeHTML(source.replace(/\0+$/, ''))
  const resources = new Map<string, string>(), links = new Map<string, string>(), files = new Map<string, File>()
  const prefix = 'rove-paste-' + crypto.randomUUID()
  const download = clipboardImageDownloads(notes)
  let total = 0
  const images = ([...template.content.querySelectorAll('img')].some(image => /^file:/i.test(image.getAttribute('src') ?? ''))
    ? window.rove?.documents?.clipboardImages?.(source) ?? Promise.reject(new Error('Local clipboard images require the desktop app.'))
    : Promise.resolve([])).catch(() => { throw new Error('Some clipboard attachments are unavailable. Paste as plain text or copy the content again.') })
  void images.catch(() => undefined)
  for (const element of template.content.querySelectorAll('[src], [href]')) {
    element.removeAttribute('srcset')
    for (const attribute of ['src', 'href']) {
      const url = element.getAttribute(attribute)
      if (!url) continue
      if (attribute === 'href' && parseDocumentLink(url)) {
        const token = 'https://rove-link.invalid/' + crypto.randomUUID()
        links.set(token, url); element.setAttribute(attribute, token); continue
      }
      const webImage = element.tagName === 'IMG' && attribute === 'src' && /^https?:\/\//i.test(url)
      if (!webImage && !/^(data:|file:|rove-asset:|rove-file:)/i.test(url)) continue
      check()
      let path = resources.get(url)
      if (!path) {
        let file: File
        if (webImage) file = await download(url)
        else if (/^data:/i.test(url)) file = embeddedImage(url, files.size)
        else if (/^file:/i.test(url)) {
          const entry = (await images).find(value => value.url === url)
          if (!entry) throw new Error('The clipboard image is unavailable. Select the original file again.')
          file = new File([new Uint8Array(entry.data)], entry.name, { type: entry.mediaType })
        } else {
          const asset = documentAsset(url) ?? workspaceAsset(url)
          if (!asset) throw new Error('Unsupported document resource URL.')
          const lease = notes.acquireFileBlob(url)
          try {
            const blob = await lease.blob
            if (blob.size + total > MAX_TRANSFER_BYTES) throw new Error('Clipboard content exceeds 64 MiB.')
            if (documentAsset(url) && await digest(new Uint8Array(await blob.arrayBuffer())) !== asset.path.split('/').at(-2)) throw new Error('The local attachment has changed.')
            file = new File([blob], asset.name, { type: asset.mediaType })
          } finally { lease.release() }
        }
        check()
        if ((total += file.size) > MAX_TRANSFER_BYTES) throw new Error('Clipboard content exceeds 64 MiB.')
        // Companion files cannot be mistaken for a second import document.
        path = prefix + '-' + files.size + '.bin'
        resources.set(url, path); files.set(path, file)
      }
      element.setAttribute(attribute, path)
    }
  }
  // BlockNote's external HTML also carries resource props in data attributes.
  // Keep those in sync with src/href so the importer cannot restore an unstaged
  // workspace URL when a user pastes before portable-copy preparation finishes.
  for (const element of template.content.querySelectorAll('*')) for (const attribute of element.attributes) {
    const path = resources.get(attribute.value)
    if (path) attribute.value = path
  }
  const companions = [...files].map(([path, file]) => new File([file], path, { type: file.type }))
  const result = await previewDocumentImport([new File([template.innerHTML], 'clipboard.html', { type: 'text/html' }), ...companions], { clipboard: true })
  check()
  if (result.missing.length) throw new Error('Some clipboard attachments are unavailable. Paste as plain text or copy the content again.')
  for (const [url, file] of result.attachments) result.attachments.set(url, files.get(file.name) ?? file)
  result.document = mapDocumentStrings(result.document, value => links.get(value) ?? value)
  return result
}

/** Both Markdown writing surfaces share conversion, local resource ownership
 * and exact destination checks. The caller retains its own source/history. */
export async function prepareMarkdownClipboard(source: string, notes: DocumentSession, path: string, check: () => void, apply: (text: string) => void | Promise<void>) {
  check()
  const imported = await clipboardDocument(source, notes, check)
  check()
  await notes.withImportedDocument(imported.document, imported.attachments, async document => {
    check()
    const replacements = new Map<string, string>()
    mapDocumentStrings(document, value => {
      const asset = documentAsset(value)
      if (asset) replacements.set(value, markdownResourceLink(path, asset.path, '', false).slice(3, -1))
      return value
    })
    let text = await renderDocumentFile(document, 'markdown', replacements, false)
    if (document.blocks.length === 1 && document.blocks[0]!.type === 'paragraph' && !document.blocks[0]!.children?.length) text = text.replace(/\n+$/, '')
    check()
    await apply(text)
  })
}

/** Own only rich paste on the actual Markdown writing surface. The existing
 * controller owns insertion, disk observation, autosave and one complete undo. */
export function markdownClipboard(area: HTMLElement, editor: EditorController, notes: DocumentSession, status: (busy: boolean, error?: string) => void) {
  let live = true, generation = 0, plain = false
  let pending: EditorSnapshot | undefined, invalid = false
  const changed = (expected: EditorSnapshot) => {
    const state = editor.getSnapshot()
    return !state.active || state.reading || state.busy || state.documentId !== expected.documentId || state.revision !== expected.revision || state.path !== expected.path || state.from !== expected.from || state.to !== expected.to
  }
  const unsubscribe = editor.subscribe(() => { if (pending && changed(pending)) invalid = true })
  const keydown = (event: KeyboardEvent) => { plain = (event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'v' }
  const keyup = () => { plain = false }
  const paste = (event: ClipboardEvent) => {
    const data = event.clipboardData, target = event.target
    if (!data || event.defaultPrevented || !(target instanceof Element) || !target.closest('.cm-content') || target.closest('input, textarea, [contenteditable=false]')) return
    // A newer paste, including plain text or a file, supersedes unfinished HTML
    // preparation and dismisses its error. Original disk errors remain visible.
    const current = ++generation
    pending = undefined; status(false, '')
    if (plain || data.types.some(type => ['vscode-editor-data', 'text/markdown'].includes(type))) return
    const expected = editor.getSnapshot(), html = data.getData('text/html')
    if (!html || expected.language !== 'markdown' || !expected.path) return
    const view = EditorView.findFromDOM(target as HTMLElement)
    if (view) for (let node = syntaxTree(view.state).resolveInner(expected.from, -1); node; node = node.parent!) {
      if (['FencedCode', 'CodeBlock', 'InlineCode'].includes(node.name) && expected.to <= node.to) return
    }
    event.preventDefault(); event.stopPropagation()
    pending = expected; invalid = false
    const check = () => {
      if (!live || current !== generation || !area.isConnected || !area.checkVisibility()) throw new DOMException('Clipboard preparation cancelled.', 'AbortError')
      if (invalid || changed(expected))
        throw new Error('The document or insertion point changed. Paste again at the new position.')
    }
    status(true, '')
    void (async () => {
      await prepareMarkdownClipboard(html, notes, expected.path, check, async text => {
        await editor.insertConvertedFragment(text, expected, async () => { check() }, check)
      })
      if (live && current === generation) { pending = undefined; status(false) }
    })().catch(error => {
      if (live && current === generation) { pending = undefined; status(false, error instanceof DOMException && error.name === 'AbortError' ? '' : error instanceof Error ? error.message : String(error)) }
    })
  }
  area.addEventListener('keydown', keydown, true)
  area.addEventListener('keyup', keyup, true)
  area.addEventListener('paste', paste, true)
  return () => { live = false; generation++; unsubscribe(); area.removeEventListener('keydown', keydown, true); area.removeEventListener('keyup', keyup, true); area.removeEventListener('paste', paste, true) }
}
