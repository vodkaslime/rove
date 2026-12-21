import test from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'

const run = promisify(execFile)
for (const mode of ['first-host', 'normal', 'protocol', 'shutdown-failure', 'startup-failure']) {
  test(`Host release collects the retired context after ${mode} and preserves independent Host use`, async () => {
    const { stdout } = await run(process.execPath, ['--expose-gc',
      fileURLToPath(new URL('./host-release-fixture.mjs', import.meta.url)), mode], { timeout: 60_000 })
    const result = JSON.parse(stdout.trim().split('\n').at(-1)!)
    assert.equal(result.mode, mode)
    assert.equal(result.liveHostUsable, true)
    assert.ok(Object.values(result.retained).every(value => value === false))
  })
}
