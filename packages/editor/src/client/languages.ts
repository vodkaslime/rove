import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { javascript } from '@codemirror/lang-javascript'
import { json } from '@codemirror/lang-json'
import { html } from '@codemirror/lang-html'
import { css } from '@codemirror/lang-css'
import { python } from '@codemirror/lang-python'
import { yaml } from '@codemirror/lang-yaml'
import { sql } from '@codemirror/lang-sql'

const fencedLanguages = new Map([
  ...['js', 'javascript', 'jsx'].map(name => [name, javascript({ jsx: true }).language] as const),
  ...['ts', 'typescript', 'tsx'].map(name => [name, javascript({ typescript: true, jsx: true }).language] as const),
  ...['py', 'python'].map(name => [name, python().language] as const),
  ...['yml', 'yaml'].map(name => [name, yaml().language] as const),
  ['json', json().language], ['html', html().language], ['css', css().language], ['sql', sql().language],
])

export const languages = ['auto', 'text', 'markdown', 'javascript', 'typescript', 'json', 'html', 'css', 'python', 'yaml', 'sql'] as const
export type Language = typeof languages[number]
export function languageName(path: string, selected: Language): Language {
  if (selected !== 'auto') return selected
  const ext = path.split('.').at(-1)?.toLowerCase()
  return ({ md: 'markdown', markdown: 'markdown', mdx: 'markdown', js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript', ts: 'typescript', tsx: 'typescript', json: 'json', html: 'html', htm: 'html', css: 'css', py: 'python', yml: 'yaml', yaml: 'yaml', sql: 'sql' } as Record<string, Language>)[ext ?? ''] ?? 'text'
}
const support = new Map<Language, ReturnType<typeof createLanguageSupport>>()
/** Language extensions are immutable; the parser state still belongs to each
 * editor. Appearance updates must not install a new Markdown language object. */
export function languageSupport(path: string, selected: Language) {
  const name = languageName(path, selected)
  if (!support.has(name)) support.set(name, createLanguageSupport(name))
  return support.get(name)!
}
function createLanguageSupport(name: Language) {
  switch (name) {
    case 'markdown': return markdown({ base: markdownLanguage, codeLanguages: info => fencedLanguages.get(info.trim().split(/\s+/)[0]!.toLowerCase()) ?? null })
    case 'javascript': return javascript({ jsx: true })
    case 'typescript': return javascript({ typescript: true, jsx: true })
    case 'json': return json()
    case 'html': return html()
    case 'css': return css()
    case 'python': return python()
    case 'yaml': return yaml()
    case 'sql': return sql()
    default: return []
  }
}
