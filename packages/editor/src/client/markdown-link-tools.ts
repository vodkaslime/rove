import { autocompletion, type CompletionContext } from '@codemirror/autocomplete'
import { syntaxTree } from '@codemirror/language'
import type { EditorState } from '@codemirror/state'
import { isolateHistory } from '@codemirror/commands'
import { EditorView, hoverTooltip, keymap, placeholder } from '@codemirror/view'
import { markdownBlockCompletion, markdownCompletionTheme, type MarkdownBlockActions } from './markdown-block-menu.js'
import { markdownReferences, markdownGfmTree, markdownLinkText, type MarkdownReference, type LibraryLinkPreview } from '../shared/markdown-links.js'
import { frontmatterRegion } from '../shared/markdown-metadata.js'
import type { NoteSummary } from '../shared/document.js'
import { markdownResourcePath } from '../shared/markdown-resources.js'

export const linkMessages = [
  'Create and open note',
  'This note does not exist yet.',
  'The library could not be fully checked. Resolve its warnings before creating a linked note.',
  'Trash could not be fully checked. Open Trash before creating a linked note.',
  'This note is in Trash. Restore it from Trash instead of creating a replacement.',
  'Library folders changed. Preview the link again.',
  'The linked destination changed. Open the link again.',
  'The document changed. Open the link again before creating its note.',
  'File organization is unavailable for this filesystem.',
  'File organization does not follow symbolic links.',
  'Choose a document folder.',
  'A file or folder already exists at that location.',
  'The current filesystem policy does not allow this change.',
  'Choose a valid location inside this workspace.',
  'Choose a Markdown file location in the document library.',
] as const

export function markdownReferenceAt(source: string, position: number) {
  return markdownReferences(source, markdownGfmTree(source)).find(link => position >= link.from && position <= link.to)
}

export function markdownLinkTools(options: {
  blockActions?: MarkdownBlockActions;
  path: string; search(query: string): Promise<NoteSummary[]>;
  resolve(link: Pick<MarkdownReference, 'href' | 'wiki'>): Promise<LibraryLinkPreview>;
  follow(position: number, view: EditorView, createPath?: string): void; text(key: string): string;
}) {
  const completion = async (context: CompletionContext) => {
    const match = context.matchBefore(/\[\[[^\]\r\n]*$/)
    if (!match || match.text.length > 1000) return null
    for (let node = syntaxTree(context.state).resolveInner(match.from, 1); node; node = node.parent!)
      if (/Code|HTML|Image|Link/.test(node.name)) return null
    if (match.from < frontmatterRegion(context.state.doc.toString()).end) return null
    const query = match.text.slice(2).trim()
    // Concurrent reads share the original Host catalog scan.
    const [notes, missing] = await Promise.all([options.search(match.text.slice(2)),
      query && !/[#|\[\]]/.test(query) ? options.resolve({ href: query, wiki: true }).catch(() => undefined) : undefined,
    ])
    if (context.aborted) return null
    const candidates = notes.map(note => ({
      label: note.title || options.text('Untitled'), displayLabel: note.title ? undefined : (state: EditorState) => state.phrase('Untitled'), detail: note.path, type: 'text',
      apply(view: EditorView, _completion: unknown, from: number, to: number) {
        const text = markdownLinkText(options.path, note), closing = view.state.doc.sliceString(to, to + 2) === ']]' ? 2 : 0
        view.dispatch({ changes: { from, to: to + closing, insert: text }, selection: { anchor: from + text.length }, annotations: isolateHistory.of('full'), userEvent: 'input.complete' })
      },
    }))
    if (missing?.kind === 'missing') candidates.push({ label: options.text('Create and open note'), displayLabel: (state: EditorState) => state.phrase('Create and open note'), detail: missing.path, type: 'text',
      apply(view: EditorView, _completion: unknown, from: number, to: number) {
        if (view.state.readOnly) return
        const text = '[[' + query + ']]', closing = view.state.doc.sliceString(to, to + 2) === ']]' ? 2 : 0
        view.dispatch({ changes: { from, to: to + closing, insert: text }, selection: { anchor: from + text.length }, annotations: isolateHistory.of('full'), userEvent: 'input.complete' })
        options.follow(from + 2, view, missing.path)
      },
    })
    return { from: match.from, filter: false, options: candidates }
  }
  // [[ is an explicit link request. A visible candidate must accept Enter even
  // during CodeMirror's default 75ms guard for incidental automatic suggestions.
  return [placeholder(view => { const hint = document.createElement('span'); hint.textContent = view.state.readOnly ? '' : options.text('Type / on an empty line to insert a block.'); return hint }), markdownCompletionTheme,
    autocompletion({ override: [markdownBlockCompletion(options.text, options.blockActions), completion], icons: false, interactionDelay: 0 }), keymap.of([{ key: 'Mod-Enter', run: view => {
    const at = view.state.selection.main.head
    if (!markdownReferenceAt(view.state.doc.toString(), at)) return false
    options.follow(at, view); return true
  } }]), EditorView.domEventHandlers({ mousedown(event, view) {
    if (!(event.ctrlKey || event.metaKey) || event.button !== 0) return false
    const position = view.posAtCoords({ x: event.clientX, y: event.clientY })
    if (position === null || !markdownReferenceAt(view.state.doc.toString(), position)) return false
    event.preventDefault(); options.follow(position, view); return true
  } }), hoverTooltip(async (view, position) => {
    const link = markdownReferenceAt(view.state.doc.toString(), position)
    if (!link) return null
    if (!link.wiki && /^https?:\/\//i.test(link.href)) return { pos: position, end: link.to, above: true, create() {
      const dom = document.createElement('section'), address = document.createElement('span'), open = document.createElement('button')
      dom.className = 'rove-markdown-link-preview'; dom.setAttribute('aria-label', options.text('Web link')); dom.setAttribute('role', 'region')
      address.textContent = link.href; open.type = 'button'; open.textContent = options.text('Open in browser'); open.onclick = () => options.follow(link.from, view)
      dom.append(address, open); return { dom }
    } }
    const file = markdownResourcePath(options.path, link.href, link.wiki)
    if (file) return { pos: position, end: link.to, above: true, create() {
      const dom = document.createElement('section'), open = document.createElement('button')
      dom.className = 'rove-markdown-link-preview'; dom.setAttribute('aria-label', options.text('Linked file')); dom.setAttribute('role', 'region')
      const name = document.createElement('strong'); name.textContent = file.split('/').at(-1)!
      open.type = 'button'; open.textContent = options.text('Open'); open.onclick = () => options.follow(link.from, view)
      dom.append(name, open); return { dom }
    } }
    let preview: LibraryLinkPreview | undefined, error = ''
    try { preview = await options.resolve(link) } catch (reason) { error = reason instanceof Error ? reason.message : String(reason) }
    return { pos: position, end: link.to, above: true, create() {
      const dom = document.createElement('section'); dom.className = 'rove-markdown-link-preview'; dom.setAttribute('aria-label', options.text('Linked document')); dom.setAttribute('role', 'region')
      if (preview?.kind === 'existing') {
        const target = preview.target
        const title = document.createElement('strong'), excerpt = document.createElement('p'), path = document.createElement('small'), open = document.createElement('button')
        title.textContent = target.summary.title || options.text('Untitled'); excerpt.textContent = target.summary.excerpt || options.text('This document is empty.'); path.textContent = target.summary.path
        open.type = 'button'; open.textContent = options.text('Open document'); open.onclick = () => options.follow(link.from, view)
        dom.append(title, excerpt, path, open)
      } else if (preview?.kind === 'missing') {
        const path = preview.path, message = document.createElement('p'), location = document.createElement('small'), create = document.createElement('button')
        message.textContent = options.text('This note does not exist yet.'); location.textContent = path
        create.type = 'button'; create.textContent = options.text('Create and open note'); create.onclick = () => options.follow(link.from, view, path)
        dom.append(message, location, create)
      } else { const message = document.createElement('p'); message.setAttribute('role', 'alert'); message.textContent = options.text(error); dom.append(message) }
      return { dom }
    } }
  }, { hoverTime: 400 }), EditorView.theme({
    '.rove-markdown-link-preview': { display: 'flex', flexDirection: 'column', gap: '8px', padding: '12px', maxWidth: 'min(320px, 75vw)', font: '13px/1.5 system-ui', overflowWrap: 'anywhere', color: 'var(--dsw-alias-label-primary)', background: 'var(--dsw-alias-bg-base)' },
    '.rove-markdown-link-preview p': { margin: '0', whiteSpace: 'pre-wrap', maxHeight: '9em', overflow: 'hidden' }, '.rove-markdown-link-preview small': { color: 'var(--dsw-alias-label-secondary)' },
    '.rove-markdown-link-preview button': { alignSelf: 'flex-start', border: '0', background: 'transparent', color: 'var(--dsw-alias-brand-primary)', cursor: 'pointer', padding: '4px 0' },
  })]
}
