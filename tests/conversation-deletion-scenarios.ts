import { conversationAction } from './workbench-actions.js'
import { test, expect, type Page } from '@playwright/test'
import { mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { seedDeletionFamily } from '../apps/desktop/test/fixtures/conversation-deletion-seed.js'
import { attachmentFixture } from './attachment-scenarios.js'
import { selectConversation } from './conversation.js'
import { respondCompletion } from './model-fixture.js'
import { waitForNativeStartup } from './native-startup.js'

const input = (page: Page) => page.getByRole('textbox', { name: 'Message to agent', exact: true })
const pending = (page: Page) => page.getByRole('group', { name: 'Pending attachments', exact: true })

async function browserDrafts(page: Page) {
  return page.evaluate(async () => {
    const drafts = await new Promise<Array<{ sessionId: string; value: { file?: File } }>>((resolve, reject) => {
      const opening = indexedDB.open('rove.conversation.drafts', 1)
      opening.onerror = () => reject(opening.error)
      opening.onsuccess = () => {
        const db = opening.result, transaction = db.transaction('attachments'), request = transaction.objectStore('attachments').getAll()
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
        transaction.oncomplete = () => db.close()
      }
    })
    return { textKeys: Object.keys(localStorage).filter(key => key.startsWith('dsh.conversation.')),
      files: await Promise.all(drafts.map(async draft => ({ session: draft.sessionId, bytes: draft.value.file ? [...new Uint8Array(await draft.value.file.arrayBuffer())] : null }))) }
  })
}

export function conversationDeletionScenario(managed: boolean, executable?: string) {
test('native deletion confirms exact family, keeps branches and unrelated drafts, retires current selection and retries committed cleanup', async () => {
  test.setTimeout(managed ? 300000 : 180000)
  const artifacts = process.env.ROVE_TEST_DELETION_ARTIFACTS ?? `.artifacts/conversation-deletion-native/${executable ? 'packaged' : managed ? 'installed' : 'source'}`
  let held = false, calls = 0
  const f = await attachmentFixture(managed, (_body, response) => {
    calls++
    if (!held) respondCompletion(response, { choices: [{ message: { content: 'Deletion fixture reply.' } }] })
  }, executable)
  const home = join(f.root, 'profile/application-data'), displays = join(f.root, '.rove/sessions')
  const parent = 'deletion-parent', child = 'deletion-child', branch = 'retained-branch', other = 'other-conversation'
  f.env.ROVE_SESSION_ID = parent
  try {
    await seedDeletionFamily(home, f.root, parent, child, branch, other)
    // Bootstrap installs the application; every operation below uses its actual
    // native entry outside the checkout, not only an installed Host underneath it.
    if (managed && !executable) { await f.launch(); await f.stop() }
    let page = await f.launch()
    if (executable) expect(await f.app.evaluate(({ app }) => app.isPackaged)).toBe(true)
    else if (managed) expect(await f.app.evaluate(({ app }) => app.getAppPath())).toContain('/profiles/desktop/node_modules/')
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await page.evaluate(id => window.rove.sessions.rename(id, 'Delete this conversation'), parent)
    const bytes = Buffer.from([0, 255, 65, 19])
    await input(page).fill('Remove this unsent text')
    await page.getByLabel('Choose images or files', { exact: true }).setInputFiles({ name: 'delete.bin', mimeType: 'application/octet-stream', buffer: bytes })
    await expect(pending(page)).toContainText('delete.bin')
    await expect.poll(async () => (await browserDrafts(page)).files).toContainEqual({ session: parent, bytes: [...bytes] })
    await selectConversation(page, other)
    await input(page).fill('Retain this unsent text')
    await page.getByLabel('Choose images or files', { exact: true }).setInputFiles({ name: 'retain.bin', mimeType: 'application/octet-stream', buffer: bytes })
    await expect.poll(async () => (await browserDrafts(page)).files).toContainEqual({ session: other, bytes: [...bytes] })
    await selectConversation(page, parent)
    await expect(input(page)).toHaveText('Remove this unsent text')
    await f.app.evaluate(({ dialog }) => {
      const state = globalThis as unknown as { deletionAnswer: number; deletionDialogs: Array<{ message?: string; detail?: string }> }
      state.deletionAnswer = 1; state.deletionDialogs = []
      dialog.showMessageBox = async (windowOrOptions, options?) => {
        state.deletionDialogs.push(options ?? windowOrOptions as { message?: string; detail?: string })
        return { response: state.deletionAnswer, checkboxChecked: false }
      }
    })
    const openDelete = async (id: string) => {
      await page.getByRole('button', { name: 'Conversations', exact: true }).click()
      const dialog = page.getByRole('dialog', { name: 'Conversations', exact: true })
      await conversationAction(dialog, id, 'Delete')
      return dialog
    }
    let dialog = await openDelete(parent)
    await expect(dialog.getByRole('button', { name: 'Close', exact: true })).toBeEnabled()
    expect((await page.evaluate(() => window.rove.sessions.list())).map(row => row.id)).toContain(parent)
    expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(parent)
    const options = await f.app.evaluate(() => (globalThis as unknown as { deletionDialogs: Array<{ message?: string; detail?: string }> }).deletionDialogs[0])
    expect(options?.message).toContain('Delete this conversation')
    expect(options?.detail).toContain('1 dependent child conversation')
    expect(options?.detail).toContain('1 independent branch')
    expect(options?.detail).toContain('closing terminals')
    await mkdir(artifacts, { recursive: true })
    await writeFile(join(artifacts, 'confirmation.json'), JSON.stringify(options, null, 2))
    await page.screenshot({ path: join(artifacts, 'conversation-actions.png') })
    await dialog.getByRole('button', { name: 'Close', exact: true }).click()
    // Real Agent work must refuse deletion before opening a confirmation.
    await selectConversation(page, other)
    held = true
    await input(page).fill('Keep this Agent busy until cancellation')
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect.poll(() => calls).toBe(1)
    dialog = await openDelete(parent)
    await expect(dialog.getByRole('alert')).toContainText('Finish or cancel all agent tasks')
    expect(await f.app.evaluate(() => (globalThis as unknown as { deletionDialogs: unknown[] }).deletionDialogs.length)).toBe(1)
    await dialog.getByRole('button', { name: 'Close', exact: true }).click()
    await page.evaluate(() => window.rove.agent.cancel())
    await expect.poll(() => page.evaluate(async () => (await window.rove.state()).agentBusy)).toBe(false)
    held = false
    // The prior attachment was submitted by the busy task; save a new unrelated draft.
    await input(page).fill('Retain this unsent text')
    await page.getByLabel('Choose images or files', { exact: true }).setInputFiles({ name: 'retain.bin', mimeType: 'application/octet-stream', buffer: bytes })
    await expect.poll(async () => (await browserDrafts(page)).files).toContainEqual({ session: other, bytes: [...bytes] })
    await selectConversation(page, parent)
    await mkdir(displays, { recursive: true })
    await writeFile(join(displays, `${child}.jsonl`), 'Child display projection')
    const shell = (await page.evaluate(() => window.rove.terminal.list()))[0]!.id
    await f.app.evaluate(() => { (globalThis as unknown as { deletionAnswer: number }).deletionAnswer = 0 })
    const reopened = page.waitForEvent('load')
    await openDelete(parent)
    await reopened
    await expect(input(page)).toBeVisible()
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    expect((await page.evaluate(() => window.rove.sessions.list())).map(row => row.id)).not.toContain(parent)
    expect((await page.evaluate(() => window.rove.state())).sessionId).not.toBe(parent)
    expect((await page.evaluate(() => window.rove.terminal.list()))[0]!.id).not.toBe(shell)
    expect(await page.evaluate(() => window.rove.sessions.deleted())).toEqual([child, parent])
    const drafts = await browserDrafts(page)
    expect(drafts.textKeys).not.toContain(`dsh.conversation.${parent}`)
    expect(drafts.files.some(row => row.session === parent)).toBe(false)
    expect(drafts.files).toContainEqual({ session: other, bytes: [...bytes] })
    for (const id of [parent, child]) await expect(readFile(join(displays, `${id}.jsonl`))).rejects.toMatchObject({ code: 'ENOENT' })
    const nativeSettings = JSON.parse(await readFile(join(f.root, 'profile/settings.json'), 'utf8'))
    expect(Object.values(nativeSettings['rove-workspaces'].sessions)).not.toContain(parent)
    await selectConversation(page, other)
    await expect(input(page)).toHaveText('Retain this unsent text')
    await expect(pending(page)).toContainText('retain.bin')
    await selectConversation(page, branch)
    await expect(page.locator('.conversation-history')).toContainText(`History ${branch}`)
    await page.getByRole('button', { name: 'Conversations', exact: true }).click()
    dialog = page.getByRole('dialog', { name: 'Conversations', exact: true })
    await dialog.getByRole('searchbox').fill('uniquedeletionword')
    await expect(dialog.getByText('Searching messages…')).toBeHidden()
    await expect(dialog.locator(`[data-session-id="${parent}"]`)).toHaveCount(0)
    await expect(dialog.locator(`[data-session-id="${branch}"]`)).toBeVisible()
    await dialog.getByRole('button', { name: 'Close', exact: true }).click()
    await page.screenshot({ path: join(artifacts, 'retained-branch.png') })
    await f.stop()
    page = await f.launch() // Explicit old launch ID must not resurrect deleted selection.
    expect((await page.evaluate(() => window.rove.state())).sessionId).not.toBe(parent)
    expect((await page.evaluate(() => window.rove.sessions.list())).map(row => row.id)).not.toContain(parent)
    await selectConversation(page, branch)
    // A committed cleanup failure blocks reopening until its exact path is repaired.
    const external = join(f.root, 'external-display.jsonl')
    await writeFile(external, 'Keep this independent file')
    await rm(join(displays, `${other}.jsonl`), { force: true })
    await symlink(external, join(displays, `${other}.jsonl`))
    await f.app.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 0, checkboxChecked: false }) })
    await openDelete(other)
    await expect(page.getByRole('heading', { name: 'Rove could not start' })).toBeVisible()
    await expect(page.getByRole('alert')).toContainText('linked or special')
    await expect(page.getByRole('alert')).toContainText('Conversation history was deleted')
    await page.screenshot({ path: join(artifacts, 'cleanup-retry.png') })
    await rm(join(displays, `${other}.jsonl`))
    await writeFile(join(displays, `${other}.jsonl`), 'Remove on retry')
    const retryLoad = page.waitForEvent('load')
    await page.getByRole('button', { name: 'Retry', exact: true }).click()
    await retryLoad
    await waitForNativeStartup(page)
    await expect(input(page)).toBeVisible()
    expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(branch)
    expect(await page.evaluate(() => window.rove.sessions.deleted())).toEqual([child, parent, other].sort())
    expect((await browserDrafts(page)).files.some(row => row.session === other)).toBe(false)
    expect(await readFile(external, 'utf8')).toBe('Keep this independent file')
    expect(calls).toBe(1)
    await page.reload()
    await expect(input(page)).toBeVisible()
    expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(branch)
  } finally { await f.close() }
})
}
