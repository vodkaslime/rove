import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { remotePackageFixture, buildRemoteClient } from './remote-package-fixture.js'
import { planningFixture } from './planning-fixture.js'
import { waitForNativeStartup } from './native-startup.js'
import { openModules, libraryAction, selectModule, returnToWorkspace } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const source = (label: string, registrant: string, extra = false, section = 'kit-preferences') => `
let preference = 'Ready';
return { inject: ['slots', 'settingsScope'], apply(ctx) {
  function View() {
    const [count, setCount] = React.useState(0);
    return React.createElement('section', { 'aria-label': '${label} content' },
      React.createElement('output', { 'aria-label': 'View count' }, count),
      React.createElement('button', { onClick: () => setCount(count + 1) }, 'Count'));
  }
  ctx.slots.inject('rove.workspace', () => {
    ctx.slots.register({ name: 'rove.workspace', id: 'kit-overview', label: '${label}', registrant: ${JSON.stringify(registrant)} }, View);
    ${extra ? "ctx.slots.register({ name: 'rove.workspace', id: 'kit-details', label: 'Details' }, () => React.createElement('p', null, 'Detail content'));" : ''}
  });
  ctx.slots.inject('settings.section', () => ctx.slots.register({ name: 'settings.section', id: '${section}', label: '${label} preferences', registrant: ${JSON.stringify(registrant)} }, function Preferences({ close }) {
    const [value, setValue] = React.useState(preference);
    return React.createElement('section', { 'aria-label': '${label} settings' },
      React.createElement('label', null, 'Kit greeting', React.createElement('input', { value, onChange: event => { preference = event.target.value; setValue(preference); } })),
      React.createElement('button', { onClick: close }, 'Done configuring'));
  }));
} }`

const cardSource = (label: string) => `return { inject: ['slots', 'settingsScope'], apply(ctx) {
  const scope = ctx.settingsScope.bind({ namespace: 'navigation-card' });
  ctx.slots.inject('settings.plugin.item', () => ctx.slots.register({ name: 'settings.plugin.item', key: 'navigation-card', label: ${JSON.stringify(label)}, registrant: 'not-the-owner' }, function Preferences() {
    const snapshot = React.useSyncExternalStore(listener => scope.subscribe(listener), () => scope.getSnapshot());
    const [error, setError] = React.useState('');
    return React.createElement('li', { style: { listStyle: 'none', padding: '16px 0', display: 'grid', gap: 12, borderBottom: '1px solid var(--dsw-alias-border-l1)' } },
      React.createElement('h3', { style: { margin: 0, fontSize: 14, fontWeight: 500 } }, ${JSON.stringify(label)}),
      React.createElement('label', { style: { display: 'grid', gap: 8 } }, 'Module greeting', React.createElement('input', {
        value: snapshot.value?.message ?? '', disabled: snapshot.status !== 'ready' || !snapshot.writable,
        style: { padding: 8, border: '1px solid var(--dsw-alias-border-l2)', borderRadius: 4, background: 'var(--dsw-alias-bg-base)', color: 'var(--dsw-alias-label-primary)' },
        onChange: event => { void scope.set('message', event.target.value).catch(error => setError(String(error))); }
      })), error && React.createElement('p', { role: 'alert' }, error));
  }));
} }`

test('module Open and Configure follow original live ownership through shadowing, replacement and withdrawal', async () => {
  test.setTimeout(120000)
  const root = await mkdtemp(join(tmpdir(), 'rove-module-navigation-'))
  const artifacts = resolve('.artifacts/module-library'); await mkdir(artifacts, { recursive: true })
  const seed = async (name: string, code: string) => {
    const directory = join(root, '.rove/modules', name)
    await mkdir(directory, { recursive: true })
    await writeFile(join(directory, 'module.json'), JSON.stringify({ schemaVersion: 2, name, version: '1.0.0', description: `Tools from ${name}`, clientEntry: 'client.js', source: 'local', scope: 'workspace', capabilities: [] }))
    await writeFile(join(directory, 'client.js'), code)
  }
  await seed('workbench-kit', source('Overview', 'not-the-owner', true))
  const fixture = await remotePackageFixture(root)
  const hostSource = join(fixture.packageDir, 'index.js')
  await writeFile(hostSource, `import Schema from ${JSON.stringify(pathToFileURL(require.resolve('@deepseek-ai/schemastery')).href)};\n` + (await readFile(hostSource, 'utf8'))
    .replace('count = 0', "static inject = ['settings'];\n  count = 0")
    .replace("super(ctx, 'remoteCounter')", "super(ctx, 'remoteCounter'); this.settingsContext = ctx")
    .replace('increment(amount) {', `increment(amount) {
      if (amount === 9 || amount === 10) {
        if (amount === 9 && !this.settingsOwner) this.settingsOwner = this.settingsContext.plugin({ inject: ['settings'], apply(ctx) {
          ctx.settings.register('navigation-card', Schema.object({ message: Schema.string().default('Ready') }));
        } });
        if (amount === 10) { void this.settingsOwner?.dispose(); this.settingsOwner = undefined; }
        return this.count;
      }`))
  const clientSource = join(fixture.packageDir, 'client-source.js')
  await writeFile(clientSource, (await readFile(clientSource, 'utf8')).replace('export async function apply(ctx) {', `export async function apply(ctx) {
    ctx.inject(['loader'], ctx => {
      window.moduleNavigationProvider = async (name, enabled) => {
        const entry = [...ctx.loader.entries()].find(entry => entry.options.name === name);
        if (!entry) throw new Error('Missing test provider: ' + name);
        await entry.update({ disabled: !enabled }); await ctx.loader.await();
      };
      ctx.effect(() => () => { delete window.moduleNavigationProvider });
    });
    ctx.inject(['remote.remoteCounter'], ctx => {
      window.moduleNavigationSettings = enabled => ctx.remote.remoteCounter.increment(enabled ? 9 : 10);
      ctx.effect(() => () => { delete window.moduleNavigationSettings });
    });`))
  await buildRemoteClient(fixture.packageDir)
  const model = await planningFixture()
  const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((row): row is [string, string] => row[1] !== undefined)), SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_PLUGIN_CONFIG: fixture.config, ROVE_MODEL: 'navigation-fixture', ROVE_BASE_URL: model.endpoint }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH']) delete env[key]
  let app: ElectronApplication | undefined
  let diagnostics = ''
  const errors: string[] = []
  try {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { diagnostics = (diagnostics + chunk).slice(-20000) })
    const page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message))
    await waitForNativeStartup(page)
    const library = page.getByRole('region', { name: 'Workspace modules', exact: true })
    const configure = library.getByRole('button', { name: 'Configure', exact: true })
    const settings = page.getByRole('dialog', { name: 'Settings', exact: true })
    const enable = async (name: string) => {
      await selectModule(page, name)
      await library.getByRole('button', { name: 'Enable', exact: true }).click()
      await expect(library.locator('.library-facts')).toContainText('Running')
    }
    await enable('workbench-kit')
    await expect(library.getByRole('button', { name: 'Open Overview', exact: true })).toBeVisible()
    await expect(library.getByRole('button', { name: 'Open Details', exact: true })).toBeVisible()
    await library.getByRole('button', { name: 'Open Overview', exact: true }).click()
    const view = page.getByRole('region', { name: 'Overview content', exact: true })
    await view.getByRole('button', { name: 'Count', exact: true }).click()
    await selectModule(page, 'workbench-kit')
    await library.getByRole('button', { name: 'Open Overview', exact: true }).click()
    await expect(page.getByRole('tab', { name: 'Overview', exact: true })).toHaveCount(1)
    await expect(view.getByLabel('View count', { exact: true })).toHaveText('1')
    await selectModule(page, 'workbench-kit')
    await configure.click()
    await expect(settings.getByRole('button', { name: 'Overview preferences', exact: true })).toHaveAttribute('aria-current', 'true')
    await settings.getByLabel('Kit greeting', { exact: true }).fill('Hello from Modules')
    await settings.getByRole('button', { name: 'Done configuring', exact: true }).click()
    await expect(settings).toHaveCount(0)
    await expect(configure).toBeFocused()
    await configure.click()
    await expect(settings.getByLabel('Kit greeting', { exact: true })).toHaveValue('Hello from Modules')
    await page.keyboard.press('Escape')
    await expect(library).toBeVisible()
    await expect(configure).toBeFocused()
    await page.screenshot({ path: join(artifacts, '03-module-actions.png') })

    const pluginId = (await page.evaluate(() => window.rove.state())).modules.find(module => module.name === 'workbench-kit')!.pluginId!
    await seed('replacement-kit', source('Replacement', `dyn/${pluginId}`))
    await libraryAction(page, 'Refresh modules')
    await enable('replacement-kit')
    await selectModule(page, 'workbench-kit')
    await expect(library.getByRole('button', { name: 'Open view', exact: true })).toBeVisible() // Details only.
    await expect(library.getByRole('button', { name: 'Open Overview', exact: true })).toHaveCount(0)
    await expect(configure).toHaveCount(0)
    await selectModule(page, 'replacement-kit')
    await configure.click()
    await expect(settings.getByRole('region', { name: 'Replacement settings', exact: true })).toBeVisible()
    await expect(settings.getByRole('button', { name: 'Overview preferences', exact: true })).toHaveCount(0)
    await expect(settings.getByRole('button', { name: 'Replacement preferences', exact: true })).toHaveCount(1)
    await page.keyboard.press('Escape')
    await moduleAction(page, page.getByRole('article', { name: /^(?:Saved|Project) module replacement-kit$/, exact: true }), 'Disable')
    await selectModule(page, 'workbench-kit')
    await expect(library.getByRole('button', { name: 'Open Overview', exact: true })).toBeVisible()
    await expect(configure).toBeEnabled()

    const provider = async (name: string, enabled: boolean) => page.evaluate(({ name, enabled }) => (window as unknown as { moduleNavigationProvider(name: string, enabled: boolean): Promise<void> }).moduleNavigationProvider(name, enabled), { name, enabled })
    await provider('@deepseek-ai/dsh-client-ui-settings-general', false)
    await expect(configure).toHaveCount(0)
    await expect(library.getByRole('button', { name: 'Open Overview', exact: true })).toBeVisible()
    await provider('@deepseek-ai/dsh-client-ui-settings-general', true)
    await expect(configure).toBeEnabled()
    await configure.click()
    await expect(settings.getByRole('region', { name: 'Overview settings', exact: true })).toBeVisible()
    await page.keyboard.press('Escape')
    await provider('@deepseek-ai/dsh-client-ui-settings', false)
    await expect(library.getByRole('button', { name: /^Open / })).toHaveCount(0)
    await provider('@deepseek-ai/dsh-client-ui-settings', true)
    await selectModule(page, 'workbench-kit')
    await expect(library.getByRole('button', { name: 'Open Overview', exact: true })).toBeVisible()

    await seed('workbench-kit', source('Updated overview', 'still-not-the-owner', false, 'updated-preferences'))
    await moduleAction(page, page.getByRole('article', { name: /^(?:Saved|Project) module workbench-kit$/, exact: true }), 'Review source')
    const review = page.getByRole('dialog', { name: 'Review module', exact: true })
    await review.getByRole('button', { name: 'Run module', exact: true }).click()
    await expect(review).toHaveCount(0)
    await expect(library.getByRole('button', { name: 'Open Details', exact: true })).toHaveCount(0)
    await configure.click()
    await expect(settings.getByRole('region', { name: 'Updated overview settings', exact: true })).toBeVisible()
    await expect(settings.getByRole('button', { name: 'Overview preferences', exact: true })).toHaveCount(0)
    await page.screenshot({ path: join(artifacts, '04-module-settings.png') })
    await page.keyboard.press('Escape')
    await moduleAction(page, page.getByRole('article', { name: /^(?:Saved|Project) module workbench-kit$/, exact: true }), 'Disable')
    await expect(configure).toHaveCount(0)
    await expect(library.getByRole('button', { name: /^Open / })).toHaveCount(0)
    await enable('workbench-kit')
    await expect(configure).toBeEnabled()
    await seed('row-settings', `return { inject: ['slots'], apply(ctx) {
      ctx.slots.inject('rove.settings', () => ctx.slots.register({ name: 'rove.settings', id: 'row-settings', registrant: 'not-the-owner' }, () => React.createElement('label', null, 'Row preference', React.createElement('input', { defaultValue: 'Original setting row' }))));
    } }`)
    await libraryAction(page, 'Refresh modules')
    await enable('row-settings')
    await configure.click()
    await expect(settings.getByRole('button', { name: 'General', exact: true })).toHaveAttribute('aria-current', 'true')
    await expect(settings.getByLabel('Row preference', { exact: true })).toHaveValue('Original setting row')
    await page.keyboard.press('Escape')

    // A keyed settings card is useful only while its Host namespace is served.
    // Register it after the original mirror already holds its first answer.
    const namespace = async (enabled: boolean) => page.evaluate(enabled => (window as unknown as {
      moduleNavigationSettings(enabled: boolean): Promise<unknown>
    }).moduleNavigationSettings(enabled), enabled)
    await seed('settings-card', cardSource('Module preferences'))
    await libraryAction(page, 'Refresh modules')
    await enable('settings-card')
    await expect(configure).toHaveCount(0)
    await namespace(true)
    await expect(configure).toBeEnabled()
    await configure.click()
    await expect(settings.getByRole('button', { name: 'Plugins', exact: true })).toHaveAttribute('aria-current', 'true')
    const greeting = settings.getByLabel('Module greeting', { exact: true })
    await greeting.fill('Saved through the original Settings service')
    await expect.poll(async () => JSON.parse(await readFile(join(root, 'profile/settings.json'), 'utf8'))['navigation-card']?.message)
      .toBe('Saved through the original Settings service')
    await greeting.scrollIntoViewIfNeeded()
    await page.screenshot({ path: join(artifacts, '05-keyed-module-settings.png') })
    await page.keyboard.press('Escape')
    await expect(configure).toBeFocused()
    await library.getByRole('button', { name: 'Customize with Agent', exact: true }).click()
    await expect(page.getByRole('textbox', { name: 'Message to agent', exact: true })).toContainText('Check its existing settings first.')
    expect(model.requests.length).toBe(0)

    await seed('replacement-card', cardSource('Replacement controls'))
    await libraryAction(page, 'Refresh modules')
    await enable('replacement-card')
    await selectModule(page, 'settings-card')
    await expect(configure).toHaveCount(0)
    await selectModule(page, 'replacement-card')
    await configure.click()
    await expect(settings.getByRole('heading', { name: 'Replacement controls', exact: true })).toHaveCount(1)
    await expect(settings.getByRole('heading', { name: 'Module preferences', exact: true })).toHaveCount(0)
    await expect(greeting).toHaveValue('Saved through the original Settings service')
    await page.keyboard.press('Escape')
    await moduleAction(page, page.getByRole('article', { name: /^(?:Saved|Project) module replacement-card$/, exact: true }), 'Disable')
    await selectModule(page, 'settings-card')
    await expect(configure).toBeEnabled()
    await namespace(false)
    await expect(configure).toHaveCount(0)
    await namespace(true)
    await expect(configure).toBeEnabled()
    await configure.click()
    await expect(greeting).toHaveValue('Saved through the original Settings service')
    await page.setViewportSize({ width: 560, height: 720 })
    await expect.poll(() => settings.getByRole('button', { name: 'Plugins', exact: true }).evaluate(button => {
      const selected = button.getBoundingClientRect(), rail = button.parentElement!.getBoundingClientRect()
      return selected.left >= rail.left - 1 && selected.right <= rail.right + 1
    })).toBe(true)
    await greeting.scrollIntoViewIfNeeded()
    await page.screenshot({ path: join(artifacts, '06-keyed-module-settings-narrow.png') })
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.keyboard.press('Escape')
    await returnToWorkspace(page)
    await openModules(page)
    await libraryAction(page, 'Install packages…')
    await expect(library.getByRole('alert')).toContainText('pnpm desktop:managed')
    expect(model.requests.length).toBe(0)
    expect(errors).toEqual([])
  } catch (error) {
    if (app) { const page = await app.firstWindow(); console.error(await page.locator('body').innerText()); await page.screenshot({ path: join(artifacts, 'navigation-failure.png') }) }
    console.error(diagnostics); throw error
  } finally { try { await app?.close() } finally { await model.close(); await rm(root, { recursive: true, force: true }) } }
})
