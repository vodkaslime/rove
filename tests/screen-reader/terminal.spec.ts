import { test, expect } from '@playwright/test'
import { execFile } from 'node:child_process'
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { attachmentFixture } from '../attachment-scenarios.js'

const exec = promisify(execFile)
const tools = resolve('tests/screen-reader')
type Accessible = { name: string; role: string; description: string; states: string[]; text?: string; depth: number }
type Snapshot = { applications: Array<{ name: string; pid: number }>; requestedPids: number[]; rows: Accessible[] }

test('Orca announces terminal output and module navigation across page recovery', async () => {
  const log = process.env.ROVE_TEST_SCREEN_READER_LOG
  const artifacts = process.env.ROVE_TEST_SCREEN_READER_ARTIFACTS
  if (!log || !artifacts) throw new Error('Run through the private Orca session driver')
  let modelRequests = 0
  const executable = process.env.ROVE_TEST_EXECUTABLE
  const managed = process.env.ROVE_TEST_SCREEN_READER_MANAGED === '1' || Boolean(executable)
  const { version: expectedVersion } = JSON.parse(await readFile(resolve('apps/desktop/package.json'), 'utf8')) as { version: string }
  const f = await attachmentFixture(managed, (_, response) => { modelRequests++; response.writeHead(500).end() }, executable)
  const moduleDirectory = join(f.root, '.rove/modules/reader-note')
  await mkdir(moduleDirectory, { recursive: true })
  await writeFile(join(moduleDirectory, 'module.json'), JSON.stringify({ schemaVersion: 1,
    name: 'reader-note', version: '1.0.0', description: 'A saved reader note', entry: 'index.js',
    source: 'local', scope: 'workspace', capabilities: [] }))
  await writeFile(join(moduleDirectory, 'index.js'), 'return { apply() {} }')
  f.env.SHELL = '/bin/bash'
  // Native key injection targets the private Xwayland display.
  delete f.env.WAYLAND_DISPLAY
  f.env.XDG_SESSION_TYPE = 'x11'
  const spoken = async () => (await readFile(log, 'utf8')).split('\n').filter(line => /SPEECH DISPATCHER: Speaking '.*' as string/.test(line))
  const saySince = async (offset: number) => (await spoken()).slice(offset).join('\n')
  const key = (...names: string[]) => exec('python3', [join(tools, 'native-key.py'), ...names])
  const snapshots: Array<{ name: string; data: Snapshot }> = []
  const launches: Array<{ application: string; version: string; packaged: boolean; executable: string }> = []
  const launch = async () => {
    const page = await f.launch()
    const receipt = await f.app.evaluate(({ app }) => ({ application: app.getAppPath(), version: app.getVersion(), packaged: app.isPackaged, executable: process.execPath }))
    launches.push(receipt)
    await writeFile(join(artifacts, 'launches.json'), JSON.stringify(launches, null, 2) + '\n')
    expect(receipt.version).toBe(expectedVersion)
    expect(receipt.packaged).toBe(Boolean(executable))
    return page
  }
  try {
    if (managed && !executable) {
      // Install through the source launcher, then test the independently installed desktop entry.
      await launch()
      await f.stop()
    }
    const page = await launch()
    if (managed && !executable) {
      expect(await realpath(launches.at(-1)!.application)).toBe(await realpath(join(f.root, 'profile/profiles/desktop/node_modules/@rove/desktop')))
    }
    await f.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.focus())
    await expect.poll(() => f.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.isFocused())).toBe(true)
    await expect.poll(() => f.app.evaluate(({ app }) => app.isAccessibilitySupportEnabled())).toBe(true)
    const snapshot = async (name: string) => {
      const pids = await f.app.evaluate(({ BrowserWindow }) => [process.pid, ...BrowserWindow.getAllWindows().map(window => window.webContents.getOSProcessId())])
      const { stdout } = await exec('python3', [join(tools, 'atspi-snapshot.py'), ...pids.map(String)], { maxBuffer: 2 * 1024 * 1024 })
      const data = JSON.parse(stdout) as Snapshot
      expect(data.rows.length).toBeGreaterThan(0)
      snapshots.push({ name, data })
      await writeFile(join(artifacts, `${name}-atspi.json`), JSON.stringify(data, null, 2) + '\n')
      return data
    }
    let terminal = page.getByRole('region', { name: 'Terminal 1 terminal', exact: true })
    await expect(terminal).toHaveAttribute('data-phase', 'ready')
    const id = (await terminal.getAttribute('data-terminal-id'))!
    await page.evaluate(id => window.rove.terminal.write(id, 'stty -echo; export ROVE_READER=retained; printf "\\033[2J\\033[Hreader-shell-%s\\n" "$$"\n'), id)
    await expect(terminal.locator('.xterm-rows')).toContainText(/reader-shell-\d+/)
    const pid = /reader-shell-(\d+)/.exec(await terminal.locator('.xterm-rows').innerText())![1]!

    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    const settings = page.getByRole('dialog', { name: 'Settings', exact: true })
    await settings.getByRole('button', { name: 'Terminal', exact: true }).click()
    await settings.getByRole('checkbox', { name: 'Screen reader support', exact: true }).check()
    await settings.getByRole('button', { name: 'Save terminal settings', exact: true }).click()
    await expect(settings.getByRole('status')).toContainText('Terminal settings saved.')
    await settings.getByRole('button', { name: 'Close', exact: true }).click()
    let offset = (await spoken()).length
    const legacyShortcuts = page.getByRole('button', { name: 'Terminal shortcuts', exact: true })
    if (await legacyShortcuts.count()) await legacyShortcuts.focus()
    else {
      await page.getByRole('button', { name: 'Workspace menu', exact: true }).focus()
      await key('Return')
      await page.getByRole('menuitem', { name: 'Terminal shortcuts', exact: true }).focus()
    }
    await expect.poll(() => saySince(offset)).toContain('Terminal shortcuts')
    if (!await legacyShortcuts.count()) await key('Escape')
    offset = (await spoken()).length
    await terminal.getByRole('textbox', { name: 'Terminal 1 terminal input', exact: true }).focus()
    await expect.poll(() => saySince(offset)).toContain('Terminal 1 terminal input')
    const focused = (await snapshot('focused-input')).rows.find(row => row.name === 'Terminal 1 terminal input' && row.states.includes('focused'))
    expect(focused?.description).toContain('Ctrl+Shift+F6')

    offset = (await spoken()).length
    await page.evaluate(id => window.rove.terminal.write(id, 'printf "Rove screen reader output seven\\n"\n'), id)
    await expect.poll(() => saySince(offset)).toContain('Rove screen reader output seven')
    await snapshot('terminal-output')

    offset = (await spoken()).length
    await key('Control_L', 'Shift_L', 'F6')
    await expect(page.getByRole('tab', { name: 'Terminal 1', exact: true })).toBeFocused()
    await expect.poll(() => saySince(offset)).toMatch(/Terminal 1.*page tab/s)
    expect((await snapshot('terminal-tab')).rows.some(row => row.name === 'Terminal 1' && row.role === 'page tab' && row.states.includes('focused'))).toBe(true)
    await key('Return')
    await expect(terminal.getByRole('textbox', { name: 'Terminal 1 terminal input', exact: true })).toBeFocused()

    await page.reload()
    terminal = page.getByRole('region', { name: 'Terminal 1 terminal', exact: true })
    await expect(terminal).toHaveAttribute('data-terminal-id', id)
    await expect(terminal.locator('.xterm-accessibility-tree')).toHaveCount(1)
    await f.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.focus())
    await terminal.getByRole('textbox', { name: 'Terminal 1 terminal input', exact: true }).focus()
    offset = (await spoken()).length
    await page.evaluate(id => window.rove.terminal.write(id, 'printf "Reader reconnected %s %s\\n" "$ROVE_READER" "$$"\n'), id)
    await expect.poll(() => saySince(offset)).toContain(`Reader reconnected retained ${pid}`)
    await snapshot('reconnected')
    await page.screenshot({ path: join(artifacts, 'reconnected.png') })

    await page.getByRole('button', { name: 'Modules', exact: true }).focus()
    offset = (await spoken()).length
    await key('Return')
    const search = page.getByRole('searchbox', { name: 'Search modules', exact: true })
    await expect(search).toBeFocused()
    await expect.poll(() => saySince(offset)).toContain('Search modules')
    await search.fill('Terminal')
    await key('Tab') // All
    await key('Tab') // Running
    offset = (await spoken()).length
    await key('Tab') // Terminal
    const moduleList = page.getByRole('navigation', { name: 'Choose a module', exact: true })
    await expect(moduleList.getByRole('button', { name: /^Terminal/ })).toBeFocused()
    const terminalRow = (await snapshot('module-terminal')).rows.find(row => row.role === 'button' && row.states.includes('focused'))
    expect(terminalRow?.name).toMatch(/Terminal.*Enabled/)
    await expect.poll(() => saySince(offset)).toMatch(/Terminal.*Enabled/s)
    offset = (await spoken()).length
    await key('Return')
    await expect(page.getByRole('heading', { name: 'Terminal', exact: true })).toBeFocused()
    await expect.poll(() => saySince(offset)).toMatch(/Terminal.*heading/s)
    await key('Tab')
    await expect(page.getByRole('button', { name: 'Open terminal', exact: true })).toBeFocused()
    await key('Return')
    await expect(terminal.getByRole('textbox', { name: 'Terminal 1 terminal input', exact: true })).toBeFocused()

    await page.getByRole('button', { name: 'Modules', exact: true }).focus()
    await key('Return')
    await expect(search).toBeFocused()
    await search.fill('reader-note')
    await key('Tab')
    await key('Tab')
    offset = (await spoken()).length
    await key('Tab')
    const savedRow = (await snapshot('module-saved')).rows.find(row => row.role === 'button' && row.states.includes('focused'))
    expect(savedRow?.name).toMatch(/reader-note.*Saved.*Available/)
    await expect.poll(() => saySince(offset)).toMatch(/reader.note.*Saved.*Available/s)
    await key('Return')
    await expect(page.getByRole('heading', { name: 'reader-note', exact: true })).toBeFocused()
    await snapshot('module-details')
    await page.screenshot({ path: join(artifacts, 'module-details.png') })
    await key('Escape')
    await expect(page.getByRole('button', { name: 'Modules', exact: true })).toBeFocused()
    expect(modelRequests).toBe(0)
    await writeFile(join(artifacts, 'rove-reader-result.json'), JSON.stringify({ status: 'passed',
      scope: 'Actual Orca/AT-SPI terminal and module navigation with native X11 keys; synthesized audio goes to ALSA null',
      carrier: executable ? 'packaged' : managed ? 'managed' : 'source', executable,
      launches,
      diagnostics: await page.evaluate(() => window.rove.diagnostics.read()),
      terminal: id, retainedPid: pid, modelRequests, snapshots: snapshots.map(item => item.name),
      utterances: await spoken(), audibleOutputQualified: false }, null, 2) + '\n')
  } finally {
    await writeFile(join(artifacts, 'utterances.json'), JSON.stringify(await spoken(), null, 2) + '\n')
    await f.close()
  }
})
