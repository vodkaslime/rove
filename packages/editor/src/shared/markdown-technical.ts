import { mathFromMarkdown } from 'mdast-util-math'
import { math } from 'micromark-extension-math'
import { markdownTree, type MarkdownNode } from './markdown-links.js'
import { technicalTypes, type TechnicalContent, type TechnicalKind } from './document-technical.js'

export interface MarkdownTechnical extends TechnicalContent { from: number; to: number; raw: string }
export const hasMarkdownTechnical = (source: string) => source.includes('$') || /(?:`{3,}|~{3,})[ \t]*(?:math|mermaid)\b/.test(source)

/** The existing Markdown parser owns delimiter, nesting, code/HTML and escape
 * semantics. Positions refer to the original source, including its BOM. */
export function markdownTechnical(source: string): MarkdownTechnical[] {
  if (!hasMarkdownTechnical(source)) return []
  const root = markdownTree(source, { extensions: [math()], mdastExtensions: [mathFromMarkdown()] }), result: MarkdownTechnical[] = []
  const visit = (node: MarkdownNode & { lang?: string | null }) => {
    const kind = node.type === 'math' || node.type === 'inlineMath' ? 'math'
      : node.type === 'code' && technicalTypes.includes(node.lang as TechnicalKind) ? node.lang as TechnicalKind : undefined
    const from = node.position?.start.offset, to = node.position?.end.offset
    if (kind && from !== undefined && to !== undefined) result.push({ kind, source: node.value ?? '', inline: node.type === 'inlineMath', from, to, raw: source.slice(from, to) })
    else node.children?.forEach(visit)
  }
  visit(root)
  return result
}
