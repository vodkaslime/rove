import { EditorSelection, Text, type EditorState, type TransactionSpec } from '@codemirror/state'
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language'
import { isolateHistory } from '@codemirror/commands'
import { markdownFrontmatterEnd } from './markdown-media-index.js'
import { markdownAnchors, markdownReferences, markdownTree } from '../shared/markdown-links.js'
import { markdownResources } from '../shared/markdown-resources.js'
import { markdownTechnical } from '../shared/markdown-technical.js'

export type MarkdownFormat = 'bold' | 'italic' | 'strike' | 'code' | 'heading'
type Node = ReturnType<ReturnType<typeof syntaxTree>['resolve']>
interface Span { from: number; to: number }
interface Mark extends Span { kind: 'bold' | 'italic' | 'strike'; marker: string; order: number }
interface Edit extends Span { insert: string }
interface Passage extends Span { node: Node }
interface EmphasisTarget { passage: Passage; text: string; marks: Mark[]; protectedRanges: Span[] }
interface Protected extends Span { name: string; parent?: Node | null }
const extraSyntax = new WeakMap<EditorState['doc'], Map<string, Protected[]>>()
const names: Record<string, Mark['kind'] | undefined> = { StrongEmphasis: 'bold', Emphasis: 'italic', Strikethrough: 'strike' }
const markers = { bold: '**', italic: '*', strike: '~~' }
const intersects = (a: Span, b: Span) => a.from < b.to && a.to > b.from
const inside = (a: Span, b: Span) => a.from >= b.from && a.to <= b.to

function trim(text: string, span: Span): Span {
  let { from, to } = span
  while (from < to && /\s/.test(text[from]!)) from++
  while (to > from && /\s/.test(text[to - 1]!)) to--
  return { from, to }
}
function subtract(spans: Span[], cut: Span): Span[] {
  return spans.flatMap(span => !intersects(span, cut) ? [span] : [
    ...(span.from < cut.from ? [{ from: span.from, to: cut.from }] : []),
    ...(span.to > cut.to ? [{ from: cut.to, to: span.to }] : []),
  ])
}
function merge(spans: Span[]): Span[] {
  const result: Span[] = []
  for (const span of spans.sort((a, b) => a.from - b.from || a.to - b.to)) {
    const last = result.at(-1)
    if (last && span.from <= last.to) last.to = Math.max(last.to, span.to)
    else result.push({ ...span })
  }
  return result
}

/** Parse only on an explicit command. Background selection UI uses the existing
 * incremental tree and never starts a synchronous whole-document parse. */
function passages(state: EditorState, parse: boolean): Passage[] {
  const selection = state.selection.main, metadata = markdownFrontmatterEnd(state.doc)
  const tree = parse ? ensureSyntaxTree(state, selection.to, 100) : syntaxTree(state)
  if (!tree) return []
  const result: Passage[] = []
  tree.iterate({ from: selection.from, to: selection.to, enter(ref) {
    if (ref.to < metadata || ['FencedCode', 'CodeBlock', 'HTMLBlock', 'LinkReference'].includes(ref.name)) return false
    if (!/^(Paragraph|Task|ATXHeading[1-6]|SetextHeading[12]|TableCell)$/.test(ref.name)) return
    let from = Math.max(ref.from, metadata), to = ref.to
    if (state.doc.sliceString(from, from + 1) === '\ufeff') from++
    const headers = ref.node.getChildren('HeaderMark'), task = ref.node.getChild('TaskMarker')
    if (ref.name.startsWith('ATX')) { from = headers[0]!.to; to = headers[1]?.from ?? to }
    if (ref.name.startsWith('Setext')) to = state.doc.lineAt(headers[0]!.from).from - 1
    if (task) from = task.to
    while (from < to && /[ \t]/.test(state.doc.sliceString(from, from + 1))) from++
    if (from <= to && selection.from <= to && selection.to >= from) result.push({ from, to, node: ref.node })
    return false
  } })
  return result
}

function inlineModel(state: EditorState, passage: Passage) {
  const removed: Span[] = [], rawMarks: Mark[] = [], protectedSpans: Protected[] = [], codes: Node[] = [], implicitReferences: { content: Span; edit: Edit }[] = []
  const raw = state.doc.sliceString(passage.from, passage.to)
  if (raw.includes('[[') || raw.includes('$') || /\^[\w-]+\s*$/.test(raw)) {
    let cache = extraSyntax.get(state.doc)
    if (!cache) { cache = new Map(); extraSyntax.set(state.doc, cache) }
    const key = passage.from + ':' + passage.to
    let extra = cache.get(key)
    if (!extra) {
      // Use the same library/media/technical grammars as navigation and preview.
      // Cache only this passage; moving a selection does not reparse its content.
      const tree = markdownTree(raw)
      extra = [...markdownReferences(raw, tree).filter(link => link.wiki), ...markdownResources('note.md', raw, tree).filter(resource => resource.text.startsWith('![[')), ...markdownTechnical(raw),
        ...markdownAnchors(raw, tree).flatMap(anchor => anchor.markerFrom !== undefined && anchor.markerTo !== undefined ? [{ from: anchor.markerFrom, to: anchor.markerTo }] : [])]
        .map(span => ({ from: passage.from + span.from, to: passage.from + span.to, name: 'PreservedSyntax' }))
      cache.set(key, extra)
    }
    protectedSpans.push(...extra)
  }
  const visit = (node: Node) => {
    if (node.name === 'Link' && !node.getChild('URL')) {
      const label = node.getChild('LinkLabel'), marks = node.getChildren('LinkMark'), open = marks[0], close = marks[1]
      if (open && close && (!label || state.doc.sliceString(label.from, label.to) === '[]')) implicitReferences.push({
        content: { from: open.to, to: close.from },
        edit: { from: label?.from ?? node.to, to: label?.to ?? node.to, insert: state.doc.sliceString(open.from, close.to) },
      })
    }
    const kind = names[node.name]
    if (kind) {
      const delimiters = node.getChildren(kind === 'strike' ? 'StrikethroughMark' : 'EmphasisMark'), open = delimiters[0], close = delimiters.at(-1)
      if (open && close && open !== close && open.from >= passage.from && close.to <= passage.to) {
        removed.push({ from: open.from, to: open.to }, { from: close.from, to: close.to })
        rawMarks.push({ from: open.to, to: close.from, kind, marker: state.doc.sliceString(open.from, open.to), order: rawMarks.length })
      }
    }
    if (node.name === 'InlineCode') { codes.push(node); protectedSpans.push(node); return }
    if (['Image', 'HTMLTag', 'Autolink', 'URL', 'LinkTitle', 'LinkLabel', 'LinkMark', 'QuoteMark', 'HardBreak', 'Escape', 'Entity'].includes(node.name)) { protectedSpans.push(node); return }
    for (let child = node.firstChild; child; child = child.nextSibling) visit(child)
  }
  visit(passage.node); removed.sort((a, b) => a.from - b.from)
  const project = (position: number) => position - passage.from - removed.reduce((size, span) => size + Math.max(0, Math.min(position, span.to) - span.from), 0)
  const parts: string[] = []; let cursor = passage.from
  for (const span of removed) { parts.push(state.doc.sliceString(cursor, span.from)); cursor = span.to }
  parts.push(state.doc.sliceString(cursor, passage.to))
  const text = parts.join(''), marks = rawMarks.map(mark => ({ ...mark, from: project(mark.from), to: project(mark.to) }))
  const protectedRanges = protectedSpans.map(span => ({ from: project(span.from), to: project(span.to) }))
  const selected = trim(text, { from: Math.max(0, project(state.selection.main.from)), to: Math.min(text.length, project(state.selection.main.to)) })
  const ranges = protectedRanges.reduce((spans, cut) => subtract(spans, cut), [selected]).map(span => trim(text, span)).filter(span => span.from < span.to)
  return { removed, text, marks, project, ranges, selected, codes, protectedSpans, protectedRanges, implicitReferences }
}

/** Keep authored text, line endings, links and unrelated syntax verbatim. Only
 * delimiter ranges are removed/inserted; the original transaction owns undo. */
function emphasisEdits(state: EditorState, units: Passage[], kind: Mark['kind']): { edits: Edit[]; targets: EmphasisTarget[] } {
  const models = units.map(passage => ({ passage, model: inlineModel(state, passage) }))
  const covered = (text: string, range: Span, marks: Mark[]) => marks.reduce((spans, mark) => subtract(spans, mark), [range]).every(span => !text.slice(span.from, span.to).trim())
  const remove = models.every(({ model }) => model.ranges.every(range => covered(model.text, range, model.marks.filter(mark => mark.kind === kind))))
  const edits: Edit[] = [], targets: EmphasisTarget[] = []
  for (const { passage, model } of models) {
    if (!model.ranges.length) { targets.push({ passage, text: model.text, marks: model.marks, protectedRanges: model.protectedRanges }); continue }
    const existing = model.marks.filter(mark => mark.kind === kind)
    let desired: Span[] = existing
    if (remove) for (const range of model.ranges) desired = subtract(desired, range)
    else desired = merge([...existing, ...model.ranges])
    const marks: Mark[] = [...model.marks.filter(mark => mark.kind !== kind), ...desired.map(span => {
      const previous = existing.find(mark => mark.from === span.from && mark.to === span.to)
      return { ...trim(model.text, span), kind, marker: previous?.marker ?? markers[kind], order: previous?.order ?? -1 }
    })].filter(mark => mark.from < mark.to)
    targets.push({ passage, text: model.text, marks: marks.map(mark => ({ ...mark })), protectedRanges: model.protectedRanges })
    // Crossing intervals need separate delimiters, e.g. removing bold from part
    // of italic text. Split the later-opening interval while retaining its style.
    marks.sort((a, b) => a.from - b.from || b.to - a.to || a.order - b.order)
    for (let index = 0; index < marks.length; index++) {
      const mark = marks[index]!
      const crossing = marks.slice(0, index).find(other => other.from < mark.from && other.to > mark.from && other.to < mark.to)
      if (!crossing) continue
      const left = trim(model.text, { from: mark.from, to: crossing.to }), right = trim(model.text, { from: crossing.to, to: mark.to })
      marks.splice(index, 1, ...[left, right].filter(span => span.from < span.to).map(span => ({ ...mark, ...span, marker: markers[mark.kind] })))
      marks.sort((a, b) => a.from - b.from || b.to - a.to || a.order - b.order); index = -1
    }
    const insertions = new Map<number, string>()
    const at = (position: number, value: string) => insertions.set(position, (insertions.get(position) ?? '') + value)
    const positions = [...new Set(marks.flatMap(mark => [mark.from, mark.to]))].sort((a, b) => a - b)
    for (const position of positions) {
      for (const mark of marks.filter(mark => mark.to === position).reverse()) at(position, mark.marker)
      for (const mark of marks.filter(mark => mark.from === position)) at(position, mark.marker)
    }
    // Map projected boundaries back to source and coalesce an adjacent removed
    // delimiter run, leaving every authored non-delimiter byte in its owner.
    const boundaries = new Map<number, Span>()
    let source = passage.from, projected = 0
    for (const removed of model.removed) {
      projected += removed.from - source
      const previous = boundaries.get(projected)
      boundaries.set(projected, { from: previous?.from ?? removed.from, to: removed.to }); source = removed.to
    }
    const locate = (position: number) => {
      let raw = passage.from + position
      for (const span of model.removed) if (model.project(span.to) < position) raw += span.to - span.from
      return raw
    }
    for (const position of new Set([...boundaries.keys(), ...insertions.keys()])) {
      const span = boundaries.get(position) ?? { from: locate(position), to: locate(position) }, insert = insertions.get(position) ?? ''
      if (state.doc.sliceString(span.from, span.to) !== insert) edits.push({ ...span, insert })
    }
    // Shortcut and collapsed references derive identity from their label source.
    // Retain that exact authored key before formatting changes the visible label.
    for (const reference of model.implicitReferences) if (edits.some(edit => edit.from >= reference.content.from && edit.to <= reference.content.to)) edits.push(reference.edit)
  }
  return { edits, targets }
}

function styleRanges(text: string, marks: Mark[]) {
  const offsets = new Uint32Array(text.length + 1)
  for (let index = 0; index < text.length; index++) offsets[index + 1] = offsets[index]! + (/\s/.test(text[index]!) ? 0 : 1)
  return Object.keys(markers).map(kind => merge(marks.filter(mark => mark.kind === kind).map(mark => ({ from: offsets[mark.from]!, to: offsets[mark.to]! })).filter(span => span.from < span.to)))
}

function validEmphasis(state: EditorState, changes: ReturnType<EditorState['changes']>, targets: EmphasisTarget[]) {
  const after = state.update({ changes, selection: { anchor: changes.mapPos(targets[0]!.passage.from, -1), head: changes.mapPos(targets.at(-1)!.passage.to, 1) } }).state
  const units = passages(after, true)
  if (units.length !== targets.length) return false
  return targets.every((target, index) => {
    const unit = units[index]!, model = inlineModel(after, unit)
    const beforeText = visibleProse(target), afterText = visibleProse(model)
    return unit.node.name === target.passage.node.name && afterText.text === beforeText.text
      && JSON.stringify(styleRanges(afterText.text, afterText.marks)) === JSON.stringify(styleRanges(beforeText.text, beforeText.marks))
  })
}

function visibleProse(model: { text: string; marks: Mark[]; protectedRanges: Span[] }) {
  const hidden = new Uint8Array(model.text.length), offsets = new Uint32Array(model.text.length + 1), parts: string[] = []
  for (const range of model.protectedRanges) hidden.fill(1, Math.max(0, range.from), Math.min(hidden.length, range.to))
  for (let index = 0; index < model.text.length; index++) {
    if (!hidden[index]) parts.push(model.text[index]!)
    offsets[index + 1] = offsets[index]! + (hidden[index] ? 0 : 1)
  }
  return { text: parts.join(''), marks: model.marks.map(mark => ({ ...mark, from: offsets[mark.from]!, to: offsets[mark.to]! })) }
}

function codeEdits(state: EditorState, units: Passage[]): Edit[] {
  const edits: Edit[] = [], selection = state.selection.main
  for (const passage of units) {
    const model = inlineModel(state, passage), range = { from: Math.max(passage.from, selection.from), to: Math.min(passage.to, selection.to) }
    const existing = model.codes.find(code => inside(range, code))
    if (existing) {
      const marks = existing.getChildren('CodeMark'), open = marks[0]!, close = marks.at(-1)!
      let from = open.to, to = close.from
      const content = state.doc.sliceString(from, to)
      if (content.startsWith(' ') && content.endsWith(' ') && /\S/.test(content)) { from++; to-- }
      edits.push({ from: existing.from, to: from, insert: '' }, { from: to, to: existing.to, insert: '' }); continue
    }
    if (model.protectedSpans.some(span => {
      if (!intersects(span, range) || !['LinkMark', 'LinkLabel', 'URL', 'LinkTitle', 'HTMLTag', 'Image', 'Autolink', 'PreservedSyntax', 'Entity'].includes(span.name)) return false
      const owner = span.parent?.name === 'Link' ? span.parent : span
      return !inside(owner, range)
    })) continue
    const raw = state.doc.sliceString(range.from, range.to)
    if (!raw.trim()) continue
    // A literal code span cannot include a blank line. The prose parser already
    // separates paragraphs, list items, table cells and metadata from this range.
    let longest = 0
    for (const match of raw.matchAll(/`+/g)) longest = Math.max(longest, match[0].length)
    const delimiter = '`'.repeat(longest + 1)
    const padding = /^`|`$/.test(raw) || raw.startsWith(' ') && raw.endsWith(' ') ? ' ' : ''
    edits.push({ from: range.from, to: range.from, insert: delimiter + padding }, { from: range.to, to: range.to, insert: padding + delimiter })
  }
  return edits
}

function bomHeading(state: EditorState, unit: Passage) {
  return unit.node.from === 0 && state.doc.sliceString(0, 1) === '\ufeff' ? /^(#{1,6})[ \t]+/.exec(state.doc.line(1).text.slice(1)) : null
}
function headingEdits(state: EditorState, units: Passage[]): Edit[] {
  const headings = units.filter(unit => unit.node.name !== 'TableCell'), remove = headings.every(unit => unit.node.name === 'ATXHeading1' || unit.node.name === 'SetextHeading1' || bomHeading(state, unit)?.[1] === '#')
  return headings.flatMap(unit => {
    const node = unit.node, headers = node.getChildren('HeaderMark'), edits: Edit[] = [], bom = bomHeading(state, unit)
    if (bom) {
      edits.push({ from: 1, to: 1 + bom[0].length, insert: remove ? '' : '# ' })
      if (remove) { const line = state.doc.line(1), closing = /[ \t]+#+[ \t]*$/.exec(line.text); if (closing) edits.push({ from: line.to - closing[0].length, to: line.to, insert: '' }) }
      return edits
    }
    if (node.name.startsWith('ATX')) {
      const open = headers[0]!
      edits.push({ from: open.from, to: unit.from, insert: remove ? '' : '# ' })
      const close = headers[1]
      if (close && remove) edits.push({ from: close.from, to: close.to, insert: '' })
    } else {
      const multiline = state.doc.sliceString(unit.from, unit.to).includes('\n')
      if (node.name.startsWith('Setext')) {
        if (remove) edits.push({ from: unit.to, to: node.to, insert: '' })
        else if (multiline) edits.push({ from: headers[0]!.from, to: headers[0]!.to, insert: '===' })
        else edits.push({ from: unit.from, to: unit.from, insert: '# ' }, { from: unit.to, to: node.to, insert: '' })
      } else if (multiline) {
        const start = node.getChild('TaskMarker')?.from ?? unit.from
        const authored = state.doc.sliceString(state.doc.lineAt(start).from, start)
        const prefix = authored.replace(/([-+*]|\d+[.)])([ \t]+)$/, match => ' '.repeat(match.length))
        if (start !== unit.from) edits.push({ from: start, to: unit.from, insert: '' })
        edits.push({ from: unit.to, to: unit.to, insert: '\n' + prefix + '===' })
      } else if (!remove) edits.push({ from: node.getChild('TaskMarker')?.from ?? unit.from, to: unit.from, insert: '# ' })
    }
    return edits
  })
}

export function markdownFormattingAvailable(state: EditorState): boolean {
  return !state.readOnly && !state.selection.main.empty && passages(state, false).some(passage => {
    const model = inlineModel(state, passage)
    return model.ranges.length > 0 || model.codes.some(code => inside(state.selection.main, code))
  })
}

export function markdownFormattingState(state: EditorState): Record<MarkdownFormat, boolean | 'mixed'> {
  const units = passages(state, false), models = units.map(unit => inlineModel(state, unit)), selected = state.selection.main
  const result: Record<MarkdownFormat, boolean | 'mixed'> = { bold: false, italic: false, strike: false, code: false, heading: false }
  for (const kind of ['bold', 'italic', 'strike'] as const) {
    if (selected.empty) {
      result[kind] = models.some(model => model.marks.some(mark => mark.kind === kind && model.project(selected.head) >= mark.from && model.project(selected.head) <= mark.to))
      continue
    }
    const ranges = models.flatMap(model => model.ranges.map(range => {
      const marks = model.marks.filter(mark => mark.kind === kind)
      return { any: marks.some(mark => intersects(mark, range)), all: marks.reduce((spans, mark) => subtract(spans, mark), [range]).every(span => !model.text.slice(span.from, span.to).trim()) }
    }))
    result[kind] = ranges.length > 0 && ranges.every(range => range.all) ? true : ranges.some(range => range.any) ? 'mixed' : false
  }
  result.code = models.some(model => model.codes.some(code => inside(selected, code)))
  result.heading = units.length > 0 && units.every(unit => /^(ATX|Setext)Heading1$/.test(unit.node.name) || bomHeading(state, unit)?.[1] === '#')
  return result
}

export function markdownFormatTransaction(state: EditorState, kind: MarkdownFormat): TransactionSpec | undefined {
  if (state.readOnly) return
  const units = passages(state, true), selected = state.selection.main
  if (!units.length) {
    if (!selected.empty || selected.from < markdownFrontmatterEnd(state.doc) || state.doc.lineAt(selected.from).text.trim()) return
    for (let node: Node | null = syntaxTree(state).resolveInner(selected.from, -1); node; node = node.parent) {
      if (['FencedCode', 'CodeBlock', 'HTMLBlock', 'LinkReference'].includes(node.name) && selected.from < node.to) return
    }
    const position = selected.from === 0 && state.doc.sliceString(0, 1) === '\ufeff' ? 1 : selected.from
    const marker = kind === 'heading' ? '# ' : kind === 'code' ? '`' : markers[kind]
    return { changes: { from: position, insert: kind === 'heading' ? marker : marker + marker }, selection: EditorSelection.cursor(position + marker.length), annotations: isolateHistory.of('full'), userEvent: 'input.format' }
  }
  if (selected.empty && kind !== 'heading') {
    const passage = units[0]!, model = inlineModel(state, passage)
    if (kind === 'code' && model.codes.some(code => inside(selected, code))) {
      const changes = codeEdits(state, units)
      return { changes, annotations: isolateHistory.of('full'), userEvent: 'input.format' }
    }
    if (model.protectedSpans.some(span => selected.from >= span.from && selected.from < span.to)) return
    const position = model.project(selected.from), mark = model.marks.find(mark => mark.kind === kind && position >= mark.from && position <= mark.to)
    if (mark) {
      // Select the actual mark contents only for planning. Keep the original
      // caret and direction in the resulting user transaction.
      const from = model.removed.find(span => model.project(span.to) === mark.from)?.to
      const to = [...model.removed].reverse().find(span => model.project(span.from) === mark.to)?.from
      if (from !== undefined && to !== undefined) {
        const planned = markdownFormatTransaction(state.update({ selection: { anchor: from, head: to } }).state, kind)
        if (planned) return { ...planned, selection: undefined }
      }
    }
    if (model.codes.some(code => inside(selected, code))) return
    const marker = kind === 'code' ? '`' : markers[kind], cursor = selected.from + marker.length
    return { changes: { from: selected.from, insert: marker + marker }, selection: EditorSelection.cursor(cursor), annotations: isolateHistory.of('full'), userEvent: 'input.format' }
  }
  const emphasis = kind !== 'heading' && kind !== 'code' ? emphasisEdits(state, units, kind) : undefined
  const edits = kind === 'heading' ? headingEdits(state, units) : kind === 'code' ? codeEdits(state, units) : emphasis!.edits
  if (!edits.length) return
  const changes = state.changes(edits.sort((a, b) => a.from - b.from || a.to - b.to).map(edit => ({ ...edit, insert: Text.of(edit.insert.split('\n')) })))
  // CommonMark cannot express every arbitrary source selection with emphasis
  // delimiters (for example punctuation between two letters). Refuse those
  // cases instead of exposing broken markers or changing unrelated semantics.
  if (emphasis && !validEmphasis(state, changes, emphasis.targets)) return
  const from = changes.mapPos(selected.from, 1), to = changes.mapPos(selected.to, -1)
  return { changes, selection: EditorSelection.range(selected.anchor > selected.head ? Math.max(from, to) : from, selected.anchor > selected.head ? from : Math.max(from, to)),
    annotations: isolateHistory.of('full'), userEvent: 'input.format' }
}
