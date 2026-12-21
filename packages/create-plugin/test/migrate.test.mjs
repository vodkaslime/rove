import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { migrateImports, migratePluginYaml } from '../migrate.mjs'

const tools = createRequire(new URL('../../plugin-tools/package.json', import.meta.url))
const generator = createRequire(tools.resolve('@deepseek-ai/dsh-typert-generator/package.json'))
const ts = generator('typescript')
const aliases = { '@rove/cordis': '@deepseek-ai/cordis', '@rove/harness-tools': '@deepseek-ai/dsh-tools', '@rove/harness-tool-cordis': '@deepseek-ai/dsh-tool-cordis' }

test('static imports, exports, import types and augmentations migrate without rewriting ordinary strings', () => {
  const source = `// Keep documentation mentioning @rove/cordis.
import { Context } from '@rove/cordis'
export { Service } from "@rove/cordis"
declare module '@rove/cordis' { interface Context { example: string } }
type Tool = import('@rove/harness-tools').Tool
const dynamic = import('@rove/cordis')
const common = require('@rove/harness-tools')
const subpath = require.resolve('@rove/harness-tools/package.json')
const teaching = '@rove/cordis'
const unrelated = '@rove/cordis-extra'
`
  const { output, remaining } = migrateImports(ts, source, 'plugin.ts', aliases)
  assert.match(output, /import \{ Context \} from '@deepseek-ai\/cordis'/)
  assert.match(output, /export \{ Service \} from "@deepseek-ai\/cordis"/)
  assert.match(output, /declare module '@deepseek-ai\/cordis'/)
  assert.match(output, /import\('@deepseek-ai\/dsh-tools'\)/)
  assert.match(output, /import\('@deepseek-ai\/cordis'\)/)
  assert.match(output, /require\('@deepseek-ai\/dsh-tools'\)/)
  assert.match(output, /require.resolve\('@deepseek-ai\/dsh-tools\/package.json'\)/)
  assert.ok(output.includes("const teaching = '@rove/cordis'"))
  assert.ok(output.includes("const unrelated = '@rove/cordis-extra'"))
  assert.ok(output.includes('// Keep documentation mentioning @rove/cordis.'))
  assert.deepEqual(remaining, [{ line: 9, package: '@rove/cordis' }])
})

test('entry and patch names migrate while comments, configuration data and unevaluated JS remain intact', () => {
  const source = `# My preset
- id: tools
  name: '@rove/harness-tool-cordis'
- id: group
  name: cordis:group
  group: true
  config:
    - id: nested
      name: '@rove/harness-tools'
      disabled: !!js "globalThis.migrationExecuted = true"
      config:
        name: '@rove/cordis'
- insert:
    - id: inserted
      name: !!str '@rove/harness-tools'
`
  const output = migratePluginYaml(source, aliases)
  assert.ok(output.startsWith('# My preset'))
  assert.match(output, /registerInspectProviders: false/)
  assert.match(output, /@deepseek-ai\/dsh-tool-cordis/)
  assert.equal(output.match(/@deepseek-ai\/dsh-tools/g).length, 2)
  assert.ok(output.includes("name: '@rove/cordis'"))
  assert.match(output, /!!js "globalThis.migrationExecuted = true"/)
  assert.equal(globalThis.migrationExecuted, undefined)
  assert.equal(migratePluginYaml(output, aliases), output)
})

test('dynamic Cordis registration policy requires review and invalid YAML fails before execution', () => {
  assert.throws(() => migratePluginYaml("- name: '@rove/harness-tool-cordis'\n  config: !!js ctx.customPolicy\n", aliases), /review its dynamic configuration/)
  assert.throws(() => migratePluginYaml('- name: [\n', aliases))
})
