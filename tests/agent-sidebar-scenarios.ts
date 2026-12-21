import { saveWorkspaceLayout, terminalAction } from './workbench-actions.js'
import { test, expect, type Page } from '@playwright/test'
import type { ServerResponse } from 'node:http'
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { attachmentFixture } from './attachment-scenarios.js'
import { launchFixtureDesktop } from './desktop-launch-receipt.js'
import { respondCompletion } from './model-fixture.js'
import { pluginAction } from './plugin-panel.js'
import { waitForNativeStartup } from './native-startup.js'
import { selectConversation } from './conversation.js'
import { selectModule, returnToWorkspace } from './module-manager.js'

const editor = (page: Page) => page.getByRole('textbox', { name: 'Message to agent', exact: true, includeHidden: true })
const sidebar = (page: Page) => page.locator('#rove-agent-panel-content')
const width = (page: Page) => sidebar(page).evaluate(element => element.getBoundingClientRect().width)
const reply = (response: ServerResponse, content: string) => respondCompletion(response, { choices: [{ message: { content } }] })
const call = (response: ServerResponse, name: string, args: object, id: string) => respondCompletion(response, {
  choices: [{ message: { tool_calls: [{ id, type: 'function', function: { name, arguments: JSON.stringify(args) } }] } }],
})

export function agentSidebarScenarios(managed: boolean, executable?: string) {
  const target = executable ? 'packaged' : managed ? 'installed' : 'source'
  const artifacts = resolve(process.env.ROVE_TEST_AGENT_SIDEBAR_ARTIFACTS ?? '.artifacts/agent-sidebar', target)

  test('sidebar controls retain the editor, attachments and live shell, and restore presentation preferences', async () => {
    test.setTimeout(managed ? 180_000 : 120_000)
    let requests = 0
    const f = await attachmentFixture(managed, (_, response) => { requests++; response.writeHead(500).end() }, executable)
    f.env.SHELL = '/bin/bash'
    try {
      await mkdir(artifacts, { recursive: true })
      let page = await launchFixtureDesktop(f, managed, executable)
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      const id = (await page.evaluate(() => window.rove.terminal.list()))[0]!.id
      await page.evaluate(id => window.rove.terminal.write(id, 'export ROVE_PANEL_STATE=retained\nprintf "panel-start-%s\\n" "$$"\n'), id)
      await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, id)).toMatch(/panel-start-\d+/)
      const before = await page.evaluate(async id => (await window.rove.terminal.capture(id)).text, id)
      const pid = /panel-start-(\d+)/.exec(before)![1]!
      await editor(page).fill('Keep the same editor and attached evidence.')
      await editor(page).evaluate(element => { element.dataset.sidebarRetained = 'yes' })
      await page.getByLabel('Choose images or files').setInputFiles({ name: 'panel-draft.txt', mimeType: 'text/plain', buffer: Buffer.from('Original sidebar draft bytes\n') })
      await expect(page.getByRole('group', { name: 'Pending attachments' })).toContainText('panel-draft.txt')
      const originalWidth = await width(page)
      const separator = page.getByRole('separator', { name: 'Resize Agent sidebar', exact: true })
      const bounds = (await separator.boundingBox())!
      await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + 200)
      await page.mouse.down()
      await page.mouse.move(bounds.x - 260, bounds.y + 200, { steps: 8 })
      await page.mouse.up()
      await expect.poll(() => width(page)).toBeGreaterThan(originalWidth + 100)
      const wide = await width(page)
      await separator.focus()
      await separator.press('ArrowRight')
      await expect.poll(() => width(page)).toBeLessThan(wide - 5)
      const selectedWidth = await width(page)
      await page.screenshot({ path: join(artifacts, 'resized.png') })

      const initialSize = await f.app.evaluate(({ BrowserWindow }) => {
        const window = BrowserWindow.getAllWindows()[0]!
        const size = window.getContentSize()
        window.setMinimumSize(640, 480)
        window.setContentSize(720, 700)
        return size
      })
      // Native resizing precedes the panel's ResizeObserver constraint update.
      await expect(async () => {
        const narrowWidth = await width(page)
        expect(narrowWidth).toBeLessThan(selectedWidth - 5)
        expect(narrowWidth).toBeGreaterThanOrEqual(319)
      }).toPass({ timeout: 5000 })
      const controlOverflow = await page.locator('.topbar').evaluate(bar => {
        const bounds = bar.getBoundingClientRect()
        return [...bar.querySelectorAll('button')].filter(button => {
          const rect = button.getBoundingClientRect()
          return rect.width > 0 && (rect.left < bounds.left || rect.right > bounds.right || rect.bottom > bounds.bottom)
        }).map(button => button.getAttribute('aria-label') ?? button.textContent)
      })
      expect(controlOverflow).toEqual([])
      await page.screenshot({ path: join(artifacts, 'narrow.png') })
      await f.app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0]!.setContentSize(size[0]!, size[1]!), initialSize)
      await expect.poll(async () => Math.abs(await width(page) - selectedWidth)).toBeLessThan(3)

      await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
      await expect(sidebar(page)).toBeHidden()
      await expect(editor(page)).toHaveAttribute('data-sidebar-retained', 'yes')
      await expect(page.getByRole('button', { name: 'Show Agent sidebar', exact: true })).toBeFocused()
      await page.evaluate(id => window.rove.terminal.write(id, 'printf "panel-retained-%s-%s\\n" "$$" "$ROVE_PANEL_STATE"\n'), id)
      await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, id)).toContain(`panel-retained-${pid}-retained`)
      await page.screenshot({ path: join(artifacts, 'collapsed.png') })

      await terminalAction(page, 'Attach screen')
      await expect(sidebar(page)).toBeVisible()
      await expect(editor(page)).toBeFocused()
      await expect(editor(page)).toHaveText('Keep the same editor and attached evidence.')
      await expect(editor(page)).toHaveAttribute('data-sidebar-retained', 'yes')
      await expect(page.getByLabel('Attached terminal context')).toContainText(`panel-retained-${pid}-retained`)
      await expect(page.getByRole('group', { name: 'Pending attachments' })).toContainText('panel-draft.txt')
      await saveWorkspaceLayout(page)
      await expect(page.locator('.layout-save-status')).toHaveText('Layout saved')
      await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
      await page.reload()
      await expect(page.getByRole('button', { name: 'Show Agent sidebar', exact: true })).toBeVisible()
      await expect(sidebar(page)).toBeHidden()
      await expect.poll(() => page.evaluate(() => window.rove.terminal.list().then(rows => rows[0]!.id))).toBe(id)
      await page.getByRole('button', { name: 'Show Agent sidebar', exact: true }).click()
      await expect.poll(async () => Math.abs(await width(page) - selectedWidth)).toBeLessThan(3)
      await expect(editor(page)).toHaveText('Keep the same editor and attached evidence.')
      await expect(page.getByRole('group', { name: 'Pending attachments' })).toContainText('panel-draft.txt')
      await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
      await f.stop()
      page = await launchFixtureDesktop(f, managed, executable, { agentSidebarHidden: true })
      await expect(page.getByRole('button', { name: 'Show Agent sidebar', exact: true })).toBeVisible()
      await page.getByRole('button', { name: 'Show Agent sidebar', exact: true }).click()
      await expect.poll(async () => Math.abs(await width(page) - selectedWidth)).toBeLessThan(3)
      await expect(editor(page)).toHaveText('Keep the same editor and attached evidence.')
      await expect(page.getByRole('group', { name: 'Pending attachments' })).toContainText('panel-draft.txt')

      await page.evaluate(() => localStorage.setItem('rove.agent-panel', 'null'))
      await page.reload()
      await expect(page.getByRole('button', { name: 'Hide Agent sidebar', exact: true })).toBeVisible()
      await expect.poll(async () => Math.abs(await width(page) - 360)).toBeLessThan(3)
      await expect(editor(page)).toHaveText('Keep the same editor and attached evidence.')
      expect(requests).toBe(0)
      await page.screenshot({ path: join(artifacts, 'restored.png') })
      await writeFile(join(artifacts, 'retention.json'), JSON.stringify({ originalWidth, selectedWidth, terminalId: id, retainedPid: pid, modelRequests: requests }, null, 2) + '\n')
      // Retained evidence must remain reviewable and removable in the restored sidebar.
      const capture = page.getByLabel('Attached terminal context').getByRole('article').first()
      await expect(capture.getByRole('button', { name: 'Remove terminal context from Terminal 1', exact: true })).toBeInViewport({ ratio: 1 })
      const preview = capture.locator('summary')
      await expect(preview).toBeInViewport({ ratio: 1 })
      await preview.click()
      await expect(capture.locator('pre')).toContainText(`panel-retained-${pid}-retained`)
      await capture.getByRole('button', { name: 'Remove terminal context from Terminal 1', exact: true }).click()
      await expect(page.getByLabel('Attached terminal context')).toHaveCount(0)
      await expect(editor(page)).toHaveText('Keep the same editor and attached evidence.')
      await expect(page.getByRole('group', { name: 'Pending attachments' })).toContainText('panel-draft.txt')
    } finally { await f.close() }
  })

  test('hidden conversations keep original questions and Client plugin approvals usable without replaying work', async () => {
    test.setTimeout(managed ? 180_000 : 120_000)
    let mode: 'question' | 'plugin' = 'question', step = 0, calls = 0
    let held: ServerResponse | undefined
    let answer: unknown
    const f = await attachmentFixture(managed, (body, response) => {
      const payload = body as typeof body & { tools?: unknown[] }
      if (!payload.tools?.length) { reply(response, 'Sidebar controls'); return }
      calls++; step++
      if (step === 1) { held = response; return }
      if (mode === 'question') {
        answer = body.messages.findLast(message => message.role === 'tool')?.content
        reply(response, 'The sidebar question was answered once.')
      } else if (step === 2) {
        const receipt = /^Defined ([a-z0-9-]+)\/([a-z0-9-]+)/.exec(String(body.messages.findLast(message => message.role === 'tool')?.content))
        if (!receipt) { response.writeHead(500).end('Missing definition receipt'); return }
        call(response, 'cordis_run', { pluginId: receipt[1], packageId: receipt[2], mode: 'run' }, 'panel-run')
      } else reply(response, 'The sidebar counter is running.')
    }, executable)
    try {
      await mkdir(artifacts, { recursive: true })
      const page = await launchFixtureDesktop(f, managed, executable)
      await editor(page).fill('Ask before continuing.')
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      await expect.poll(() => Boolean(held)).toBe(true)
      await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
      call(held!, 'ask_user_question', { questions: [{ id: 'next', question: 'Continue with this task?', options: [{ label: 'Continue' }, { label: 'Stop' }] }] }, 'panel-question')
      held = undefined
      await expect(page.locator('.agent-panel-activity')).toHaveAttribute('aria-label', 'Answer needed')
      await expect(sidebar(page)).toBeHidden()
      await page.getByRole('button', { name: 'Show Agent sidebar', exact: true }).click()
      await expect(page.getByRole('heading', { name: 'Continue with this task?', exact: true })).toBeVisible()
      await page.getByRole('radio', { name: 'Continue', exact: true }).click()
      await page.getByRole('button', { name: 'Submit', exact: true }).click()
      await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeVisible()
      expect(JSON.parse(String(answer))).toEqual({ answers: [{ id: 'next', selected: ['Continue'] }] })
      expect(calls).toBe(2)

      mode = 'plugin'; step = 0
      await editor(page).fill('Create a counter beside the terminal.')
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      await expect.poll(() => Boolean(held)).toBe(true)
      await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
      call(held!, 'cordis_define', { plugin: { kind: 'new', idPrefix: 'panel' }, name: 'sidebar-counter', purpose: 'Retain a Client view while hiding the conversation', code: {
        host: "let value = 0; harness.handle('increment', () => ++value); return () => {}",
        client: "return { inject: ['slots'], apply(ctx) { ctx.slots.register({ name: 'rove.workspace', id: 'sidebar-counter', label: 'Sidebar counter' }, function Counter() { const [value, setValue] = React.useState(0); return React.createElement('section', { 'aria-label': 'Sidebar counter' }, React.createElement('output', null, value), React.createElement('button', { onClick: async () => setValue(await host.call('increment')) }, 'Panel increment')); }); } }",
      } }, 'panel-define')
      held = undefined
      await pluginAction(page, 'sidebar-counter', 'Allow this version only')
      const counter = page.getByRole('region', { name: 'Sidebar counter', exact: true })
      await expect(counter).toBeVisible()
      await counter.getByRole('button', { name: 'Panel increment' }).click()
      await expect(counter.locator('output')).toHaveText('1')
      await expect(sidebar(page)).toBeHidden()
      await page.getByRole('button', { name: 'Show Agent sidebar', exact: true }).click()
      await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeVisible()
      await counter.getByRole('button', { name: 'Panel increment' }).click()
      await expect(counter.locator('output')).toHaveText('2')
      await expect.poll(() => page.evaluate(async () => (await window.rove.state()).agentBusy)).toBe(false)
      // Original activation steering may request a separate completion turn.
      const callsBeforeNavigation = calls
      const author = await page.evaluate(async () => (await window.rove.state()).sessionId)
      await page.getByRole('button', { name: 'New conversation', exact: true }).click()
      await expect.poll(() => page.evaluate(async () => (await window.rove.state()).sessionId)).not.toBe(author)
      const other = await page.evaluate(async () => (await window.rove.state()).sessionId)
      await editor(page).fill('Keep this draft when opening the module author.')
      await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
      await page.getByRole('button', { name: 'Modules', exact: true }).click()
      const library = page.getByRole('navigation', { name: 'Choose a module', exact: true })
      if (await library.count()) await selectModule(page, 'sidebar-counter')
      await page.getByRole('article', { name: 'Plugin sidebar-counter', exact: true }).getByRole('button', { name: 'Open owning conversation', exact: true }).click()
      await expect(sidebar(page)).toBeVisible()
      await expect.poll(() => page.evaluate(async () => (await window.rove.state()).sessionId)).toBe(author)
      if (await library.count()) await returnToWorkspace(page)
      else await page.getByRole('button', { name: 'Close modules', exact: true }).click()
      await expect(counter.locator('output')).toHaveText('2')
      await selectConversation(page, other)
      await expect(editor(page)).toHaveText('Keep this draft when opening the module author.')
      expect(calls).toBe(callsBeforeNavigation)
      await page.screenshot({ path: join(artifacts, 'questions-and-plugin.png') })
      await writeFile(join(artifacts, 'interactions.json'), JSON.stringify({ modelCalls: calls, answer: JSON.parse(String(answer)), counter: 2 }, null, 2) + '\n')
    } finally { held?.destroy(); await f.close() }
  })

  test('native windows keep their sidebar controls and drafts independent while Agents stay idle', async () => {
    test.setTimeout(managed ? 180_000 : 120_000)
    let requests = 0
    const f = await attachmentFixture(managed, (_, response) => { requests++; response.writeHead(500).end() }, executable)
    try {
      await mkdir(artifacts, { recursive: true })
      const other = join(f.root, 'second-project')
      await mkdir(other)
      const first = await launchFixtureDesktop(f, managed, executable)
      await editor(first).fill('First project draft')
      await first.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
      const secondWindow = f.app.waitForEvent('window')
      await first.evaluate(directory => window.rove.workspaces.openWindow(directory), other)
      const second = await secondWindow
      await waitForNativeStartup(second, 60_000)
      await expect(second.getByRole('button', { name: 'Show Agent sidebar', exact: true })).toBeVisible()
      await second.getByRole('button', { name: 'Show Agent sidebar', exact: true }).click()
      await editor(second).fill('Second project draft')
      await expect(sidebar(first)).toBeHidden()
      await first.getByRole('button', { name: 'Show Agent sidebar', exact: true }).click()
      await second.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
      await expect(sidebar(first)).toBeVisible()
      await expect(editor(first)).toHaveText('First project draft')
      await expect(editor(second)).toHaveText('Second project draft')
      await first.screenshot({ path: join(artifacts, 'window-a.png') })
      await second.screenshot({ path: join(artifacts, 'window-b.png') })
      await second.close()
      await expect(editor(first)).toHaveText('First project draft')
      await expect(first.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      expect(requests).toBe(0)
    } finally { await f.close() }
  })
}
