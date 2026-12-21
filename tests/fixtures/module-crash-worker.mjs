import fs from 'node:fs'
import fsp from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import { join } from 'node:path'

const [rootDir, checkpoint, draftId = ''] = process.argv.slice(2)
const active = join(rootDir, '.rove/modules/crash-module')
let armed = false
let failed = false
function reach(name) {
  if (!armed || name !== checkpoint) return
  fs.writeSync(1, `ROVE_MODULE_CHECKPOINT ${name}\n`)
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0)
}
const renameSync = fs.renameSync
fs.renameSync = (from, to) => {
  const step = from === active ? 'backup' : to === active ? 'activate' : undefined
  if (step) reach(`before-${step}`)
  const result = renameSync(from, to)
  if (step) reach(`after-${step}`)
  return result
}
const writeFileSync = fs.writeFileSync
fs.writeFileSync = (path, data, ...args) => {
  const result = writeFileSync(path, data, ...args)
  if (String(path).endsWith('/pending.json')) reach(`journal-${JSON.parse(String(data)).step}`)
  return result
}
const unlinkSync = fs.unlinkSync
fs.unlinkSync = path => {
  if (String(path).endsWith('/pending.json')) reach('before-journal-remove')
  const result = unlinkSync(path)
  if (String(path).endsWith('/pending.json')) reach('after-journal-remove')
  return result
}
const rename = fsp.rename
fsp.rename = async (from, to) => {
  const step = String(to).endsWith('/operation.json') ? 'receipt'
    : to === join(rootDir, `.rove/module-drafts/${draftId}.json`) ? 'draft' : undefined
  if (step) reach(`before-${step}`)
  if (armed && checkpoint === 'fail-draft-write' && step === 'draft' && !failed) {
    failed = true
    throw Object.assign(new Error('Fixture draft write failed'), { code: 'EIO' })
  }
  const result = await rename(from, to)
  if (step) reach(`after-${step}`)
  return result
}
const writeFile = fsp.writeFile
fsp.writeFile = async (path, data, ...args) => {
  const result = await writeFile(path, data, ...args)
  if (String(path).endsWith('/staging/module/index.js')) reach('partial-stage')
  return result
}
const rm = fsp.rm
fsp.rm = async (path, ...args) => {
  const step = String(path).endsWith('/operation.json') ? 'receipt-remove'
    : String(path).endsWith('/staging') ? 'stage-remove' : undefined
  if (step) reach(`before-${step}`)
  const result = await rm(path, ...args)
  if (step) reach(`after-${step}`)
  return result
}
syncBuiltinESMExports()
const { createRoveRuntime } = await import('../../packages/runtime/dist/index.js')
const runtime = await createRoveRuntime({ rootDir, profile: null })
try {
  const draft = draftId ? await runtime.ctx.modules.inspectDraft(draftId) : undefined
  armed = true
  if (draft) await runtime.ctx.modules.applyDraft(draft.id, draft.digest, 'prepare')
  else await runtime.ctx.modules.createGenerated({ name: 'crash-module', template: 'note', description: 'Recovered note' })
  throw new Error(`Checkpoint was not reached: ${checkpoint}`)
} catch (error) {
  if (checkpoint !== 'fail-draft-write' || !failed) throw error
  fs.writeSync(1, `ROVE_MODULE_FAILURE ${error.message}\n`)
} finally { await runtime.dispose() }
