import { EditorSelection, Text, type EditorState, type TransactionSpec } from '@codemirror/state'
import { isolateHistory } from '@codemirror/commands'
import { ensureSyntaxTree } from '@codemirror/language'
import { gfm } from 'micromark-extension-gfm'
import { gfmFromMarkdown } from 'mdast-util-gfm'
import { markdownAnchors, markdownReferences, markdownTree, type MarkdownNode } from '../shared/markdown-links.js'
import { markdownTechnical } from '../shared/markdown-technical.js'
import { markdownResources } from '../shared/markdown-resources.js'
import { allowedDocumentHref } from './document-link-policy.js'
import { markdownFrontmatterEnd } from './markdown-media-index.js'

interface Span { from: number; to: number }
export interface MarkdownLinkTarget extends Span {
  labelFrom: number; labelTo: number; label: string; href: string; existing: boolean;
  wiki: boolean; table: boolean; title?: string; url?: Span; bracketed: boolean; embed?: boolean;
}
export interface MarkdownLinkValue { label: string; href: string; wiki?: boolean; remove?: boolean }
const parse = (source: string) => markdownTree(source, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] })
const plain = (node: MarkdownNode): string => node.value ?? node.alt ?? (node.children ?? []).map(plain).join('')
const span = (node: MarkdownNode): Span => ({ from: node.position!.start.offset!, to: node.position!.end.offset! })
const contains = (a: Span, b: Span) => a.from <= b.from && a.to >= b.to
const intersects = (a: Span, b: Span) => b.from === b.to ? a.from <= b.from && a.to > b.to : a.from < b.to && a.to > b.from
const escapeText = (text: string) => text.replace(/[!-/:-@\[-`{-~]/g, '\\$&')
const attribute = (text: string) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/\\/g, '\\\\').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const destination = (href: string) => '<' + href.replace(/[\s<>\\|]/g, char => encodeURIComponent(char)).replace(/&/g, '&amp;') + '>'
const invalid = 'Select text within one passage, or place the cursor in a link.'
const displayText = (raw: string) => plain(parse('x ' + raw)).slice(2).replace(/\s*\n\s*/g, ' ')
function imageLabelEnd(source: string, from: number, to: number) {
  let depth = 0
  for (let at = from; at < to; at++) {
    if (source[at] === '\\') { at++; continue }
    if (source[at] === '[') depth++
    if (source[at] === ']') { if (!depth) return at; depth-- }
  }
  return -1
}

/** Explicit authoring uses the existing Markdown grammar and original source
 * ranges. The contextual toolbar does not invoke this whole-source parse. */
export function markdownLinkTarget(state: EditorState, embed = false): MarkdownLinkTarget {
  if (state.readOnly) throw new Error('Switch to editing to change this document.')
  if (state.selection.ranges.length !== 1) throw new Error(invalid)
  const selected = state.selection.main, source = state.doc.toString(), tree = parse(source)
  if (selected.from < markdownFrontmatterEnd(state.doc) || selected.from === 0 && source.startsWith('\ufeff')) throw new Error(invalid)
  const nodes: MarkdownNode[] = []
  const walk = (node: MarkdownNode) => { nodes.push(node); node.children?.forEach(walk) }
  walk(tree)
  const table = nodes.some(node => node.type === 'tableCell' && contains(span(node), selected))
  const references = markdownReferences(source, tree)
  const reference = references.find(link => contains(link, selected))
  if (reference && !!reference.embed !== embed) throw new Error(invalid)
  if (reference?.wiki) {
    const separator = source.indexOf('|', reference.from + 2 + Number(embed)), alias = separator >= 0 && separator < reference.to - 2
    const labelFrom = alias ? separator + 1 : reference.from + 2 + Number(embed), labelTo = reference.to - 2
    return { ...reference, table, existing: true, labelFrom, labelTo, label: displayText(source.slice(labelFrom, labelTo)), bracketed: false }
  }
  const link = nodes.find(node => (embed ? ['image', 'imageReference'] : ['link', 'linkReference']).includes(node.type) && contains(span(node), selected))
  if (link) {
    if (embed && !reference?.embed) throw new Error(invalid)
    const bounds = span(link), bracketed = source[bounds.from + Number(embed)] === '['
    const labelFrom = bracketed ? bounds.from + 1 + Number(embed) : source[bounds.from] === '<' ? bounds.from + 1 : bounds.from
    const labelTo = embed ? imageLabelEnd(source, labelFrom, bounds.to) : bracketed ? source.indexOf(']', link.children?.at(-1)?.position?.end.offset ?? labelFrom) : source[bounds.from] === '<' ? bounds.to - 1 : bounds.to
    if (labelTo < labelFrom) throw new Error(invalid)
    const definition = nodes.find(node => node.type === 'definition' && node.identifier?.toLowerCase() === link.identifier?.toLowerCase())
    const syntax = ensureSyntaxTree(state, bounds.to, 100)
    let url: Span | undefined
    syntax?.iterate({ from: bounds.from, to: bounds.to, enter(node) {
      if (node.name === (embed ? 'Image' : 'Link') && node.from === bounds.from && node.to === bounds.to) {
        const target = node.node.getChild('URL'); if (target) url = { from: target.from, to: target.to }
        return false
      }
    } })
    return { ...bounds, labelFrom, labelTo, label: plain(link).replace(/\s*\n\s*/g, ' '), href: link.url ?? definition?.url ?? '',
      title: link.title ?? definition?.title, existing: true, wiki: false, table, bracketed, url, ...(embed ? { embed: true as const } : {}) }
  }
  const passage = nodes.find(node => ['paragraph', 'heading', 'tableCell'].includes(node.type) && contains(span(node), selected))
  const emptyLine = state.doc.lineAt(selected.from)
  if (!passage && !(selected.empty && !emptyLine.text.trim())) throw new Error(invalid)
  if (passage?.children?.length && !contains({ from: passage.children[0]!.position!.start.offset!, to: passage.children.at(-1)!.position!.end.offset! }, selected)) throw new Error(invalid)
  const protectedSpans = [
    ...nodes.filter(node => ['code', 'html', 'definition', 'image', 'imageReference', 'footnoteReference', 'footnoteDefinition'].includes(node.type)).map(span),
    ...references, ...markdownTechnical(source), ...markdownResources('note.md', source),
    ...markdownAnchors(source, tree).flatMap(anchor => anchor.markerFrom !== undefined && anchor.markerTo !== undefined ? [{ from: anchor.markerFrom, to: anchor.markerTo }] : []),
    ...[...source.matchAll(/!?\[\[[^\]\r\n]+\]\]/g)].map(match => ({ from: match.index!, to: match.index! + match[0].length })),
  ]
  if (protectedSpans.some(range => intersects(range, selected))) throw new Error(invalid)
  for (const node of nodes.filter(node => ['strong', 'emphasis', 'delete', 'inlineCode'].includes(node.type))) {
    const range = span(node)
    if (intersects(range, selected) && !contains(selected, range)) {
      const content = node.children?.length ? { from: node.children[0]!.position!.start.offset!, to: node.children.at(-1)!.position!.end.offset! } : undefined
      if (!content || !contains(content, selected)) throw new Error(invalid)
    }
  }
  const raw = source.slice(selected.from, selected.to)
  // A selected inline fragment beginning with # or - is still prose, not a
  // standalone heading/list. Keep it in a paragraph while deriving display text.
  const label = displayText(raw)
  return { from: selected.from, to: selected.to, labelFrom: selected.from, labelTo: selected.to, label, href: '', existing: false, wiki: false, table, bracketed: false, ...(embed ? { embed: true as const } : {}) }
}

/** Keep unchanged labels in place, including their styles and original line
 * endings. Editing a shared reference changes this occurrence only. */
export function markdownLinkTransaction(state: EditorState, target: MarkdownLinkTarget, value: MarkdownLinkValue): TransactionSpec {
  if (state.readOnly) throw new Error('Switch to editing to change this document.')
  const source = state.doc.toString(), current = markdownLinkTarget(state, target.embed)
  if (JSON.stringify(current) !== JSON.stringify(target)) throw new Error('The link target changed. Close this panel and try again.')
  const href = value.href.trim(), label = value.label || href
  if (!value.remove && (!href || /[\u0000-\u001f\u007f]/.test(href) || !allowedDocumentHref(href))) throw new Error('Enter a supported web address or local document link.')
  if (/\r|\n/.test(label)) throw new Error('Use a single line for the link text.')
  const unchanged = label === target.label
  if (!value.remove && unchanged && href === target.href && value.wiki === target.wiki) return {}
  let before = '', after = '', replacement = unchanged ? undefined : escapeText(label)
  const wiki = value.wiki === true && !/^[a-z][a-z\d+.-]*:/i.test(href)
  const changes: { from: number; to: number; insert: string }[] = []
  if (value.remove) {
    if (!target.existing) throw new Error(invalid)
    replacement = undefined
    if (!target.bracketed && !target.wiki) replacement = escapeText(target.label)
  } else if (wiki) {
    if (/[\[\]|]/.test(href) || /[\[\]|]/.test(label)) throw new Error('Wiki links cannot contain brackets or a vertical bar.')
    before = (target.embed ? '!' : '') + '[[' + href + (target.table ? '\\|' : '|'); after = ']]'
  } else {
    before = (target.embed ? '!' : '') + '['; after = '](' + destination(href) + (target.title ? ' "' + attribute(target.title) + '"' : '') + ')'
    if (!target.wiki && !target.bracketed && target.existing) replacement = escapeText(label)
  }
  if (!value.remove && !wiki && target.url && target.bracketed) {
    if (href !== target.href) changes.push({ ...target.url, insert: destination(href) })
    if (!unchanged) changes.push({ from: target.labelFrom, to: target.labelTo, insert: escapeText(label) })
  } else {
    if (source.slice(target.from, target.labelFrom) !== before) changes.push({ from: target.from, to: target.labelFrom, insert: before })
    if (replacement !== undefined) changes.push({ from: target.labelFrom, to: target.labelTo, insert: replacement })
    if (source.slice(target.labelTo, target.to) !== after) changes.push({ from: target.labelTo, to: target.to, insert: after })
  }
  const prepare = () => {
    changes.sort((a, b) => a.from - b.from || a.to - b.to)
    const changeSet = state.changes(changes.map(change => ({ ...change, insert: Text.of(change.insert.split('\n')) })))
    const result = changeSet.apply(state.doc).toString(), end = changeSet.mapPos(target.to, 1)
    const links = markdownReferences(result, parse(result)).filter(link => link.from < end && link.to > target.from)
    return { changeSet, result, end, links }
  }
  let prepared = prepare()
  if (value.remove && prepared.links.length) {
    // URL-shaped labels otherwise become implicit GFM links immediately after
    // unlinking. Escape their punctuation in place, retaining rich marks and
    // original line endings. Never modify syntax outside the captured label.
    for (const link of prepared.links) {
      if (link.from < target.from || link.to > prepared.end || link.embed) throw new Error(invalid)
      const punctuation = /[:@.\[]/.exec(prepared.result.slice(link.from, link.to))
      if (!punctuation) throw new Error(invalid)
      const at = prepared.changeSet.invertedDesc.mapPos(link.from + punctuation.index, 1)
      if (at < target.labelFrom || at >= target.labelTo) throw new Error(invalid)
      changes.push({ from: at, to: at, insert: '\\' })
    }
    prepared = prepare()
  }
  const { changeSet, end, links } = prepared
  if (!value.remove && !links.some(link => link.from === target.from && link.to === end && link.wiki === wiki && !!link.embed === !!target.embed)) throw new Error(invalid)
  if (value.remove && links.length) throw new Error(invalid)
  const anchor = value.remove ? target.from : target.from + before.length
  return { changes: changeSet, selection: EditorSelection.cursor(Math.min(end, anchor)), scrollIntoView: true,
    annotations: isolateHistory.of('full'), userEvent: 'input.link' }
}
