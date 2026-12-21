import { selectConversation } from './conversation.js'
import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createServer } from 'node:http'
import { respondCompletion } from './model-fixture.js'

const require = createRequire(resolve('apps/desktop/package.json'))

test('original plugin completion respects selection, keyboard, composition, live removal and conversation ownership', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-plugin-input-'))
  const workspace = join(root, 'workspace')
  await mkdir(workspace)
  let app: ElectronApplication | undefined
  let requests = 0
  const errors: string[] = []
  const server = createServer(async (request, response) => {
    for await (const _chunk of request) { /* Consume the real model request. */ }
    requests++
    const name = requests === 1 ? 'alpha' : 'beta'
    respondCompletion(response, { choices: [{ message: requests <= 2 ? {
      tool_calls: [{ id: `input-${requests}`, type: 'function', function: { name: 'cordis_define', arguments: JSON.stringify({
        plugin: { kind: 'new', idPrefix: name }, name: `${name}-helper`, purpose: `${name} completion purpose`, code: { host: 'return () => {}' },
      }) } }],
    } : { content: 'Both helpers are ready.' } }] })
  })
  try {
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const address = server.address(); if (!address || typeof address === 'string') throw new Error('Fixture did not start')
    const env = { ...process.env, ROVE_WORKSPACE: workspace, ROVE_MODEL: 'input-fixture', ROVE_BASE_URL: `http://127.0.0.1:${address.port}`, ROVE_API_KEY: '' }
    delete env.ELECTRON_RUN_AS_NODE; delete env.ROVE_SESSION_ID
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
    const page = await app.firstWindow()
    page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => { if (message.type() === 'error') console.error(message.text()) })
    const input = page.getByRole('textbox', { name: 'Message to agent' })
    const menu = page.getByRole('listbox', { name: 'Trigger suggestions' })
    const pluginOptions = menu.getByRole('option').filter({ hasText: /completion purpose/ })
    const moveCaret = async (offset: number) => {
      // Multiple prefixes can have identical candidates. Observe the native
      // selection event at the final position rather than the menu row count.
      const settled = input.evaluate((element, offset) => new Promise<void>(done => {
        const changed = () => {
          const selection = window.getSelection()
          if (!selection?.isCollapsed || !element.contains(selection.anchorNode)) return
          const prefix = document.createRange()
          prefix.selectNodeContents(element)
          prefix.setEnd(selection.anchorNode!, selection.anchorOffset)
          if (prefix.toString().length !== offset) return
          document.removeEventListener('selectionchange', changed)
          done()
        }
        document.addEventListener('selectionchange', changed)
      }), offset)
      await input.press('Home')
      for (let index = 0; index < offset; index++) await input.press('ArrowRight')
      await settled
    }
    await input.fill('Create two helpers')
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect(page.locator('[data-chat-flow-kind="assistant-step"]')).toHaveText('Both helpers are ready.')
    const state = await page.evaluate(() => window.rove.state())
    const alpha = state.plugins.find(plugin => plugin.name === 'alpha-helper')!.pluginId
    const beta = state.plugins.find(plugin => plugin.name === 'beta-helper')!.pluginId
    await input.fill('@')
    await expect(menu.getByRole('option')).toHaveCount(2)
    await expect(menu).toContainText('alpha completion purpose')
    await expect(menu).toBeVisible()
    // The original menu owns the active-descendant relationship while the
    // editor retains keyboard focus.
    const selected = menu.getByRole('option', { selected: true })
    await expect(selected).toHaveCount(1)
    await expect(menu).toHaveAttribute('aria-activedescendant', (await selected.getAttribute('id'))!)
    await input.press('ArrowDown')
    await input.press('Enter')
    await expect(input).toHaveJSProperty('textContent', `@${beta} `)
    await expect(menu).toHaveCount(0)
    expect(requests).toBe(3)

    await input.fill('Inspect @alp after this')
    await moveCaret(12)
    await expect(menu.getByRole('option')).toHaveCount(1)
    await input.press('Tab')
    await expect(input).toHaveJSProperty('textContent', `Inspect @${alpha}  after this`)
    await expect(input).toBeFocused()
    expect(requests).toBe(3)

    for (const key of ['Tab', 'Enter']) {
      await input.fill('Inspect @alp after this')
      await moveCaret(11)
      await expect(menu.getByRole('option')).toHaveCount(1)
      // Move past the final p and press before selectionchange can run.
      // Refinement must consume the stale pick, then allow the settled pick.
      await input.evaluate((element, key) => {
        const text = document.createTreeWalker(element, NodeFilter.SHOW_TEXT).nextNode()!
        window.getSelection()!.setPosition(text, 12)
        element.dispatchEvent(new KeyboardEvent('keydown', { key, code: key, bubbles: true, cancelable: true }))
      }, key)
      await expect(input).toHaveJSProperty('textContent', 'Inspect @alp after this')
      await expect(input).toBeFocused()
      expect(requests).toBe(3)
      await input.press(key)
      await expect(input).toHaveJSProperty('textContent', `Inspect @${alpha}  after this`)
    }

    await input.fill('@bet')
    await menu.getByRole('option').click()
    await expect(input).toHaveJSProperty('textContent', `@${beta} `)
    await expect(input).toBeFocused()
    await input.fill('@')
    await expect(menu).toBeVisible()
    await input.press('Escape')
    await expect(menu).toHaveCount(0)
    await expect(input).toHaveJSProperty('textContent', '@')
    await input.fill('person@example.com')
    await expect(menu).toHaveCount(0)
    await input.fill('Composing')
    await input.dispatchEvent('compositionstart', { data: '' })
    await input.dispatchEvent('keydown', { key: 'Enter', code: 'Enter', isComposing: true })
    await input.dispatchEvent('compositionend', { data: '' })
    await expect(input).toHaveJSProperty('textContent', 'Composing')
    expect(requests).toBe(3)

    await input.fill('Draft in first conversation')
    await page.getByRole('button', { name: 'New conversation', exact: true }).click()
    await expect(input).toHaveJSProperty('textContent', '')
    await input.fill('@')
    await expect(pluginOptions).toHaveCount(0)
    await selectConversation(page, state.sessionId)
    await expect(input).toHaveJSProperty('textContent', 'Draft in first conversation')
    await input.fill('@')
    await expect(pluginOptions).toHaveCount(2)
    await page.evaluate(id => window.rove.plugins.remove(id), alpha)
    await expect(pluginOptions).toHaveCount(1)
    await expect(menu).toContainText(beta)
    await mkdir('.artifacts', { recursive: true })
    await page.screenshot({ path: '.artifacts/rove-plugin-completion.png' })
    await page.evaluate(id => window.rove.plugins.remove(id), beta)
    await expect(pluginOptions).toHaveCount(0)
    expect(errors).toEqual([])
    expect(requests).toBe(3)
  } catch (error) { console.error(errors); throw error } finally {
    await app?.close()
    server.closeAllConnections()
    await new Promise<void>(resolve => server.close(() => resolve()))
    await rm(root, { recursive: true, force: true })
  }
})
