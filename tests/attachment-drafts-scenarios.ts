import { test, expect, type Page } from '@playwright/test'
import { mkdir, readFile } from 'node:fs/promises'
import { attachmentFixture } from './attachment-scenarios.js'
import { normalTranscript, selectConversation } from './conversation.js'
import { respondCompletion } from './model-fixture.js'
import { waitForNativeStartup } from './native-startup.js'

const input = (page: Page) => page.getByRole('textbox', { name: 'Message to agent', exact: true })
const pending = (page: Page) => page.getByRole('group', { name: 'Pending attachments', exact: true })
const saved = (page: Page) => page.getByRole('status').filter({ hasText: 'Attachments saved on this device' })

/** Original uploads and real restarts prove draft bytes, ownership and retirement. */
export function attachmentDraftScenarios(managed: boolean, executable?: string) {
  test('unsent image, file and terminal drafts survive reload and restart in their own conversation', async () => {
    test.setTimeout(managed ? 240000 : 120000)
    const requests: Array<{ messages: Array<{ role: string; content: unknown }> }> = []
    const f = await attachmentFixture(managed, (body, response) => {
      requests.push(body)
      respondCompletion(response, { choices: [{ message: { content: `Recovered draft evidence received (${requests.length}).` } }] })
    }, executable)
    f.env.ROVE_IMAGE_INPUT = '1'
    const binary = Buffer.from([0, 255, 13, 10, 128, 65, 0, 42])
    try {
      let page = await f.launch()
      await normalTranscript(page)
      await input(page).fill('Prepare a conversation for attachment drafts.')
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Recovered draft evidence received (1).')
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      const first = await page.evaluate(async () => (await window.rove.state()).sessionId)
      await page.evaluate(async () => {
        const [terminal] = await window.rove.terminal.list()
        await window.rove.terminal.write(terminal!.id, "printf '\\033[2J\\033[HDURABLE_TERMINAL_DRAFT\\n'\n")
      })
      await expect.poll(() => page.evaluate(async () => {
        const [terminal] = await window.rove.terminal.list()
        return (await window.rove.terminal.capture(terminal!.id)).text
      })).toContain('DURABLE_TERMINAL_DRAFT')
      await page.getByRole('button', { name: 'Attach screen', exact: true }).click()
      await page.getByLabel('Choose images or files', { exact: true }).setInputFiles([
        { name: 'draft.png', mimeType: 'image/png', buffer: f.image },
        { name: 'bytes-α.bin', mimeType: 'application/octet-stream', buffer: binary },
        { name: 'empty.txt', mimeType: 'text/plain', buffer: Buffer.alloc(0) },
      ])
      await input(page).fill('Review my recovered draft.')
      await expect(saved(page)).toBeVisible()
      await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeEnabled()
      await page.reload()
      await waitForNativeStartup(page)
      await expect(pending(page)).toContainText('bytes-α.bin')
      await expect(pending(page).getByRole('img', { name: 'draft.png' })).toBeVisible()
      await expect(page.getByLabel('Attached terminal context')).toContainText('DURABLE_TERMINAL_DRAFT')
      await expect(input(page)).toHaveText('Review my recovered draft.')
      await expect(saved(page)).toBeVisible()
      expect(requests).toHaveLength(1)
      await page.getByRole('button', { name: 'New conversation', exact: true }).click()
      await expect.poll(() => page.evaluate(async () => (await window.rove.state()).sessionId)).not.toBe(first)
      const second = await page.evaluate(async () => (await window.rove.state()).sessionId)
      expect(second).not.toBe(first)
      await page.getByLabel('Choose images or files', { exact: true }).setInputFiles({ name: 'second.txt', mimeType: 'text/plain', buffer: Buffer.from('SECOND_DRAFT') })
      await input(page).fill('Separate draft')
      await expect(saved(page)).toBeVisible()
      await f.stop()
      page = await f.launch()
      await expect(input(page)).toHaveText('Separate draft')
      await expect(pending(page)).toContainText('second.txt')
      await expect(pending(page)).not.toContainText('bytes-α.bin')
      await selectConversation(page, first)
      await expect(input(page)).toHaveText('Review my recovered draft.')
      await expect(pending(page)).toContainText('bytes-α.bin')
      await expect(pending(page)).toContainText('empty.txt')
      await expect(page.getByLabel('Attached terminal context')).toContainText('DURABLE_TERMINAL_DRAFT')
      await expect(saved(page)).toBeVisible()
      expect(requests).toHaveLength(1)
      await mkdir('.artifacts/attachment-drafts', { recursive: true })
      await page.screenshot({ path: `.artifacts/attachment-drafts/${executable ? 'packaged' : managed ? 'installed' : 'source'}-restored.png` })
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Recovered draft evidence received (2).')
      expect(requests).toHaveLength(2)
      const serialized = JSON.stringify(requests[1])
      expect(serialized).toContain('data:image/png;base64,')
      expect(serialized).toContain('DURABLE_TERMINAL_DRAFT')
      const users = requests[1]!.messages.filter(message => message.role === 'user').map(message => typeof message.content === 'string' ? message.content : (message.content as Array<{ text?: string }>).map(part => part.text ?? '').join('\n')).join('\n')
      const paths = [...users.matchAll(/saved at ("(?:[^"\\]|\\.)*")/g)].map(match => JSON.parse(match[1]!) as string)
      const contents = await Promise.all(paths.map(path => readFile(path)))
      expect(contents.some(content => content.equals(binary))).toBe(true)
      expect(contents.some(content => content.length === 0)).toBe(true)
      await expect(pending(page)).toHaveCount(0)
      await expect(page.getByLabel('Attached terminal context')).toHaveCount(0)
      await f.stop()
      page = await f.launch()
      await expect(pending(page)).toHaveCount(0)
      await expect(page.getByLabel('Attached terminal context')).toHaveCount(0)
      await selectConversation(page, second)
      await expect(pending(page)).toContainText('second.txt')
      expect(requests).toHaveLength(2)
    } finally { await f.close() }
  })

  test('failed draft storage retries, explicit removal stays removed, and damaged records require a user discard', async () => {
    test.setTimeout(managed ? 240000 : 120000)
    let requests = 0
    const f = await attachmentFixture(managed, (_, response) => {
      ++requests
      respondCompletion(response, { choices: [{ message: { content: 'Stored draft received.' } }] })
    }, executable)
    try {
      let page = await f.launch()
      await page.evaluate(() => {
        const original = IDBObjectStore.prototype.put
        let fail = true
        IDBObjectStore.prototype.put = function (...args: Parameters<IDBObjectStore['put']>) {
          if (this.transaction.db.name === 'rove.conversation.drafts' && fail) {
            fail = false
            throw new DOMException('Injected draft quota failure', 'QuotaExceededError')
          }
          return original.apply(this, args)
        }
      })
      await page.getByLabel('Choose images or files', { exact: true }).setInputFiles({ name: 'retry-save.txt', mimeType: 'text/plain', buffer: Buffer.from('RETRY_DRAFT_SAVE') })
      await input(page).fill('Retain my failed save')
      await expect(page.getByRole('alert').filter({ hasText: 'Injected draft quota failure' })).toBeVisible()
      await mkdir('.artifacts/attachment-drafts', { recursive: true })
      await page.screenshot({ path: `.artifacts/attachment-drafts/${executable ? 'packaged' : managed ? 'installed' : 'source'}-save-failure.png` })
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      await expect(input(page)).toHaveText('Retain my failed save')
      await expect(pending(page)).toContainText('retry-save.txt')
      expect(requests).toBe(0)
      await page.getByRole('button', { name: 'Retry attachment storage', exact: true }).click()
      await expect(saved(page)).toBeVisible()
      await f.stop()
      page = await f.launch()
      await expect(pending(page)).toContainText('retry-save.txt')
      await page.getByRole('button', { name: 'Remove file retry-save.txt', exact: true }).click()
      await f.stop()
      page = await f.launch()
      await expect(pending(page)).toHaveCount(0)
      await page.getByLabel('Choose images or files', { exact: true }).setInputFiles([
        { name: 'damaged.txt', mimeType: 'text/plain', buffer: Buffer.from('DAMAGED_RECORD_BYTES') },
        { name: 'retained.txt', mimeType: 'text/plain', buffer: Buffer.from('HEALTHY_RECORD_BYTES') },
      ])
      await expect(saved(page)).toBeVisible()
      await page.evaluate(async () => {
        const database = await new Promise<IDBDatabase>((resolve, reject) => {
          const request = indexedDB.open('rove.conversation.drafts', 1)
          request.onsuccess = () => resolve(request.result)
          request.onerror = () => reject(request.error)
        })
        await new Promise<void>((resolve, reject) => {
          const transaction = database.transaction('attachments', 'readwrite'), store = transaction.objectStore('attachments')
          const read = store.getAll()
          read.onsuccess = () => {
            const record = read.result.find(record => record.value.file.name === 'damaged.txt')
            store.put({ ...record, version: 99 })
          }
          transaction.oncomplete = () => resolve()
          transaction.onabort = () => reject(transaction.error)
        })
        database.close()
      })
      await page.reload()
      await waitForNativeStartup(page)
      await expect(page.getByRole('alert').filter({ hasText: 'Saved attachment draft is damaged' })).toBeVisible()
      await expect(pending(page)).toHaveCount(0)
      await page.getByRole('button', { name: 'Retry attachment storage', exact: true }).click()
      await expect(page.getByRole('button', { name: 'Discard damaged saved attachments', exact: true })).toBeVisible()
      await page.getByRole('button', { name: 'Discard damaged saved attachments', exact: true }).click()
      await expect(pending(page)).toContainText('retained.txt')
      await expect(pending(page)).not.toContainText('damaged.txt')
      await expect(saved(page)).toBeVisible()
      await page.getByRole('button', { name: 'Attach screen', exact: true }).click()
      await expect(page.getByLabel('Attached terminal context')).toBeVisible()
      await expect(saved(page)).toBeVisible()
      await page.evaluate(async () => {
        const database = await new Promise<IDBDatabase>((resolve, reject) => {
          const request = indexedDB.open('rove.conversation.drafts', 1)
          request.onsuccess = () => resolve(request.result)
          request.onerror = () => reject(request.error)
        })
        await new Promise<void>((resolve, reject) => {
          const transaction = database.transaction('attachments', 'readwrite'), store = transaction.objectStore('attachments')
          const read = store.getAll()
          read.onsuccess = () => {
            const record = read.result.find(record => record.value.kind === 'native')
            record.value.data.cols = 0
            store.put(record)
          }
          transaction.oncomplete = () => resolve()
          transaction.onabort = () => reject(transaction.error)
        })
        database.close()
      })
      await page.reload()
      await waitForNativeStartup(page)
      await expect(page.getByRole('alert').filter({ hasText: 'Saved terminal attachment draft is damaged' })).toBeVisible()
      await page.screenshot({ path: `.artifacts/attachment-drafts/${executable ? 'packaged' : managed ? 'installed' : 'source'}-damaged-native.png` })
      await page.getByRole('button', { name: 'Discard damaged saved attachments', exact: true }).click()
      await expect(pending(page)).toContainText('retained.txt')
      await expect(page.getByLabel('Attached terminal context')).toHaveCount(0)
      await expect(saved(page)).toBeVisible()
      await f.stop()
      page = await f.launch()
      await expect(pending(page)).toContainText('retained.txt')
      await expect(page.getByLabel('Attached terminal context')).toHaveCount(0)
      await expect(saved(page)).toBeVisible()
      expect(requests).toBe(0)
    } finally { await f.close() }
  })

  test('reload recovers unadmitted input and canonical history retires a draft whose final deletion failed', async () => {
    test.setTimeout(managed ? 240000 : 120000)
    let requests = 0
    const f = await attachmentFixture(managed, (_, response) => {
      ++requests
      respondCompletion(response, { choices: [{ message: { content: `Exactly one recovered submission. Response ${requests}.` } }] })
    }, executable)
    try {
      let page = await f.launch()
      await normalTranscript(page)
      await f.app.evaluate(({ app }) => {
        const installed = process.getBuiltinModule('module').createRequire(`${app.getAppPath()}/package.json`)
        const { DesktopHostProcess } = installed('@rove/harness-desktop')
        const original = DesktopHostProcess.prototype.fetch
        const state = { held: false, release: undefined as (() => void) | undefined }
        ;(globalThis as typeof globalThis & { draftAdmission: typeof state }).draftAdmission = state
        DesktopHostProcess.prototype.fetch = async function (request: Request) {
          if (new URL(request.url).pathname === '/invoke') {
            const body = await request.clone().json()
            if (body.channel === 'rove:agent:submit' && !state.held) {
              state.held = true
              return new Promise<Response>(resolve => { state.release = () => resolve(new Response('Injected unadmitted request', { status: 503 })) })
            }
          }
          return original.call(this, request)
        }
      })
      await page.getByLabel('Choose images or files', { exact: true }).setInputFiles({ name: 'unadmitted.txt', mimeType: 'text/plain', buffer: Buffer.from('UNADMITTED_DRAFT') })
      await input(page).fill('Recover this pending message')
      await expect(saved(page)).toBeVisible()
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      await expect.poll(() => f.app.evaluate(() => (globalThis as typeof globalThis & { draftAdmission: { held: boolean } }).draftAdmission.held)).toBe(true)
      await page.reload()
      await waitForNativeStartup(page)
      await expect(input(page)).toHaveText('Recover this pending message')
      await expect(pending(page)).toContainText('unadmitted.txt')
      await expect(saved(page)).toBeVisible()
      expect(requests).toBe(0)
      await f.app.evaluate(() => (globalThis as typeof globalThis & { draftAdmission: { release(): void } }).draftAdmission.release())
      await page.evaluate(() => {
        const original = IDBObjectStore.prototype.delete
        IDBObjectStore.prototype.delete = function (key: IDBValidKey | IDBKeyRange) {
          if (this.transaction.db.name === 'rove.conversation.drafts') throw new Error('Injected post-admission draft deletion failure')
          return original.call(this, key)
        }
      })
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Exactly one recovered submission.')
      await expect(page.getByRole('alert').filter({ hasText: 'Injected post-admission draft deletion failure' })).toBeVisible()
      await expect(pending(page)).toHaveCount(0)
      // Move the admitted request beyond the original 50-message tail page.
      // Recovery must search older canonical pages before offering it again.
      for (let next = 2; next <= 27; next++) {
        await input(page).fill(`Later conversation message ${next}`)
        await page.getByRole('button', { name: 'Run task', exact: true }).click()
        await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText(`Response ${next}.`)
      }
      await f.stop()
      page = await f.launch()
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Response 27.')
      await expect(page.locator('[data-chat-flow-kind="user"]').getByText('Recover this pending message', { exact: true })).toBeAttached()
      await expect(pending(page)).toHaveCount(0)
      await expect(input(page)).toHaveText('')
      expect(requests).toBe(27)
    } finally { await f.close() }
  })

  test('cold child drafts restore under their exact parent without activation or cross-conversation leakage', async () => {
    test.setTimeout(managed ? 240000 : 120000)
    let requests = 0, childReplies = 0, spawned = false
    const f = await attachmentFixture(managed, (body, response) => {
      ++requests
      const users = body.messages.filter(message => message.role === 'user').map(message => JSON.stringify(message.content)).join('\n')
      if (users.includes('DRAFT_CHILD_MARKER')) {
        respondCompletion(response, { choices: [{ message: { content: `Child draft answer ${++childReplies}.` } }] })
      } else if (!spawned) {
        spawned = true
        respondCompletion(response, { choices: [{ message: { tool_calls: [{ id: 'draft-child', type: 'function', function: {
          name: 'subagent', arguments: JSON.stringify({ description: 'Draft child', prompt: 'DRAFT_CHILD_MARKER' }),
        } }] } }] })
      } else respondCompletion(response, { choices: [{ message: { content: users.includes('Background subagent') ? 'Draft child completion received.' : 'Draft child created.' } }] })
    }, executable)
    f.env.ROVE_IMAGE_INPUT = '1'
    const openChild = async (page: Page) => {
      await page.locator('button[aria-haspopup="tree"]').click()
      await page.getByRole('tree', { name: 'Subagent sessions', exact: true }).getByRole('treeitem').filter({ hasText: 'Draft child' }).click()
      await expect(page.getByRole('complementary', { name: 'Subagent conversation', exact: true })).toBeVisible()
    }
    try {
      let page = await f.launch()
      await normalTranscript(page)
      await input(page).fill('Start a child author.')
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Draft child completion received.')
      await expect.poll(() => page.evaluate(async () => (await window.rove.state()).agentBusy)).toBe(false)
      const baseline = requests
      await openChild(page)
      await page.getByRole('button', { name: 'Attach screen', exact: true }).click()
      await page.getByLabel('Choose images or files', { exact: true }).setInputFiles([
        { name: 'child-draft.png', mimeType: 'image/png', buffer: f.image },
        { name: 'child-draft.txt', mimeType: 'text/plain', buffer: Buffer.from('CHILD_DRAFT_BYTES') },
        { name: 'child-empty.txt', mimeType: 'text/plain', buffer: Buffer.alloc(0) },
      ])
      await input(page).fill('Continue with the saved child draft')
      await expect(saved(page)).toBeVisible()
      await page.getByRole('button', { name: 'Back to parent', exact: true }).click()
      await page.getByLabel('Choose images or files', { exact: true }).setInputFiles({ name: 'parent-draft.txt', mimeType: 'text/plain', buffer: Buffer.from('PARENT_DRAFT_BYTES') })
      await input(page).fill('Keep the parent draft separate')
      await expect(saved(page)).toBeVisible()
      await f.stop()
      page = await f.launch()
      await expect(pending(page)).toContainText('parent-draft.txt')
      await openChild(page)
      await expect(input(page)).toHaveText('Continue with the saved child draft')
      await expect(pending(page)).toContainText('child-draft.txt')
      await expect(pending(page)).toContainText('child-empty.txt')
      await expect(pending(page).getByRole('img', { name: 'child-draft.png' })).toBeVisible()
      await expect(page.getByLabel('Attached terminal context')).toBeVisible()
      await expect(saved(page)).toBeVisible()
      await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeEnabled()
      expect(requests).toBe(baseline)
      expect(childReplies).toBe(1)
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Child draft answer 2.')
      await expect(pending(page)).toHaveCount(0)
      await page.getByRole('button', { name: 'Back to parent', exact: true }).click()
      await expect(input(page)).toHaveText('Keep the parent draft separate')
      await expect(pending(page)).toContainText('parent-draft.txt')
      await expect(pending(page)).not.toContainText('child-draft.txt')
    } finally { await f.close() }
  })

  test('removal wins over a pending save and application exit drains an admitted draft write', async () => {
    test.setTimeout(managed ? 240000 : 120000)
    let requests = 0
    const f = await attachmentFixture(managed, (_, response) => {
      ++requests
      respondCompletion(response, { choices: [{ message: { content: 'Unexpected draft submission.' } }] })
    }, executable)
    const holdWrite = (page: Page) => page.evaluate(() => {
      const state = { held: false, released: false }
      ;(window as unknown as { draftWriteGate: typeof state }).draftWriteGate = state
      const original = IDBObjectStore.prototype.put
      IDBObjectStore.prototype.put = function (...args: Parameters<IDBObjectStore['put']>) {
        const result = original.apply(this, args)
        if (this.transaction.db.name === 'rove.conversation.drafts' && !state.held) {
          IDBObjectStore.prototype.put = original
          state.held = true
          const keepOpen = () => {
            const request = this.get('__held_draft_write__')
            request.onsuccess = () => { if (!state.released) keepOpen() }
          }
          keepOpen()
        }
        return result
      }
    })
    const release = (page: Page) => page.evaluate(() => { (window as unknown as { draftWriteGate: { released: boolean } }).draftWriteGate.released = true })
    try {
      let page = await f.launch()
      await holdWrite(page)
      await page.getByLabel('Choose images or files', { exact: true }).setInputFiles({ name: 'removed-late.txt', mimeType: 'text/plain', buffer: Buffer.from('DO_NOT_REVIVE') })
      await expect(page.getByRole('status').filter({ hasText: 'Saving attachments…' })).toBeVisible()
      await page.getByRole('button', { name: 'Remove file removed-late.txt', exact: true }).click()
      await release(page)
      await f.stop()
      page = await f.launch()
      await expect(pending(page)).toHaveCount(0)
      await holdWrite(page)
      await page.getByLabel('Choose images or files', { exact: true }).setInputFiles({ name: 'saved-on-exit.txt', mimeType: 'text/plain', buffer: Buffer.from('DRAINED_DRAFT_BYTES') })
      await input(page).fill('Finish saving before exit')
      await expect(page.getByRole('status').filter({ hasText: 'Saving attachments…' })).toBeVisible()
      await f.app.evaluate(({ BrowserWindow }) => {
        const contents = BrowserWindow.getAllWindows()[0]!.webContents, send = contents.send.bind(contents)
        contents.send = (channel: string, ...args: unknown[]) => {
          if (channel === 'rove:client:stop') (globalThis as unknown as { draftClientStopping: boolean }).draftClientStopping = true
          send(channel, ...args)
        }
      })
      const process = f.app.process()
      const quit = new Promise<number | null>(resolve => process.once('exit', code => resolve(code)))
      await f.app.evaluate(({ app }) => { app.quit() })
      await expect.poll(() => f.app.evaluate(() => (globalThis as unknown as { draftClientStopping?: boolean }).draftClientStopping)).toBe(true)
      expect(process.exitCode).toBeNull()
      await release(page)
      expect(await quit).toBe(0)
      page = await f.launch()
      await expect(input(page)).toHaveText('Finish saving before exit')
      await expect(pending(page)).toContainText('saved-on-exit.txt')
      await expect(pending(page)).not.toContainText('removed-late.txt')
      await expect(saved(page)).toBeVisible()
      expect(requests).toBe(0)
    } finally { await f.close() }
  })
}
