import { readFileSync } from 'node:fs'
import ts from 'typescript'

/** Read product copy from the shared dictionaries, without a second translation table. */
function activityLabel(locale) {
  const path = new URL(`../packages/runtime/src/i18n/${locale}.ts`, import.meta.url)
  const file = ts.createSourceFile(path.pathname, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true)
  let value
  const visit = node => {
    if (ts.isPropertyAssignment(node) && ts.isStringLiteralLike(node.name)
      && node.name.text === 'Roving…' && ts.isStringLiteralLike(node.initializer)) value = node.initializer.text
    ts.forEachChild(node, visit)
  }
  visit(file)
  if (!value) throw new Error(`Missing shared Agent activity copy: ${locale}`)
  return value
}

/** Retain the original Chat locale contract while using Rove's provider-neutral copy. */
export function adaptChatStatusCopy(local, source) {
  if (!['src/client/locale.ts', 'lib/types/client/locale.js', 'lib/client.js'].includes(local)) return source
  for (const [locale, original] of [['zh', '深度求索中...'], ['en', 'Deep diving...']]) {
    const pattern = new RegExp(`(['"])chat\\.deepDiving\\1:\\s*(['"])${original.replaceAll('.', '\\.')}\\2`, 'g')
    if ([...source.matchAll(pattern)].length !== 1) throw new Error(`Missing original Chat status copy: ${local}/${locale}`)
    source = source.replace(pattern, `"chat.deepDiving": ${JSON.stringify(activityLabel(locale))}`)
  }
  return source
}

/** Keep original plugin status labels readable and retain failed activation results. */
export function adaptStatusText(name, local, source) {
  if (name === '@deepseek-ai/dsh-client-ui-chat') return adaptChatStatusCopy(local, source)
  if (name === '@deepseek-ai/dsh-client-ui-theme' && ['src/styles/design-platform.css', 'lib/client.js'].includes(local)) {
    let output = source
    for (const [token, original, color, expected] of [
      ['success-primary', 'green-500', 'rgb(22, 101, 52)', 2],
      ['warn-label', 'amber-600', 'rgb(146, 64, 14)', 2],
      ['error-primary', 'red-600', 'rgb(185, 28, 28)', 1],
      ['error-primary', 'red-400', 'rgb(252, 165, 165)', 1],
    ]) {
      const pattern = new RegExp(`--dsw-alias-state-${token}:\\s*var\\(--dsw-static-${original}\\);`, 'g')
      if ([...output.matchAll(pattern)].length !== expected) throw new Error(`Missing original status token ${token}/${original} in ${local}`)
      // Repeated success/warning declarations belong to light, then dark.
      output = output.replace(new RegExp(pattern.source), `--dsw-alias-state-${token}: ${color};`)
    }
    return output
  }
  if (name !== '@deepseek-ai/dsh-client-ui-cordis') return source
  if (['src/client/CordisRunRow.tsx', 'lib/types/client/CordisRunRow.js', 'lib/client.js'].includes(local)) {
    // An activation error has no successful run metadata to correlate with
    // inventory. Its original tool result still identifies the failed call.
    const quote = local === 'lib/client.js' ? '"' : "'"
    const original = `attempt?.status === ${quote}failed${quote}`
    if (source.split(original).length !== 2) throw new Error(`Missing original Run-card failure branch in ${local}`)
    source = source.replace(original, `card.state === ${quote}error${quote} || ${original}`)
  }
  const modules = [['CordisRunRow', 'status', 1], ['CordisPanel', 'rowStatus', 2]]
  const readable = (css, statusClass, expected) => {
    let changed = 0
    const selector = new RegExp(`\\.${statusClass.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`)
    const result = css.replace(/([^{}]+)\{([^{}]*)\}/g, (rule, selectors, declarations) => {
      // Compiled class hashes can require CSS hex escapes (for example -\38 foo).
      const decoded = selectors.replace(/\\([0-9a-f]{1,6})[ \t\r\n\f]?|\\([^\r\n\f])/gi,
        (_match, hex, character) => hex ? String.fromCodePoint(parseInt(hex, 16)) : character)
      if (!selector.test(decoded)) return rule
      return `${selectors}{${declarations.replace(/color:\s*var\(--dsw-alias-label-caption\)/g, () => {
        changed++
        return 'color: var(--dsw-alias-label-secondary)'
      })}}`
    })
    if (changed !== expected) throw new Error(`Missing original status text rules in ${local}: ${changed}/${expected}`)
    return result
  }
  for (const [component, field, expected] of modules) {
    if ([`src/client/${component}.module.css`, `lib/types/client/${component}.module.css`].includes(local)) {
      return readable(source, field, expected)
    }
  }
  if (local !== 'lib/client.js') return source
  let output = source
  for (const [component, field, expected] of modules) {
    const classes = output.match(new RegExp(`var ${component}_module_css_default = (\\{[\\s\\S]*?\\});`))
    if (!classes) throw new Error(`Missing original ${component} CSS module identities`)
    const statusClass = JSON.parse(classes[1])[field]
    if (typeof statusClass !== 'string') throw new Error(`Missing original ${component} status class`)
    const pattern = new RegExp(`(const css(?:\\$\\d+)? = )("(?:\\\\.|[^"\\\\])*")(;\\s+const tagId(?:\\$\\d+)? = "@deepseek-ai/dsh-client-ui-cordis/${component}\\.module\\.css";)`, 'g')
    if ([...output.matchAll(pattern)].length !== 1) throw new Error(`Missing original ${component} bundled styles`)
    output = output.replace(pattern, (_match, prefix, css, suffix) => prefix + JSON.stringify(readable(JSON.parse(css), statusClass, expected)) + suffix)
  }
  return output
}
