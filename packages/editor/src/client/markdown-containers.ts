import type { EditorState } from '@codemirror/state'
import { syntaxTree } from '@codemirror/language'
import { EditorView, WidgetType } from '@codemirror/view'
import { markdownContainerLine } from '../shared/markdown-container-insertion.js'

interface Marker { column: number; label?: string }
export interface MarkdownContainer { from: number; to: number; columns: number; markers: Marker[] }
const width = (text: string, start = 0) => [...text].reduce((at, char) => char === '\t' ? at + 4 - at % 4 : at + 1, start)

/** The existing grammar confirms the container; this only measures its authored
 * prefix for presentation. Offsets still address the original source buffer. */
export function markdownContainer(state: EditorState, at: number, source = state.doc.toString()): MarkdownContainer | undefined {
  const line = state.doc.lineAt(at), prefix = source.slice(line.from, at)
  if (!prefix) return
  const node = syntaxTree(state).resolveInner(at, 1)
  if (!markdownContainerLine(source, at, node)) return
  const markers: Marker[] = [], parents = []
  for (let current: typeof node | null = node; current; current = current.parent) parents.push(current)
  const task = parents.some(parent => parent.name === 'Task')
  let used = 0, columns = 0
  while (used < prefix.length) {
    const space = /^[\t ]+/.exec(prefix.slice(used))?.[0]
    if (space) { columns = width(space, columns); used += space.length; continue }
    if (prefix[used] === '>') { markers.push({ column: columns }); used++; columns++; continue }
    const mark = /^(?:[-+*]|\d{1,9}[.)])(?=[\t ])/.exec(prefix.slice(used))?.[0]
    if (!mark) return
    let label = '•'
    if (/^\d/.test(mark)) {
      const item = parents.find(parent => parent.name === 'ListItem' && parent.getChild('ListMark')?.from === line.from + used)
      const entries = item?.parent?.getChildren('ListItem'), first = entries?.[0]?.getChild('ListMark')
      const ordinal = first && item ? Number.parseInt(source.slice(first.from, first.to), 10) + entries!.findIndex(entry => entry.from === item.from) : Number.parseInt(mark, 10)
      label = ordinal + '.'
    }
    if (!task || parents.find(parent => parent.name === 'ListItem')?.getChild('ListMark')?.from !== line.from + used) markers.push({ column: columns, label })
    used += mark.length; columns += mark.length
  }
  return { from: line.from, to: at, columns, markers }
}

export function markdownLineContainer(state: EditorState, from: number, source: string) {
  const line = state.doc.lineAt(from)
  const prefix = /^(?:(?:[\t ]*>[\t ]?)|(?:[\t ]*(?:[-+*]|\d{1,9}[.)])[\t ]+)|[\t ]+)+/.exec(line.text)?.[0]
  return prefix ? markdownContainer(state, line.from + prefix.length, source) : undefined
}
const key = (context: MarkdownContainer) => JSON.stringify([context.columns, context.markers, context.to - context.from])
export const sameMarkdownContainer = (a?: MarkdownContainer, b?: MarkdownContainer) => (!a && !b) || !!a && !!b && key(a) === key(b)
const indent = (context: MarkdownContainer) => `min(${context.columns / 2}em, 40%)`
export const markdownContainerStyle = (context: MarkdownContainer) => `--rove-markdown-indent:${indent(context)}`
function gutter(context: MarkdownContainer) {
  const element = document.createElement('span'); element.className = 'rove-markdown-container-gutter'; element.setAttribute('aria-hidden', 'true'); element.contentEditable = 'false'
  for (const marker of context.markers) {
    const part = document.createElement('span'); part.className = marker.label ? 'rove-markdown-container-marker' : 'rove-markdown-container-quote'
    part.style.insetInlineStart = marker.column / context.columns * 100 + '%'
    if (marker.label) part.textContent = marker.label
    element.append(part)
  }
  return element
}
export class MarkdownContainerPrefix extends WidgetType {
  constructor(readonly context: MarkdownContainer) { super() }
  eq(other: MarkdownContainerPrefix) { return key(this.context) === key(other.context) }
  toDOM() { return gutter(this.context) }
  ignoreEvent() { return false }
}
/** Apply to the original widget root so its media and control owners remain
 * mounted. Updates replace only the inert gutter, never the content subtree. */
export function presentMarkdownContainer(element: HTMLElement, context?: MarkdownContainer) {
  const previous = element.querySelector(':scope > .rove-markdown-container-gutter')
  const next = context && key(context)
  if (element.dataset.markdownContainerKey === next) return
  previous?.remove()
  if (!context) {
    delete element.dataset.markdownContainerKey; delete element.dataset.markdownContainer
    element.classList.remove('rove-markdown-container-block'); element.style.removeProperty('--rove-markdown-indent'); element.style.marginInlineStart = ''; element.style.maxWidth = ''; return
  }
  element.dataset.markdownContainerKey = next; element.dataset.markdownContainer = 'block'
  element.classList.add('rove-markdown-container-block'); element.style.setProperty('--rove-markdown-indent', indent(context))
  element.style.marginInlineStart = 'var(--rove-markdown-indent)'; element.style.maxWidth = 'calc(100% - var(--rove-markdown-indent))'
  element.prepend(gutter(context))
}
export const markdownContainerTheme = EditorView.baseTheme({
  '.cm-line.rove-markdown-container-line': { position: 'relative', paddingInlineStart: 'var(--rove-markdown-indent)' },
  '.rove-markdown-container-block': { position: 'relative', marginInlineStart: 'var(--rove-markdown-indent)', maxWidth: 'calc(100% - var(--rove-markdown-indent))', boxSizing: 'border-box' },
  '.rove-markdown-container-gutter': { display: 'block', position: 'absolute', insetInlineStart: '0', top: '0', bottom: '0', width: 'var(--rove-markdown-indent)', pointerEvents: 'none', userSelect: 'none', color: 'var(--dsw-alias-label-secondary)' },
  '.rove-markdown-container-block > .rove-markdown-container-gutter': { insetInlineStart: 'calc(-1 * var(--rove-markdown-indent))', paddingTop: '.5em' },
  '.rove-markdown-container-marker': { position: 'absolute', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' },
  '.rove-markdown-container-quote': { position: 'absolute', top: '0', bottom: '0', width: '2px', background: 'var(--dsw-alias-border-l1)' },
})
