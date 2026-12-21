export const markdownLineStart = (text: string, at: number) => Math.max(text.lastIndexOf('\n', at - 1) + 1, text.startsWith('\ufeff') ? 1 : 0)
const columns = (value: string) => [...value].reduce((width, char) => char === '\t' ? width + 4 - width % 4 : width + 1, 0)
function unindent(line: string, width: number, quotes: number) {
  let index = 0, count = 0
  while (index < line.length && count < width && (/[\t ]/.test(line[index]!) || line[index] === '>' && quotes > 0)) {
    if (line[index] === '>') quotes--
    count = line[index] === '\t' ? count + 4 - count % 4 : count + 1; index++
  }
  return ' '.repeat(Math.max(0, count - width)) + line.slice(index)
}

/** A parsed passage begins after its enclosing list/quote prefix. Remove that
 * container only from subsequent lines, retaining authored bytes and newlines. */
export function outdentMarkdownPassage(source: string, from: number, fragment: string) {
  const prefix = source.slice(markdownLineStart(source, from), from), width = columns(prefix), quotes = [...prefix].filter(char => char === '>').length
  return fragment.split(/(\r?\n)/).map((part, index) => index > 0 && index % 2 === 0 ? unindent(part, width, quotes) : part).join('')
}
