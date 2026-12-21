/** Expose the existing Schemastery constructor to authored Host modules. */
export function adaptModuleSchema(name, local, source) {
  if (name !== '@deepseek-ai/dsh-cordis-host-runner') return source
  if (!['src/sandbox.ts', 'lib/types/sandbox.js', 'lib/types/sandbox.d.ts', 'lib/index.js'].includes(local)) return source
  const declaration = local.endsWith('.d.ts')
  const symbol = local === 'lib/index.js' ? 'z' : 'Schema'
  if (!declaration) {
    if (local !== 'lib/index.js') source = `import Schema from '@deepseek-ai/schemastery';\n${source}`
    const anchor = /console: taggedConsole\(id\),/g
    if ([...source.matchAll(anchor)].length !== 1) throw new Error(`Missing module Schema seam: ${local}`)
    source = source.replace(anchor, `$&\n    Schema: ${symbol},`)
  }
  const anchor = declaration ? /readonly name: "console";/g : /name: ['"]console['"],/g
  if ([...source.matchAll(anchor)].length !== 1) throw new Error(`Missing module Schema inspection seam: ${local}`)
  const info = declaration
    ? 'readonly name: "Schema"; readonly description: "Original Schemastery constructor for settings.register; no alternate settings store."; readonly signatures: readonly ["Schema.object(fields), Schema.string(), Schema.number(), Schema.boolean(), Schema.array(inner), Schema.dict(inner), Schema.union(values)"]; }, { '
    : 'name: "Schema", description: "Original Schemastery constructor for settings.register; no alternate settings store.", signatures: ["Schema.object(fields), Schema.string(), Schema.number(), Schema.boolean(), Schema.array(inner), Schema.dict(inner), Schema.union(values)"], }, { '
  return source.replace(anchor, info + '$&')
}
