import { conversationAction } from './workbench-actions.js'
import { expect, type ElectronApplication, type Page } from '@playwright/test'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { planningFixture } from './planning-fixture.js'
import { presetSurface, selectConversation } from './conversation.js'
import { waitForNativeStartup } from './native-startup.js'

async function settings(page: Page) {
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Settings', exact: true })
  await dialog.getByRole('button', { name: 'Terminal', exact: true }).click()
  return dialog
}

/** Persist a real predecessor preference before replacing its release. */
export async function retainPredecessorPreferences(page: Page) {
  const dialog = await settings(page)
  await dialog.getByLabel('Terminal font size', { exact: true }).fill('19')
  await dialog.getByRole('button', { name: 'Save terminal settings', exact: true }).click()
  await expect(dialog.getByRole('status')).toContainText('Terminal settings saved.')
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  const current = (await page.evaluate(() => window.rove.state())).sessionId
  await page.getByRole('button', { name: 'New conversation', exact: true }).click()
  await expect.poll(() => page.evaluate(() => window.rove.state().then(state => state.sessionId))).not.toBe(current)
  const deletionSession = (await page.evaluate(() => window.rove.state())).sessionId
  await page.evaluate(id => window.rove.sessions.rename(id, 'Predecessor conversation to delete'), deletionSession)
  await page.getByRole('textbox', { name: 'Message to agent', exact: true }).fill('Remove this predecessor draft after upgrading.')
  await page.getByLabel('Choose images or files', { exact: true }).setInputFiles({ name: 'predecessor-draft.bin', mimeType: 'application/octet-stream', buffer: Buffer.from([0, 255, 64, 13]) })
  await expect(page.getByRole('status').filter({ hasText: 'Attachments saved on this device' })).toBeVisible()
  await selectConversation(page, current)
  return deletionSession
}

/** Delete a predecessor conversation through the upgraded native action, preserving other work. */
export async function verifyUpgradedDeletion(page: Page, app: ElectronApplication, deleted: string, artifacts: string) {
  const retained = (await page.evaluate(() => window.rove.state())).sessionId
  const before = (await page.evaluate(() => window.rove.sessions.list())).map(row => row.id).sort()
  expect(before).toContain(deleted)
  await selectConversation(page, deleted)
  await expect(page.getByRole('textbox', { name: 'Message to agent', exact: true })).toHaveText('Remove this predecessor draft after upgrading.')
  await expect(page.getByRole('group', { name: 'Pending attachments', exact: true })).toContainText('predecessor-draft.bin')
  await selectConversation(page, retained)
  await page.getByRole('textbox', { name: 'Message to agent', exact: true }).fill('Keep this upgraded conversation draft.')
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = async (windowOrOptions, options?) => {
      const prompt = (options ?? windowOrOptions) as { title?: string; detail?: string }
      if (prompt.title !== 'Delete conversation') throw new Error('Unexpected native confirmation during deletion qualification')
      ;(globalThis as unknown as { upgradeDeletionConfirmation: unknown }).upgradeDeletionConfirmation = prompt
      return { response: 0, checkboxChecked: false }
    }
  })
  await page.getByRole('button', { name: 'Conversations', exact: true }).click()
  const loaded = page.waitForEvent('load')
  await conversationAction(page.getByRole('dialog', { name: 'Conversations', exact: true }), deleted, 'Delete')
  await loaded
  await waitForNativeStartup(page, 60000)
  await expect(page.getByRole('textbox', { name: 'Message to agent', exact: true })).toHaveText('Keep this upgraded conversation draft.')
  expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(retained)
  expect((await page.evaluate(() => window.rove.sessions.list())).map(row => row.id).sort()).toEqual(before.filter(id => id !== deleted))
  expect(await page.evaluate(() => window.rove.sessions.deleted())).toContain(deleted)
  const confirmation = await app.evaluate(() => (globalThis as unknown as { upgradeDeletionConfirmation: { detail: string } }).upgradeDeletionConfirmation)
  expect(confirmation.detail).toContain(deleted)
  await writeFile(join(artifacts, 'upgraded-deletion-confirmation.json'), JSON.stringify(confirmation, null, 2) + '\n')
  await page.getByRole('button', { name: 'Conversations', exact: true }).click()
  await page.screenshot({ path: join(artifacts, 'upgraded-deletion.png') })
  await page.getByRole('dialog', { name: 'Conversations', exact: true }).getByRole('button', { name: 'Close', exact: true }).click()
  return { deleted, retained, retainedConversations: before.length - 1 }
}

/** Exercise newly shipped capabilities against the actual upgraded profile. */
export async function verifyUpgradedCapabilities(page: Page, model: Awaited<ReturnType<typeof planningFixture>>, workspace: string, artifacts: string) {
  const previous = (await page.evaluate(() => window.rove.state())).sessionId
  let dialog = await settings(page)
  await expect(dialog.getByLabel('Terminal font size', { exact: true })).toHaveValue('19')
  const reader = dialog.getByRole('checkbox', { name: 'Screen reader support', exact: true })
  await expect(reader).not.toBeChecked()
  await reader.check()
  await dialog.getByRole('button', { name: 'Save terminal settings', exact: true }).click()
  await expect(dialog.getByRole('status')).toContainText('Terminal settings saved.')
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  const terminal = page.locator('.terminal-session').first()
  const id = (await terminal.getAttribute('data-terminal-id'))!
  const name = (await page.evaluate(() => window.rove.terminal.list())).find(row => row.id === id)!.name
  const directoryProof = join(workspace, 'upgraded-shell-directory.txt')
  await page.evaluate(({ id, command }) => window.rove.terminal.write(id, command), {
    id, command: `pwd > '${directoryProof.replaceAll("'", "'\\''")}'\n`,
  })
  await expect.poll(() => readFile(directoryProof, 'utf8').catch(error => { if (error.code === 'ENOENT') return ''; throw error })).toBe(workspace + '\n')
  await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.list()).find(row => row.id === id)?.observedDirectory?.path, id)).toBe(workspace)
  const editor = page.getByRole('textbox', { name: 'Message to agent', exact: true })
  const draft = 'Keep this sidebar draft after upgrading.'
  const sidebarRequests = model.allRequests.length
  await editor.fill(draft)
  const sidebar = page.locator('#rove-agent-panel-content')
  const sidebarWidth = () => sidebar.evaluate(element => element.getBoundingClientRect().width)
  await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
  await expect(sidebar).toBeHidden()
  expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(previous)
  expect(await terminal.getAttribute('data-terminal-id')).toBe(id)
  await page.getByRole('button', { name: 'Show Agent sidebar', exact: true }).click()
  await expect(editor).toHaveText(draft)
  const originalWidth = await sidebarWidth()
  const separator = await page.getByRole('separator', { name: 'Resize Agent sidebar', exact: true }).boundingBox()
  expect(separator).not.toBeNull()
  await page.mouse.move(separator!.x + separator!.width / 2, separator!.y + 100)
  await page.mouse.down()
  await page.mouse.move(separator!.x - 80, separator!.y + 100, { steps: 8 })
  await page.mouse.up()
  await expect.poll(sidebarWidth).toBeGreaterThan(originalWidth + 40)
  const resizedWidth = await sidebarWidth()
  await page.reload()
  await waitForNativeStartup(page, 60000)
  await expect.poll(async () => Math.abs(await sidebarWidth() - resizedWidth)).toBeLessThan(3)
  await expect(editor).toHaveText(draft)
  await expect(terminal).toHaveAttribute('data-terminal-id', id)
  expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(previous)
  expect(model.allRequests).toHaveLength(sidebarRequests)
  await page.screenshot({ path: join(artifacts, 'upgraded-sidebar.png') })
  await writeFile(join(artifacts, 'upgraded-sidebar.json'), JSON.stringify({ session: previous, terminal: id, draft, modelRequests: sidebarRequests, originalWidth, resizedWidth, restoredWidth: await sidebarWidth() }, null, 2) + '\n')
  await page.getByRole('tab', { name, exact: true }).click()
  await expect(terminal.locator('.xterm-accessibility-tree')).toHaveCount(1)
  const input = terminal.locator('.xterm-helper-textarea')
  await expect(input).toHaveAccessibleName(`${name} terminal input`)
  await input.focus()
  await page.keyboard.press('Control+Shift+F6')
  await expect(page.getByRole('tab', { name, exact: true })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(input).toBeFocused()
  await page.getByRole('button', { name: 'New conversation', exact: true }).click()
  await expect.poll(() => page.evaluate(() => window.rove.state().then(state => state.sessionId))).not.toBe(previous)
  await presetSurface(page).getByRole('button').first().click()
  await page.getByRole('menuitem', { name: /^PTC mode/ }).click()
  await expect(presetSurface(page)).toContainText('PTC mode')
  const ptcSession = (await page.evaluate(() => window.rove.state())).sessionId
  let step = 0
  const run = async (code: string) => {
    const count = model.requests.length
    model.call('run_code', { code, description: 'Verify the upgraded workspace capabilities' })
    await page.getByRole('textbox', { name: 'Message to agent', exact: true }).fill('Use the newly available workspace capability.')
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect.poll(() => model.requests.length).toBe(count + 2)
    await expect.poll(() => page.evaluate(() => window.rove.state().then(state => state.agentBusy))).toBe(false)
    expect(model.requests.at(-1)!.tools!.map(tool => tool.function.name)).toEqual(['run_code'])
    const result = String(model.requests.at(-1)!.messages.findLast(row => row.role === 'tool')?.content)
    await writeFile(join(artifacts, `upgraded-ptc-${++step}.txt`), result + '\n')
    expect(result, 'The upgraded PTC worker must complete its tool calls').not.toMatch(/^Error:/)
    return result
  }
  const host = `return { inject:['moduleViews'], apply(ctx) { ctx.moduleViews.publish({module:'upgrade-ptc',title:'Upgraded PTC capability',text:'UPGRADED_PTC_MODULE',values:{}}); } }`
  const definition = { plugin: { kind: 'new', idPrefix: 'upgr' }, name: 'Upgraded PTC capability', purpose: 'Verify plugin creation after a release upgrade', code: { host } }
  const created = JSON.parse(await run(`await tools.write({file_path:'upgraded-ptc.txt',content:'UPGRADED_PTC_FILE'}); const p = await tools.cordis_define(${JSON.stringify(definition)}); await tools.cordis_run({...p,mode:'run'}); return p;`)) as { pluginId: string; packageId: string }
  expect(await readFile(join(workspace, 'upgraded-ptc.txt'), 'utf8')).toBe('UPGRADED_PTC_FILE')
  await expect.poll(() => page.evaluate(() => window.rove.state().then(state => state.views.map(view => view.text)))).toContain('UPGRADED_PTC_MODULE')
  await expect(page.getByText('UPGRADED_PTC_MODULE', { exact: true }).first()).toBeVisible()
  expect(await terminal.getAttribute('data-terminal-id')).toBe(id)
  await page.screenshot({ path: join(artifacts, 'new-capabilities.png') })
  await run(`await tools.cordis_stop({pluginId:${JSON.stringify(created.pluginId)}}); return await tools.cordis_undefine({pluginId:${JSON.stringify(created.pluginId)}});`)
  await expect.poll(() => page.evaluate(() => window.rove.state().then(state => state.views.map(view => view.text)))).not.toContain('UPGRADED_PTC_MODULE')
  const requests = model.allRequests.length
  await page.reload()
  await waitForNativeStartup(page, 60000)
  await expect(presetSurface(page)).toContainText('PTC mode')
  expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(ptcSession)
  expect(await terminal.getAttribute('data-terminal-id')).toBe(id)
  await page.getByRole('tab', { name, exact: true }).click()
  await expect(terminal.locator('.xterm-accessibility-tree')).toHaveCount(1)
  dialog = await settings(page)
  await expect(dialog.getByLabel('Terminal font size', { exact: true })).toHaveValue('19')
  await expect(dialog.getByRole('checkbox', { name: 'Screen reader support', exact: true })).toBeChecked()
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await selectConversation(page, previous)
  expect(model.allRequests).toHaveLength(requests)
  return { preservedFontSize: 19, screenReaderPreference: true, keyboardNavigation: true, terminalDirectory: workspace, ptcSession, ptcPlugin: created.pluginId, pageReconnect: true }
}
