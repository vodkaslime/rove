import { type CompletionSource } from '@codemirror/autocomplete'
import { isolateHistory } from '@codemirror/commands'
import { ensureSyntaxTree } from '@codemirror/language'
import { EditorState, Text, type TransactionSpec } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { frontmatterRegion } from '../shared/markdown-metadata.js'
import { markdownTechnical } from '../shared/markdown-technical.js'
import type { SourceReplacement } from '../shared/source-attachments.js'
import { markdownContainerLine, markdownContainerInsertion } from '../shared/markdown-container-insertion.js'

export const markdownInsertBlocks = [
  { id: 'h1', label: 'Heading 1', keywords: 'heading title h1', source: '# ', caret: 2 },
  { id: 'h2', label: 'Heading 2', keywords: 'heading subtitle h2', source: '## ', caret: 3 },
  { id: 'h3', label: 'Heading 3', keywords: 'heading h3', source: '### ', caret: 4 },
  { id: 'h4', label: 'Heading 4', keywords: 'heading h4', source: '#### ', caret: 5 },
  { id: 'h5', label: 'Heading 5', keywords: 'heading h5', source: '##### ', caret: 6 },
  { id: 'h6', label: 'Heading 6', keywords: 'heading h6', source: '###### ', caret: 7 },
  { id: 'bullet', label: 'Bulleted list', keywords: 'bullet unordered list', source: '- ', caret: 2 },
  { id: 'number', label: 'Numbered list', keywords: 'number ordered list', source: '1. ', caret: 3 },
  { id: 'check', label: 'Checklist', keywords: 'check todo task list checkbox', source: '- [ ] ', caret: 6 },
  { id: 'quote', label: 'Block quote', keywords: 'quote quotation', source: '> ', caret: 2 },
  { id: 'divider', label: 'Divider', keywords: 'divider separator horizontal rule', source: '***', caret: 5, closed: true },
  { id: 'code', label: 'Code block', keywords: 'code fence snippet', source: '```\n\n```', caret: 4, closed: true },
  { id: 'table', label: 'Insert table', keywords: 'table grid', source: '|   |   |\n| --- | --- |\n|   |   |', caret: 2, closed: true },
  { id: 'math', label: 'Math formula', keywords: 'math formula equation latex', source: '$$\n\n$$', caret: 3, closed: true },
  { id: 'mermaid', label: 'Mermaid diagram', keywords: 'mermaid diagram flowchart', source: '```mermaid\nflowchart LR\n  A --> B\n```', caret: 10, closed: true },
] as const
const actions = [
  { id: 'attachments', label: 'Insert attachments', keywords: 'attachment file image photo picture audio video pdf media' },
  { id: 'link', label: 'Insert link', keywords: 'link url note document wiki' },
  { id: 'web', label: 'Link card', keywords: 'web card bookmark embed website' },
  { id: 'embed', label: 'Embed document', keywords: 'embed transclude reference document note heading passage block' },
  { id: 'fragment', label: 'Insert fragment', keywords: 'fragment reusable reuse snippet' },
] as const
export type MarkdownBlockAction = typeof actions[number]['id']
export interface MarkdownBlockActions {
  available(action: MarkdownBlockAction, view: EditorView): boolean;
  run(action: MarkdownBlockAction, view: EditorView, replace: SourceReplacement): void;
}
export const blockMenuMessages = [...markdownInsertBlocks.map(block => block.label), ...actions.map(action => action.label), 'Completions', 'Type / on an empty line to insert a block.'] as const

/** Only an empty content line is a request. Explicit list/quote containers
 * retain their markers; paths, literals and lazy continuations remain input. */
export function markdownBlockRequest(state: EditorState, position = state.selection.main.head) {
  if (state.readOnly || !state.facet(EditorView.editable) || state.selection.ranges.length !== 1
    || !state.selection.main.empty || position !== state.selection.main.head) return null
  const line = state.doc.lineAt(position), before = line.text.slice(0, position - line.from)
  const match = /\/([\p{L}\p{N} _-]{0,80})$/u.exec(before)
  if (!match || !/^[ ]*$/.test(line.text.slice(position - line.from))) return null
  const slash = line.from + match.index, tree = ensureSyntaxTree(state, line.to, 30)
  if (!tree || slash < frontmatterRegion(state.doc.toString()).end) return null
  const node = tree.resolveInner(slash, 1)
  let nested = false, outer = node
  for (let current = node; current; current = current.parent!) {
    if (/Code|HTML|Comment|Link|Image|Table|Heading/.test(current.name)) return null
    if (current.name === 'ListItem' || current.name === 'Blockquote') { nested = true; outer = current }
  }
  const container = nested ? markdownContainerLine(state.doc.toString(), slash, node) : null
  if (nested && !container) return null
  // A new block ends lazy paragraphs. Do not silently move subsequent prose
  // out of its authored container when only the slash line is being replaced.
  if (container) for (let current = node; current; current = current.parent!) {
    if (current.name !== 'Paragraph' && current.name !== 'Task') continue
    for (let number = line.number + 1; number <= state.doc.lineAt(current.to).number; number++)
      if (!state.doc.line(number).text.startsWith(container.continuation)) return null
    break
  }
  if (!nested && !/^(?:\ufeff)? {0,3}$/.test(before.slice(0, match.index))) return null
  if (line.from && before.startsWith('\ufeff')) return null
  const from = nested ? slash : line.from + Number(before.startsWith('\ufeff'))
  // CodeMirror's Markdown grammar does not classify dollar math. Guard its
  // top-level fences without reparsing a complete long note on every key.
  const source = state.doc.toString()
  if (nested) {
    const passage = source.slice(outer.from, outer.to)
    if (passage.includes('$') && (passage.length > 32768 || markdownTechnical(passage).some(entry => slash - outer.from >= entry.from && slash - outer.from < entry.to))) return null
  }
  let fence = 0
  for (const match of source.slice(0, slash).matchAll(/^(?:\ufeff)? {0,3}(\${2,})([^$\n]*)$/gm)) {
    if (fence) { if (match[1]!.length >= fence && !match[2]!.trim()) fence = 0; continue }
    let literal = false
    for (let node = tree.resolveInner(match.index! + match[0].indexOf('$'), 1); node; node = node.parent!)
      if (/Code|HTML|Comment|List|Blockquote|Table/.test(node.name)) literal = true
    if (!literal) fence = match[1]!.length
  }
  if (fence) return null
  // Inline math can span ordinary source lines. Its original parser owns those
  // semantics. A very large dollar-bearing paragraph defers completion rather
  // than synchronously parsing unbounded input or replacing uncertain syntax.
  for (let node = tree.resolveInner(slash, 1); node; node = node.parent!) if (node.name === 'Paragraph') {
    const paragraph = state.doc.sliceString(node.from, node.to)
    if (paragraph.includes('$') && (paragraph.length > 32768 || markdownTechnical(paragraph).some(entry => slash - node.from >= entry.from && slash - node.from < entry.to))) return null
    break
  }
  return { from, to: line.to, slash, query: match[1]!.trim().toLocaleLowerCase(), line, container }
}

export function markdownBlockTransaction(state: EditorState, id: string, expectedSlash: number, expectedQuery: string): TransactionSpec | null {
  const request = markdownBlockRequest(state), block = markdownInsertBlocks.find(block => block.id === id)
  if (!request || !block || request.slash !== expectedSlash || request.query !== expectedQuery) return null
  const { line, from, to, container } = request
  if (container) {
    const { insert, position } = markdownContainerInsertion(container, block.source, 'closed' in block,
      state.doc.sliceString(to), block.id === 'divider' ? undefined : block.caret)
    return { changes: { from, to, insert: Text.of(insert.split('\n')) }, selection: { anchor: from + position },
      scrollIntoView: true, annotations: isolateHistory.of('full'), userEvent: 'input.complete' }
  }
  const prefix = line.number > 1 && state.doc.line(line.number - 1).text.trim() ? '\n' : ''
  // Keep an editable paragraph after a closed block, as the original table
  // command does. Typing at an EOF replacement widget must not join its source
  // delimiter or last row. Existing line breaks already supply this boundary.
  const followingBreaks = /^\n*/.exec(state.doc.sliceString(to, Math.min(to + 2, state.doc.length)))![0].length
  const suffix = 'closed' in block ? '\n'.repeat(2 - followingBreaks)
    : line.number < state.doc.lines && state.doc.line(line.number + 1).text.trim() ? '\n' : ''
  return { changes: { from, to, insert: Text.of((prefix + block.source + suffix).split('\n')) },
    selection: { anchor: from + prefix.length + block.caret }, scrollIntoView: true,
    annotations: isolateHistory.of('full'), userEvent: 'input.complete' }
}

/** Shared by the original primary completion owner and the private draft view. */
export function markdownBlockCompletion(text: (key: string) => string, handlers?: MarkdownBlockActions): CompletionSource {
  return context => {
    if (context.view?.composing) return null
    const request = markdownBlockRequest(context.state, context.pos)
    if (!request) return null
    const words = request.query.split(/\s+/).filter(Boolean)
    const matches = (block: { label: string; keywords: string }) => {
      const searchable = `${text(block.label)} ${block.label} ${block.keywords}`.toLocaleLowerCase()
      return words.every(word => searchable.includes(word))
    }
    return { from: request.slash, filter: false, options: [...markdownInsertBlocks.filter(matches).map(block => ({ label: text(block.label), displayLabel: (state: EditorState) => state.phrase(block.label), detail: block.id.startsWith('h') ? block.source.trim() : undefined, type: 'text',
      apply(view: EditorView, _completion: unknown, from: number) {
        if (view.composing) return
        const transaction = markdownBlockTransaction(view.state, block.id, from, request.query)
        if (transaction) view.dispatch(transaction)
      },
    })), ...actions.filter(action => handlers && context.view && handlers.available(action.id, context.view) && matches(action)).map(action => ({ label: text(action.label), displayLabel: (state: EditorState) => state.phrase(action.label), type: 'text',
      apply(view: EditorView, _completion: unknown, from: number) {
        const current = markdownBlockRequest(view.state)
        if (view.composing || !current || current.slash !== from || current.query !== request.query || !handlers?.available(action.id, view)) return
        handlers.run(action.id, view, { from: current.from, to: current.to, text: view.state.doc.sliceString(current.from, current.to) })
      },
    }))] }
  }
}

export const markdownCompletionTheme = EditorView.theme({
  '.cm-tooltip.cm-tooltip-autocomplete': { maxWidth: 'min(460px, 85vw)', font: '13px/1.5 system-ui', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '6px', overflow: 'hidden', background: 'var(--dsw-alias-bg-base)', color: 'var(--dsw-alias-label-primary)' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul': { maxHeight: 'min(300px, 45vh)', fontFamily: 'inherit', minWidth: 'min(250px, 80vw)' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li': { padding: '5px 10px', minHeight: '26px', boxSizing: 'border-box' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected=true]': { background: 'color-mix(in srgb, var(--dsw-alias-label-primary) 12%, transparent)', color: 'var(--dsw-alias-label-primary)' },
  '.cm-completionDetail': { color: 'var(--dsw-alias-label-secondary)' },
})
