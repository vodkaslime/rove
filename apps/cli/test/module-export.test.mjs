import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'

test('CLI exports a saved module to a path with spaces and reports invalid versions without ending the session', { timeout: 15000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-cli-export-'))
  const child = spawn(process.execPath, [process.env.ROVE_INTERACTIVE_CLI ?? new URL('../dist/main.js', import.meta.url).pathname], { cwd: root, env: { ...process.env, ROVE_WORKSPACE: root, ROVE_MODEL: '' }, stdio: ['pipe', 'pipe', 'pipe'] })
  let output = ''
  child.stdout.on('data', data => { output += data }); child.stderr.on('data', data => { output += data })
  const ended = new Promise(resolve => child.once('close', resolve))
  const until = async text => {
    const deadline = Date.now() + 6000
    while (!output.includes(text)) {
      if (child.exitCode !== null || Date.now() > deadline) throw new Error(`Missing ${text}: ${output}`)
      await delay(20)
    }
  }
  try {
    await until('Type /help')
    child.stdin.write('/module create portable-note note Portable CLI note\n')
    await until('Mounted portable-note')
    const file = join(root, 'my exported plugin.tgz')
    child.stdin.write(`/module export portable-note rove-cli-note latest ${file}\n`)
    await until('Enter an exact package version')
    child.stdin.write(`/module export portable-note rove-cli-note 1.0.0 ${file}\n`)
    await until('my exported plugin.tgz')
    child.stdin.write('/quit\n')
    assert.equal(await ended, 0)
    const target = join(root, 'extracted')
    await mkdir(target)
    const tar = createRequire(new URL('../../../packages/runtime/package.json', import.meta.url))('tar')
    await tar.x({ file, cwd: target })
    const manifest = JSON.parse(await readFile(join(target, 'package/package.json'), 'utf8'))
    assert.equal(manifest.name, 'rove-cli-note'); assert.equal(manifest.version, '1.0.0')
    assert.equal(await readFile(join(target, 'package/index.js'), 'utf8'), await readFile(join(root, '.rove/modules/portable-note/index.js'), 'utf8'))
  } finally {
    if (child.exitCode === null) child.kill('SIGTERM')
    await ended
    await rm(root, { recursive: true, force: true })
  }
})
