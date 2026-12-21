import { paneAction } from './workbench-actions.js'
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { waitForNativeStartup } from './native-startup.js'

const require = createRequire(resolve('apps/desktop/package.json'))
type Capture = { output: Record<string, string>; exits: string[] }
async function capture(page: Page) {
  await page.evaluate(() => {
    const capture: Capture = { output: {}, exits: [] }
    Object.assign(window, { terminalProof: capture })
    window.rove.terminal.onData(({ id, data }) => { capture.output[id] = (capture.output[id] ?? '') + data })
    window.rove.terminal.onExit(({ id }) => capture.exits.push(id))
  })
}
async function output(page: Page, id: string) {
  return page.evaluate(id => (window as unknown as { terminalProof: Capture }).terminalProof.output[id] ?? '', id)
}
async function send(page: Page, id: string, command: string, marker: string) {
  await page.evaluate(({ id, command }) => window.rove.terminal.write(id, `${command}\n`), { id, command })
  await expect.poll(() => output(page, id)).toContain(marker)
  return output(page, id)
}
async function alive(pid: number) {
  try {
    process.kill(pid, 0)
    if (process.platform === 'linux') return !/\) Z /.test(await readFile(`/proc/${pid}/stat`, 'utf8'))
    return true
  } catch (error) {
    if (['ESRCH', 'ENOENT'].includes((error as NodeJS.ErrnoException).code ?? '')) return false
    throw error
  }
}

test('terminal tabs, docking, resize and restart preserve the right real PTYs', async () => {
  test.skip(process.platform === 'win32', 'This shell/resize scenario uses POSIX bash and stty')
  const root = await mkdtemp(join(tmpdir(), 'rove-terminals-'))
  const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)), SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_MODEL: '' }
  delete env.ELECTRON_RUN_AS_NODE
  let app: ElectronApplication | undefined
  const pids: number[] = []
  try {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
    const page = await app.firstWindow()
    await waitForNativeStartup(page)
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await capture(page)
    const first = (await page.locator('.terminal-session').getAttribute('data-terminal-id'))!
    const firstProof = await send(page, first, 'export ROVE_TAB_PROOF=first; printf "\\164\\141\\142-one-%s\\n" "$$"', 'tab-one-')
    pids.push(Number(/tab-one-(\d+)/.exec(firstProof)![1]))
    await page.locator('.xterm-helper-textarea').focus()
    await page.keyboard.press('Control+Shift+T')
    await expect(page.getByRole('tab', { name: 'Terminal 2', exact: true })).toHaveAttribute('aria-selected', 'true')
    await expect(page.locator('.terminal-session')).toHaveCount(2)
    const secondPane = page.getByRole('region', { name: 'Terminal 2 terminal', exact: true })
    await expect(secondPane).toHaveAttribute('data-phase', 'ready')
    const second = (await secondPane.getAttribute('data-terminal-id'))!
    await secondPane.locator('.xterm-helper-textarea').pressSequentially('export ROVE_TAB_PROOF=second; printf "\\164\\141\\142-two-%s\\n" "$$"')
    await page.keyboard.press('Enter')
    await expect.poll(() => output(page, second)).toContain('tab-two-')
    pids.push(Number(/tab-two-(\d+)/.exec(await output(page, second))![1]))
    await send(page, first, 'printf "\\150\\151\\144\\144en-%s\\n" "$ROVE_TAB_PROOF"', 'hidden-first')

    // Hidden terminals retain their shell state and rendered scrollback.
    await page.getByRole('tab', { name: 'Terminal 1', exact: true }).click()
    const firstPane = page.getByRole('region', { name: 'Terminal 1 terminal', exact: true })
    await expect(firstPane).toHaveAttribute('data-terminal-id', first)
    await expect(firstPane.locator('.xterm-rows')).toContainText('hidden-first')
    await paneAction(page, 'Terminal 1', 'Rename')
    const rename = page.getByRole('dialog', { name: 'Rename terminal', exact: true })
    await rename.getByLabel('Terminal name').fill('Build server')
    await rename.getByRole('button', { name: 'Save name' }).click()
    await expect(page.getByRole('tab', { name: 'Build server', exact: true })).toBeVisible()
    await expect(page.locator(`[data-terminal-id="${first}"]`)).toHaveCount(1)

    await paneAction(page, 'Build server', 'Split right')
    const thirdPane = page.getByRole('region', { name: 'Terminal 3 terminal', exact: true })
    await expect(thirdPane).toHaveAttribute('data-phase', 'ready')
    const third = (await thirdPane.getAttribute('data-terminal-id'))!
    const thirdProof = await send(page, third, 'printf "\\164\\141\\142-three-%s\\n" "$$"', 'tab-three-')
    pids.push(Number(/tab-three-(\d+)/.exec(thirdProof)![1]))
    await expect(page.locator('.terminal-session:visible')).toHaveCount(2)
    const before = (await send(page, first, 'printf "\\144\\151\\155-before-"; stty size', 'dim-before-')).match(/dim-before-(\d+) (\d+)/)
    expect(before).not.toBeNull()
    const paneHeight = (await page.locator(`[data-terminal-id="${first}"] .terminal-pane`).boundingBox())!.height
    expect(Number(before![1])).toBeLessThan(paneHeight / 12)
    expect(Number(before![1])).toBeGreaterThan(3)
    const separator = page.getByRole('separator', { name: 'Resize terminal split' })
    await separator.focus()
    await separator.press('ArrowRight')
    await separator.press('ArrowRight')
    await expect.poll(async () => {
      const marker = `dim-${crypto.randomUUID()}`
      const result = await send(page, first, `printf '\\144${marker.slice(1)}-'; stty size`, marker)
      const columns = result.match(new RegExp(`${marker}-(\\d+) (\\d+)`))?.[2]
      return columns !== undefined && Number(columns) > 0 && columns !== before![2]
    }).toBe(true)

    // Move an existing session by dragging its tab into the other tab list.
    const sourceTab = page.getByRole('tab', { name: 'Terminal 2', exact: true })
    const targetTab = page.getByRole('tab', { name: 'Terminal 3', exact: true })
    const from = (await sourceTab.boundingBox())!, to = (await targetTab.boundingBox())!
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
    await page.mouse.down()
    await page.mouse.move(to.x + to.width - 8, to.y + to.height / 2, { steps: 15 })
    await page.mouse.up()
    await expect.poll(() => sourceTab.evaluate(tab => tab.closest('[data-tab-list]')?.contains(document.querySelector('[role="tab"][aria-label="Terminal 3"]')))).toBe(true)
    await expect(secondPane).toHaveAttribute('data-terminal-id', second)
    await send(page, second, 'printf "\\155\\157\\166ed-%s-%s\\n" "$ROVE_TAB_PROOF" "$$"', `moved-second-${pids[1]}`)

    await paneAction(page, 'Terminal 2', 'Split down')
    await expect(page.getByRole('region', { name: 'Terminal 4 terminal', exact: true })).toHaveAttribute('data-phase', 'ready')
    const secondBox = (await secondPane.boundingBox())!
    const fourthBox = (await page.getByRole('region', { name: 'Terminal 4 terminal', exact: true }).boundingBox())!
    expect(Math.abs(fourthBox.x - secondBox.x)).toBeLessThan(3)
    expect(fourthBox.y).toBeGreaterThan(secondBox.y)
    await mkdir('.artifacts/ui-redesign', { recursive: true })
    await page.screenshot({ path: '.artifacts/ui-redesign/rove-terminal-workspace.png' })

    // Closing another tab does not kill this shell; an exited shell stays readable until restart.
    await page.getByRole('button', { name: 'Close Build server', exact: true }).click()
    await expect.poll(() => alive(pids[0]!)).toBe(false)
    await send(page, second, 'printf "\\163\\164\\151ll-%s\\n" "$ROVE_TAB_PROOF"', 'still-second')
    await page.getByRole('tab', { name: 'Terminal 2', exact: true }).click()
    await page.evaluate(id => window.rove.terminal.write(id, 'exit 7\n'), second)
    await expect(secondPane).toHaveAttribute('data-phase', 'exited')
    await expect(secondPane.getByRole('status')).toContainText('code 7')
    await secondPane.getByRole('button', { name: 'Restart shell' }).click()
    await expect(secondPane).toHaveAttribute('data-phase', 'ready')
    await expect(secondPane).not.toHaveAttribute('data-terminal-id', second)
    const replacement = (await secondPane.getAttribute('data-terminal-id'))!
    await send(page, replacement, 'printf "\\146\\162\\145sh-%s\\n" "${ROVE_TAB_PROOF:-empty}"', 'fresh-empty')
    expect(errors).toEqual([])
  } finally {
    try { await app?.close(); for (const pid of pids) await expect.poll(() => alive(pid)).toBe(false) }
    finally { await rm(root, { recursive: true, force: true }) }
  }
})

test('terminal keyboard controls and empty state retain the shell across reload', async () => {
  test.skip(process.platform === 'win32', 'This process-lifetime scenario uses POSIX bash')
  const root = await mkdtemp(join(tmpdir(), 'rove-terminal-cleanup-'))
  const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)), SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_MODEL: '' }
  delete env.ELECTRON_RUN_AS_NODE
  let app: ElectronApplication | undefined
  try {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
    const page = await app.firstWindow()
    await waitForNativeStartup(page)
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await page.getByRole('tab', { name: 'Terminal 1', exact: true }).focus()
    await page.keyboard.press('F2')
    await expect(page.getByRole('dialog', { name: 'Rename terminal', exact: true })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('.xterm-helper-textarea')).toBeFocused()
    await page.keyboard.press('Control+Shift+N')
    await expect(page.getByRole('dialog', { name: 'Rename terminal', exact: true })).toBeVisible()
    await page.keyboard.press('Escape')
    await page.keyboard.press('Control+Shift+D')
    await expect(page.locator('.terminal-session:visible')).toHaveCount(2)
    const second = page.getByRole('region', { name: 'Terminal 2 terminal', exact: true })
    await expect(second).toHaveAttribute('data-phase', 'ready')
    await second.locator('.xterm-helper-textarea').focus()
    await page.keyboard.press('Control+Shift+ArrowLeft')
    await expect(page.getByRole('region', { name: 'Terminal 1 terminal', exact: true }).locator('.xterm-helper-textarea')).toBeFocused()
    await page.keyboard.press('Control+Shift+ArrowRight')
    await expect(second.locator('.xterm-helper-textarea')).toBeFocused()
    await page.getByRole('tab', { name: 'Terminal 2', exact: true }).focus()
    // The library's keyboard docking mode retains its Enter handler.
    await page.keyboard.press('Control+m')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Enter')
    await expect(page.locator('[data-tab-dragging]')).toHaveCount(0)
    await page.getByRole('tab', { name: 'Terminal 2', exact: true }).focus()
    await page.keyboard.press('Delete')
    await page.getByRole('tab', { name: 'Terminal 1', exact: true }).focus()
    await page.keyboard.press('Delete')
    await expect(page.getByText('Your workspace is ready', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Open terminal', exact: true }).click()
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await capture(page)
    const id = (await page.locator('.terminal-session').getAttribute('data-terminal-id'))!
    const proof = await send(page, id, 'printf "\\160\\151\\144-%s\\n" "$$"', 'pid-')
    const pid = Number(/pid-(\d+)/.exec(proof)![1])
    await page.reload()
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    expect(await alive(pid)).toBe(true)
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-terminal-id', id)
    await page.getByRole('button', { name: 'Workspace menu', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Terminal shortcuts', exact: true }).click()
    await expect(page.getByRole('dialog', { name: 'Terminal shortcuts', exact: true })).toContainText('Hidden tabs retain their content')
    await page.keyboard.press('Escape')
    await expect(page.locator('.xterm-helper-textarea')).toBeFocused()
  } finally { try { await app?.close() } finally { await rm(root, { recursive: true, force: true }) } }
})

test('page replacement retains resistant shells while tab close and quit join their children', async () => {
  test.skip(process.platform === 'win32', 'This process-lifetime scenario uses POSIX shell traps')
  const root = await mkdtemp(join(tmpdir(), 'rove-terminal-ranges-'))
  const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)), SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_MODEL: '' }
  delete env.ELECTRON_RUN_AS_NODE
  let app: ElectronApplication | undefined
  try {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
    const page = await app.firstWindow()
    await waitForNativeStartup(page)
    const quote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`
    async function arm(label: string) {
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      const id = (await page.locator('.terminal-session').getAttribute('data-terminal-id'))!
      const shellFile = join(root, `${label}-shell.pid`), childFile = join(root, `${label}-child.pid`)
      const child = `process.on('SIGTERM', () => {}); require('fs').writeFileSync(${JSON.stringify(childFile)}, String(process.pid)); setInterval(() => {}, 1000)`
      await page.evaluate(({ id, command }) => window.rove.terminal.write(id, command), {
        id, command: `trap '' HUP TERM; printf '%s' "$$" > ${quote(shellFile)}; ${quote(process.execPath)} -e ${quote(child)} &\n`,
      })
      await expect.poll(async () => { try { return await readFile(childFile, 'utf8') } catch { return '' } }).not.toBe('')
      return [Number(await readFile(shellFile, 'utf8')), Number(await readFile(childFile, 'utf8'))]
    }
    const closed = await arm('closed')
    await page.getByRole('button', { name: 'Close Terminal 1', exact: true }).click()
    for (const pid of closed) await expect.poll(() => alive(pid)).toBe(false)
    await page.getByRole('button', { name: 'Open terminal', exact: true }).click()
    const replaced = await arm('replaced')
    await page.reload()
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    for (const pid of replaced) expect(await alive(pid)).toBe(true)
    const quit = await arm('quit')
    await app.close()
    app = undefined
    for (const pid of quit) expect(await alive(pid)).toBe(false)
    for (const pid of replaced) expect(await alive(pid)).toBe(false)
  } finally { try { await app?.close() } finally { await rm(root, { recursive: true, force: true }) } }
})

test('a failed terminal startup can be retried without restarting the application', async () => {
  test.skip(process.platform === 'win32', 'This startup recovery scenario uses an executable POSIX shell wrapper')
  const root = await mkdtemp(join(tmpdir(), 'rove-terminal-retry-'))
  const shell = join(root, 'workspace-shell')
  const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)), SHELL: shell, ROVE_WORKSPACE: root, ROVE_MODEL: '' }
  delete env.ELECTRON_RUN_AS_NODE
  let app: ElectronApplication | undefined
  try {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
    const page = await app.firstWindow()
    await waitForNativeStartup(page)
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'failed')
    await expect(page.getByText('Add a provider in Settings → Models to use the Agent. Your terminals and modules are ready.', { exact: true })).toBeVisible()
    await writeFile(shell, '#!/bin/sh\nexec /bin/bash\n', { mode: 0o755 })
    await page.getByRole('button', { name: 'Retry shell', exact: true }).click()
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await capture(page)
    const id = (await page.locator('.terminal-session').getAttribute('data-terminal-id'))!
    await send(page, id, 'printf "\\162\\145\\164\\162y-worked\\n"', 'retry-worked')
  } finally { try { await app?.close() } finally { await rm(root, { recursive: true, force: true }) } }
})
