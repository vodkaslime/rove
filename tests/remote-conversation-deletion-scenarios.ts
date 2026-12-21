import { conversationAction } from './workbench-actions.js'
import { test, expect, type Page } from '@playwright/test'
import { createHash } from 'node:crypto'
import { mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { remoteManagementFixture } from './remote-management-fixture.js'
import { sshServerFixture } from './ssh-server-fixture.js'
import { seedDeletionFamily } from '../apps/desktop/test/fixtures/conversation-deletion-seed.js'
import { RemoteHostClient } from '../apps/desktop/electron/remote-host-client.js'
import { invokeHost } from '../apps/desktop/electron/native-host-request.js'
import { selectConversation } from './conversation.js'
import { planningFixture } from './planning-fixture.js'

const ready = (page: Page) => page.locator('.terminal-session[data-phase="ready"]')
const input = (page: Page) => page.getByRole('textbox', { name: 'Message to agent', exact: true })
const read = (path: string) => readFile(path, 'utf8').catch(error => { if (error.code === 'ENOENT') return ''; throw error })
type DialogState = { deletionAnswer: number | null; deletionResolve?: (answer: { response: number; checkboxChecked: boolean }) => void;
  deletionDialogs: Array<{ title?: string; message?: string; detail?: string; defaultId?: number }> }

export function remoteConversationDeletionScenarios(resolveExecutable?: () => string) {
test('remote deletion confirms and rechecks exact history, preserves independent work and reconnects through the original SSH carrier', async () => {
  test.setTimeout(300000)
  const f = await remoteManagementFixture(resolveExecutable?.()), ssh = await sshServerFixture({ isolatedHome: true }), model = await planningFixture()
  const workspace = join(ssh.remoteHome!, 'remote deletion project 雪')
  const home = join(ssh.remoteHome!, '.local/share/rove/remote/projects', createHash('sha256').update(workspace).digest('hex'))
  const parent = 'native-remote-parent', child = 'native-remote-child', branch = 'native-remote-branch', other = 'native-remote-other'
  const artifacts = test.info().outputPath('reviewed')
  const record = async () => JSON.parse(await readFile(join(home, 'host.json'), 'utf8')) as { loginUrl: string; info: { instanceId: string } }
  let client: RemoteHostClient | undefined, remote: Page | undefined
  try {
    await mkdir(workspace); await mkdir(artifacts, { recursive: true }); await ssh.trust()
    await seedDeletionFamily(join(home, 'application-data'), workspace, parent, child, branch, other)
    await writeFile(join(workspace, 'retained-file'), 'Keep project files after deletion.\n')
    const local = await f.launch()
    const localId = (await ready(local).getAttribute('data-terminal-id'))!
    await local.evaluate(id => window.rove.terminal.write(id, 'printf "%s" "$$" > deletion-local-before\n'), localId)
    await expect.poll(() => read(join(f.root, 'deletion-local-before'))).toMatch(/^\d+$/)
    await local.getByRole('button', { name: 'Connect to Host', exact: true }).click()
    const form = local.getByRole('dialog', { name: 'Connect to Host', exact: true })
    await form.getByLabel('Connection method', { exact: true }).selectOption('ssh-project')
    await form.getByLabel('SSH destination', { exact: true }).fill(ssh.destination)
    await form.getByLabel('Remote project directory', { exact: true }).fill(workspace)
    await form.getByText('SSH file options', { exact: true }).click()
    await form.getByLabel('SSH configuration file', { exact: true }).fill(ssh.configFile)
    await form.getByRole('button', { name: 'Connect', exact: true }).click()
    const prompt = local.getByRole('dialog', { name: 'SSH authentication', exact: true })
    await prompt.getByLabel('SSH response', { exact: true }).fill(ssh.passphrase)
    const opening = f.app.waitForEvent('window', { timeout: 120000 })
    await prompt.getByRole('button', { name: 'Continue', exact: true }).click()
    remote = await opening
    await expect(ready(remote)).toHaveCount(1, { timeout: 30000 })
    const before = await record(), remoteId = (await ready(remote).getAttribute('data-terminal-id'))!
    client = await RemoteHostClient.connect(before.loginUrl)
    await invokeHost(client, undefined, 'rove:model:configure', { provider: 'fixture', model: 'remote-deletion-fixture', endpoint: model.endpoint })
    await remote.evaluate(() => window.rove.modules.create({ name: 'deletion-kept-note', description: 'Keep after remote deletion', template: 'note' }))
    await selectConversation(remote, other)
    await input(remote).fill('Keep this independent remote draft.')
    await selectConversation(remote, parent)
    await input(remote).fill('Remove this deleted conversation draft.')
    await expect.poll(() => remote!.evaluate(id => localStorage.getItem(`dsh.conversation.${id}`), parent)).toContain('Remove this deleted')
    await f.app.evaluate(({ dialog }) => {
      const state = globalThis as unknown as DialogState
      state.deletionAnswer = 1; state.deletionDialogs = []
      dialog.showMessageBox = async (windowOrOptions, options?) => {
        state.deletionDialogs.push(options ?? windowOrOptions as DialogState['deletionDialogs'][number])
        if (state.deletionAnswer === null) return new Promise(resolve => { state.deletionResolve = resolve })
        return { response: state.deletionAnswer, checkboxChecked: false }
      }
    })
    const openDelete = async (id = parent) => {
      await remote!.getByRole('button', { name: 'Conversations', exact: true }).click()
      const dialog = remote!.getByRole('dialog', { name: 'Conversations', exact: true })
      await conversationAction(dialog, id, 'Delete')
      return dialog
    }
    const dialogCount = () => f.app.evaluate(() => (globalThis as unknown as DialogState).deletionDialogs.length)
    let conversations = await openDelete()
    await expect.poll(dialogCount).toBe(1)
    await expect(conversations.getByRole('button', { name: 'Close', exact: true })).toBeEnabled()
    expect((await record()).info.instanceId).toBe(before.info.instanceId)
    await expect(ready(remote)).toHaveAttribute('data-terminal-id', remoteId)
    const confirmation = await f.app.evaluate(() => (globalThis as unknown as DialogState).deletionDialogs[0]!)
    expect(confirmation.title).toBe('Delete remote conversation')
    expect(confirmation.detail).toContain(workspace)
    expect(confirmation.detail).toContain('1 dependent child conversation')
    expect(confirmation.detail).toContain('1 independent branch')
    expect(confirmation.defaultId).toBe(1)
    await writeFile(join(artifacts, 'confirmation.json'), JSON.stringify(confirmation, null, 2))
    await conversations.getByRole('button', { name: 'Close', exact: true }).click()

    // Change actual canonical history while the native confirmation is pending.
    await f.app.evaluate(() => { (globalThis as unknown as DialogState).deletionAnswer = null })
    conversations = await openDelete()
    await expect.poll(dialogCount).toBe(2)
    expect(await local.evaluate(async () => {
      try { await window.rove.sessions.delete((await window.rove.state()).sessionId!); return 'Unexpected local mutation' }
      catch (error) { return String(error) }
    })).toContain('Another desktop operation is in progress')
    await invokeHost(client, undefined, 'rove:sessions:rename', parent, 'Changed during confirmation')
    await f.app.evaluate(() => (globalThis as unknown as DialogState).deletionResolve!({ response: 0, checkboxChecked: false }))
    await expect(conversations.getByRole('alert')).toContainText('history changed after review')
    expect((await record()).info.instanceId).toBe(before.info.instanceId)
    await expect(ready(remote)).toHaveAttribute('data-terminal-id', remoteId)
    await remote.screenshot({ path: join(artifacts, 'stale-review-refused.png') })
    await conversations.getByRole('button', { name: 'Close', exact: true }).click()

    model.respond(() => undefined)
    await selectConversation(remote, other)
    await input(remote).fill('Keep the remote Agent busy until cancellation.')
    await remote.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect.poll(() => model.requests.length).toBe(1)
    conversations = await openDelete()
    await expect(conversations.getByRole('alert')).toContainText('Finish or cancel all remote agent tasks')
    expect(await dialogCount()).toBe(2)
    expect((await record()).info.instanceId).toBe(before.info.instanceId)
    await conversations.getByRole('button', { name: 'Close', exact: true }).click()
    await invokeHost(client, undefined, 'rove:agent:cancel', other)
    await expect.poll(() => remote!.evaluate(async () => (await window.rove.state()).agentBusy)).toBe(false)
    await input(remote).fill('Keep this independent remote draft.')
    await selectConversation(remote, parent)
    await expect(input(remote)).toHaveText('Remove this deleted conversation draft.')
    await f.app.evaluate(() => { (globalThis as unknown as DialogState).deletionAnswer = 0 })
    const reloaded = remote.waitForEvent('load', { timeout: 90000 })
    await openDelete()
    await reloaded
    await expect(ready(remote)).toHaveCount(1, { timeout: 30000 })
    await expect(input(remote)).toBeVisible()
    expect((await record()).info.instanceId).not.toBe(before.info.instanceId)
    expect(await ready(remote).getAttribute('data-terminal-id')).not.toBe(remoteId)
    const remaining = (await remote.evaluate(() => window.rove.sessions.list())).map(row => row.id)
    expect(remaining).not.toContain(parent); expect(remaining).not.toContain(child)
    expect(remaining).toContain(branch); expect(remaining).toContain(other)
    expect((await remote.evaluate(() => window.rove.state())).sessionId).not.toBe(parent)
    expect(await remote.evaluate(() => window.rove.sessions.deleted())).toEqual([child, parent].sort())
    expect(await remote.evaluate(id => localStorage.getItem(`dsh.conversation.${id}`), parent)).toBeNull()
    await selectConversation(remote, other)
    await expect(input(remote)).toHaveText('Keep this independent remote draft.')
    await expect(remote.getByRole('tab', { name: 'deletion-kept-note', exact: true })).toBeVisible()
    expect(await read(join(workspace, 'retained-file'))).toBe('Keep project files after deletion.\n')
    await local.evaluate(id => window.rove.terminal.write(id, 'printf "%s" "$$" > deletion-local-after\n'), localId)
    await expect.poll(() => read(join(f.root, 'deletion-local-after'))).toBe(await read(join(f.root, 'deletion-local-before')))
    await expect(ready(local)).toHaveAttribute('data-terminal-id', localId)
    await remote.screenshot({ path: join(artifacts, 'reconnected-with-retained-work.png') })
    await remote.reload()
    await expect(input(remote)).toHaveText('Keep this independent remote draft.')
    expect((await remote.evaluate(() => window.rove.sessions.list())).map(row => row.id)).not.toContain(parent)

    // A committed deletion must remain distinguishable from a failed request,
    // and original startup recovery must finish after the offending path is repaired.
    await selectConversation(remote, branch)
    const displays = join(workspace, '.rove/sessions'), projection = join(displays, `${other}.jsonl`)
    const external = join(workspace, 'independent-display.txt')
    await mkdir(displays, { recursive: true })
    await writeFile(external, 'Keep this independent file.\n')
    await rm(projection, { force: true }); await symlink(external, projection)
    await openDelete(other)
    await expect(remote.getByRole('heading', { name: 'Remote workspace disconnected', exact: true })).toBeVisible({ timeout: 90000 })
    await expect(remote.getByRole('alert')).toContainText('history was deleted')
    await expect(remote.getByText('The remote Host restarted. Restored terminals start new shells.', { exact: true })).toHaveCount(0)
    expect(await read(external)).toBe('Keep this independent file.\n')
    await remote.screenshot({ path: join(artifacts, 'committed-cleanup-recovery.png') })
    await rm(projection)
    await writeFile(projection, 'Remove this projection during original recovery.\n')
    await remote.getByRole('button', { name: 'Reconnect', exact: true }).click()
    const retryPrompt = remote.getByRole('dialog', { name: 'SSH authentication', exact: true })
    await retryPrompt.getByLabel('SSH response', { exact: true }).fill(ssh.passphrase)
    await retryPrompt.getByRole('button', { name: 'Continue', exact: true }).click()
    await expect(ready(remote)).toHaveCount(1, { timeout: 90000 })
    await expect(input(remote)).toBeVisible()
    expect((await remote.evaluate(() => window.rove.state())).sessionId).toBe(branch)
    expect(await remote.evaluate(() => window.rove.sessions.deleted())).toEqual([child, parent, other].sort())
    expect((await remote.evaluate(() => window.rove.sessions.list())).map(row => row.id)).not.toContain(other)
    expect(await remote.evaluate(id => localStorage.getItem(`dsh.conversation.${id}`), other)).toBeNull()
    expect(await read(projection)).toBe('')
    expect(await read(external)).toBe('Keep this independent file.\n')
    await expect(remote.getByRole('tab', { name: 'deletion-kept-note', exact: true })).toBeVisible()
    await expect(ready(local)).toHaveAttribute('data-terminal-id', localId)
    await remote.screenshot({ path: join(artifacts, 'cleanup-recovered.png') })
    expect(model.requests).toHaveLength(1)
  } catch (error) {
    if (remote && !remote.isClosed()) {
      await test.info().attach('remote-state', { body: await remote.locator('body').innerText().catch(() => ''), contentType: 'text/plain' })
      await remote.screenshot({ path: test.info().outputPath('remote-failure.png') }).catch(() => undefined)
    }
    throw error
  } finally {
    client?.disconnect()
    // Release any pending native fixture confirmation before ordinary teardown.
    await f.app?.evaluate(() => (globalThis as unknown as DialogState).deletionResolve?.({ response: 1, checkboxChecked: false })).catch(() => undefined)
    try { await f.close() } finally {
      try {
        if (await read(join(home, 'host.json'))) {
          const active = await RemoteHostClient.connect((await record()).loginUrl)
          try { await active.stop() } finally { active.disconnect() }
          await expect.poll(() => read(join(home, 'host.json')), { timeout: 15000 }).toBe('')
        }
      } finally { await model.close(); await ssh.close() }
    }
  }
})
}
