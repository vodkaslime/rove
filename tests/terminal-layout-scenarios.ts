import { paneAction, terminalAction } from './workbench-actions.js'
import { test, expect, type Page } from '@playwright/test'
import { realpath, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { attachmentFixture } from './attachment-scenarios.js'

/** Use the actual installed desktop entry after initial managed-profile setup. */
async function launch(f: Awaited<ReturnType<typeof attachmentFixture>>, managed: boolean, executable?: string) {
  let page = await f.launch({ agentUnconfigured: true })
  if (managed && !executable) {
    await f.stop(); page = await f.launch({ agentUnconfigured: true })
    expect(await realpath(await f.app.evaluate(({ app }) => app.getAppPath())))
      .toBe(await realpath(join(f.root, 'profile/profiles/desktop/node_modules/@rove/desktop')))
  }
  if (executable) expect(await f.app.evaluate(({ app }) => app.isPackaged)).toBe(true)
  const receipt = await f.app.evaluate(({ app }) => ({
    application: app.getAppPath(), version: app.getVersion(), executable: process.execPath,
    packaged: app.isPackaged, mainPid: process.pid, appimage: process.env.APPIMAGE ?? null,
  }))
  await writeFile(test.info().outputPath('launch.json'), JSON.stringify(receipt, null, 2) + '\n')
  return page
}

/** Preserve terminal focus, visible output and shell ownership in each delivered application. */
export function terminalLayoutScenarios(managed: boolean, executable?: string) {
test('a terminal finishing startup preserves the pane the user focused next', async () => {
  test.setTimeout(managed ? 180000 : 45000)
  let requests = 0
  const f = await attachmentFixture(managed, (_, response) => { requests++; response.writeHead(500).end() }, executable)
  f.env.ROVE_MODEL = ''
  let page: Page | undefined
  try {
    page = await launch(f, managed, executable)
    const ready = page.locator('.terminal-session[data-phase="ready"]')
    await expect(ready).toHaveCount(1)
    const first = (await ready.getAttribute('data-terminal-id'))!
    await paneAction(page, 'Terminal 1', 'Split right')
    await expect(ready).toHaveCount(2)
    const second = (await ready.nth(1).getAttribute('data-terminal-id'))!
    // Choose another existing pane before the new shell/animation frame settles.
    // This dispatches the real controls without delaying or replacing Host calls.
    await page.getByRole('button', { name: 'Pane actions for Terminal 1', exact: true }).click()
    await expect(page.getByRole('menuitem', { name: /^Split down/ })).toBeVisible()
    await page.evaluate(({ second }) => {
      const split = [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].find(button => button.textContent?.startsWith('Split down'))!
      split.click()
      document.querySelector<HTMLTextAreaElement>(`[data-terminal-id="${second}"] .xterm-helper-textarea`)!.focus()
    }, { first, second })
    await expect(ready).toHaveCount(3)
    await expect(page.locator(`[data-terminal-id="${second}"] .xterm-helper-textarea`)).toBeFocused()
    await paneAction(page, 'Terminal 2', 'Split down')
    await expect(ready).toHaveCount(4)
    const rectangles = await ready.evaluateAll(panes => panes.map(pane => {
      const box = pane.getBoundingClientRect()
      return { x: Math.round(box.x), y: Math.round(box.y) }
    }))
    expect(new Set(rectangles.map(box => box.x)).size).toBe(2)
    expect(new Set(rectangles.map(box => box.y)).size).toBe(2)
    expect(requests).toBe(0)
    await page.screenshot({ path: test.info().outputPath('retained-focus.png') })
  } catch (error) {
    await page?.screenshot({ path: test.info().outputPath('focus-failure.png') }).catch(() => undefined)
    throw error
  } finally { await f.close() }
})

test('small stacked terminals retain output and controls and can expand without replacing their shells', async () => {
  test.skip(process.platform === 'win32', 'The shell-state fixture uses Bash')
  test.setTimeout(managed ? 180000 : 90000)
  let requests = 0
  const f = await attachmentFixture(managed, (_, response) => { requests++; response.writeHead(500).end() }, executable)
  Object.assign(f.env, { ROVE_MODEL: '', SHELL: '/bin/bash' })
  let page: Page | undefined
  try {
    page = await launch(f, managed, executable)
    const ready = page.locator('.terminal-session[data-phase="ready"]')
    await expect(ready).toHaveCount(1)
    const first = (await ready.getAttribute('data-terminal-id'))!
    await paneAction(page, 'Terminal 1', 'Split right')
    await expect(ready).toHaveCount(2)
    await page.locator(`[data-terminal-id="${first}"] .xterm-helper-textarea`).focus()
    await paneAction(page, 'Terminal 1', 'Split down')
    await expect(ready).toHaveCount(3)
    const lower = (await ready.nth(1).getAttribute('data-terminal-id'))!
    await page.locator(`[data-terminal-id="${lower}"] .xterm-helper-textarea`).focus()
    await paneAction(page, 'Terminal 3', 'Split down')
    await expect(ready).toHaveCount(4)
    const ids = await ready.evaluateAll(panes => panes.map(pane => pane.getAttribute('data-terminal-id')!))
    for (const id of ids) {
      await page.evaluate(id => window.rove.terminal.write(id, "export ROVE_PANE_KEEP=$$; PS1='$ '; printf 'pane-owner-%s\\n' \"$ROVE_PANE_KEEP\"\n"), id)
      await expect.poll(async () => (await page!.evaluate(id => window.rove.terminal.capture(id), id)).text).toMatch(/pane-owner-\d+/)
    }
    const owners = await Promise.all(ids.map(async id => /pane-owner-(\d+)/.exec((await page!.evaluate(id => window.rove.terminal.capture(id), id)).text)![1]!))
    await (await f.app.browserWindow(page)).evaluate(window => window.setContentSize(1100, 760))
    await page.reload()
    await expect(ready).toHaveCount(4)
    expect(await ready.evaluateAll(panes => panes.map(pane => pane.getAttribute('data-terminal-id')!))).toEqual(ids)
    const geometry = await ready.evaluateAll(panes => panes.map(pane => {
      const box = pane.getBoundingClientRect(), surface = pane.querySelector('.terminal-surface')!.getBoundingClientRect()
      return { x: Math.round(box.x), y: Math.round(box.y), outputHeight: surface.height }
    }))
    expect(new Set(geometry.map(box => box.y)).size).toBe(3)
    await writeFile(test.info().outputPath('small-pane-geometry.json'), JSON.stringify(geometry, null, 2) + '\n')
    await page.screenshot({ path: test.info().outputPath('stacked-small.png') })
    expect(Math.min(...geometry.map(box => box.outputHeight))).toBeGreaterThanOrEqual(54)
    for (const id of ids) {
      expect(await page.locator(`[data-terminal-id="${id}"]`).evaluate(pane => {
        const controls = pane.querySelector('.terminal-details')!.getBoundingClientRect()
        const actions = pane.querySelector('.terminal-context-actions')!.getBoundingClientRect()
        return actions.top >= controls.top && actions.bottom <= controls.bottom + 1
      })).toBe(true)
    }
    for (const [index, id] of ids.entries()) {
      await page.evaluate(({ id, index }) => window.rove.terminal.write(id, `printf '\\033[2J\\033[H'; printf 'PANE-${index}\\n'\n`), { id, index })
      await expect(page.locator(`[data-terminal-id="${id}"] .xterm-rows`)).toContainText(`PANE-${index}`)
    }
    const small = page.locator(`[data-terminal-id="${lower}"]`)
    await small.locator('.terminal-history-toggle').click()
    expect((await small.locator('.terminal-surface').boundingBox())!.height).toBeGreaterThanOrEqual(54)
    await terminalAction(page, 'Advanced find', small)
    await expect(small.getByRole('textbox', { name: 'Find in terminal', exact: true })).toBeFocused()
    await small.getByRole('textbox', { name: 'Find in terminal', exact: true }).press('Escape')
    const tabset = small.locator('xpath=ancestor::*[contains(concat(" ", normalize-space(@class), " "), " terminal-tabset ")][1]')
    const maximize = tabset.getByRole('button', { name: 'Maximize pane', exact: true })
    await maximize.focus(); await maximize.press('Space')
    await expect(maximize).toHaveAttribute('aria-pressed', 'true')
    expect((await small.locator('.terminal-surface').boundingBox())!.height).toBeGreaterThan(300)
    // The library covers the retained layout and makes it inert, preserving
    // mounted terminals beneath its overlay instead of setting display:none.
    expect(await page.locator(`[data-terminal-id="${first}"]`).evaluate(pane => Boolean(pane.closest('[inert]')))).toBe(true)
    await page.locator(`[data-terminal-id="${first}"] .xterm-helper-textarea`).evaluate(input => (input as HTMLTextAreaElement).focus())
    await expect(maximize).toBeFocused()
    await page.screenshot({ path: test.info().outputPath('maximized.png') })
    await page.reload()
    await expect(small).toHaveAttribute('data-phase', 'ready')
    await expect(maximize).toHaveAttribute('aria-pressed', 'true')
    await maximize.focus(); await maximize.press('Space')
    await expect(maximize).toHaveAttribute('aria-pressed', 'false')
    await expect(maximize).toBeFocused()
    for (const [index, id] of ids.entries()) {
      await expect(page.locator(`[data-terminal-id="${id}"]`)).toBeVisible()
      await page.evaluate(id => window.rove.terminal.write(id, "printf 'retained-owner-%s\\n' \"$ROVE_PANE_KEEP\"\n"), id)
      await expect.poll(async () => (await page!.evaluate(id => window.rove.terminal.capture(id), id)).text).toContain(`retained-owner-${owners[index]}`)
    }
    expect(requests).toBe(0)
    await page.screenshot({ path: test.info().outputPath('restored.png') })
  } catch (error) {
    await page?.screenshot({ path: test.info().outputPath('small-pane-failure.png') }).catch(() => undefined)
    throw error
  } finally { await f.close() }
})
}
