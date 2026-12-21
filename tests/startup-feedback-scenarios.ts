import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { cp, copyFile, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'

const require = createRequire(resolve('apps/desktop/package.json'))
const artifacts = resolve(process.env.ROVE_TEST_STARTUP_ARTIFACTS ?? '.artifacts/startup-feedback')

/** Measure actual content painting independently of document load and installer completion. */
async function expectStartupPaint(page: Page, phase: 'initial' | 'retry') {
  // Native seed extraction can block the debugging transport after painting.
  // Observe the browser timestamp in one request rather than polling that transport.
  const timing = await page.evaluate(() => new Promise<{ firstContentfulPaint: number; documentReady: number }>(resolve => {
    const measure = (entry: PerformanceEntry) => resolve({
      firstContentfulPaint: entry.startTime,
      documentReady: (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming).domContentLoadedEventEnd,
    })
    const painted = performance.getEntriesByName('first-contentful-paint')[0]
    if (painted) { measure(painted); return }
    const observer = new PerformanceObserver(list => {
      const entry = list.getEntries().find(entry => entry.name === 'first-contentful-paint')
      if (entry) { observer.disconnect(); measure(entry) }
    })
    observer.observe({ type: 'paint', buffered: true })
  }))
  const file = test.info().outputPath(`startup-${phase}-paint.json`)
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, JSON.stringify(timing, null, 2) + '\n')
  expect(timing.firstContentfulPaint - timing.documentReady).toBeLessThan(2000)
}

/** Delay only the real install command; seed verification, transactions and Host checks remain unchanged. */
export async function startupInstallerFixture(fail: boolean, packagedExecutable?: string) {
  const root = await mkdtemp(join(tmpdir(), 'rove-startup-managed-'))
  let original = resolve(process.env.ROVE_TEST_RUNTIME ?? '.desktop-build/runtime')
  let runtime = join(root, 'runtime'), executable = require('electron')
  let pnpm = join(original, 'pnpm/bin/pnpm.mjs')
  if (packagedExecutable) {
    const application = join(root, 'relocated application')
    await cp(dirname(resolve(packagedExecutable)), application, { recursive: true })
    executable = join(application, basename(packagedExecutable))
    original = runtime = join(application, 'resources/runtime')
    pnpm = join(runtime, 'pnpm/bin/startup-fixture-original.mjs')
    await copyFile(join(runtime, 'pnpm/bin/pnpm.mjs'), pnpm)
  }
  const pause = join(root, 'pause'), failing = join(root, 'fail'), attempts = join(root, 'attempts')
  const workspace = join(root, 'workspace'), profile = join(root, 'profile')
  const hosts = join(root, 'hosts'), plugin = join(root, 'host-pid.mjs'), config = join(root, 'plugins.yml')
  await mkdir(workspace)
  await writeFile(plugin, `import { appendFileSync } from 'node:fs'; export function apply() { appendFileSync(${JSON.stringify(hosts)}, process.pid + '\\n') }`)
  await writeFile(config, JSON.stringify([{ id: 'startup-host-pid', name: plugin }]))
  await mkdir(join(runtime, 'pnpm/bin'), { recursive: true })
  if (!packagedExecutable) for (const entry of ['node', 'seed']) await symlink(join(original, entry), join(runtime, entry), 'dir')
  await writeFile(pause, '')
  await writeFile(attempts, '')
  if (fail) await writeFile(failing, '')
  await writeFile(join(runtime, 'pnpm/bin/pnpm.mjs'), `import { appendFileSync, existsSync } from 'node:fs';
    import { pathToFileURL } from 'node:url';
    appendFileSync(${JSON.stringify(attempts)}, process.pid + '\\n');
    if (existsSync(${JSON.stringify(pause)})) {
      process.stdout.write('Preparing first-launch packages\\nAuthorization: Bearer startup-');
      await new Promise(resolve => setTimeout(resolve, 50));
      process.stdout.write('fixture-secret\\n');
      while (existsSync(${JSON.stringify(pause)})) await new Promise(resolve => setTimeout(resolve, 25));
    }
    if (existsSync(${JSON.stringify(failing)})) { process.stderr.write('Startup install fixture failed\\n'); process.exit(23); }
    const pnpm = ${JSON.stringify(pnpm)};
    process.argv[1] = pnpm;
    await import(pathToFileURL(pnpm).href);
  `)
  const env: NodeJS.ProcessEnv = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: workspace, ROVE_MODEL: '', ROVE_RUNTIME_DIR: runtime }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_NODE_BINARY', 'ROVE_API_KEY', 'ROVE_SESSION_ID', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_DEV', 'ROVE_CONFIG_PATCH', 'ROVE_DATA_HOME']) delete env[key]
  env.ROVE_PLUGIN_CONFIG = config
  if (packagedExecutable) delete env.ROVE_RUNTIME_DIR
  return { root, profile, pause, failing, attempts, hosts,
    launch: (applicationPath = resolve('apps/desktop')) => electron.launch({ executablePath: executable,
      args: ['--disable-gpu', `--user-data-dir=${profile}`, ...(packagedExecutable ? [] : [applicationPath])],
      chromiumSandbox: Boolean(packagedExecutable), env: Object.fromEntries(Object.entries(env).filter((row): row is [string, string] => row[1] !== undefined)), cwd: workspace }),
    release: () => rm(pause, { force: true }),
    installedShell: () => dirname(createRequire(join(profile, 'profiles/desktop/package.json')).resolve('@rove/desktop/package.json')),
  }
}

/** The same startup and shutdown journeys run through native source and packaged entry points. */
export function startupInstallerScenarios(packagedExecutable?: string) {
test('first installation shows retained redacted progress, reports failure and retries into the installed workspace', async () => {
  const setup = await startupInstallerFixture(true, packagedExecutable)
  let app: ElectronApplication | undefined
  let failedPage: Page | undefined, stderr = ''
  const errors: string[] = []
  try {
    const launchedAt = Date.now()
    app = await setup.launch()
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-24000) })
    expect(await app.evaluate(({ app }) => app.isPackaged)).toBe(Boolean(packagedExecutable))
    const page = failedPage = await app.firstWindow()
    page.on('pageerror', error => errors.push(error.message))
    console.info('Native window initial document:', page.url())
    // firstWindow reports window creation, including its initial blank document.
    // Observe the native document before checking its loading UI independently
    // of the delayed installer and its first status response.
    await page.waitForURL('rove-plugin://app/index.html', { waitUntil: 'domcontentloaded' })
    const startup = page.getByRole('main', { name: 'Workspace startup' })
    await expect(startup).toBeVisible()
    await expectStartupPaint(page, 'initial')
    console.info('Native startup visibility:', { elapsedMs: Date.now() - launchedAt,
      document: await page.evaluate(() => ({ ready: document.readyState, paint: performance.getEntriesByType('paint').map(entry => entry.toJSON()) })) })
    await expect(startup).toHaveAttribute('data-phase', 'installing', { timeout: 60000 })
    await startup.getByText('Startup details', { exact: true }).click()
    await expect(startup.getByLabel('Startup output', { exact: true })).toContainText('Preparing first-launch packages')
    await expect(startup.getByLabel('Startup output', { exact: true })).toContainText('Authorization: [redacted]')
    await expect(startup).not.toContainText('startup-fixture-secret')
    const initial = await page.evaluate(() => window.rove.client.startup())
    await page.reload()
    await expect(startup).toBeVisible()
    expect((await page.evaluate(() => window.rove.client.startup())).progress?.startedAt).toBe(initial.progress?.startedAt)
    await startup.getByRole('button', { name: 'Copy startup details' }).click()
    const copied = await app.evaluate(({ clipboard }) => clipboard.readText())
    expect(copied).toContain('Preparing first-launch packages')
    expect(copied).not.toContain('startup-fixture-secret')
    await mkdir(artifacts, { recursive: true })
    await startup.getByText('Startup details', { exact: true }).click()
    await page.screenshot({ path: join(artifacts, `${packagedExecutable ? 'packaged-' : ''}installing.png`) })
    await setup.release()
    await expect(page.getByRole('heading', { name: 'Rove could not start' })).toBeVisible()
    await expect(page.getByRole('alert')).toContainText('Startup install fixture failed')
    await expect(page.getByRole('alert')).not.toContainText('startup-fixture-secret')
    const errorDetails = page.getByLabel('Startup error', { exact: true })
    await expect(errorDetails).toBeHidden()
    await expect(page.getByRole('button', { name: 'Retry', exact: true })).toBeInViewport({ ratio: 1 })
    await page.getByText('Error details', { exact: true }).click()
    await expect(errorDetails).toContainText('Startup install fixture failed')
    await expect(errorDetails).not.toContainText('startup-fixture-secret')
    await page.getByText('Error details', { exact: true }).click()
    await expect(errorDetails).toBeHidden()
    await page.screenshot({ path: join(artifacts, `${packagedExecutable ? 'packaged-' : ''}failed.png`) })
    await rm(setup.failing)
    await writeFile(setup.pause, '')
    await page.getByRole('button', { name: 'Retry', exact: true }).click()
    await expect(startup).toBeVisible()
    await expectStartupPaint(page, 'retry')
    await expect(startup).toHaveAttribute('data-phase', 'installing', { timeout: 60000 })
    await expect.poll(async () => (await readFile(setup.attempts, 'utf8')).trim().split('\n').filter(Boolean).length).toBe(2)
    await setup.release()
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
    const selected = (await page.evaluate(() => window.rove.state())).sessionId
    await app.close(); app = undefined
    // The current source shell checks an unchanged managed profile without
    // presenting that verification as another installation.
    if (!packagedExecutable) {
      app = await setup.launch()
      const ordinary = await app.firstWindow()
      const loading = ordinary.getByRole('main', { name: 'Workspace startup' })
      await expect(loading).toBeVisible()
      await expect(loading.getByRole('progressbar')).toHaveCount(0)
      await expect(loading.getByLabel('Elapsed time')).toHaveCount(0)
      await ordinary.screenshot({ path: join(artifacts, 'managed-ordinary-loading.png') })
      await expect(ordinary.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
      expect((await ordinary.evaluate(() => window.rove.client.startup())).progress?.setup).toBeUndefined()
      expect((await readFile(setup.attempts, 'utf8')).trim().split('\n')).toHaveLength(2)
      await app.close(); app = undefined
    }
    // The next launch uses the independently installed native shell and renderer.
    app = await setup.launch(setup.installedShell())
    const installed = await app.firstWindow()
    await expect(installed.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
    expect((await installed.evaluate(() => window.rove.state())).sessionId).toBe(selected)
    expect((await readFile(setup.attempts, 'utf8')).trim().split('\n')).toHaveLength(2)
    expect((await installed.evaluate(() => window.rove.client.startup())).pending).toBe(false)
    expect(errors).toEqual([])
  } catch (error) {
    const snapshot = await failedPage?.evaluate(() => ({ url: location.href, ready: document.readyState, body: document.body.innerText,
      navigation: performance.getEntriesByType('navigation').map(entry => entry.toJSON()),
      paint: performance.getEntriesByType('paint').map(entry => entry.toJSON()) })).catch(() => null)
    console.error('Startup failure diagnostics:', { snapshot, errors, stderr })
    if (failedPage) await test.info().attach('startup-failure', { body: await failedPage.screenshot().catch(() => Buffer.alloc(0)), contentType: 'image/png' })
    throw error
  } finally {
    await setup.release()
    await app?.close()
    await rm(setup.root, { recursive: true, force: true })
  }
})

for (const gesture of ['Quit', 'Close window'] as const) test(`${gesture} during initial installation waits for its transaction and leaves a usable profile without orphaned installers`, async () => {
  const setup = await startupInstallerFixture(false, packagedExecutable)
  let app: ElectronApplication | undefined
  let failedPage: Page | undefined
  let stderr = ''
  try {
    app = await setup.launch()
    const child = app.process()
    child.stderr?.on('data', chunk => { stderr += chunk })
    const page = failedPage = await app.firstWindow()
    console.info('Native window initial document:', page.url())
    await page.waitForURL('rove-plugin://app/index.html', { waitUntil: 'domcontentloaded' })
    const startup = page.getByRole('main', { name: 'Workspace startup' })
    await expect(startup).toBeVisible()
    await expect(startup).toHaveAttribute('data-phase', 'installing', { timeout: 60000 })
    await expect.poll(async () => (await readFile(setup.attempts, 'utf8')).trim()).toBeTruthy()
    if (gesture === 'Quit') {
      await startup.getByRole('button', { name: 'Quit', exact: true }).click()
      await expect(startup).toHaveAttribute('data-phase', 'closing')
      await expect(startup.getByRole('button', { name: 'Quit', exact: true })).toBeDisabled()
      const elapsed = await startup.getByLabel('Elapsed time').innerText()
      await expect(startup.getByLabel('Elapsed time')).not.toHaveText(elapsed, { timeout: 2500 })
      await mkdir(artifacts, { recursive: true })
      await page.screenshot({ path: join(artifacts, `${packagedExecutable ? 'packaged-' : ''}closing.png`) })
    } else {
      const closed = page.waitForEvent('close')
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.close())
      await closed
    }
    expect(child.exitCode).toBeNull()
    await app.evaluate(({ app }) => app.quit())
    const closed = app.waitForEvent('close')
    const exited = new Promise<number | null>(resolve => child.once('exit', resolve))
    await setup.release()
    await closed
    app = undefined
    expect(await exited).toBe(0)
    for (const pid of (await readFile(setup.attempts, 'utf8')).trim().split('\n')) expect(() => process.kill(Number(pid), 0)).toThrow()
    for (const pid of (await readFile(setup.hosts, 'utf8')).trim().split('\n')) expect(() => process.kill(Number(pid), 0)).toThrow()
    expect(stderr).not.toMatch(/Client did not finish closing|host request pipe is unavailable/)
    app = await setup.launch(setup.installedShell())
    const reopened = await app.firstWindow()
    await expect(reopened.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
    expect((await readFile(setup.attempts, 'utf8')).trim().split('\n')).toHaveLength(1)
  } catch (error) {
    console.error('Startup exit failure diagnostics:', { stderr,
      snapshot: await failedPage?.evaluate(() => ({ url: location.href, ready: document.readyState, body: document.body.innerText })).catch(() => null) })
    if (failedPage && !failedPage.isClosed()) await test.info().attach('startup-exit-failure', { body: await failedPage.screenshot().catch(() => Buffer.alloc(0)), contentType: 'image/png' })
    throw error
  } finally {
    await setup.release()
    await app?.close()
    await rm(setup.root, { recursive: true, force: true })
  }
})
}
