import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import ts from 'typescript'

const failures = []
function dictionary(source) {
  const file = ts.createSourceFile('dictionary.ts', source, ts.ScriptTarget.Latest, true)
  const entries = new Map()
  function visit(node) {
    if (ts.isPropertyAssignment(node) && ts.isStringLiteralLike(node.name) && ts.isStringLiteralLike(node.initializer)) {
      if (entries.has(node.name.text)) failures.push(`Duplicate dictionary key: ${node.name.text}`)
      entries.set(node.name.text, node.initializer.text)
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  return entries
}
const en = dictionary(await readFile('packages/runtime/src/i18n/en.ts', 'utf8'))
const zh = dictionary(await readFile('packages/runtime/src/i18n/zh.ts', 'utf8'))
const placeholders = value => [...new Set([...value.matchAll(/\{([A-Za-z]\w*)\}/g)].map(match => match[1]))].sort().join(',')
for (const key of new Set([...en.keys(), ...zh.keys()])) {
  if (!en.get(key) || !zh.get(key)) failures.push(`Missing English/Chinese message: ${key}`)
  else if (placeholders(en.get(key)) !== placeholders(zh.get(key))) failures.push(`Placeholder mismatch: ${key}`)
}

const roots = ['apps/desktop/renderer/src', 'apps/desktop/electron', 'apps/cli/src', 'packages/desktop-client/src/client', 'packages/desktop-terminal/src/client', 'packages/desktop-integration/src/client', 'packages/editor/src/client', 'packages/kitty-mode/module', 'packages/quake/module', 'packages/memo/src/client', 'packages/memo/module', 'packages/media/src/client', 'packages/media/module']
// Brand, font specimens and literal code/shortcut examples are not UI prose.
const technicalCopy = new Set(['ROVE', 'Rove', 'Aa', 'Ab', '/v1', '/chat/completions', 'ROVE_SETTINGS_PATH', 'module.json', 'T', 'Ctrl', '~/projects/my-app', 'laptop-stats'])
let files = 0
for (const root of roots) for (const name of await readdir(root, { recursive: true })) {
  if (name.endsWith('.css')) {
    const path = join(root, name), source = await readFile(path, 'utf8')
    if (/\[(?:aria-label|title|placeholder)\s*[*^$|~]?=/.test(source)) failures.push(`${path}: CSS must not select localized labels`)
  }
  if (!/\.(tsx?|cts|js)$/.test(name)) continue
  files++
  const path = join(root, name), text = await readFile(path, 'utf8')
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, name.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const report = (node, message) => failures.push(`${path}:${file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1}: ${message}`)
  const copy = (node, value) => {
    const trimmed = value.trim()
    if (/[a-zA-Z\u4e00-\u9fff]/.test(trimmed) && !technicalCopy.has(trimmed)) report(node, `Untranslated product copy: ${trimmed}`)
  }
  const copyExpression = value => {
    if (ts.isStringLiteralLike(value)) copy(value, value.text)
    else if (ts.isConditionalExpression(value)) { copyExpression(value.whenTrue); copyExpression(value.whenFalse) }
    else if (ts.isParenthesizedExpression(value)) copyExpression(value.expression)
    else if (ts.isBinaryExpression(value)) {
      if ([ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.PlusToken].includes(value.operatorToken.kind)) copyExpression(value.left)
      if ([ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.PlusToken].includes(value.operatorToken.kind)) copyExpression(value.right)
    } else if (ts.isTemplateExpression(value)) {
      copy(value.head, value.head.text)
      for (const span of value.templateSpans) { copyExpression(span.expression); copy(span.literal, span.literal.text) }
    }
  }
  function visit(node) {
    if (ts.isJsxText(node)) copy(node, node.text)
    if (ts.isJsxAttribute(node) && ['aria-label', 'title', 'placeholder', 'alt'].includes(node.name.text) && node.initializer) {
      const value = ts.isJsxExpression(node.initializer) ? node.initializer.expression : node.initializer
      if (value) copyExpression(value)
    }
    if (ts.isJsxExpression(node) && node.expression) {
      const parent = node.parent
      if (ts.isJsxElement(parent) || ts.isJsxFragment(parent)) copyExpression(node.expression)
    }
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 't') {
      const key = node.arguments[0]
      if (key && ts.isStringLiteralLike(key) && !en.has(key.text)) report(key, `Unknown Rove message key: ${key.text}`)
    }
    if (ts.isJsxAttribute(node) && ['className', 'id', 'data-phase', 'data-state'].includes(node.name.text)) {
      function check(value) {
        if (ts.isCallExpression(value) && ts.isIdentifier(value.expression)
            && ['t', 'statusLabel', 'nativeTranslate'].includes(value.expression.text)) report(value, 'Translated copy must not control DOM identity, CSS classes or state attributes')
        ts.forEachChild(value, check)
      }
      if (node.initializer) check(node.initializer)
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
}
if (failures.length) { console.error(failures.join('\n')); process.exitCode = 1 }
else console.log(`Verified ${en.size} English/Chinese messages, named placeholders, translation calls and JSX copy in ${files} owned source files.`)
