import test from 'node:test'
import assert from 'node:assert/strict'
import { copyFile, mkdtemp, mkdir, readFile, writeFile, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { collectSlotEntries } from '../vendor/harness-client-catalog/gen-client-catalog.js'
import { checkClientCatalog, clientCatalogOutputs } from '../scripts/harness-client-catalog.mjs'

test('the shipped Slot catalog covers every application extension and all three artifact forms', async () => {
  const root = resolve(import.meta.dirname, '..')
  const entries = collectSlotEntries(root)
  assert.equal(await checkClientCatalog(root), entries.length)
  for (const name of ['layout.frame', 'rove.frame.content', 'rove.workspace.layout', 'rove.workspace',
    'rove.terminal.toolbar', 'rove.header.actions', 'rove.sidebar.actions', 'rove.status', 'rove.settings', 'rove.workspace.directoryFlow']) {
    const entry = entries.find(row => row.key === name)
    assert.ok(entry, `missing ${name}`)
    assert.ok(entry.doc)
    assert.ok(entry.standardProps.length)
    assert.match(entry.declaredBy, /while that entry is mounted/)
    assert.ok(entry.example.includes(`ctx.slots.inject('${name}'`))
    assert.ok(!entry.ownerProps.some(value => value.includes('…truncated')))
  }
})

test('the original scanner admits Rove source roots and rejects undocumented, missing-owner and duplicate contracts', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-slot-catalog-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const write = async (path, content) => { await mkdir(dirname(join(root, path)), { recursive: true }); await writeFile(join(root, path), content) }
  const contract = (name, doc = '/** A view that receives the selected project. */', owner = 'ViewOwner') =>
    `export interface ViewOwner { project: string }
declare module '@deepseek-ai/dsh-client-ui-slots' { interface SlotMap {
${doc} '${name}': { kind: 'list'; scope: 'root'; owner: ${owner} }
} }`
  for (const [directory, name] of [['packages/terminal/src', 'terminal'], ['apps/desktop/src', 'frame'],
    ['apps/desktop/renderer/src', 'renderer'], ['vendor/provider/src', 'vendor']]) {
    await write(`${directory}/index.tsx`, contract(name).replaceAll('ViewOwner', `${name}Owner`))
  }
  await write('packages/terminal/test/ignored.ts', contract('terminal'))
  await write('apps/desktop/dist/ignored.ts', contract('terminal'))
  assert.deepEqual(collectSlotEntries(root).map(entry => entry.key), ['frame', 'renderer', 'terminal', 'vendor'])
  await write('apps/desktop/renderer/src/index.tsx', contract('renderer', ''))
  assert.throws(() => collectSlotEntries(root), /slot 'renderer'.*has no JSDoc prose/)
  await write('apps/desktop/renderer/src/index.tsx', contract('renderer', '/** A view. */', 'MissingOwner'))
  assert.throws(() => collectSlotEntries(root), /no exported declaration provides/)
  await write('apps/desktop/renderer/src/index.tsx', contract('terminal'))
  assert.throws(() => collectSlotEntries(root), /also declared/)
})

test('the freshness gate rejects changed native contracts and stale compiled artifacts', async t => {
  const repository = resolve(import.meta.dirname, '..')
  const root = await mkdtemp(join(tmpdir(), 'rove-slot-freshness-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  await writeFile(join(root, 'package.json'), '{"type":"module"}\n')
  await symlink(join(repository, 'node_modules'), join(root, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir')
  await mkdir(join(root, 'vendor/harness-client-catalog'), { recursive: true })
  for (const name of ['gen-client-catalog.js', 'slot-walk.js']) {
    await copyFile(join(repository, 'vendor/harness-client-catalog', name), join(root, 'vendor/harness-client-catalog', name))
  }
  await mkdir(join(root, 'apps/desktop/renderer/src'), { recursive: true })
  const declaration = join(root, 'apps/desktop/renderer/src/slots.tsx')
  const initial = `declare module '@deepseek-ai/dsh-client-ui-slots' { interface SlotMap {
/** Show an interactive project view. */ 'native.view': { kind: 'list'; scope: 'root' }
} }`
  await writeFile(declaration, initial)
  const bundle = 'vendor/harness-cordis-client-runner/lib/client.js'
  await mkdir(dirname(join(root, bundle)), { recursive: true })
  await copyFile(join(repository, bundle), join(root, bundle))
  const generated = await clientCatalogOutputs(root)
  for (const [path, content] of generated.files) {
    await mkdir(dirname(join(root, 'vendor', path)), { recursive: true })
    await writeFile(join(root, 'vendor', path), content)
  }
  assert.equal(await checkClientCatalog(root), 1)
  await writeFile(declaration, initial.replace('interactive project view', 'live build progress'))
  await assert.rejects(checkClientCatalog(root), /Stale Client Slot catalog/)
  await writeFile(declaration, initial)
  for (const path of ['harness-cordis-client-runner/lib/types/client/slot-catalog.js', 'harness-cordis-client-runner/lib/client.js']) {
    const file = join(root, 'vendor', path)
    const content = await readFile(file, 'utf8')
    assert.ok(content.includes('Show an interactive project view.'))
    await writeFile(file, content.replace('Show an interactive project view.', 'Stale native view.'))
    await assert.rejects(checkClientCatalog(root), /Stale Client Slot catalog/)
    await writeFile(file, content)
  }
  assert.equal(await checkClientCatalog(root), 1)
})
