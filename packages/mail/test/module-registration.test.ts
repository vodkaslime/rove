import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createRoveRuntime } from '../../runtime/dist/index.js'
import { apply as applyMail } from '../src/index.js'

test('Mail registers its built-in module package with the module library', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'rove-mail-module-'))
  const runtime = await createRoveRuntime({ rootDir: join(directory, 'workspace'), dataHome: join(directory, 'data'), profile: null })
  t.after(async () => { await runtime.dispose(); await rm(directory, { recursive: true, force: true }) })
  await runtime.ctx.plugin({
    inject: ['modules', 'storageDomain', 'tools', 'credentials'],
    apply: applyMail,
  })
  const mail = runtime.ctx.modules.list().find(module => module.packageName === '@rove/mail')
  assert.equal(mail?.source, 'package')
  assert.equal(mail?.status, 'available')
})
