import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'

test('CLI reviews both source halves and retains exact startup choices across real process restarts', { timeout: 30000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-cli-startup-'))
  const directory = join(root, '.rove/modules/saved-interface')
  await mkdir(directory, { recursive: true })
  await writeFile(join(directory, 'module.json'), JSON.stringify({ schemaVersion: 2, name: 'saved-interface', version: '1.0.0', description: 'Saved interface', entry: 'index.js', clientEntry: 'client.js', source: 'local', scope: 'workspace', capabilities: [] }))
  await writeFile(join(directory, 'index.js'), 'harness.handle("read", () => 42); return () => {}')
  await writeFile(join(directory, 'client.js'), 'return { apply() { /* Reviewed Client source */ } }')
  let child, ended, output = ''
  const until = async text => {
    const deadline = Date.now() + 8000
    while (!output.includes(text)) {
      if (child.exitCode !== null || Date.now() > deadline) throw new Error(`Missing ${text}: ${output}`)
      await delay(20)
    }
  }
  const launch = async () => {
    output = ''
    child = spawn(process.execPath, [process.env.ROVE_INTERACTIVE_CLI ?? new URL('../dist/main.js', import.meta.url).pathname], { cwd: root, env: { ...process.env, ROVE_WORKSPACE: root, ROVE_MODEL: '' }, stdio: ['pipe', 'pipe', 'pipe'] })
    child.stdout.on('data', data => { output += data }); child.stderr.on('data', data => { output += data })
    ended = new Promise(resolve => child.once('close', resolve))
    await until('Type /help')
  }
  const quit = async () => { child.stdin.write('/quit\n'); assert.equal(await ended, 0) }
  try {
    await launch()
    child.stdin.write('/module review saved-interface\n')
    await until('Digest: ')
    assert.match(output, /Host source:/)
    assert.match(output, /Client source:[\s\S]*Reviewed Client source/)
    const digest = /Digest: ([a-f0-9]{64})/.exec(output)[1]
    child.stdin.write(`/module startup saved-interface ${'0'.repeat(64)}\n`)
    await until('Module changed after review')
    child.stdin.write(`/module startup saved-interface ${digest}\n`)
    await until('Workspace startup saved for saved-interface')
    await quit()
    assert.equal(JSON.parse(await readFile(join(root, '.rove/module-state.json'), 'utf8')).startup['saved-interface'], digest)
    await launch()
    child.stdin.write('/modules\n')
    await until('saved-interface@1.0.0 [available] [startup: automatic]')
    // Headless startup prepares Client packages without creating a pending Agent request.
    child.stdin.write('/plugins\n')
    await until('"name": "saved-interface"')
    assert.doesNotMatch(output, /awaiting-approval/)
    child.stdin.write('/module startup saved-interface off\n')
    await until('Manual startup saved for saved-interface')
    await quit()
    await launch()
    child.stdin.write('/modules\n')
    await until('saved-interface@1.0.0 [available] [startup: manual]')
    await quit()
  } finally {
    if (child?.exitCode === null) child.kill('SIGTERM')
    await ended
    await rm(root, { recursive: true, force: true })
  }
})
