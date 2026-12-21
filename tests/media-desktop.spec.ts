import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createServer } from 'node:http'
import { waitForNativeStartup } from './native-startup.js'
import { selectModule } from './module-manager.js'
import { wave } from './media-fixtures.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import type { MediaSnapshot, PlaybackState } from '../packages/media/src/types.js'
const require = createRequire(resolve('apps/desktop/package.json'))

export async function moduleRpc<T>(page: Page, packageName: string, method: string, args: unknown = {}): Promise<T> {
  return page.evaluate(async ({ packageName, method, args }) => {
    const module = (await window.rove.state()).modules.find(item => item.packageName === packageName)!
    const rpcId = crypto.randomUUID()
    const response = await window.rove.remote.request(rpcId, '/api/dynamicCordisRunner/invoke', {
      type: 'client-request', rpcId, method: 'dynamicCordisRunner/invoke', payload: { args: { pluginId: module.pluginId, pluginRunId: module.runId, method, args } },
    }) as { result: { ok: boolean; value: { ok: boolean; value: { ok: boolean; value: T } } } }
    if (!response.result.ok || !response.result.value.ok || !response.result.value.value.ok) throw new Error(JSON.stringify(response))
    return response.result.value.value.value
  }, { packageName, method, args })
}

test('native media plays audio/video, composes moments and releases all owned playback', async () => {
  test.setTimeout(180000)
  const directory = await mkdtemp(join(tmpdir(), 'rove-media-desktop-')), workspace = join(directory, 'workspace'), profile = join(directory, 'profile')
  await mkdir(workspace); await mkdir(profile)
  await writeFile(join(profile, 'settings.json'), JSON.stringify({ locale: { preference: 'en' } }))
  const audio = join(workspace, 'Ambient.wav'), second = join(workspace, 'Second.wav'), video = join(workspace, 'Motion.webm'), captions = join(workspace, 'English.srt')
  await writeFile(audio, wave()); await writeFile(second, wave()); await writeFile(video, await readFile(resolve('tests/fixtures/media/motion.webm')))
  await writeFile(captions, '1\n00:00:01,000 --> 00:00:03,000\nFirst moment\n\n2\n00:00:06,000 --> 00:00:09,000\nA searchable idea')
  const env = Object.fromEntries(Object.entries(process.env).filter(([key, value]) => value !== undefined && !key.startsWith('ROVE_') && key !== 'ELECTRON_RUN_AS_NODE')) as Record<string, string>
  Object.assign(env, { ROVE_WORKSPACE: workspace, ROVE_DATA_HOME: join(directory, 'data'), ROVE_MODEL: '', ...(process.platform === 'win32' ? {} : { SHELL: '/bin/bash' }) })
  let app: ElectronApplication | undefined, page: Page | undefined, stderr = ''
  const errors: string[] = []
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr += String(chunk) })
    page = await app.firstWindow(); page.setDefaultTimeout(12000); page.on('pageerror', error => errors.push(error.message))
    await waitForNativeStartup(page, 60000)
  }
  const view = () => page!.locator('.rove-media'), native = () => page!.locator('video.media-native')
  const rpc = <T,>(method: string, args: unknown = {}) => moduleRpc<T>(page!, '@rove/media', method, args)
  const snapshot = () => rpc<MediaSnapshot>('snapshot')
  const command = (command: unknown) => rpc<PlaybackState>('command', { command })
  const open = async (enable = false) => { await selectModule(page!, 'Media player'); if (enable) await page!.getByRole('button', { name: 'Enable', exact: true }).click(); await page!.getByRole('button', { name: 'Open view', exact: true }).click(); await expect(view()).toBeVisible() }
  const server = createServer((request, response) => { const bytes = wave(); response.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': bytes.length }); response.end(bytes) })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  try {
    await launch(); await open(true)
    await expect(view()).toContainText('A little room to watch and listen.')
    await view().getByLabel('Choose media files', { exact: true }).setInputFiles([audio, second, video])
    await expect.poll(() => native().evaluate((node: HTMLVideoElement) => node.currentTime)).toBeGreaterThan(.3)
    await view().getByRole('button', { name: 'Pause media', exact: true }).click()
    await expect.poll(() => native().evaluate((node: HTMLVideoElement) => node.paused)).toBe(true)
    let state = await snapshot()
    expect(state.library.items).toHaveLength(3)
    expect(state.library.items[0]!.source).toEqual({ kind: 'file', path: audio })
    const id = state.library.items[0]!.id, videoId = state.library.items[2]!.id
    expect((await command({ type: 'seek', position: 4 })).position).toBeCloseTo(4, 1)
    await view().getByLabel('Playback speed', { exact: true }).selectOption('1.5')
    await expect.poll(() => native().evaluate((node: HTMLVideoElement) => node.playbackRate)).toBe(1.5)
    await view().getByRole('button', { name: 'Mute media', exact: true }).click()
    await expect.poll(() => native().evaluate((node: HTMLVideoElement) => node.muted)).toBe(true)
    await view().getByRole('button', { name: 'Subtitles', exact: true }).click()
    await view().getByLabel('Choose subtitle file', { exact: true }).setInputFiles(captions)
    await view().getByLabel('Search subtitles', { exact: true }).fill('searchable')
    await view().getByRole('button', { name: /A searchable idea/ }).click()
    await expect.poll(() => native().evaluate((node: HTMLVideoElement) => node.currentTime)).toBeCloseTo(6, 1)
    await view().getByLabel('Subtitle offset (seconds)', { exact: true }).fill('0.5')
    await expect.poll(async () => (await snapshot()).players[0]?.state.subtitleOffset).toBe(.5)
    await view().getByRole('button', { name: 'Close panel', exact: true }).click()
    await command({ type: 'loop', start: 2, end: 3 }); await command({ type: 'play' })
    await page!.waitForTimeout(1800)
    expect(await native().evaluate((node: HTMLVideoElement) => node.currentTime)).toBeLessThan(3.4)
    await command({ type: 'pause' })
    await view().getByRole('button', { name: 'Save media bookmark', exact: true }).click()
    await page!.getByRole('textbox', { name: 'Bookmark name', exact: true }).fill('Loop to remember')
    await page!.getByRole('button', { name: 'Save bookmark', exact: true }).click()
    await expect(page!.getByRole('dialog')).toHaveCount(0)
    expect((await snapshot()).library.items[0]!.bookmarks[0]).toMatchObject({ name: 'Loop to remember', start: 2, end: 3 })
    await page!.screenshot({ path: test.info().outputPath('audio-dark.png') })
    await command({ type: 'clearLoop' })
    await command({ type: 'select', mediaId: videoId, play: true })
    await expect.poll(() => native().evaluate((node: HTMLVideoElement) => node.videoWidth)).toBe(320)
    await expect.poll(() => native().evaluate((node: HTMLVideoElement) => node.getVideoPlaybackQuality().totalVideoFrames)).toBeGreaterThan(3)
    await command({ type: 'pause' }); expect((await command({ type: 'seek', position: 7 })).position).toBeCloseTo(7, 1)
    await view().getByRole('button', { name: 'Fullscreen', exact: true }).click()
    await expect.poll(() => page!.evaluate(() => !!document.fullscreenElement)).toBe(true)
    await view().getByRole('button', { name: 'Fullscreen', exact: true }).click()
    await page!.screenshot({ path: test.info().outputPath('video-dark.png') })
    if (await page!.evaluate(() => document.pictureInPictureEnabled)) {
      await command({ type: 'play' })
      await view().getByRole('button', { name: 'Picture in picture', exact: true }).click()
      await expect.poll(() => page!.evaluate(() => !!document.pictureInPictureElement)).toBe(true)
      await selectModule(page!, 'Media player')
      expect(await native().evaluate((node: HTMLVideoElement) => node.paused)).toBe(false)
      await page!.evaluate(() => document.exitPictureInPicture())
      await expect.poll(() => native().evaluate((node: HTMLVideoElement) => node.paused)).toBe(true)
      await open()
    }
    await command({ type: 'select', mediaId: id, play: false })
    const secondId = state.library.items[1]!.id
    expect((await command({ type: 'next' })).mediaId).toBe(secondId)
    expect((await command({ type: 'next' })).mediaId).toBe(videoId)
    expect((await command({ type: 'previous' })).mediaId).toBe(secondId)
    expect((await command({ type: 'previous' })).mediaId).toBe(id)
    const configure = async (patch: unknown) => rpc('configure', { patch, revision: (await snapshot()).settingsRevision })
    await configure({ shuffle: true, repeat: 'off' }); await command({ type: 'select', mediaId: id, play: false })
    const seen = new Set([id])
    for (let index = 0; index < 2; index++) {
      const current = (await snapshot()).players[0]!.state.mediaId
      await command({ type: 'seek', position: 11.9 }); await command({ type: 'play' })
      await expect.poll(async () => (await snapshot()).players[0]!.state.mediaId).not.toBe(current)
      await command({ type: 'pause' })
      const next = (await snapshot()).players[0]!.state.mediaId!
      expect(seen.has(next)).toBe(false); seen.add(next)
    }
    await command({ type: 'seek', position: 11.9 }); await command({ type: 'play' })
    await expect.poll(() => native().evaluate((node: HTMLVideoElement) => node.ended)).toBe(true)
    await configure({ shuffle: false, repeat: 'one' }); await command({ type: 'select', mediaId: id, position: 11.9, play: true })
    await expect.poll(() => native().evaluate((node: HTMLVideoElement) => node.currentTime)).toBeLessThan(2)
    await command({ type: 'pause' })
    await configure({ repeat: 'all' }); await command({ type: 'select', mediaId: videoId, position: 11.9, play: true })
    await expect.poll(async () => (await snapshot()).players[0]!.state.mediaId).toBe(id)
    await command({ type: 'pause' }); await configure({ repeat: 'off' })
    await view().focus(); await page!.keyboard.press('k')
    await expect.poll(() => native().evaluate((node: HTMLVideoElement) => node.paused)).toBe(false)
    await page!.keyboard.press('k'); await expect.poll(() => native().evaluate((node: HTMLVideoElement) => node.paused)).toBe(true)
    await command({ type: 'select', mediaId: id, position: 4, play: true })
    await selectModule(page!, 'Memos')
    await expect(page!.locator('.media-mini')).toBeVisible()
    await expect.poll(() => native().evaluate((node: HTMLVideoElement) => node.paused)).toBe(false)
    await page!.getByRole('button', { name: 'Enable', exact: true }).click()
    await open(); await command({ type: 'pause' })
    await view().getByRole('button', { name: 'Save moment to Memos', exact: true }).click()
    await page!.getByRole('textbox', { name: 'Moment note', exact: true }).fill('A note that should be discarded')
    await page!.getByRole('button', { name: 'Cancel', exact: true }).click()
    expect((await moduleRpc<{ items: unknown[] }>(page!, '@rove/memo', 'snapshot')).items).toHaveLength(0)
    await command({ type: 'seek', position: 4 }); await command({ type: 'play' })
    await view().getByRole('button', { name: 'Save moment to Memos', exact: true }).click()
    await command({ type: 'seek', position: 9 })
    await page!.getByRole('textbox', { name: 'Moment note', exact: true }).fill('Keep this media idea')
    await page!.getByRole('button', { name: 'Create memo', exact: true }).click()
    await expect(page!.getByRole('dialog')).toHaveCount(0)
    const memo = (await moduleRpc<{ items: { source: unknown }[] }>(page!, '@rove/memo', 'snapshot')).items[0]!
    expect(memo.source).toMatchObject({ kind: 'media', mediaId: id })
    expect((memo.source as { start: number }).start).toBeGreaterThanOrEqual(4)
    expect((memo.source as { start: number }).start).toBeLessThan(6)
    await command({ type: 'pause' })
    await selectModule(page!, 'Memos'); await page!.getByRole('button', { name: 'Open view', exact: true }).click()
    await page!.locator('.memo-source-chip').click(); await page!.getByRole('button', { name: 'Open source', exact: true }).click()
    await expect(view()).toBeVisible()
    await page!.getByRole('button', { name: 'Search Rove', exact: true }).click()
    const search = page!.locator('dialog[data-application-search]')
    await search.getByRole('combobox', { name: 'Search query', exact: true }).fill('Loop to remember')
    await expect(search).toContainText('Loop to remember')
    await page!.keyboard.press('Enter'); await expect(search).not.toBeVisible()
    await expect(view().getByRole('button', { name: 'Clear loop', exact: true })).toBeVisible()
    await command({ type: 'clearLoop' })
    await mkdir(join(workspace, 'Notes'))
    const documentPath = join(workspace, 'Notes/moment.rove.json')
    await writeFile(documentPath, JSON.stringify({ format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Listening notes', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), tags: [], properties: {}, blocks: [{ id: 'moment', type: 'rove.media-reference', props: { mediaReference: { root: workspace, mediaId: id, title: 'Ambient.wav', start: 3, end: 5 } }, content: [{ type: 'text', text: 'Ambient.wav · 0:03–0:05', styles: {} }] }] }))
    await selectModule(page!, 'Text editor'); await page!.getByRole('button', { name: 'Enable', exact: true }).click(); await page!.getByRole('button', { name: 'Open view', exact: true }).click()
    await expect(page!.locator('[data-module-block="rove.media-reference"]')).toContainText('Ambient.wav')
    await page!.getByRole('button', { name: 'Open media moment', exact: true }).click()
    await expect(view()).toBeVisible(); await expect.poll(() => native().evaluate((node: HTMLVideoElement) => node.currentTime)).toBeCloseTo(3, 1)
    await command({ type: 'clearLoop' })
    await view().getByRole('button', { name: 'Playback queue', exact: true }).click()
    await view().locator('.media-queue-row').first().getByRole('button', { name: 'Move media later', exact: true }).click()
    await expect.poll(async () => (await snapshot()).library.queue[1]).toBe(id)
    await view().getByRole('button', { name: 'Close panel', exact: true }).click()
    await command({ type: 'seek', position: 5 }); await command({ type: 'pause' })
    await app!.close(); app = undefined
    await launch(); await open()
    await expect.poll(() => native().evaluate((node: HTMLVideoElement) => node.readyState)).toBeGreaterThanOrEqual(1)
    await expect.poll(() => native().evaluate((node: HTMLVideoElement) => node.currentTime)).toBeCloseTo(5, 1)
    expect(await native().evaluate((node: HTMLVideoElement) => node.paused)).toBe(true)
    expect((await snapshot()).library.items[0]!.id).toBe(id)
    const address = server.address() as { port: number }
    await view().getByRole('button', { name: 'Open media URL', exact: true }).click()
    await page!.getByRole('textbox', { name: 'Direct media URL', exact: true }).fill(`http://127.0.0.1:${address.port}/stream`)
    await page!.getByRole('button', { name: 'Open media', exact: true }).click()
    await expect(page!.getByRole('dialog')).toHaveCount(0)
    await expect.poll(() => native().evaluate((node: HTMLVideoElement) => node.currentTime)).toBeGreaterThan(.2)
    await expect(view().locator('.media-audio-art')).toBeVisible()
    const module = (await page!.evaluate(() => window.rove.state())).modules.find(item => item.packageName === '@rove/media')!
    await page!.evaluate(name => window.rove.modules.remove(name), module.name)
    await expect(native()).toHaveCount(0); await expect(page!.locator('.media-mini')).toHaveCount(0)
    await expect(page!.locator('style[data-rove-media]')).toHaveCount(0)
    await selectModule(page!, 'Text editor'); await page!.getByRole('button', { name: 'Open view', exact: true }).click()
    await expect(page!.locator('[data-preserved-block]')).toContainText('Ambient.wav · 0:03–0:05')
    await open(true)
    expect((await snapshot()).library.items).toHaveLength(4)
    await expect.poll(() => native().evaluate((node: HTMLVideoElement) => node.paused)).toBe(true)
    await command({ type: 'select', mediaId: videoId, play: false })
    const corrupt = join(workspace, 'Unsupported.mp4'); await writeFile(corrupt, 'not an MP4')
    await view().getByLabel('Choose media files', { exact: true }).setInputFiles(corrupt)
    await expect(view().getByRole('alert')).toContainText('Playback or media action failed.')
    await command({ type: 'select', mediaId: videoId, play: false })
    await expect(view().getByRole('alert')).toHaveCount(0)
    for (const file of ['tone.mp3', 'tone.m4a', 'motion.mp4']) {
      await view().getByLabel('Choose media files', { exact: true }).setInputFiles(resolve('tests/fixtures/media', file))
      await expect(view().locator('.media-heading strong')).toHaveText(file)
      await expect.poll(() => native().evaluate((node: HTMLVideoElement) => node.currentTime)).toBeGreaterThan(.2)
      if (file.endsWith('.mp4')) expect(await native().evaluate((node: HTMLVideoElement) => node.videoWidth)).toBe(320)
      else await expect(view().locator('.media-audio-art')).toBeVisible()
      await command({ type: 'pause' }); expect((await command({ type: 'seek', position: 3 })).position).toBeCloseTo(3, 1)
    }
    await view().getByRole('button', { name: 'Playback queue', exact: true }).click()
    await view().getByRole('button', { name: 'Clear queue', exact: true }).click()
    await expect.poll(async () => (await snapshot()).library.queue.length).toBe(0)
    await expect(native()).not.toHaveAttribute('src')
    await command({ type: 'select', mediaId: videoId, play: false })
    await view().getByRole('button', { name: 'Close panel', exact: true }).click()
    await app!.close(); app = undefined
    const settings = JSON.parse(await readFile(join(profile, 'settings.json'), 'utf8'))
    await writeFile(join(profile, 'settings.json'), JSON.stringify({ ...settings, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await launch()
    await page!.getByRole('button', { name: zh['Modules'], exact: true }).click()
    await page!.getByRole('navigation', { name: zh['Choose a module'], exact: true }).getByRole('button').filter({ has: page!.getByText(zh['Media player'], { exact: true }) }).click()
    await page!.getByRole('button', { name: zh['Open view'], exact: true }).click()
    await expect(view()).toBeVisible()
    await page!.setViewportSize({ width: 1100, height: 740 })
    await view().getByRole('button', { name: zh['Player settings'], exact: true }).click()
    await expect(view()).toContainText(zh['Playback speed'])
    expect(await view().evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await page!.screenshot({ path: test.info().outputPath('player-light-zh-narrow.png') })
    expect(errors).toEqual([])
  } catch (error) { if (page && !page.isClosed()) { await page.screenshot({ path: test.info().outputPath('failure.png') }).catch(() => {}); await writeFile(test.info().outputPath('state.json'), JSON.stringify({ text: await view().textContent().catch(() => ''), snapshot: await snapshot().catch(String), errors }, null, 2)) }; throw error }
  finally { await writeFile(test.info().outputPath('desktop.log'), stderr); try { await app?.close() } finally { server.close(); await rm(directory, { recursive: true, force: true }) } }
})

test('independent native windows isolate media identities and control while sharing preferences', async () => {
  test.setTimeout(90000)
  const directory = await mkdtemp(join(tmpdir(), 'rove-media-windows-')), firstRoot = join(directory, 'first'), secondRoot = join(directory, 'second'), profile = join(directory, 'profile')
  await mkdir(firstRoot); await mkdir(secondRoot); await mkdir(profile)
  await writeFile(join(profile, 'settings.json'), JSON.stringify({ locale: { preference: 'en' } }))
  await writeFile(join(firstRoot, 'First.wav'), wave(30)); await writeFile(join(secondRoot, 'Second.wav'), wave(30))
  const env = Object.fromEntries(Object.entries(process.env).filter(([key, value]) => value !== undefined && !key.startsWith('ROVE_') && key !== 'ELECTRON_RUN_AS_NODE')) as Record<string, string>
  Object.assign(env, { ROVE_WORKSPACE: firstRoot, ROVE_DATA_HOME: join(directory, 'data'), ROVE_MODEL: '', ...(process.platform === 'win32' ? {} : { SHELL: '/bin/bash' }) })
  const app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
  const errors: string[] = []
  try {
    const first = await app.firstWindow(); await waitForNativeStartup(first, 60000)
    const opening = app.waitForEvent('window'); await first.evaluate(path => window.rove.workspaces.openWindow(path), secondRoot); const second = await opening
    await waitForNativeStartup(second, 60000)
    for (const [page, path] of [[first, join(firstRoot, 'First.wav')], [second, join(secondRoot, 'Second.wav')]] as const) {
      page.on('pageerror', error => errors.push(error.message))
      await selectModule(page, 'Media player')
      const enable = page.getByRole('button', { name: 'Enable', exact: true }); if (await enable.count()) await enable.click()
      await page.getByRole('button', { name: 'Open view', exact: true }).click()
      await writeFile(test.info().outputPath(path.includes('First.wav') ? 'first-info.json' : 'second-info.json'), JSON.stringify(await moduleRpc(page, '@rove/media', 'info'), null, 2))
      await page.getByLabel('Choose media files', { exact: true }).setInputFiles(path)
      await expect.poll(() => page.locator('video.media-native').evaluate((node: HTMLVideoElement) => node.currentTime)).toBeGreaterThan(.2)
    }
    const a = await moduleRpc<MediaSnapshot>(first, '@rove/media', 'snapshot'), b = await moduleRpc<MediaSnapshot>(second, '@rove/media', 'snapshot')
    expect(a.library.items.map(item => item.name)).toEqual(['First.wav']); expect(b.library.items.map(item => item.name)).toEqual(['Second.wav'])
    expect(a.players).toHaveLength(1); expect(b.players).toHaveLength(1)
    await expect(moduleRpc(first, '@rove/media', 'command', { playerId: b.players[0]!.id, command: { type: 'pause' } })).rejects.toThrow('unavailable')
    await moduleRpc(first, '@rove/media', 'command', { command: { type: 'pause' } })
    expect(await first.locator('video.media-native').evaluate((node: HTMLVideoElement) => node.paused)).toBe(true)
    expect(await second.locator('video.media-native').evaluate((node: HTMLVideoElement) => node.paused)).toBe(false)
    await moduleRpc(first, '@rove/media', 'configure', { patch: { rate: 1.25 }, revision: a.settingsRevision })
    await expect.poll(() => second.locator('video.media-native').evaluate((node: HTMLVideoElement) => node.playbackRate)).toBe(1.25)
    const current = await moduleRpc<MediaSnapshot>(second, '@rove/media', 'snapshot')
    await moduleRpc(second, '@rove/media', 'configure', { patch: { backgroundAudio: false }, revision: current.settingsRevision })
    await selectModule(second, 'Media player')
    await expect.poll(() => second.locator('video.media-native').evaluate((node: HTMLVideoElement) => node.paused)).toBe(true)
    const module = (await first.evaluate(() => window.rove.state())).modules.find(item => item.packageName === '@rove/media')!
    await first.evaluate(name => window.rove.modules.remove(name), module.name)
    await expect(first.locator('video.media-native')).toHaveCount(0)
    expect((await moduleRpc<MediaSnapshot>(second, '@rove/media', 'snapshot')).library.items[0]!.name).toBe('Second.wav')
    expect(errors).toEqual([])
  } catch (error) {
    for (const [index, page] of app.windows().entries()) {
      await page.screenshot({ path: test.info().outputPath('window-' + index + '.png') }).catch(() => {})
      await writeFile(test.info().outputPath('window-' + index + '.json'), JSON.stringify({ state: await page.evaluate(() => window.rove.state()).catch(String), text: await page.locator('body').innerText().catch(String), errors }, null, 2))
    }
    throw error
  } finally { await app.close(); await rm(directory, { recursive: true, force: true }) }
})
