import { EditorState } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import { defaultKeymap } from '@codemirror/commands'
import { languageSupport } from '../../src/client/languages.js'
import { liveMarkdown } from '../../src/client/markdown-live.js'
import { sourceScroll, retainSourceScroll } from '../../src/client/source-scroll.js'
import { captureSourceViewport, sourceViewport, type SourceViewport } from '../../src/client/source-viewport.js'

export function fixture(bom = true) {
  const parent = document.createElement('section'); document.body.append(parent)
  const text = (bom ? '\ufeff' : '') + '# First note\n\nOriginal prose.\n\n'
    + Array.from({ length: 100 }, (_, index) => 'Retained paragraph ' + index + '.\n\n').join('')
  const extensions = [sourceViewport, sourceScroll, languageSupport('note.md', 'markdown'), EditorView.lineWrapping,
    keymap.of(defaultKeymap), EditorState.readOnly.of(true), EditorView.editable.of(false),
    liveMarkdown({ path: 'note.md', fontFamily: 'system-ui', fontSize: 16, lineHeight: 1.65, text: key => key,
      resource: () => { throw new Error('This fixture contains no attachments.') } }),
    EditorView.theme({ '&': { height: '500px', width: '620px' }, '.cm-scroller': { overflow: 'auto' } })]
  const state = EditorState.create({ doc: text, extensions })
  let view = new EditorView({ parent, state })
  let saved: SourceViewport | undefined
  const events: unknown[] = []
  const geometry = () => {
    const bounds = view.scrollDOM.getBoundingClientRect()
    return { top: view.scrollDOM.scrollTop, contentHeight: view.scrollDOM.scrollHeight, viewport: view.viewport,
      headings: [...view.contentDOM.querySelectorAll('.cm-line')].filter(line => line.textContent?.includes('First note')).map(line => line.getBoundingClientRect().height),
      lines: [...view.contentDOM.querySelectorAll('.cm-line')].flatMap(line => {
        const rect = line.getBoundingClientRect()
        return rect.bottom > bounds.top && rect.top < bounds.top + 100
          ? [{ text: line.textContent, offset: rect.top - bounds.top, height: rect.height }] : []
      }) }
  }
  const frames = async (count = 12) => {
    for (let n = 0; n < count; n++) { await new Promise<void>(resolve => requestAnimationFrame(() => resolve())); events.push(geometry()) }
  }
  return {
    frames, snapshot: () => ({ ...geometry(), anchor: captureSourceViewport(view)?.saved }),
    save() { saved = captureSourceViewport(view); if (!saved?.saved) throw new Error('Missing visible source anchor.'); return saved.saved },
    async remount() {
      if (!saved) throw new Error('Save before restoring.')
      const state = view.state; view.destroy(); view = new EditorView({ parent, state, scrollTo: saved.effect })
      retainSourceScroll(view, saved.effect); await frames()
    },
    async move() {
      const other = document.createElement('section'); document.body.append(other)
      other.append(view.dom); await frames(); parent.append(view.dom); other.remove(); await frames()
    },
    async detach() { parent.remove(); await frames(2); document.body.append(parent); await frames() },
    async hide() { parent.style.display = 'none'; await frames(2); parent.style.display = ''; await frames() },
    evidence() { return events },
    destroy() { view.destroy(); parent.remove() },
  }
}
