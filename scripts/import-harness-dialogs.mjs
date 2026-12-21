import { readFileSync } from 'node:fs'
import ts from 'typescript'
const hook = readFileSync(new URL('./import-harness-dialog-focus.ts', import.meta.url), 'utf8')
const emitted = ts.transpileModule(hook, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText

/** Retain the original components; constrain keyboard work to the current dialog. */
export function adaptDialogs(name, local, source) {
  const primitives = name === '@deepseek-ai/dsh-client-ui-primitives'
  const settings = name === '@deepseek-ai/dsh-client-ui-settings-general'
  const modal = primitives && ['src/Modal.tsx', 'lib/types/Modal.js', 'lib/index.js'].includes(local)
  const panel = settings && ['src/client/SettingsRoot.tsx', 'lib/types/client/SettingsRoot.js', 'lib/client.js'].includes(local)
  let output = source
  const replace = (pattern, replacement) => {
    const count = typeof pattern === 'string' ? output.split(pattern).length - 1 : [...output.matchAll(pattern)].length
    if (count !== 1) throw new Error(`Dialog adaptation changed: ${name}/${local}: ${pattern} (${count})`)
    output = output.replace(pattern, replacement)
  }
  if (modal || panel) {
    const typed = local.endsWith('.tsx'), factory = panel && local === 'lib/client.js'
    const functionName = modal ? 'Modal' : 'SettingsPanel'
    const declaration = (output.includes('export function ' + functionName + '(') ? 'export ' : '') + 'function ' + functionName + '('
    replace(declaration, (typed ? hook : factory ? emitted.replace(/\buse(Effect|Ref)\b/g, 'react.use$1') : emitted) + '\n' + declaration)
    // Do not let an inline onClose identity change dismantle the focus scope.
    const start = output.indexOf('function ' + functionName + '(')
    const prefix = output.slice(0, start)
    let component = output.slice(start)
    const effect = modal
      ? /(?:\(0, react\.useEffect\)|useEffect)\(\(\) => \{[\s\S]*?\}, \[open, onClose\]\);?/g
      : /(?:\(0, react\.useEffect\)|useEffect)\(\(\) => \{[\s\S]*?\}, \[onClose\]\);?/g
    if ([...component.matchAll(effect)].length !== 1) throw new Error(`Missing original dialog Escape: ${local}`)
    component = component.replace(effect, `const dialogRef = useRoveDialogFocus(${modal ? 'open' : 'true'}, onClose);`)
    output = prefix + component
    if (typed) replace(/role="dialog"(?=\s+aria-modal=)/g, 'ref={dialogRef} tabIndex={-1} role="dialog"')
    else replace(modal
      ? /role: ["']dialog["'](?=,\s*["']aria-modal["']: ["']true["'],\s*["']aria-label["']: title)/g
      : /role: ["']dialog["'](?=,\s*["']aria-modal["']: ["']true["'],\s*["']aria-labelledby["']: titleId)/g,
      'ref: dialogRef, tabIndex: -1, role: "dialog"')
    if (modal && local !== 'lib/index.js') replace("import { useEffect } from 'react'", "import { useEffect, useRef } from 'react'")
  }
  if (primitives && ['src/Menu.tsx', 'lib/types/Menu.js', 'lib/index.js'].includes(local)) {
    // A native dialog makes body portals inert. Attach to the actual owner;
    // fixed positioning still uses the viewport in these untransformed cards.
    replace('createPortal(list, document.body)', "createPortal(list, rootRef.current?.closest('dialog, [role=\"dialog\"]') ?? document.body)")
    replace(/if \(e\.key === (['"])Escape\1\) \{/g, `if (e.defaultPrevented || e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Escape') {
        e.preventDefault();`)
  }
  return output
}
