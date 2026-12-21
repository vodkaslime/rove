import test from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { cliInteractions } from '../../../tests/cli-interactions.mjs'

test('CLI language changes persist while commands and JSON remain stable without inference', { timeout: 25000 }, async t => {
  const f = await cliInteractions(t, { env: { LANG: 'en_US.UTF-8', LC_ALL: 'en_US.UTF-8' } })
  let mark = f.send('/language zh')
  await f.until('语言：zh', mark)
  mark = f.send('/help')
  await f.until('/language [en|zh]', mark)
  mark = f.send('/workspace')
  await f.until('"rootDir"', mark)
  assert.equal(f.requests.length, 0)
  await f.exit()
  const settingsPath = join(f.root, '.rove/settings.json')
  assert.equal(JSON.parse(await readFile(settingsPath, 'utf8')).locale.preference, 'zh')
  const exec = promisify(execFile)
  const help = await exec(process.execPath, [fileURLToPath(new URL('../dist/main.js', import.meta.url)), '--help'], {
    env: { ...process.env, ROVE_SETTINGS_PATH: settingsPath, LC_ALL: 'en_US.UTF-8' },
  })
  assert.match(help.stdout, /命令/)
  assert.match(help.stdout, /\/module create NAME/)
  assert.match(help.stdout, /ROVE_SETTINGS_PATH/)
  await mkdir(join(f.root, 'help-only'), { recursive: true })
  const other = join(f.root, 'help-only/settings.json')
  await writeFile(other, '{}')
  const detected = await exec(process.execPath, [fileURLToPath(new URL('../dist/main.js', import.meta.url)), '--help'], {
    env: { ...process.env, ROVE_SETTINGS_PATH: other, LC_ALL: 'zh_CN.UTF-8' },
  })
  assert.match(detected.stdout, /命令/)
  await writeFile(other, JSON.stringify({ locale: { preference: 'en' } }))
  const english = await exec(process.execPath, [fileURLToPath(new URL('../dist/main.js', import.meta.url)), '--help'], {
    env: { ...process.env, ROVE_SETTINGS_PATH: other, LC_ALL: 'zh_CN.UTF-8' },
  })
  assert.match(english.stdout, /Commands:/)
})
