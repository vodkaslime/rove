/** Ship the reviewable editor template through the original module package owner. */
import { mkdir, writeFile } from 'node:fs/promises'
import { templateManifest, templateSource, templateClientSource } from '../packages/runtime/dist/module-manifest.js'
const directory = new URL('../packages/editor/lib/module/', import.meta.url)
const manifest = templateManifest({ name: 'text-editor', description: 'Edit text and code with documents, search, file browsing and built-in preferences.', template: 'text-editor' }, 'local')
function replace(source, from, to) {
  if (!source.includes(from) || source.indexOf(from) !== source.lastIndexOf(from)) throw new Error('The editor template changed; review its built-in bindings before delivery.')
  return source.replace(from, to)
}
// Reserve separate settings, recovery and view identities from user-named templates.
const host = replace(replace(templateSource(manifest),
  "const namespace = 'rove-editor-' + workspace.id + '-' + moduleName;", "const namespace = 'rove-builtin-editor-' + workspace.id;"),
  'name: moduleName, namespace,', "name: moduleName, identity: 'builtin:text-editor', namespace,")
const client = replace(templateClientSource(manifest),
  "id: moduleName + '-editor', label: () => translate('Text editor') + ' · ' + moduleName,", "id: 'rove-builtin-text-editor', label: () => translate('Text editor'),")
await mkdir(directory, { recursive: true })
await Promise.all([
  writeFile(new URL('module.json', directory), JSON.stringify(manifest, null, 2) + '\n'),
  writeFile(new URL('index.js', directory), host),
  writeFile(new URL('client.js', directory), client),
])
