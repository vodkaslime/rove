import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { runInNewContext } from 'node:vm'
import { test } from 'node:test'

const require = createRequire(import.meta.url)
const presetPath = require.resolve('@rove/harness-plugin-build')
const presetUrl = pathToFileURL(presetPath).href
const watchUrl = pathToFileURL(require.resolve('@rove/harness-plugin-build/watch')).href
const bundlerUrl = pathToFileURL(createRequire(presetPath).resolve('tsdown')).href
const watcherUrl = new URL('../watch.mjs', import.meta.url).href

function start(entry, cwd) {
  const child = spawn(process.execPath, [entry], { cwd, stdio: ['ignore', 'pipe', 'pipe'] })
  let output = ''
  const append = chunk => { output = (output + chunk).slice(-30000) }
  child.stdout.on('data', append)
  child.stderr.on('data', append)
  const done = new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('close', (code, signal) => resolve({ code, signal, output }))
  })
  return { child, done, output: () => output }
}

async function eventually(check, diagnostic) {
  const deadline = Date.now() + 15000
  while (Date.now() < deadline) {
    if (await check()) return
    await new Promise(resolve => setTimeout(resolve, 50))
  }
  assert.fail(diagnostic())
}

async function fixture(root, directory, name) {
  const path = join(root, directory)
  await mkdir(join(path, 'src/client'), { recursive: true })
  await mkdir(join(path, 'lib/types'), { recursive: true })
  await writeFile(join(path, 'package.json'), JSON.stringify({ name, type: 'module',
    dependencies: { '@deepseek-ai/cordis': '4.0.2' },
    dsh: { client: { platform: 'web', entry: './lib/client.js' } },
  }))
  await writeFile(join(path, 'lib/types/index.js'), 'export { Service } from "@deepseek-ai/cordis"\n')
  await writeFile(join(path, 'src/client/index.ts'), 'import css from "./view.module.css"\nexport function apply(ctx) { ctx.provide("fixture", { value: "first", className: css.panel }) }\n')
  await writeFile(join(path, 'src/client/view.module.css'), '.panel { color: red }\n')
  await writeFile(join(path, 'tsdown.config.mjs'), `import { clientBundle } from ${JSON.stringify(presetUrl)}\nexport default clientBundle(${JSON.stringify(name)}, ['lib/types/index.js'])\n`)
  return path
}

function contribution(source, name) {
  let registered
  runInNewContext(source, { window: { __ModuleLoader__: { load: row => { registered = row } } } })
  assert.equal(registered.id, name)
  const plugin = registered.factory(specifier => { throw new Error(`Unexpected runtime dependency: ${specifier}`) })
  let value
  plugin.apply({ provide: (key, result) => { assert.equal(key, 'fixture'); value = result } })
  return value
}

test('original plugin builds discover grouped and Rove package layouts without bypassing Client purity', { timeout: 60000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-build-layouts-'))
  try {
    await writeFile(join(root, 'package.json'), JSON.stringify({ name: 'fixture-root', private: true, type: 'module' }))
    const directories = ['packages/example/grouped', 'packages/flat', 'apps/frame', 'vendor/imported']
    const names = directories.map((_, i) => `@rove-fixture/layout-${i}`)
    for (const [i, directory] of directories.entries()) await fixture(root, directory, names[i])
    const native = join(root, 'apps/frame')
    const stylesheetPackage = join(native, 'node_modules/terminal-styles')
    await mkdir(stylesheetPackage, { recursive: true })
    await writeFile(join(stylesheetPackage, 'package.json'), JSON.stringify({ name: 'terminal-styles', exports: { './theme.css': './theme.css' } }))
    await writeFile(join(stylesheetPackage, 'theme.css'), '.external-terminal { padding: 37px }\n')
    const nativeSource = join(native, 'src/client/index.ts')
    await writeFile(nativeSource, 'import "terminal-styles/theme.css"\n' + await readFile(nativeSource, 'utf8'))
    const build = join(root, 'build.mjs')
    await writeFile(build, `import { build } from ${JSON.stringify(bundlerUrl)}\nimport { discoverPluginDirs } from ${JSON.stringify(watchUrl)}\nimport assert from 'node:assert/strict'\nassert.deepEqual(discoverPluginDirs(), ${JSON.stringify([...directories].sort())})\nawait build({ cwd: process.cwd(), workspace: ${JSON.stringify(directories)} })\n`)
    const built = await start(build, root).done
    assert.equal(built.code, 0, built.output)
    for (const [i, directory] of directories.entries()) {
      const path = join(root, directory)
      const bundle = await readFile(join(path, 'lib/client.js'), 'utf8')
      assert.equal(contribution(bundle, names[i]).value, 'first')
      assert.ok(contribution(bundle, names[i]).className.endsWith('_panel'))
      assert.ok(!bundle.includes(root))
      assert.match(await readFile(join(path, 'lib/index.js'), 'utf8'), /from ["']@deepseek-ai\/cordis["']/)
      const map = JSON.parse(await readFile(join(path, 'lib/client.js.map'), 'utf8'))
      assert.ok(map.sourcesContent.some(source => source?.includes('ctx.provide')))
    }
    const previous = await readFile(join(native, 'lib/client.js'), 'utf8')
    assert.match(previous, /padding:37px/)
    await writeFile(join(native, 'src/client/index.ts'), 'import { InputHub } from "@deepseek-ai/dsh-client-ui-conversation/ui/input/hub"\nexport const apply = InputHub\n')
    const rejected = await start(build, root).done
    assert.notEqual(rejected.code, 0, rejected.output)
    assert.match(rejected.output, /client bundle purity/)
    assert.equal(await readFile(join(native, 'lib/client.js'), 'utf8'), previous)
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('the SDK watcher rebuilds a flat application plugin and its CSS with the original watcher', { timeout: 60000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-watch-layout-'))
  let watcher
  try {
    await writeFile(join(root, 'package.json'), JSON.stringify({ name: 'fixture-root', private: true, type: 'module' }))
    const name = '@rove-fixture/frame'
    const path = await fixture(root, 'apps/frame', name)
    const entry = join(root, 'watch.mjs')
    await writeFile(entry, `process.argv[2] = '50'\nawait import(${JSON.stringify(watcherUrl)})\n`)
    watcher = start(entry, root)
    await eventually(() => watcher.output().includes('Plugin watcher ready:'), watcher.output)
    const bundlePath = join(path, 'lib/client.js')
    const before = await readFile(bundlePath, 'utf8')
    assert.equal(contribution(before, name).value, 'first')
    await writeFile(join(path, 'src/client/index.ts'), 'import css from "./view.module.css"\nexport function apply(ctx) { ctx.provide("fixture", { value: "second", className: css.panel }) }\n')
    await eventually(async () => (await readFile(bundlePath, 'utf8')).includes('second'), watcher.output)
    assert.equal(contribution(await readFile(bundlePath, 'utf8'), name).value, 'second')
    await writeFile(join(path, 'src/client/view.module.css'), '.panel { color: lime; padding: 23px }\n')
    await eventually(async () => (await readFile(bundlePath, 'utf8')).includes('padding:23px'), watcher.output)
  } finally {
    if (watcher) { watcher.child.kill('SIGTERM'); await watcher.done }
    await rm(root, { recursive: true, force: true })
  }
})
