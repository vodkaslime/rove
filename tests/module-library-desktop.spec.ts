import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { remotePackageFixture, buildRemoteClient } from './remote-package-fixture.js'
import { planningFixture } from './planning-fixture.js'
import { waitForNativeStartup } from './native-startup.js'
import { openModules, libraryAction, selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const workspace = (page: Page) => page.getByRole('navigation', { name: 'Application', exact: true }).getByRole('button', { name: 'Workspace', exact: true })

test('module library retains live views, scopes Terminal disablement and survives provider withdrawal and restart', async () => {
  test.setTimeout(120000)
  test.skip(process.platform === 'win32', 'PID evidence uses POSIX shell syntax')
  const root = await mkdtemp(join(tmpdir(), 'rove-module-library-'))
  const other = join(root, 'other'); await mkdir(other)
  const artifacts = resolve('.artifacts/module-library'); await mkdir(artifacts, { recursive: true })
  const fixture = await remotePackageFixture(root)
  const source = join(fixture.packageDir, 'client-source.js')
  await writeFile(source, (await readFile(source, 'utf8')).replace('export async function apply(ctx) {', `export async function apply(ctx) {
    ctx.inject(['loader'], ctx => {
      window.moduleLibraryTest = async (name, enabled) => {
        const entry = [...ctx.loader.entries()].find(entry => entry.options.name === name);
        if (!entry) throw new Error('Missing test provider: ' + name);
        await entry.update({ disabled: !enabled }); await ctx.loader.await();
      };
      ctx.effect(() => () => { delete window.moduleLibraryTest });
    });`))
  await buildRemoteClient(fixture.packageDir)
  const model = await planningFixture()
  const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((row): row is [string, string] => row[1] !== undefined)), SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_PLUGIN_CONFIG: fixture.config, ROVE_MODEL: 'library-fixture', ROVE_BASE_URL: model.endpoint }
  delete env.ELECTRON_RUN_AS_NODE
  let app: ElectronApplication | undefined
  let stderr = ''
  const errors: string[] = []
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-20000) })
    const page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message))
    await waitForNativeStartup(page)
    return page
  }
  try {
    let page = await launch()
    const counter = () => page.getByRole('region', { name: 'Remote counter', exact: true })
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await counter().getByRole('button', { name: 'Increment', exact: true }).click()
    await expect(counter().getByLabel('Count', { exact: true })).toHaveText('1')
    await counter().getByRole('button', { name: 'Pause stream', exact: true }).click()
    const first = (await page.evaluate(root => window.rove.terminal.list(root), root))[0]!.id
    await page.evaluate(id => window.rove.terminal.write(id, 'export ROVE_LIBRARY_PROOF=retained; printf "library-pid:%s\\n" "$$"\n'), first)
    await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, first)).toMatch(/library-pid:\d+/)
    const pid = Number((await page.evaluate(id => window.rove.terminal.capture(id), first)).text.match(/library-pid:(\d+)/)![1])
    await page.locator('.xterm-helper-textarea').focus()
    await openModules(page)
    const actions = page.getByRole('button', { name: 'Library actions', exact: true })
    await actions.focus()
    await actions.press('ArrowDown')
    await expect(page.getByRole('menuitem', { name: 'Import module source…', exact: true })).toBeFocused()
    await page.screenshot({ path: join(artifacts, '05-library-actions.png') })
    await page.keyboard.press('Escape')
    await expect(actions).toBeFocused()
    await expect(page.getByRole('region', { name: 'Workspace modules', exact: true })).toBeVisible()
    await expect(page.getByRole('tab')).toHaveCount(0)
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-terminal-id', first)
    await expect(page.locator('.terminal-session')).toBeHidden()
    await page.keyboard.press('Control+Shift+T')
    expect((await page.evaluate(root => window.rove.terminal.list(root), root)).length).toBe(1)
    await page.screenshot({ path: join(artifacts, '01-library.png') })
    await workspace(page).click()
    await expect(page.locator('.xterm-helper-textarea')).toBeFocused()
    await expect(counter().getByLabel('Count', { exact: true })).toHaveText('1')
    await expect(counter().getByRole('button', { name: 'Resume stream', exact: true })).toBeVisible()
    await page.evaluate(id => window.rove.terminal.write(id, 'printf "kept-%s-%s\\n" "$ROVE_LIBRARY_PROOF" "$$"\n'), first)
    await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, first)).toContain(`kept-retained-${pid}`)

    await openModules(page)
    await page.getByRole('button', { name: /^Available views/ }).click()
    await page.getByRole('button', { name: 'Open remote-counter view', exact: true }).click()
    await expect(counter()).toBeVisible()
    await expect(page.getByRole('tab', { name: 'remote-counter', exact: true })).toHaveCount(1)
    await openModules(page)
    await page.getByRole('navigation', { name: 'Choose a module' }).getByRole('button', { name: /^Terminal/ }).click()
    await page.getByRole('button', { name: 'Configure', exact: true }).click()
    await page.getByLabel('Terminal font size', { exact: true }).fill('15')
    await page.getByRole('button', { name: 'Save terminal settings', exact: true }).click()
    await expect(page.getByText('Terminal settings saved.', { exact: true })).toBeVisible()
    await page.getByRole('textbox', { name: 'Message to agent', exact: true }).fill('Keep my existing draft.')
    await page.getByRole('button', { name: 'Customize with Agent', exact: true }).click()
    await expect(page.getByRole('textbox', { name: 'Message to agent', exact: true })).toContainText('Keep my existing draft.')
    await expect(page.getByRole('textbox', { name: 'Message to agent', exact: true })).toContainText('configure the Terminal module')
    expect(model.requests.length).toBe(0)
    await page.evaluate(async other => window.rove.terminal.create('other-project', 'Other project', { tabId: 'other', restore: false, workspace: other }), other)
    await page.getByRole('button', { name: 'Disable Terminal', exact: true }).click()
    const confirmation = page.getByRole('dialog', { name: 'Disable Terminal', exact: true })
    await expect(confirmation).toContainText('1 terminal session')
    await confirmation.getByRole('button', { name: 'Disable and end sessions', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Enable Terminal', exact: true })).toBeEnabled()
    await expect.poll(() => page.evaluate(root => window.rove.terminal.list(root), root)).toEqual([])
    expect(() => process.kill(pid, 0)).toThrow()
    expect((await page.evaluate(other => window.rove.terminal.list(other), other)).map(item => item.id)).toEqual(['other-project'])
    const refused = await page.evaluate(async root => {
      try { await window.rove.terminal.create('refused', 'Refused', { tabId: 'refused', restore: false, workspace: root }); return '' }
      catch (error) { return String(error) }
    }, root)
    expect(refused).toContain('Terminal is disabled')
    await workspace(page).click()
    await expect(page.locator('.terminal-session')).toHaveCount(0)
    await expect(counter().getByRole('button', { name: 'Resume stream', exact: true })).toBeVisible()
    await counter().getByRole('button', { name: 'Resume stream', exact: true }).click()
    await counter().getByRole('button', { name: 'Increment', exact: true }).click()
    await expect(counter().getByLabel('Count', { exact: true })).toHaveText('2')
    await page.getByRole('button', { name: 'Close remote-counter', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Add module', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Add module', exact: true }).click()
    await expect(page.getByRole('region', { name: 'Workspace modules', exact: true })).toBeVisible()
    await app!.close(); app = undefined

    page = await launch()
    await expect(page.locator('.terminal-session')).toHaveCount(0)
    await openModules(page)
    await expect(page.getByRole('button', { name: 'Enable Terminal', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Configure', exact: true }).click()
    await expect(page.getByLabel('Terminal font size', { exact: true })).toHaveValue('15')
    await page.getByRole('button', { name: 'Enable Terminal', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Open terminal', exact: true })).toBeEnabled()
    await page.getByRole('button', { name: 'Open terminal', exact: true }).click()
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await page.getByRole('tab', { name: 'remote-counter', exact: true }).click()
    await expect(counter()).toBeVisible()

    // An ordinary Loader withdrawal must not retract the generic workspace outlet.
    const provider = async (name: string, enabled: boolean) => page.evaluate(({ name, enabled }) => (window as unknown as { moduleLibraryTest(name: string, enabled: boolean): Promise<void> }).moduleLibraryTest(name, enabled), { name, enabled })
    await counter().getByRole('button', { name: 'Pause stream', exact: true }).click()
    await provider('@rove/desktop-terminal', false)
    await expect(page.locator('.terminal-session')).toHaveCount(0)
    await expect(counter().getByRole('button', { name: 'Resume stream', exact: true })).toBeVisible()
    await counter().getByRole('button', { name: 'Resume stream', exact: true }).click()
    await counter().getByRole('button', { name: 'Increment', exact: true }).click()
    await expect(counter().getByLabel('Count', { exact: true })).toHaveText('1')
    await provider('@rove/desktop-terminal', true)
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await provider('@deepseek-ai/dsh-client-ui-session', false)
    await openModules(page)
    await expect(page.getByRole('button', { name: 'Disable Terminal', exact: true })).toBeVisible()
    await expect(page.getByRole('textbox', { name: 'Message to agent', exact: true })).toHaveCount(0)
    await provider('@deepseek-ai/dsh-client-ui-session', true)
    await openModules(page)
    await page.setViewportSize({ width: 800, height: 720 })
    await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await page.setViewportSize({ width: 560, height: 720 })
    await page.getByRole('navigation', { name: 'Choose a module' }).getByRole('button', { name: /^Terminal/ }).click()
    await expect(page.getByRole('button', { name: '← All modules', exact: true })).toBeVisible()
    await page.screenshot({ path: join(artifacts, '02-narrow-detail.png') })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.getByRole('button', { name: '← All modules', exact: true }).click()
    await expect(page.getByRole('searchbox', { name: 'Search modules' })).toBeFocused()
    await page.screenshot({ path: join(artifacts, '06-narrow-library.png') })
    await page.getByRole('button', { name: 'New module', exact: true }).click()
    await expect(page.getByRole('textbox', { name: 'What would you like to build?', exact: true })).toBeFocused()
    await page.getByRole('textbox', { name: 'What would you like to build?', exact: true }).fill('Watch my dev servers and show when they are ready.')
    await page.screenshot({ path: join(artifacts, '07-narrow-create.png') })
    await page.getByRole('button', { name: 'Continue with Agent', exact: true }).click()
    await expect(page.getByRole('textbox', { name: 'Message to agent', exact: true })).toContainText('Create a Rove module for this workspace. Watch my dev servers and show when they are ready.')
    await expect(page.getByRole('textbox', { name: 'Message to agent', exact: true })).toBeFocused()
    await page.screenshot({ path: join(artifacts, '08-narrow-agent.png') })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.setViewportSize({ width: 1440, height: 900 })
    await expect(page.getByRole('separator', { name: 'Resize Agent sidebar', exact: true })).toHaveAttribute('aria-orientation', 'vertical')
    await expect(page.getByRole('textbox', { name: 'Message to agent', exact: true })).toContainText('Watch my dev servers')

    // A saved collection must leave search and navigation reachable while rows scroll.
    const names = ['api-checks', 'battery', 'bookmarks', 'build-output', 'changelog', 'clipboard',
      'containers', 'database', 'deployments', 'dev-links', 'disk-space', 'environment', 'git-status',
      'http-client', 'logs', 'metrics', 'network', 'notes', 'ports', 'preview', 'processes',
      'pull-requests', 'releases', 'scratchpad', 'services', 'snippets', 'ssh-hosts', 'web-preview']
    for (const name of names) {
      const directory = join(root, '.rove/modules', name)
      await mkdir(directory, { recursive: true })
      await writeFile(join(directory, 'module.json'), JSON.stringify({ schemaVersion: 1, name,
        version: '1.0.0', description: `Saved ${name} tool`, entry: 'index.js', source: 'local',
        scope: 'workspace', capabilities: [] }))
      await writeFile(join(directory, 'index.js'), 'return { apply() {} }')
    }
    await openModules(page)
    await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await libraryAction(page, 'Refresh modules')
    const list = page.getByRole('navigation', { name: 'Choose a module', exact: true })
    const search = page.getByRole('searchbox', { name: 'Search modules', exact: true })
    const last = list.getByRole('button').last()
    // Built-in modules are part of the library too and can grow over time;
    // assert the saved collection itself rather than baking its current count
    // into this interaction test.
    const listedText = await list.getByRole('button').allTextContents()
    for (const name of names) expect(listedText.some(text => text.includes(name))).toBe(true)
    for (const [width, height] of [[1100, 720], [560, 480]]) {
      await page.setViewportSize({ width, height })
      const back = page.getByRole('button', { name: '← All modules', exact: true })
      if (await back.isVisible()) {
        await back.click()
        await expect(search).toBeFocused()
      }
      await last.focus()
      await page.keyboard.press('Shift+Tab')
      await page.keyboard.press('Tab')
      await expect(last).toBeFocused()
      await expect(last).toBeInViewport({ ratio: 1 })
      await page.screenshot({ path: join(artifacts, `09-collection-${width}.png`) })
      await expect(search).toBeInViewport()
      await expect(page.getByRole('button', { name: 'New module', exact: true })).toBeInViewport()
      await expect(page.getByRole('button', { name: /^Available views/ })).toBeInViewport()
      await search.fill('web-preview')
      await expect(list.getByRole('button')).toHaveCount(1)
      await expect(last).toBeInViewport({ ratio: 1 })
      await last.press('Enter')
      await expect(page.getByRole('heading', { name: 'web-preview', exact: true })).toBeFocused()
      if (await back.isVisible()) {
        await back.click()
        await expect(search).toBeFocused()
      }
      await search.fill('')
    }
    expect((await page.evaluate(() => window.rove.state())).modules.filter(module => names.includes(module.name)).every(module => module.status === 'available')).toBe(true)

    // Background capabilities use the same library without adding an empty workspace tab.
    const backgroundDir = join(root, '.rove/modules/heartbeat')
    const heartbeat = join(root, 'heartbeat.txt')
    await mkdir(backgroundDir)
    await writeFile(join(backgroundDir, 'module.json'), JSON.stringify({ schemaVersion: 1, name: 'heartbeat',
      version: '1.0.0', description: 'Update a heartbeat file in the background.', entry: 'index.js',
      source: 'local', scope: 'workspace', capabilities: [] }))
    await writeFile(join(backgroundDir, 'index.js'), `return { inject: ['fs', 'timer'], async apply(ctx) {
      const fs = ctx.fs, target = await fs.resolve(${JSON.stringify(heartbeat)});
      let count = 0, pending = Promise.resolve();
      const stop = ctx.interval(() => { pending = pending.then(() => fs.writeText(target, String(++count))); }, 50);
      ctx.effect(() => async () => { stop(); await pending; });
    } }`)
    await libraryAction(page, 'Refresh modules')
    await selectModule(page, 'heartbeat')
    const background = page.getByRole('article', { name: 'Saved module heartbeat', exact: true })
    const views = (await page.evaluate(() => window.rove.state())).views.map(view => view.module)
    await background.getByRole('button', { name: 'Enable', exact: true }).click()
    await expect.poll(async () => Number(await readFile(heartbeat, 'utf8').catch(() => '0'))).toBeGreaterThan(1)
    await expect(background.locator('.module-status')).toHaveText('Running')
    await expect(background.locator('.module-status')).toHaveClass(/\bactive\b/)
    await expect(page.locator('.module-library-detail').getByRole('button', { name: /^Open / })).toHaveCount(0)
    expect((await page.evaluate(() => window.rove.state())).views.map(view => view.module)).toEqual(views)
    await page.screenshot({ path: join(artifacts, '10-background-module.png') })
    await moduleAction(page, background, 'Disable')
    await expect(background.locator('.module-status')).toHaveText('Disabled')
    await expect(background.locator('.module-status')).toHaveClass('module-status disabled')
    const stopped = await readFile(heartbeat, 'utf8')
    await new Promise(resolve => setTimeout(resolve, 200))
    expect(await readFile(heartbeat, 'utf8')).toBe(stopped)
    await app!.close(); app = undefined
    page = await launch()
    await selectModule(page, 'heartbeat')
    await expect(page.getByRole('article', { name: 'Saved module heartbeat', exact: true }).locator('.module-status')).toHaveText('Disabled')
    expect(await readFile(heartbeat, 'utf8')).toBe(stopped)
    expect(model.requests.length).toBe(0)
    expect(errors).toEqual([])
  } catch (error) { if (app) { const page = await app.firstWindow(); console.error(await page.locator('body').innerText()); await page.screenshot({ path: join(artifacts, 'failure.png') }) } console.error(stderr); throw error }
  finally { try { await app?.close() } finally { await model.close(); await rm(root, { recursive: true, force: true }) } }
})
