import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import { DocumentRepository } from '../src/host/documents.js'
import { defaultRetention } from '../src/shared/document-retention.js'
import { createDesktopRuntime } from '../../runtime/test/desktop-runtime.js'

test('large mixed histories respect the complete pass budget and continue remaining copies without blocking ordinary saves', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-retention-scale-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  let native = await repo.create('A note before the large history')
  for (let index = 0; index < 4; index++) native = await repo.save(native.path, { ...native.document, title: 'Native revision ' + index }, native.version)
  const old = new Date(Date.now() - 90 * 86400000).toISOString(), nativeFolder = '.rove/documents/history/' + native.document.id
  for (const name of await readdir(join(root, nativeFolder))) {
    const path = join(root, nativeFolder, name), value = JSON.parse(await readFile(path, 'utf8')); value.updatedAt = old
    await writeFile(path, JSON.stringify(value))
  }
  const path = 'Notes/z-large.md', source = '# Current writing\n', hash = (value: string) => createHash('sha256').update(value).digest('hex')
  await repo.saveSourceFile(path, source, null)
  const folder = '.rove/documents/file-history/' + hash(path), prototype = JSON.parse(await readFile(join(root, folder, (await readdir(join(root, folder)))[0]!), 'utf8'))
  for (let index = 0; index < 1100; index++) {
    const text = '# Older source ' + index + '\n', record = { ...prototype, text, capturedAt: old }
    await writeFile(join(root, folder, hash(path + '\0' + text) + '.json'), JSON.stringify(record))
  }
  let save: ReturnType<DocumentRepository['saveSourceFile']> | undefined, observedDuringPass = false
  const original = repo.runRetention.bind(repo)
  repo.runRetention = (settings, check, progress) => original(settings, check, value => {
    progress(value)
    if (!save) save = repo.saveSourceFile('Notes/while-cleaning.md', '# Saved during cleanup\n', null)
    else { assert.ok(existsSync(join(root, 'Notes/while-cleaning.md'))); observedDuringPass = true }
  })
  const owner = repo.retentionScope({ ...defaultRetention, historyEnabled: true, historyDays: 30, keepLatest: 1 }); t.after(() => owner.dispose())
  const first = await owner.run(); assert.equal(first.phase, 'ready', JSON.stringify(first))
  assert.equal(first.historyVersions, 1000); assert.equal(first.more, true)
  await save; assert.equal(observedDuringPass, true)
  assert.equal(await readFile(join(root, 'Notes/while-cleaning.md'), 'utf8'), '# Saved during cleanup\n')
  assert.equal((await readdir(join(root, folder))).length, 104)
  const next = await owner.run(); assert.equal(next.phase, 'ready', JSON.stringify(next)); assert.equal(next.historyVersions, 103); assert.equal(next.more, false)
  assert.equal((await readdir(join(root, folder))).length, 1)
  assert.equal(await readFile(join(root, path), 'utf8'), source)
  assert.equal((await repo.open(native.path)).document.title, native.document.title)
  assert.deepEqual(await repo.pendingHistoryCleanup(), { entries: [], errors: [] })
})
