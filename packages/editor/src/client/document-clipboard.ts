import { protectPassageLinks, restorePassageLinks } from './passage-clipboard.js'
import { normalizeOfficeHTML, type BlockNoteEditorOptions } from '@blocknote/core'
import DOMPurify from 'dompurify'
import { closeHistory } from 'prosemirror-history'
import { embeddedImage } from '../shared/embedded-image.js'
import { splitParagraphImages } from './document-html.js'
import { prepareTableImages } from './document-inline-images.js'
import { inlineImage, mapInlineImages } from '../shared/document-inline-images.js'
import type { Json } from '../shared/document.js'
import { resolveTableImage } from './document-table-image-intake.js'
import { clipboardImageDownloads } from './clipboard-images.js'
import type { DocumentEditor } from './document-blocks.js'
import type { DocumentSession } from './documents.js'

type Paste = NonNullable<BlockNoteEditorOptions<any, any, any>['pasteHandler']>

/** Retain maintained MIME priorities and Office normalization. External HTML
 * media is split before BlockNote's parser can discard inline pictures.
 */
export function documentPaste(notes: DocumentSession, target: { id: string; epoch: number; commentSlot?: number }): Paste {
  return ({ event, editor, defaultPasteHandler }) => {
    const data = event.clipboardData, selection = editor.prosemirrorState.selection
    if (!data || selection.$from.parent.type.spec.code && selection.$to.parent.type.spec.code
      || ['blocknote/html', 'vscode-editor-data', 'text/markdown'].some(type => data.types.includes(type))) return defaultPasteHandler()
    const source = data.getData('text/html')
    if (!source) return defaultPasteHandler()
    const template = document.createElement('template')
    template.innerHTML = normalizeOfficeHTML(source.replace(/\0+$/, ''))
    const links = protectPassageLinks(template.content)
    const resources = new Map<string, { source: string; placeholder: string; inline: boolean }>()
    const prefix = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7#rove-paste-' + crypto.randomUUID()
    for (const image of template.content.querySelectorAll('img')) {
      const url = image.getAttribute('src') ?? ''
      if (/^(data:|file:|https?:\/\/)/i.test(url)) {
        const token = prefix + '-' + resources.size, inline = !!image.closest('td,th')
        resources.set(token, { source: url, placeholder: inline ? 'rove-pending-image:' + crypto.randomUUID() : token, inline })
        image.setAttribute('src', token)
      }
      image.removeAttribute('srcset')
    }
    // Checkbox markers describe list state to the maintained parser; other
    // form controls have no document meaning and are excluded.
    for (const input of template.content.querySelectorAll('input')) {
      if (input.type !== 'checkbox') input.remove()
      else input.disabled = true
    }
    template.innerHTML = DOMPurify.sanitize(template.innerHTML, { FORBID_TAGS: ['iframe', 'object', 'embed', 'form', 'button'] })
    // Cell images must remain inline; splitting their paragraphs would lose
    // ordering around neighboring text and links in the maintained table parser.
    prepareTableImages(template.content)
    for (const element of template.content.querySelectorAll<HTMLElement>('[data-rove-inline-image]')) {
      const resource = resources.get(element.dataset.url ?? '')
      if (resource?.inline) element.dataset.url = resource.placeholder
    }
    splitParagraphImages(template.content)
    // Browser copies include inherited black/white text on each paragraph.
    // Let the receiving document theme own these neutral paragraph colors.
    for (const element of template.content.querySelectorAll<HTMLElement>('p, h1, h2, h3, h4, h5, h6, ul, ol')) {
      if (/^(black|white|rgb\(0, 0, 0\)|rgb\(255, 255, 255\))$/i.test(element.style.color)) element.style.removeProperty('color')
    }
    editor.prosemirrorView.dispatch(closeHistory(editor.prosemirrorState.tr))
    editor.pasteHTML(template.innerHTML)
    if (links.size) {
      // pasteHTML owns its upstream transaction. Collect afterward, then group
      // the URL restoration before the original history boundary closes.
      const updates: { id: string; content: typeof editor.document[number]['content'] }[] = []
      const restore = (blocks: typeof editor.document) => { for (const block of blocks) {
        const content = restorePassageLinks(block.content, links)
        if (JSON.stringify(content) !== JSON.stringify(block.content)) updates.push({ id: block.id, content })
        restore(block.children ?? [])
      } }
      restore(editor.document)
      if (updates.length) editor.transact(() => { for (const update of updates) editor.updateBlock(update.id, { content: update.content }) })
    }
    editor.prosemirrorView.dispatch(closeHistory(editor.prosemirrorState.tr))
    const inserted: { id: string; token: string; url: string; inline: boolean }[] = []
    const inlineResources = new Map([...resources.values()].filter(resource => resource.inline).map(resource => [resource.placeholder, resource.source]))
    const visit = (blocks: typeof editor.document) => { for (const block of blocks) {
      const token = String(block.props?.url ?? ''), resource = resources.get(token)
      if (block.type === 'image' && resource) inserted.push({ id: block.id, token, url: resource.source, inline: false })
      if (block.content) mapInlineImages(block.content as Json, props => {
        const url = inlineResources.get(props.url)
        if (url) inserted.push({ id: block.id, token: props.url, url, inline: true })
        return inlineImage(props)
      })
      visit(block.children ?? [])
    } }
    visit(editor.document)
    // Capture OS temporary files now; the original attachment owner below
    // tracks admission, stale targets, persistence and module-stop drainage.
    const local = inserted.some(image => /^file:/i.test(image.url))
      ? window.rove?.documents?.clipboardImages?.(source) ?? Promise.reject(new Error('Local clipboard images require the desktop app.'))
      : Promise.resolve([])
    void local.catch(() => undefined)
    const download = clipboardImageDownloads(notes)
    for (const [index, image] of inserted.entries()) {
      const resolve = (url: string) => {
        if (image.inline) resolveTableImage(editor as DocumentEditor, image.id, image.token, url)
        else if (editor.getBlock(image.id)?.props.url === image.token)
          editor.transact(tr => { tr.setMeta('addToHistory', false); editor.updateBlock(image.id, { props: { url } }) })
      }
      const remote = /^https?:\/\//i.test(image.url)
      const file = remote ? download(image.url).catch(error => {
        // Retain the authored source for the existing Image details / Download
        // retry action, including after restart. A removed occurrence stays removed.
        resolve(image.url); throw error
      }) : /^data:/i.test(image.url) ? Promise.resolve().then(() => embeddedImage(image.url, index)) : local.then(files => {
        const file = files.find(file => file.url === image.url)
        if (!file) throw new Error('The clipboard image is unavailable. Select the original file again.')
        return new File([new Uint8Array(file.data)], file.name, { type: file.mediaType })
      })
      void file.catch(() => undefined)
      void notes.uploadFile(file, { ...target, blockId: image.id, ...(image.inline ? { inlineUrl: image.token } : {}) }, resolve)
        .catch(() => { /* The original attachment owner presents the failure. */ })
    }
    return true
  }
}
