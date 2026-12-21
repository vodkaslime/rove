import { waitForNativeStartup } from './native-startup.js'
import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { mkdtemp, mkdir, readFile, access, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { respondCompletion } from './model-fixture.js'

const require = createRequire(resolve('apps/desktop/package.json'))

test('original permission controls and approval waterfall work across conversations, cancellation and restart', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-permission-desktop-'))
  let calls: Array<{ name: string; arguments: object }> = []
  const server = createServer(async (request, response) => {
    let body = ''; for await (const chunk of request) body += chunk
    const payload = JSON.parse(body)
    const next = calls.shift()
    respondCompletion(response, { choices: [{ message: next ? { tool_calls: [{ id: `call-${crypto.randomUUID()}`, type: 'function', function: { name: next.name, arguments: JSON.stringify(next.arguments) } }] } : { content: 'Operation recorded.' } }] })
  })
  let app: ElectronApplication | undefined
  let diagnostics = ''
  try {
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const address = server.address(); if (!address || typeof address === 'string') throw new Error('Fixture not listening')
    const env: NodeJS.ProcessEnv = { ...process.env, ROVE_WORKSPACE: root, ROVE_MODEL: 'permissions', ROVE_BASE_URL: `http://127.0.0.1:${address.port}` }
    delete env.ELECTRON_RUN_AS_NODE
    delete env.NO_COLOR
    const launch = async () => {
      app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
      app.process().stderr?.on('data', chunk => { diagnostics += chunk })
      const page = await app.firstWindow()
      await waitForNativeStartup(page)
      return page
    }
    let page = await launch()
    await expect(page.getByRole('button', { name: 'Access mode, current: Workspace Write', exact: true })).toBeVisible()
    const id = (await page.evaluate(() => window.rove.state())).sessionId
    const choose = async (name: string) => {
      await page.getByRole('button', { name: /^Access mode, current:/ }).click()
      await page.getByRole('menuitem', { name, exact: true }).click()
    }
    await choose('Read Only')
    await expect(page.getByRole('button', { name: 'Access mode, current: Read Only', exact: true })).toBeVisible()
    const ask = async (file: string) => {
      await expect.poll(async () => (await page.evaluate(() => window.rove.state())).agent.phase).not.toBe('running')
      calls = [
        { name: 'write', arguments: { file_path: file, content: 'approved content' } },
        { name: 'write', arguments: { file_path: file, content: 'approved content', sandbox_permissions: 'workspace-write', justification: `Create ${file} after the read-only denial.` } },
      ]
      await page.getByRole('textbox', { name: 'Message to agent' }).fill(`Create ${file}.`)
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      await expect(page.getByRole('button', { name: 'Allow once', exact: true })).toBeVisible()
      await expect(page.getByRole('group', { name: 'Approval details' })).toContainText(file)
    }
    await ask('allowed.txt')
    await page.getByRole('button', { name: 'New conversation', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Access mode, current: Workspace Write', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Allow once', exact: true })).toHaveCount(0)
    await page.getByRole('button', { name: /^Approval needed in/ }).click()
    await expect(page.getByRole('button', { name: 'Allow once', exact: true })).toBeVisible()
    const artifacts = resolve(process.env.ROVE_TEST_PERMISSIONS_ARTIFACTS ?? '.artifacts/ui-redesign')
    await mkdir(artifacts, { recursive: true })
    await page.screenshot({ path: join(artifacts, 'rove-operation-approval.png') })
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await page.getByRole('button', { name: 'Dark', exact: true }).click()
    await page.getByRole('dialog', { name: 'Settings', exact: true }).getByRole('button', { name: 'Close', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Allow once', exact: true })).toBeVisible()
    await page.screenshot({ path: join(artifacts, 'rove-operation-approval-dark.png') })
    await page.getByRole('button', { name: 'Allow once', exact: true }).click()
    await expect.poll(async () => readFile(join(root, 'allowed.txt'), 'utf8').catch(() => '')).toBe('approved content')
    await expect(page.getByRole('button', { name: 'Allow once', exact: true })).toHaveCount(0)

    await ask('rejected.txt')
    await page.getByRole('button', { name: 'Reject', exact: true }).click()
    await expect.poll(async () => (await page.evaluate(() => window.rove.state())).agent.phase).not.toBe('running')
    await expect(access(join(root, 'rejected.txt'))).rejects.toThrow()
    await ask('cancelled.txt')
    await page.getByRole('button', { name: 'Agent options', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Stop generating', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Allow once', exact: true })).toHaveCount(0)
    await expect(access(join(root, 'cancelled.txt'))).rejects.toThrow()
    await ask('page-released.txt')
    await page.reload()
    // Page reconnection retains the Host and its pending approval. Explicit
    // cancellation still refuses the write and restores the original composer.
    await expect(page.getByRole('button', { name: 'Allow once', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Agent options', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Stop generating', exact: true }).click()
    await expect(page.getByRole('button', { name: /^Access mode, current:/ })).toBeVisible()
    await expect.poll(async () => (await page.evaluate(() => window.rove.state())).agent.phase).not.toBe('running')
    await expect(page.getByRole('button', { name: 'Allow once', exact: true })).toHaveCount(0)
    await expect(access(join(root, 'page-released.txt'))).rejects.toThrow()

    await choose('Full access')
    const confirm = page.getByRole('dialog')
    await expect(confirm).toContainText('Enable Full access?')
    await expect(confirm.getByRole('button', { name: 'Enable Full access', exact: true })).toBeDisabled()
    await confirm.getByRole('checkbox').check()
    await confirm.getByRole('button', { name: 'Enable Full access', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Access mode, current: Full access', exact: true })).toBeVisible()
    await choose('Read Only')
    await expect(page.getByRole('button', { name: 'Access mode, current: Read Only', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    const settings = page.getByRole('dialog', { name: 'Settings', exact: true })
    await settings.getByRole('button', { name: 'Workspace Write', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Read Only', exact: true }).click()
    await expect(settings.getByRole('button', { name: 'Read Only', exact: true })).toBeEnabled()
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'New conversation', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Access mode, current: Read Only', exact: true })).toBeVisible()
    await app.close(); app = undefined
    env.ROVE_SESSION_ID = id
    page = await launch()
    await expect(page.getByRole('button', { name: 'Access mode, current: Read Only', exact: true })).toBeVisible()
    const events = (await page.evaluate(() => window.rove.state())).events
    const outcomes = events.filter(event => event.type === 'harness/event' && (event.data.event as { type: string }).type === 'approval/decided').map(event => (event.data.event as { data: { outcome: string } }).data.outcome)
    expect(outcomes.slice(0, 3)).toEqual(['allowed-once', 'rejected', 'cancelled'])
  } catch (error) {
    console.error(diagnostics)
    console.error('Settings lock owner:', await readFile(join(root, 'profile/settings.json.lock'), 'utf8').catch(() => 'absent'))
    throw error
  } finally {
    await app?.close()
    server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve()))
    await rm(root, { recursive: true, force: true })
  }
})
