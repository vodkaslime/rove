import { ensureSyntaxTree, syntaxTree } from '@codemirror/language'
import { EditorSelection, Text, type EditorState, type TransactionSpec } from '@codemirror/state'
import { isolateHistory } from '@codemirror/commands'
import { markdownFrontmatterEnd } from './markdown-media-index.js'
import { markdownTechnical } from '../shared/markdown-technical.js'
import { markdownInsertBlocks } from './markdown-block-menu.js'
import type { WritingStyle } from './writing-toolbar.js'

const technical = new WeakMap<EditorState['doc'], Map<string, boolean>>()
/** Check only selected prose with the shared technical parser. Background
 * toolbar updates must not reparse an entire math-bearing note on each key. */
function hasTechnicalContent(state: EditorState, from: number, to: number) {
  let cache = technical.get(state.doc)
  if (!cache) { cache = new Map(); technical.set(state.doc, cache) }
  const key = from + ':' + to, known = cache.get(key)
  if (known !== undefined) return known
  const tree = syntaxTree(state), source = state.doc.toString()
  let fence = 0, found = false
  for (const match of source.slice(0, to).matchAll(/^(?:\ufeff)? {0,3}(\${2,})([^$\n]*)$/gm)) {
    let literal = false
    for (let node: ReturnType<typeof tree.resolve> | null = tree.resolveInner(match.index! + match[0].indexOf('$'), 1); node; node = node.parent)
      if (/Code|HTML|Comment|List|Blockquote|Table/.test(node.name)) literal = true
    if (literal) continue
    if (match.index! + match[0].length >= from) found = true
    if (fence) { if (match[1]!.length >= fence && !match[2]!.trim()) fence = 0 }
    else fence = match[1]!.length
  }
  if (fence) found = true
  if (!found) tree.iterate({ from, to, enter(node) {
    if (!/^(Paragraph|Task|ATXHeading[1-6]|Blockquote)$/.test(node.name)) return
    const text = state.doc.sliceString(node.from, node.to)
    if (text.includes('$') && (text.length > 32768 || markdownTechnical(text).some(item => item.from + node.from <= to && item.to + node.from >= from))) found = true
    return false
  } })
  cache.set(key, found)
  return found
}

function lines(state: EditorState, parse: boolean) {
  const selection = state.selection.main
  if (state.readOnly || state.selection.ranges.length !== 1 || selection.from < markdownFrontmatterEnd(state.doc)) return
  const first = state.doc.lineAt(selection.from), last = state.doc.lineAt(Math.max(selection.from, selection.to - Number(!selection.empty)))
  const tree = parse ? ensureSyntaxTree(state, last.to, 100) : syntaxTree(state)
  if (!tree || tree.length < last.to) return
  let protectedContent = false
  tree.iterate({ from: first.from, to: last.to, enter(node) {
    if (/^(FencedCode|CodeBlock|HTMLBlock|LinkReference|Table|SetextHeading[12])$/.test(node.name)) protectedContent = true
    // A container with continuation paragraphs/children needs structural
    // editing; never strip its marker and turn retained children into code.
    if (node.name === 'ListItem' && node.to > state.doc.lineAt(node.from).to) protectedContent = true
  } })
  if (protectedContent) return
  if (hasTechnicalContent(state, first.from, last.to)) return
  return Array.from({ length: last.number - first.number + 1 }, (_, index) => {
    const line = state.doc.line(first.number + index)
    const match = /^(\ufeff?)( {0,3}(?:> ?)* *)(?:(#{1,6})[ \t]+|([-+*]|\d+[.)])[ \t]+(?:\[([ xX])\][ \t]+)?)?/.exec(line.text)!
    const quote = /^(.*?)(> ?)( *)$/.exec(match[2]!)
    const style = match[3] ? 'h' + match[3].length : match[4] ? match[5] !== undefined ? 'check' : /^\d/.test(match[4]) ? 'number' : 'bullet' : quote ? 'quote' : 'paragraph'
    return { line, match, quote, style }
  })
}

export function markdownWritingState(state: EditorState) {
  const rows = lines(state, false)
  const selection = state.selection.main
  let inlineDisabled = state.readOnly || selection.from < markdownFrontmatterEnd(state.doc)
  for (let node: ReturnType<ReturnType<typeof syntaxTree>['resolve']> | null = syntaxTree(state).resolveInner(selection.head, -1); node; node = node.parent) {
    if (/^(FencedCode|CodeBlock|HTMLBlock|LinkReference|InlineCode)$/.test(node.name) && selection.head < node.to) inlineDisabled = true
  }
  return { style: rows?.every(row => row.style === rows[0]?.style) ? rows[0]?.style ?? 'paragraph' : '', blockDisabled: !rows, inlineDisabled,
    insertDisabled: state.readOnly || selection.from < markdownFrontmatterEnd(state.doc) || hasTechnicalContent(state, selection.from, selection.to) }
}

export function markdownWritingTransaction(state: EditorState, style: WritingStyle): TransactionSpec | undefined {
  const rows = lines(state, true)
  if (!rows) return
  const edits: { from: number; to: number; insert: string }[] = []
  for (const { line, match, quote, style: previous } of rows) {
    if (rows.length > 1 && !line.text.trim()) continue
    let prefix = match[1]! + match[2]!
    if (previous === 'quote' && style !== 'quote' && quote) prefix = match[1]! + quote[1]! + quote[3]!
    const marker = style === 'paragraph' ? '' : style.startsWith('h') ? '#'.repeat(Number(style.slice(1))) + ' '
      : style === 'bullet' ? '- ' : style === 'number' ? '1. ' : style === 'check' ? `- [${previous === 'check' ? match[5] : ' '}] ` : previous === 'quote' ? '' : '> '
    edits.push({ from: line.from, to: line.from + match[0].length, insert: prefix + marker })
    if (match[3]) {
      const closing = /[ \t]+#+[ \t]*$/.exec(line.text)
      if (closing && closing.index >= match[0].length) edits.push({ from: line.from + closing.index, to: line.to, insert: '' })
    }
  }
  const changes = state.changes(edits)
  const selected = state.selection.main
  return { changes, selection: selected.empty ? EditorSelection.cursor(changes.mapPos(selected.head, 1)) : state.selection.map(changes),
    annotations: isolateHistory.of('full'), userEvent: 'input.format', scrollIntoView: true }
}

/** Insert below the enclosing block without replacing the user's selection. */
export function markdownWritingInsert(state: EditorState, id: string): TransactionSpec | undefined {
  const block = markdownInsertBlocks.find(item => item.id === id), selection = state.selection.main
  if (!block || state.readOnly || selection.from < markdownFrontmatterEnd(state.doc)) return
  const tree = ensureSyntaxTree(state, selection.to, 100)
  if (!tree || hasTechnicalContent(state, selection.from, selection.to)) return
  const line = state.doc.lineAt(selection.to)
  let at = line.to, node = tree.resolveInner(selection.to, -1)
  if (line.text.trim() || node.name !== 'Document' && node.from <= selection.to && node.to > selection.to) {
    while (node.parent && node.parent.name !== 'Document') node = node.parent
    at = Math.max(at, node.to)
  }
  const prefix = at && !state.doc.sliceString(Math.max(0, at - 2), at).endsWith('\n\n') ? (state.doc.sliceString(at - 1, at) === '\n' ? '\n' : '\n\n') : ''
  const following = /^\n*/.exec(state.doc.sliceString(at, at + 2))![0].length
  const suffix = '\n'.repeat(2 - following)
  const insert = prefix + block.source + suffix
  return { changes: { from: at, insert: Text.of(insert.split('\n')) }, selection: { anchor: at + prefix.length + block.caret },
    annotations: isolateHistory.of('full'), userEvent: 'input.insert', scrollIntoView: true }
}
