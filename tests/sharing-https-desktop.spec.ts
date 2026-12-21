import { test, expect, _electron as electron, chromium, type ElectronApplication, type Browser, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { randomUUID } from 'node:crypto'
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir, networkInterfaces } from 'node:os'
import { sharingCertificate, sharingHttpsRequest } from '../packages/editor/test/fixtures/sharing-certificate.js'
import { documentSharingHttpsFailed } from '../packages/editor/src/shared/document-collaboration.js'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('desktop HTTPS settings create usable invitations, retain certificate paths and stop with missing files', async ({}, info) => {
  test.setTimeout(240000)
  const temporary = await mkdtemp(join(tmpdir(), 'rove-https-desktop-')), root = join(temporary, 'workspace'), profile = join(temporary, 'profile'), settings = join(profile, 'settings.json')
  await mkdir(join(root, 'Notes'), { recursive: true }); await mkdir(profile)
  await writeFile(settings, '{}\n')
  const tls = await sharingCertificate(join(temporary, 'certificates')), now = new Date().toISOString(), path = 'Notes/secure.rove.json'
  await writeFile(join(root, path), JSON.stringify({ format: 'rove-document', schemaVersion: 1, id: randomUUID(), title: 'Secure sharing', createdAt: now, updatedAt: now, tags: [], properties: {}, blocks: [{ id: 'paragraph', type: 'paragraph', content: [{ type: 'text', text: 'Original writing.', styles: {} }] }] }))
  let app: ElectronApplication | undefined, browser: Browser | undefined, page!: Page, chinese = false
  const errors: string[] = [], t = (key: keyof typeof zh) => chinese ? zh[key] : key
  const shell = () => page.getByRole('region', { name: t('Document editor'), exact: true })
  const launch = async (first = false) => {
    const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', '--user-data-dir=' + profile, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); await waitForNativeStartup(page)
    if (first) {
      await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
      await selectModule(page, 'Text editor'); await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
      await page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: 'Maximize pane', exact: true }).click()
    }
    await expect(shell()).toBeVisible({ timeout: 20000 })
  }
  const manager = async () => {
    await shell().getByLabel(t('Document actions'), { exact: true }).click(); await shell().getByRole('button', { name: t('Share document'), exact: true }).click()
    const dialog = page.getByRole('dialog', { name: t('Share document'), exact: true }); await expect(dialog.getByRole('button', { name: t('Refresh invitations'), exact: true })).toBeEnabled(); return dialog
  }
  try {
    await launch(true); let dialog = await manager()
    await dialog.locator('summary').filter({ hasText: 'Document sharing is stopped' }).click()
    await dialog.getByRole('combobox', { name: 'Reach', exact: true }).selectOption('0.0.0.0')
    await expect(dialog.getByRole('combobox', { name: 'Connection security', exact: true })).toHaveValue('https')
    await expect(dialog.getByRole('button', { name: 'Start document sharing', exact: true })).toBeDisabled()
    await dialog.getByLabel('Certificate hostname', { exact: true }).fill(tls.hostname)
    await dialog.getByLabel('Certificate file', { exact: true }).fill(tls.certificateFile)
    await dialog.getByLabel('Private key file', { exact: true }).fill(join(temporary, 'missing.key'))
    await dialog.getByRole('button', { name: 'Start document sharing', exact: true }).click()
    await expect(dialog.getByRole('alert').filter({ hasText: documentSharingHttpsFailed }).first()).toBeVisible()
    await expect(dialog).toContainText('Document sharing is stopped')
    await dialog.getByLabel('Private key file', { exact: true }).fill(tls.privateKeyFile)
    await dialog.getByRole('button', { name: 'Start document sharing', exact: true }).click(); await expect(dialog).toContainText('Document sharing is running')
    await page.screenshot({ path: info.outputPath('https-settings-dark.png') })
    await dialog.locator('summary').filter({ hasText: 'Document sharing is running' }).click()
    const form = dialog.getByRole('region', { name: 'Create invitation', exact: true })
    await form.getByLabel('Invitation name', { exact: true }).fill('Secure writer'); await form.getByLabel('Invitation access', { exact: true }).selectOption('write')
    await form.getByRole('button', { name: 'Create invitation', exact: true }).click()
    const link = await dialog.getByRole('region', { name: 'New invitation', exact: true }).getByRole('link').getAttribute('href')
    expect(link).toMatch(/^https:\/\/rove-share\.test:\d+\/share\/#/)
    const port = Number(new URL(link!).port), savedSettings = JSON.parse(await readFile(settings, 'utf8')), key = Object.keys(savedSettings).find(key => key.endsWith('-sharing'))!
    expect(savedSettings[key]).toEqual({ enabled: true, host: '0.0.0.0', port, https: { hostname: tls.hostname, certificateFile: tls.certificateFile, privateKeyFile: tls.privateKeyFile } })
    expect(JSON.stringify(savedSettings)).not.toContain('PRIVATE KEY'); expect(JSON.stringify(savedSettings)).not.toContain(new URL(link!).hash.slice(1))
    const address = Object.values(networkInterfaces()).flat().find(value => value?.family === 'IPv4' && !value.internal)?.address; expect(address).toBeDefined()
    const strict = await sharingHttpsRequest(port, tls.ca, tls.hostname, '/share/', {}, undefined, address); expect(strict.authorized).toBe(true)
    browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-proxy-server', '--host-resolver-rules=MAP ' + tls.hostname + ' ' + address, '--ignore-certificate-errors-spki-list=' + tls.spki] })
    const guest = await browser.newPage(); guest.on('pageerror', error => errors.push(error.message)); guest.on('dialog', dialog => { void dialog.accept() })
    await guest.goto(link!); await expect(guest.locator('.tiptap[contenteditable=true]')).toBeVisible()
    await guest.locator('.tiptap').click(); await guest.keyboard.press('Control+End'); await guest.keyboard.insertText(' Secure desktop invitation.')
    await expect.poll(() => readFile(join(root, path), 'utf8')).toContain('Secure desktop invitation.')
    await dialog.getByRole('button', { name: 'Close document panel', exact: true }).click()
    await app!.close(); app = undefined
    await expect(sharingHttpsRequest(port, tls.ca, tls.hostname)).rejects.toThrow()
    await launch(); dialog = await manager(); await expect(dialog).toContainText('Document sharing is running')
    const restartedSettings = JSON.parse(await readFile(settings, 'utf8')); expect(restartedSettings[key]).toEqual(savedSettings[key])
    await guest.goto(link!); await guest.reload(); await expect(guest.locator('.tiptap[contenteditable=true]')).toBeVisible()
    await guest.locator('.tiptap').click(); await guest.keyboard.press('Control+End'); await guest.keyboard.insertText(' After secure restart.')
    await expect.poll(() => readFile(join(root, path), 'utf8')).toContain('After secure restart.')
    restartedSettings.locale = { preference: 'zh' }; restartedSettings['ui-theme'] = { preference: 'light' }; await writeFile(settings, JSON.stringify(restartedSettings)); chinese = true
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(480, 600); win.setContentSize(520, 900) }))
    dialog = page.getByRole('dialog', { name: t('Share document'), exact: true })
    await dialog.locator('summary').filter({ hasText: t('Document sharing is running') }).click()
    expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await dialog.getByLabel(t('Certificate hostname'), { exact: true }).scrollIntoViewIfNeeded(); await page.screenshot({ path: info.outputPath('https-settings-chinese-light.png') })
    // A bad unsaved form and deleted key must never prevent stopping a listener.
    await dialog.getByLabel(t('Certificate hostname'), { exact: true }).fill('invalid/path'); await rm(tls.privateKeyFile)
    await dialog.getByRole('button', { name: t('Stop document sharing'), exact: true }).click(); await expect(dialog).toContainText(t('Document sharing is stopped'))
    await expect(sharingHttpsRequest(port, tls.ca, tls.hostname)).rejects.toThrow()
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    expect(errors).toEqual([])
    await writeFile(info.outputPath('owner.txt'), await readFile(join(root, path)))
    await writeFile(info.outputPath('result.json'), JSON.stringify({ errors, failedKeyRetry: true, desktopCreated: true, strictTls: strict.authorized, hostname: tls.hostname, port, address,
      pathsOnly: true, noStoredBearer: true, retainedConfiguration: true, restartEditing: true, stoppedWithMissingKey: true,
      browserTrust: 'Isolated fixture SPKI pin only; no product exception or OS trust change.' }, null, 2))
  } catch (error) { if (page && !page.isClosed()) await page.screenshot({ path: info.outputPath('failure.png') }).catch(() => {}); throw error }
  finally { await browser?.close(); await app?.close(); await rm(temporary, { recursive: true, force: true }) }
})
