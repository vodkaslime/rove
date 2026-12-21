import { fromMarkdown } from 'mdast-util-from-markdown'
import { mathFromMarkdown } from 'mdast-util-math'
import { math } from 'micromark-extension-math'
import type { DocumentBlock, Json } from './document.js'

export type TechnicalKind = 'math' | 'mermaid'
export const technicalTypes = ['math', 'mermaid'] as const
export const inlineMathType = 'roveInlineMath'
export const MAX_TECHNICAL_SOURCE = 32768
export interface TechnicalContent { kind: TechnicalKind; source: string; inline?: boolean }
export function technicalMarkdown(value: TechnicalContent): string {
  if (value.inline) return '$' + value.source.replace(/\r?\n/g, ' ') + '$'
  // A fenced math block also handles source containing literal dollar delimiters.
  if (value.kind === 'math' && !/^\s*\$\$/m.test(value.source)) return '$$\n' + value.source + '\n$$'
  const fence = '`'.repeat(Math.max(3, ...[...value.source.matchAll(/`+/g)].map(match => match[0].length + 1)))
  return fence + value.kind + '\n' + value.source + '\n' + fence
}

/** Tokenize only parsed math and technical code nodes, never code literals or prose guesses. */
export function prepareTechnicalMarkdown(source: string) {
  const tree = fromMarkdown(source, { extensions: [math()], mdastExtensions: [mathFromMarkdown()] })
  const entries = new Map<string, TechnicalContent>(), edits: { from: number; to: number; text: string }[] = []
  const prefix = 'ROVETECH' + crypto.randomUUID().replaceAll('-', '')
  type Node = { type: string; value?: string; lang?: string | null; children?: Node[]; position?: { start: { offset?: number }; end: { offset?: number } } }
  const visit = (node: Node) => {
    const kind = node.type === 'math' || node.type === 'inlineMath' ? 'math' : node.type === 'code' && technicalTypes.includes(node.lang as TechnicalKind) ? node.lang as TechnicalKind : undefined
    if (kind && node.position?.start.offset !== undefined && node.position.end.offset !== undefined) {
      const token = prefix + entries.size + 'END'
      entries.set(token, { kind, source: node.value ?? '', inline: node.type === 'inlineMath' })
      edits.push({ from: node.position.start.offset, to: node.position.end.offset, text: token })
    } else node.children?.forEach(visit)
  }
  visit(tree)
  for (const edit of edits.sort((a, b) => b.from - a.from)) source = source.slice(0, edit.from) + edit.text + source.slice(edit.to)
  return { source, restore: (blocks: DocumentBlock[]) => restoreTechnicalBlocks(blocks, entries) }
}

function restoreTechnicalBlocks(blocks: DocumentBlock[], entries: Map<string, TechnicalContent>): DocumentBlock[] {
  const inline = (value: Json): Json => {
    if (Array.isArray(value)) return value.flatMap(item => {
      if (!item || typeof item !== 'object' || Array.isArray(item) || item.type !== 'text' || typeof item.text !== 'string') return [inline(item)]
      let chunks: Json[] = [item]
      for (const [token, content] of entries) if (content.inline) chunks = chunks.flatMap(chunk => {
        if (!chunk || typeof chunk !== 'object' || Array.isArray(chunk) || typeof chunk.text !== 'string') return [chunk]
        const parts: Json[] = []
        chunk.text.split(token).forEach((text, index) => { if (index) parts.push({ type: inlineMathType, props: { source: content.source } }); if (text) parts.push({ ...chunk, text }) })
        return parts
      })
      return chunks
    })
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, value]) => [key, inline(value)]))
    return value
  }
  return blocks.map(block => {
    const content = Array.isArray(block.content) && block.content.length === 1 ? block.content[0] : undefined
    const text = content && typeof content === 'object' && !Array.isArray(content) ? content.text : undefined
    const entry = typeof text === 'string' ? entries.get(text) : undefined
    const result = entry && !entry.inline ? { id: block.id, type: entry.kind, props: { source: entry.source } } : { ...block, ...(block.content !== undefined ? { content: inline(block.content) } : {}) }
    return { ...result, ...(block.children ? { children: restoreTechnicalBlocks(block.children, entries) } : {}) }
  })
}

/** The lossy prose serializer sees inert text tokens; technical source is handled explicitly. */
export function prepareTechnicalExport(blocks: DocumentBlock[]) {
  const entries = new Map<string, TechnicalContent>(), prefix = 'ROVETECH' + crypto.randomUUID().replaceAll('-', '')
  const token = (entry: TechnicalContent) => { const token = prefix + entries.size + 'END'; entries.set(token, entry); return token }
  const inline = (value: Json): Json => {
    if (Array.isArray(value)) return value.map(inline)
    if (!value || typeof value !== 'object') return value
    if (value.type === inlineMathType) {
      const props = value.props as Record<string, Json> | undefined
      return { type: 'text', text: token({ kind: 'math', source: String(props?.source ?? ''), inline: true }), styles: {} }
    }
    return Object.fromEntries(Object.entries(value).map(([key, value]) => [key, inline(value)]))
  }
  const visit = (blocks: DocumentBlock[]): DocumentBlock[] => blocks.map(block => ({
    ...(technicalTypes.includes(block.type as TechnicalKind) ? { id: block.id, type: 'paragraph', content: [{ type: 'text', text: token({ kind: block.type as TechnicalKind, source: String(block.props?.source ?? '') }), styles: {} }] }
      : { ...block, ...(block.content !== undefined ? { content: inline(block.content) } : {}) }),
    ...(block.children ? { children: visit(block.children) } : {}),
  }))
  return { blocks: visit(blocks), entries }
}
