import { test, expect, _electron as electron } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { tmpdir } from 'node:os'
import { languageSnapshot } from '../apps/desktop/electron/locale.js'

const require = createRequire(resolve('apps/desktop/package.json'))

test('the original package manager translates live without overwriting YAML or target-version drafts', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-manager-locale-'))
  const main = join(root, 'main.cjs')
  await writeFile(main, `const {app,BrowserWindow}=require('electron');
    app.whenReady().then(()=>new BrowserWindow({webPreferences:{contextIsolation:true}}).loadURL('about:blank'));
    app.on('window-all-closed',()=>app.quit());`)
  const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE
  const app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, main], env })
  try {
    const page = await app.firstWindow()
    const payloads = Object.fromEntries(['en', 'zh'].map(id => {
      const value = languageSnapshot(id)
      return [id, { id: value.id, messages: value.desktop, rove: value.messages, capabilities: { coreProfile: true } }]
    }))
    await page.addInitScript(payloads => {
      let id = 'en', listener: (() => void) | undefined, profileReads = 0
      const profile = { revision: 0, source: '[]', draft: '[]', path: '/fixture/cordis.patch.yml' }
      Object.assign(window, {
        setFixtureLocale: (next: string) => { id = next; listener?.() },
        fixtureProfileReads: () => profileReads,
        dshDesktop: {
          locale: async () => payloads[id], onLocaleChanged: (next: () => void) => { listener = next; return () => { listener = undefined } },
          plugins: { list: async () => [{ name: '@example/plugin', version: '1.0.0' }], progress: async () => ({
            operation: 'Apply core configuration', message: { key: 'Apply core configuration', values: {} },
            phase: 'completed', startedAt: 1000, finishedAt: 2000, output: 'RAW npm output stays unchanged',
          }) },
          profile: { read: async () => { profileReads++; return { ...profile } }, edit: async (_revision: number, source: string) => { profile.draft = source } },
        },
      })
    }, payloads)
    await page.goto(pathToFileURL(resolve('vendor/harness-desktop/renderer/plugin-manager.html')).href)
    const source = page.locator('#profile-source')
    await expect(source).toHaveValue('[]')
    await expect.poll(() => page.evaluate(() => (window as unknown as { fixtureProfileReads(): number }).fixtureProfileReads())).toBe(2)
    await source.fill('# Keep my draft\n[]')
    const version = page.locator('input[data-package]')
    await version.fill('2.0.0-beta.1')
    await page.evaluate(() => (window as unknown as { setFixtureLocale(id: string): void }).setFixtureLocale('zh'))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await expect(page.locator('#open-core-profile')).toHaveText('核心配置')
    await expect(page.locator('#profile-state')).toHaveText('未保存的修改。')
    await expect(source).toHaveValue('# Keep my draft\n[]')
    await expect(version).toHaveValue('2.0.0-beta.1')
    await expect(page.locator('#progress-title')).toHaveText('应用核心配置')
    await expect(page.locator('#progress-output')).toHaveText('RAW npm output stays unchanged')
    expect(await page.evaluate(() => (window as unknown as { fixtureProfileReads(): number }).fixtureProfileReads())).toBe(2)
    await page.screenshot({ path: test.info().outputPath('manager-zh.png') })
    await page.evaluate(() => (window as unknown as { setFixtureLocale(id: string): void }).setFixtureLocale('en'))
    await expect(page.locator('#open-core-profile')).toHaveText('Core configuration')
    await expect(source).toHaveValue('# Keep my draft\n[]')
    await expect(version).toHaveValue('2.0.0-beta.1')
  } finally { await app.close(); await rm(root, { recursive: true, force: true }) }
})
