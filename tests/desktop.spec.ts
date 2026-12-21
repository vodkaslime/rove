import { revealProfileSection } from './workbench-actions.js'
import { openModules } from './module-manager.js'
import { respondCompletion } from './model-fixture.js'
import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, rm, mkdir, cp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createServer } from 'node:http'

const require = createRequire(resolve('apps/desktop/package.json'))
test('desktop terminal and manual modules work without a model, survive restart and retain source review', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-desktop-'))
  const env = { ...process.env, ROVE_WORKSPACE: root, ROVE_MODEL: '' }
  delete env.ELECTRON_RUN_AS_NODE
  const launch = () => electron.launch({
    executablePath: require('electron'),
    args: ['--disable-gpu', `--user-data-dir=${join(root, 'electron-profile')}`, resolve('apps/desktop')], env,
    timeout: 15000,
  })
  let app: ElectronApplication | undefined
  try {
    app = await launch()
    let page = await app.firstWindow({ timeout: 15000 })
    await openModules(page)
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await expect(page.getByRole('heading', { name: 'Workspace control' })).toBeVisible()
    await expect(page.locator('.workspace-chip')).toHaveText(root)
    await expect(page.locator('.xterm')).toBeVisible()

    // Real PTY echo, through preload and validated IPC, with listeners installed first.
    const output = await page.evaluate(async () => {
      const id = 'desktop-pty-test'
      let received = ''
      let done!: () => void
      const completed = new Promise<void>(resolve => { done = resolve })
      const off = window.rove.terminal.onData(payload => {
        if (payload.id === id) { received += payload.data; if (received.includes('rove-test-ok')) done() }
      })
      const session = await window.rove.terminal.create(id)
      try {
        window.rove.terminal.write(id, "printf '\\162\\157\\166\\145-test-ok\\n'\n")
        let timer: ReturnType<typeof setTimeout> | undefined
        try { await Promise.race([completed, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('PTY output missing')), 5000) })]) }
        finally { clearTimeout(timer) }
        return { pty: session.pty, received }
      } finally { off(); window.rove.terminal.close(id) }
    })
    expect(output.pty).toBe(true)
    expect(output.received).toContain('rove-test-ok')

    await page.getByLabel('Module name', { exact: true }).fill('laptop-stats')
    await page.getByLabel('Module description').fill('Local machine overview')
    await page.getByRole('button', { name: 'Create module' }).click()
    let card = page.locator('.module-card').filter({ hasText: 'laptop-stats' })
    await expect(card).toContainText('Memory total (GiB)')
    await expect(card.locator('.module-status')).toHaveText('active')
    // Reading state after mounting must remain structured-clone compatible.
    const state = await page.evaluate(() => window.rove.state())
    expect(state.modules.some(module => module.name === 'laptop-stats')).toBe(true)
    await expect(page.getByRole('textbox', { name: 'Message to agent' })).toHaveAttribute('contenteditable', 'false')
    await expect(page.getByRole('button', { name: 'Run task' })).toBeDisabled()
    await page.getByLabel('Module name', { exact: true }).fill('scratch-note')
    await page.getByLabel('Module template', { exact: true }).selectOption('note')
    await page.getByLabel('Module description').fill('saved note')
    await page.getByRole('button', { name: 'Create module' }).click()
    await expect(page.locator('.module-card').filter({ hasText: 'scratch-note' })).toContainText('saved note')
    await expect(page.locator('.preview-history')).toHaveCount(0)
    await mkdir('.artifacts', { recursive: true })
    await page.screenshot({ path: '.artifacts/rove-modules.png' })

    await card.getByRole('button', { name: 'Disable', exact: true }).click()
    await expect(card.locator('.module-status')).toHaveText('disabled')
    await expect(card).not.toContainText('Memory total (GiB)')
    await app.close()
    app = undefined
    app = await launch()
    page = await app.firstWindow()
    await openModules(page)
    page.on('pageerror', error => errors.push(error.message))
    card = page.locator('.module-card').filter({ hasText: 'laptop-stats' })
    await expect(card.locator('.module-status')).toHaveText('disabled')
    await expect(page.locator('.module-card').filter({ hasText: 'scratch-note' })).toContainText('saved note')
    await card.getByRole('button', { name: 'Enable', exact: true }).click()
    await expect(card).toContainText('Memory total (GiB)')

    // Project files are discovered without execution; the user can inspect and run them.
    await cp('examples/modules/workspace-clock', join(root, '.rove/modules/workspace-clock'), { recursive: true })
    await page.getByRole('button', { name: 'Discover', exact: true }).click()
    const clock = page.locator('.module-card').filter({ hasText: 'workspace-clock' })
    await expect(clock.locator('.module-status')).toHaveText('available')
    await expect(clock.locator('dl')).toHaveCount(0)
    await clock.getByRole('button', { name: 'Review source' }).click()
    const review = page.getByRole('dialog', { name: 'Review module' })
    await expect(review).toContainText('ctx.interval')
    await review.getByRole('button', { name: 'Run module' }).click()
    await expect(review).toHaveCount(0)
    await expect(clock.locator('.module-status')).toHaveText('active')
    await expect(clock.locator('dl')).toContainText('Local time')
    expect(errors).toEqual([])
  } finally {
    try { await app?.close() }
    finally { await rm(root, { recursive: true, force: true }) }
  }
})

test('cancel an agent request, report a Host evaluation timeout, and dispose module effects', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-desktop-controls-'))
  let requests = 0
  const server = createServer((_request, response) => {
    requests++
    if (requests === 1) return
    response.setHeader('content-type', 'application/json')
    respondCompletion(response, { choices: [{ message: { content: 'Next task completed.' } }] })
  })
  let app: ElectronApplication | undefined
  try {
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Test server did not start')
    await mkdir(join(root, '.rove/modules/loop-module'), { recursive: true })
    await writeFile(join(root, '.rove/modules/loop-module/module.json'), JSON.stringify({ schemaVersion: 1, name: 'loop-module', version: '0.1.0', description: 'Intentional startup loop', entry: 'index.js', scope: 'workspace', source: 'local', capabilities: [] }))
    await writeFile(join(root, '.rove/modules/loop-module/index.js'), 'while (true) {}\nreturn () => {}')
    const env = { ...process.env, ROVE_WORKSPACE: root, ROVE_MODEL: 'test-controls', ROVE_BASE_URL: `http://127.0.0.1:${address.port}` }
    delete env.ELECTRON_RUN_AS_NODE
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'electron-profile')}`, resolve('apps/desktop')], env, timeout: 15000 })
    const page = await app.firstWindow()
    await openModules(page)
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    const input = page.getByRole('textbox', { name: 'Message to agent' })
    await input.fill('Wait for a slow model')
    await page.getByRole('button', { name: 'Run task' }).click()
    await expect.poll(() => requests).toBe(1)
    await page.getByRole('button', { name: 'Stop generating' }).click()
    await expect(page.locator('.agent-status')).toContainText('Cancelled')
    await expect(page.getByRole('button', { name: 'Stop generating' })).toHaveCount(0)
    await input.fill('Try another task')
    await page.getByRole('button', { name: 'Run task' }).click()
    await expect(page.locator(':is([data-chat-flow-kind="assistant-step"], .preview-history .message.assistant)')).toContainText('Next task completed.')

    const loop = page.locator('.module-card').filter({ hasText: 'loop-module' })
    await loop.getByRole('button', { name: 'Review source' }).click()
    const review = page.getByRole('dialog', { name: 'Review module' })
    await review.getByRole('button', { name: 'Run module' }).click()
    await expect(review.getByRole('alert')).toContainText('timed out', { timeout: 10000 })
    const received = await page.evaluate(async () => {
      const id = 'responsive-pty'
      let output = ''
      let complete!: () => void
      const done = new Promise<void>(resolve => { complete = resolve })
      const off = window.rove.terminal.onData(data => {
        if (data.id !== id) return
        output += data.data
        if (output.includes('rove-is-alive')) complete()
      })
      let timer: ReturnType<typeof setTimeout> | undefined
      try {
        await window.rove.terminal.create(id)
        window.rove.terminal.write(id, "printf '\\162\\157\\166\\145-is-alive\\n'\n")
        await Promise.race([done, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Terminal became unresponsive')), 2000) })])
        return output
      } finally { clearTimeout(timer); off(); window.rove.terminal.close(id) }
    })
    expect(received).toContain('rove-is-alive')
    await expect(loop.locator('.module-status')).toHaveText('error')
    await review.getByRole('button', { name: 'Close', exact: true }).click()
    await page.getByLabel('Module name', { exact: true }).fill('stop-metrics')
    await page.getByRole('button', { name: 'Create module' }).click()
    const metrics = page.locator('.module-card').filter({ hasText: 'stop-metrics' })
    await expect(metrics).toContainText('Memory total (GiB)')
    await metrics.getByRole('button', { name: 'Disable', exact: true }).click()
    await expect(metrics.locator('.module-status')).toHaveText('disabled')
    await metrics.getByRole('button', { name: 'Enable', exact: true }).click()
    await expect(metrics.locator('.module-status')).toHaveText('active')
    await page.getByRole('button', { name: 'Stop all modules', exact: true }).click()
    await expect(metrics.locator('.module-status')).toHaveText('disabled')
    expect(errors).toEqual([])
  } finally {
    try { await app?.close() }
    finally {
      server.closeAllConnections()
      await new Promise<void>(resolve => server.close(() => resolve()))
      await rm(root, { recursive: true, force: true })
    }
  }
})

test('model-authored source stays pending, survives restart, and installs and updates through review', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-desktop-drafts-'))
  const env = { ...process.env, ROVE_WORKSPACE: root, ROVE_MODEL: '' }
  delete env.ELECTRON_RUN_AS_NODE
  const launch = () => electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'electron-profile')}`, resolve('apps/desktop')], env, timeout: 15000 })
  let requests = 0
  const source = (label: string) => `return { inject: ['moduleViews', 'system'], async apply(ctx) {
  const metrics = await ctx.system.metrics();
  ctx.effect(() => {
    ctx.moduleViews.publish({ module: 'host-name', title: 'Host name', text: ${JSON.stringify(label)}, values: { Host: metrics.hostname } });
    return () => ctx.moduleViews.remove('host-name');
  });
} };`
  const server = createServer(async (request, response) => {
    let body = ''
    for await (const chunk of request) body += chunk
    const payload = JSON.parse(body)
    requests++
    let call: { name: string; arguments: string } | undefined
    if (requests === 1) call = { name: 'module_api', arguments: '{}' }
    if (requests === 4) call = { name: 'module_inspect', arguments: JSON.stringify({ name: 'host-name' }) }
    if (requests === 2 || requests === 5 || requests === 7) {
      const update = requests === 5
      call = { name: 'module_propose', arguments: JSON.stringify({
        name: requests === 7 ? 'discard-me' : 'host-name', description: 'Host name from custom source', summary: update ? 'Change the label while keeping the host name.' : 'Read the host name and publish a card.',
        source: source(update ? 'Updated agent source' : 'Agent source is running').replaceAll('host-name', requests === 7 ? 'discard-me' : 'host-name'), capabilities: ['view.publish', 'system.metrics'],
        baseDigest: update ? JSON.parse(payload.messages.findLast((message: { role: string }) => message.role === 'tool').content).digest : null,
      }) }
    }
    response.setHeader('content-type', 'application/json')
    respondCompletion(response, { choices: [{ message: call ? { content: null, tool_calls: [{ id: `call-${requests}`, type: 'function', function: call }] } : { content: 'The source draft is ready for review.' } }] })
  })
  let app: ElectronApplication | undefined
  const errors: string[] = []
  try {
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Test server did not start')
    app = await launch()
    let page = await app.firstWindow()
    await openModules(page)
    page.on('pageerror', error => errors.push(error.message))
    const configure = async () => {
      await page.getByRole('button', { name: 'Saved profiles', exact: true }).click()
      await page.getByPlaceholder('Model', { exact: true }).fill('test-author')
      await page.getByPlaceholder('Endpoint', { exact: true }).fill(`http://127.0.0.1:${address.port}`)
      await revealProfileSection(page.locator('.model-dialog'), 'actions')
      await page.getByRole('button', { name: 'Use for this session' }).click()
      await expect(page.locator('.model-status')).toHaveText('Models connected')
    }
    const ask = async (message: string) => {
      await page.getByRole('textbox', { name: 'Message to agent' }).fill(message)
      await page.getByRole('button', { name: 'Run task' }).click()
      await expect(page.getByRole('button', { name: 'Run task' })).toBeVisible()
    }
    await configure()
    await ask('Write a module that shows the host name')
    await expect(page.locator('.draft-card')).toContainText('awaiting review')
    await expect(page.locator('.module-card')).toHaveCount(0)
    expect(requests).toBe(3)
    await app.close()
    app = undefined
    app = await launch()
    page = await app.firstWindow()
    await openModules(page)
    page.on('pageerror', error => errors.push(error.message))
    await expect(page.locator('.draft-card')).toContainText('host-name')
    await expect(page.locator('.module-card')).toHaveCount(0)
    await page.getByRole('button', { name: 'Review draft' }).click()
    let dialog = page.getByRole('dialog', { name: 'Review draft' })
    await expect(dialog.getByLabel('Proposed source')).toContainText('ctx.system.metrics()')
    await dialog.getByRole('button', { name: 'Install and run' }).click()
    await expect(dialog).toHaveCount(0)
    const card = page.locator('.module-card').filter({ hasText: 'host-name' })
    await expect(card).toContainText('Agent source is running')
    await expect(card.locator('dd')).not.toBeEmpty()
    await configure()
    await ask('Change the host-name module label')
    await expect(page.locator('.draft-card')).toContainText('Change the label')
    await expect(card).toContainText('Agent source is running')
    await page.getByRole('button', { name: 'Review draft' }).click()
    dialog = page.getByRole('dialog', { name: 'Review draft' })
    await expect(dialog.getByLabel('Current source')).toContainText('Agent source is running')
    await expect(dialog.getByLabel('Proposed source')).toContainText('Updated agent source')
    await mkdir('.artifacts', { recursive: true })
    await page.screenshot({ path: '.artifacts/rove-draft-review.png' })
    await dialog.getByRole('button', { name: 'Install and run' }).click()
    await expect(card).toContainText('Updated agent source')
    expect(requests).toBe(6)
    await ask('Create another module to discard')
    await expect(page.locator('.draft-card')).toContainText('discard-me')
    await page.getByRole('button', { name: 'Dismiss', exact: true }).click()
    await expect(page.locator('.draft-card')).toHaveCount(0)
    expect((await page.evaluate(() => window.rove.state())).drafts.some(draft => draft.name === 'discard-me' && draft.status === 'dismissed')).toBe(true)
    expect(errors).toEqual([])
  } finally {
    try { await app?.close() }
    finally {
      await new Promise<void>(resolve => server.close(() => resolve()))
      await rm(root, { recursive: true, force: true })
    }
  }
})
