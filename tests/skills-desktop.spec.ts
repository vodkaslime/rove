import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { respondCompletion } from './model-fixture.js'
import { pluginAction } from './plugin-panel.js'
import { waitForNativeStartup } from './native-startup.js'

const require = createRequire(resolve('apps/desktop/package.json'))

test('original skill menu, command popup and dynamically registered input sources share the real composer', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-skill-desktop-'))
  await mkdir(join(root, '.agents/skills'), { recursive: true })
  await writeFile(join(root, '.agents/skills/explain-build.md'), '---\nname: explain-build\ndescription: Explain the current build\ndisable-model-invocation: true\n---\nUSER_EXPLICIT_BUILD_GUIDE\n')
  await writeFile(join(root, '.agents/skills/model-only.md'), '---\nname: model-only\ndescription: Internal model guide\nuser-invocable: false\n---\nMODEL_ONLY_GUIDE\n')
  type Call = { name: string; arguments: object }
  const requests: Array<{ messages: Array<{ role: string; content: string }> }> = []
  let calls: Array<() => Call> = []
  let receipt = { pluginId: '', packageId: '' }
  const server = createServer(async (request, response) => {
    let body = ''; for await (const chunk of request) body += chunk
    const payload = JSON.parse(body); requests.push(payload)
    const last = payload.messages.findLast((message: { role: string }) => message.role === 'tool')?.content
    const match = typeof last === 'string' ? /^Defined ([a-z0-9-]+)\/([a-z0-9-]+)/.exec(last) : null
    if (match) receipt = { pluginId: match[1]!, packageId: match[2]! }
    const next = calls.shift()?.()
    respondCompletion(response, { choices: [{ message: next ? { tool_calls: [{ id: `input-${crypto.randomUUID()}`, type: 'function', function: { name: next.name, arguments: JSON.stringify(next.arguments) } }] } : { content: 'Ready for the next task.' } }] })
  })
  let app: ElectronApplication | undefined
  const errors: string[] = []
  try {
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const address = server.address(); if (!address || typeof address === 'string') throw new Error('Fixture not listening')
    const env = { ...process.env, ROVE_WORKSPACE: root, ROVE_MODEL: 'skills', ROVE_BASE_URL: `http://127.0.0.1:${address.port}`, ROVE_API_KEY: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_CONFIG_PATCH', 'ROVE_IMAGE_INPUT', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_DEV', 'ROVE_DATA_HOME', 'ROVE_SETTINGS_PATH']) delete env[key]
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
    const page = await app.firstWindow()
    page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => { if (message.type() === 'error') console.error(message.text()) })
    await waitForNativeStartup(page, 60000)
    const input = page.getByRole('textbox', { name: 'Message to agent' })
    const menu = page.getByRole('listbox', { name: 'Trigger suggestions' })
    const send = async (text: string) => {
      await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeVisible()
      await input.fill(text)
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
    }
    await input.fill('/')
    await expect(menu.getByRole('option', { name: /explain-build/ })).toBeVisible()
    await expect(menu.getByRole('option', { name: /cordis-plugin-development/ })).toBeVisible()
    await expect(menu.getByRole('option', { name: /model-only/ })).toHaveCount(0)
    await expect(menu).toContainText('user-only')
    await input.fill('/explain')
    await input.press('Tab')
    await expect(input).toHaveJSProperty('textContent', '/explain-build ')
    await input.pressSequentially('explain this project')
    await input.press('Enter')
    await expect.poll(() => JSON.stringify(requests.at(-1)?.messages)).toContain('USER_EXPLICIT_BUILD_GUIDE')
    await expect(page.locator('[data-chat-flow-kind="assistant-step"]')).toContainText('Ready for the next task.')
    const count = requests.length
    await input.fill('/permission')
    await input.press('Tab')
    const popup = page.getByRole('listbox', { name: '/permission matches' })
    await expect(popup).toBeVisible()
    await popup.getByRole('option', { name: /Read Only/ }).click()
    await expect(page.getByRole('button', { name: 'Access mode, current: Read Only', exact: true })).toBeVisible()
    expect(requests.length).toBe(count)

    await page.getByRole('button', { name: 'Attach screen', exact: true }).click()
    await send('/explain-build inspect the attached terminal output')
    await expect.poll(() => requests.length).toBe(count + 1)
    await expect(page.locator('[aria-label="Attached terminal context"]')).toHaveCount(0)
    expect(JSON.stringify(requests.at(-1)?.messages)).toContain('rove-terminal-context')

    calls = [() => ({ name: 'skill', arguments: { name: 'cordis-plugin-development' } })]
    await send('Load the original plugin development guide.')
    await expect.poll(() => JSON.stringify(requests.at(-1)?.messages)).toContain('Develop Dynamic Cordis Plugins')
    await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeVisible()

    calls = [() => ({ name: 'cordis_define', arguments: {
      plugin: { kind: 'new', idPrefix: 'input' }, name: 'input-extensions', purpose: 'Add a completion and a local command',
      code: { client: `return { inject: ['inputTriggers', 'commandUi', 'slots'], apply(ctx) {
        ctx.effect(() => ctx.inputTriggers.registerSource({ trigger: '@', name: 'snippet', order: 3,
          candidates: async () => [{ name: 'build-summary', description: 'Generated input extension' }],
          onPick: () => ({ text: 'Inspect the current build ' }) }));
        let clicks = 0;
        ctx.effect(() => ctx.commandUi.register({ name: 'mark-build', description: () => 'Mark this build', available: () => true,
          ui: { kind: 'action', run() { clicks++; } } }));
        ctx.slots.register({ name: 'rove.workspace', id: 'input-check' }, () => React.createElement('button', {
          onClick(event) { event.currentTarget.textContent = 'Marked ' + clicks; }
        }, 'Read marks'));
      } }` },
    } }), () => ({ name: 'cordis_run', arguments: { ...receipt, mode: 'run' } })]
    await send('Create the input extensions.')
    await pluginAction(page, 'input-extensions', 'Allow this version only')
    await expect(page.getByRole('button', { name: 'Read marks', exact: true })).toBeVisible()
    await input.fill('@build')
    await expect(menu.getByRole('option', { name: /build-summary/ })).toBeVisible()
    await input.press('Tab')
    await expect(input).toHaveJSProperty('textContent', 'Inspect the current build ')
    await input.fill('/mark-build')
    await input.press('Tab')
    await page.getByRole('button', { name: 'Read marks', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Marked 1', exact: true })).toBeVisible()
    await input.fill('/explain')
    await mkdir('.artifacts', { recursive: true })
    await page.screenshot({ path: '.artifacts/rove-skills-and-input.png' })
    await pluginAction(page, 'input-extensions', 'Stop')
    await input.fill('@build')
    await expect(menu.getByRole('option', { name: /build-summary/ })).toHaveCount(0)
    await input.fill('/mark-build')
    await expect(menu.getByRole('option', { name: /mark-build/ })).toHaveCount(0)
    expect(errors).toEqual([])
  } finally {
    await app?.close()
    server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve()))
    await rm(root, { recursive: true, force: true })
  }
})
