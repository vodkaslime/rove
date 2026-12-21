import { test, expect } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { attachmentFixture } from './attachment-scenarios.js'
import { killRenderer, recoveredPage } from './renderer-recovery-scenarios.js'
import { moduleCrashFixture, crashModuleInstall, crashHost, crashClient } from './module-crash-fixture.js'

test('Chinese native pickers, updates and real renderer crash recovery retain the shell and exit cleanly', async () => {
  test.setTimeout(90000)
  let requests = 0, stderr = ''
  const f = await attachmentFixture(false, (_, response) => { requests++; response.writeHead(500).end() })
  await mkdir(join(f.root, 'profile'))
  await writeFile(join(f.root, 'profile/settings.json'), JSON.stringify({ locale: { preference: 'zh' } }))
  try {
    const page = await f.launch()
    f.app.process().stderr?.on('data', data => { stderr += data })
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    const terminal = await page.locator('.terminal-session').getAttribute('data-terminal-id')
    await page.locator('[data-composer-input]').fill('Keep my recovery draft · 保留原文')
    await page.evaluate(() => window.rove.client.flushStorage())
    await f.app.evaluate(({ dialog }) => {
      Object.assign(globalThis, { languageDialogs: [] })
      const capture = (options: unknown) => (globalThis as unknown as { languageDialogs: unknown[] }).languageDialogs.push(options)
      dialog.showOpenDialog = async (...args) => { capture(args.at(-1)); return { canceled: true, filePaths: [] } }
      dialog.showMessageBox = async (...args) => { capture(args.at(-1)); return { response: 0, checkboxChecked: false } }
      process.on('uncaughtExceptionMonitor', error => console.error('I18N_UNCAUGHT', error))
    })
    await page.evaluate(() => window.rove.modules.importFile())
    await f.app.evaluate(({ Menu }) => Menu.getApplicationMenu()!.getMenuItemById('rove-check-updates')!.click())
    const dialogs = () => f.app.evaluate(() => (globalThis as unknown as { languageDialogs: { title?: string; message?: string; buttons?: string[] }[] }).languageDialogs)
    await expect.poll(dialogs).toEqual(expect.arrayContaining([
      expect.objectContaining({ title: '导入已存模块源码' }),
      expect.objectContaining({ message: '此版本未配置自动更新源，请手动安装新版 Rove。' }),
    ]))
    const state = () => recoveredPage<{ lang: string; terminal?: string; draft?: string }>(f.app, `({
      lang: document.documentElement.lang,
      terminal: document.querySelector('.terminal-session[data-phase="ready"]')?.dataset.terminalId,
      draft: document.querySelector('[data-composer-input]')?.textContent,
    })`).catch(() => undefined)
    for (let crash = 0; crash < 2; crash++) {
      await killRenderer(f.app, true)
      await expect.poll(state).toEqual({ lang: 'zh-CN', terminal, draft: 'Keep my recovery draft · 保留原文' })
    }
    await expect.poll(dialogs).toEqual(expect.arrayContaining([
      expect.objectContaining({ title: 'Rove 界面已停止', buttons: ['重新加载界面', '保持窗口打开', '退出 Rove'] }),
    ]))
    const screenshot = await f.app.evaluate(async ({ BrowserWindow }) => (await BrowserWindow.getAllWindows()[0]!.webContents.capturePage()).toPNG().toString('base64'))
    await mkdir(test.info().outputPath(''), { recursive: true })
    await writeFile(test.info().outputPath('renderer-recovered-zh.png'), Buffer.from(screenshot, 'base64'))
    await f.stop()
    expect(stderr).not.toMatch(/I18N_UNCAUGHT|Cannot read properties of undefined|Uncaught Exception/)
    expect(requests).toBe(0)
  } finally { await f.close() }
})

test('retained module recovery copy switches live while source and saved recovery records remain unchanged', async () => {
  test.setTimeout(90000)
  let requests = 0
  const f = await attachmentFixture(false, (_, response) => { requests++; response.writeHead(500).end() })
  await mkdir(join(f.root, 'profile'))
  await writeFile(join(f.root, 'profile/settings.json'), JSON.stringify({ locale: { preference: 'zh' } }))
  try {
    const { draftId } = await moduleCrashFixture(f.root)
    await crashModuleInstall(f.root, 'after-activate', draftId)
    const page = await f.launch()
    await page.getByRole('button', { name: '模块', exact: true }).click()
    await page.locator('.module-library-list').getByRole('button').filter({ hasText: 'crash-module' }).click()
    const module = page.locator('.module-card').filter({ hasText: 'crash-module' })
    await expect(module.getByRole('status')).toContainText('已恢复安装中断后保存的文件')
    await expect(module.locator('.module-status')).toHaveText('已停用')
    const retained = await page.evaluate(id => window.rove.drafts.inspect(id), draftId)
    expect(retained.recovery).toContain('Recovered saved files')
    expect(retained.source).toBe(crashHost('new'))
    expect(retained.clientSource).toBe(crashClient('new'))
    await page.screenshot({ path: test.info().outputPath('module-recovery-zh.png') })
    await page.getByRole('button', { name: '设置', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: '中文', exact: true }).click()
    await page.getByRole('menuitem', { name: 'English', exact: true }).click()
    await page.keyboard.press('Escape')
    await expect(module.getByRole('status')).toContainText('Recovered saved files')
    expect(await page.evaluate(id => window.rove.drafts.inspect(id), draftId)).toEqual(retained)
    await module.getByRole('button', { name: 'Enable', exact: true }).click()
    await expect(module.locator('.module-status')).toHaveText('Running')
    await page.getByRole('navigation', { name: 'Application', exact: true }).getByRole('button', { name: 'Workspace', exact: true }).click()
    await expect(page.getByRole('region', { name: 'Recovered counter', exact: true })).toContainText('new')
    expect(requests).toBe(0)
  } finally { await f.close() }
})
