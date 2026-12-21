import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { mkdtemp, mkdir, readFile, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

const require = createRequire(resolve('apps/desktop/package.json'))

test('independently installed CLI serves saved models, interactive questions, plans, approvals and SDK/ACP workflows', async () => {
  test.setTimeout(180000)
  const root = await mkdtemp(join(tmpdir(), 'rove-automation-installed-'))
  const userData = join(root, 'data'), workspace = join(root, 'workspace')
  await mkdir(workspace)
  const runtime = resolve(process.env.ROVE_TEST_RUNTIME ?? '.desktop-build/runtime')
  const env = { ...process.env, ROVE_WORKSPACE: workspace, ROVE_RUNTIME_DIR: runtime, ROVE_MODEL: '' }
  delete env.ELECTRON_RUN_AS_NODE; delete env.ROVE_SESSION_ID; delete env.ROVE_PLUGIN_CONFIG; delete env.ROVE_PLUGIN_PROFILE
  let app: ElectronApplication | undefined
  let runner: ReturnType<typeof spawn> | undefined
  let completion: Promise<number | null> | undefined
  let output = ''
  try {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${userData}`, resolve('apps/desktop')], env, timeout: 60000 })
    const page = await app.firstWindow()
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
    await app.close(); app = undefined
    const installed = createRequire(join(userData, 'profiles/desktop/package.json'))
    const manifestPath = installed.resolve('@rove/cli/package.json')
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as { bin: { rove: string } }
    const entry = await realpath(join(dirname(manifestPath), manifest.bin.rove))
    expect(entry.startsWith(root + '/')).toBe(true)
    expect((await realpath(installed.resolve('@rove/runtime'))).startsWith(root + '/')).toBe(true)
    runner = spawn(join(runtime, 'node', process.platform === 'win32' ? 'node.exe' : 'node'), ['--test',
      ...['automation', 'questions', 'approvals', 'module-export', 'models'].map(name => resolve(`apps/cli/test/${name}.test.mjs`))], {
      cwd: workspace, env: { ...env, ROVE_AUTOMATION_CLI: entry, ROVE_INTERACTIVE_CLI: entry }, stdio: ['ignore', 'pipe', 'pipe'],
    })
    runner.stdout?.on('data', chunk => { output += chunk }); runner.stderr?.on('data', chunk => { output += chunk })
    completion = new Promise((done, reject) => { runner!.once('error', reject); runner!.once('close', done) })
    const code = await completion
    await test.info().attach('installed-cli-tests', { body: output, contentType: 'text/plain' })
    expect(code, output).toBe(0)
    expect(output).toMatch(/fail 0/)
  } finally {
    if (runner && runner.exitCode === null && runner.signalCode === null) runner.kill('SIGTERM')
    await completion?.catch(() => undefined)
    await app?.close()
    await rm(root, { recursive: true, force: true })
  }
})
