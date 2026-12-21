/** Bind the original management renderer's owned copy to its existing locale payload. */
import ts from 'typescript'

const staticCopy = {
  '#open-core-profile': 'Core configuration',
  '#install-archive': 'Install from file…',
  '.archive-help': 'Choose a plugin .tgz package to install or replace a local plugin. The app keeps its own copy.',
  '#progress-details summary': 'Package manager output',
  '#copy-progress': 'Copy details',
  '#core-profile-heading': 'Core configuration',
  '#core-profile > p:not([id])': 'Advanced YAML overrides for this Host. Changes apply to all its workspaces. Applying checks the configuration and restarts the workspace, closing terminals and discarding temporary plugins.',
  'label[for="profile-source"]': 'Core configuration YAML',
  '#profile-help': 'Use a YAML patch list. An empty list ([]) uses bundle defaults. Edit config to replace a row’s configuration; disable and insert rows to replace a provider. Drafts remain while Rove is open.',
  '#profile-error summary': 'Error details',
  '#profile-apply': 'Apply and restart',
  '#profile-reload': 'Reload saved configuration',
  '#profile-discard-confirm > p': 'Discard your unsaved edits and load the saved configuration?',
  '#profile-keep': 'Keep editing',
  '#profile-discard': 'Discard edits and reload',
}
const dynamicCopy = new Set([
  'Preparing packages', 'Downloading and installing packages', 'Checking the updated workspace',
  'Activating the update', 'Restarting the workspace', 'Completed', 'Failed',
  'Copied package operation details.', 'Preparing the saved dependency graph', 'Elapsed: ',
  'Waiting for package-manager output…', 'Checking the saved dependencies and configuration.',
  'Correct the configuration below and apply again. Your draft is retained.', 'The updated workspace is ready.',
  'Package downloads may retry. The output below shows their progress.',
  'Review the output, then retry the package action above. Refresh checks the installed versions.',
  'Could not read package progress. Retrying… ', 'Replace from file…', 'Choose a replacement package…',
  'Local archive', 'No package selected.', 'Choose a plugin package…', 'Configuration is not loaded.',
  'Matches the loaded configuration.', 'Unsaved changes.', 'Loading saved core configuration…',
  'Configuration applied. The workspace has restarted.', 'Applying core configuration…',
])
export function adaptManagerLocale(name, content) {
  if (name !== 'plugin-manager.js') return content
  const sf = ts.createSourceFile(name, content, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS), edits = []
  const visit = node => {
    if (ts.isStringLiteral(node) && dynamicCopy.has(node.text)) {
      let declaration = node.parent
      while (declaration && !ts.isVariableDeclaration(declaration)) declaration = declaration.parent
      if (declaration?.name.getText(sf) !== 'phases') edits.push({ start: node.getStart(sf), end: node.end, text: `message(${JSON.stringify(node.text)})` })
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  for (const edit of edits.sort((a, b) => b.start - a.start)) content = content.slice(0, edit.start) + edit.text + content.slice(edit.end)
  content = content.replace('const locale = await api.locale()', 'let locale = await api.locale()')
    .replace('const messages = locale.messages', 'let messages = { ...locale.messages, ...locale.rove }')
    .replace('messages[key].replaceAll', '(messages[key] ?? key).replaceAll')
    .replace(': phases[next.phase]', ': message(phases[next.phase])')
    .replace('  let previousPhase\n', '  let previousPhase\n  let localeChanged = false\n')
    .replace('if (previousPhase !== next.phase) {', 'if (previousPhase !== next.phase || localeChanged) {')
    .replace('if (!observedBusy) await render()', 'if (previousPhase !== next.phase && !observedBusy) await render()')
    .replace("if (next.phase === 'completed' && next.operation === 'Apply core configuration')", "if (previousPhase !== next.phase && next.phase === 'completed' && next.operation === 'Apply core configuration')")
    .replace('if (observedBusy || previousPhase !== next.phase) status.textContent', 'if (observedBusy || previousPhase !== next.phase || localeChanged) status.textContent')
    .replace('previousPhase = next.phase', 'previousPhase = next.phase\n        localeChanged = false')
    .replace('progressTitle.textContent = next.operation', 'const operationLabel = next.message ? message(next.message.key, next.message.values) : message(next.operation)\n        progressTitle.textContent = operationLabel')
    .replace("observedBusy ? next.operation + ' — '", "observedBusy ? operationLabel + ' — '")
  const start = content.indexOf('  document.documentElement.lang = locale.id')
  const end = content.indexOf('\n\n  const list =', start)
  if (start < 0 || end < 0) throw new Error('Original management locale initialization changed')
  const initial = content.slice(start, end)
  content = content.slice(0, start) + `  function applyLocale() {\n${initial}
    const copy = ${JSON.stringify(staticCopy)}
    for (const [selector, key] of Object.entries(copy)) document.querySelector(selector).textContent = message(key)
    document.querySelector('#package-progress').setAttribute('aria-label', message('Package operation'))
    document.querySelector('#progress-bar').setAttribute('aria-label', message('Package operation in progress'))
    document.querySelector('#progress-output').setAttribute('aria-label', message('Package manager output'))
  }
  applyLocale()` + content.slice(end)
  content = content.replace("  await load(messages.loadingPlugins, '')", `  let localeRevision = 0
  const offLocale = api.onLocaleChanged?.(async () => {
    const revision = ++localeRevision
    const next = await api.locale()
    if (disposed || revision !== localeRevision) return
    locale = next
    messages = { ...next.messages, ...next.rove }
    applyLocale()
    refreshProfileControls()
    localeChanged = true
    await render()
  })
  window.addEventListener('beforeunload', () => offLocale?.(), { once: true })
  await load(messages.loadingPlugins, '')`)
  return content
}
