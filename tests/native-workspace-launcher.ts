import { expect, _electron as electron } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdir, realpath } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { registryFixture } from './registry-fixture.js'
import { nativePickerEnvironment } from './native-picker-fixture.js'
import { waitForNativeStartup } from './native-startup.js'

const require = createRequire(resolve('apps/desktop/package.json'))

/** Install once, then exercise the same native journeys through the independent application entry. */
export async function nativeWorkspaceLauncher(root: string, managed: boolean, options: { linuxDisplay?: 'x11' | 'wayland'; executable?: string } = {}) {
  const registry = managed && !options.executable ? await registryFixture(root) : undefined
  const picker = await nativePickerEnvironment(root)
  const base: NodeJS.ProcessEnv = { ...process.env, SHELL: '/bin/bash', ROVE_MODEL: '', ...picker }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_WORKSPACE', 'ROVE_SESSION_ID', 'ROVE_DATA_HOME', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_DEV', 'ROVE_CONFIG_PATCH', 'ROVE_RUNTIME_DIR']) delete base[key]
  if (registry) base.ROVE_RUNTIME_DIR = registry.runtime
  let applicationPath = resolve(process.env.ROVE_TEST_SOURCE_APPLICATION ?? 'apps/desktop')
  const nativeArguments = ['--disable-gpu', ...(options.linuxDisplay ? [`--ozone-platform=${options.linuxDisplay}`] : [])]
  try {
    if (registry) {
      const profile = join(root, 'bootstrap-profile'), project = join(root, 'bootstrap-project')
      await mkdir(project)
      const bootstrap = await electron.launch({ executablePath: require('electron'), args: [...nativeArguments, `--user-data-dir=${profile}`, applicationPath], env: { ...base, ROVE_WORKSPACE: project } })
      try {
        await expect((await bootstrap.firstWindow()).locator('.terminal-session')).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
        applicationPath = await realpath(join(profile, 'profiles/desktop/node_modules/@rove/desktop'))
      } finally { await bootstrap.close() }
    }
    return {
      async launch(workspace?: string, environment: NodeJS.ProcessEnv = {}) {
        const app = await electron.launch({ executablePath: options.executable ?? require('electron'),
          args: [...nativeArguments, `--user-data-dir=${join(root, 'profile')}`, ...(options.executable ? [] : [applicationPath])],
          chromiumSandbox: options.executable ? true : undefined, cwd: managed ? root : undefined,
          env: { ...base, ...environment, ...(workspace ? { ROVE_WORKSPACE: workspace } : {}) } })
        try {
          if (registry) expect(await app.evaluate(({ app }) => app.getAppPath())).toBe(applicationPath)
          if (options.executable) expect(await app.evaluate(({ app }) => app.isPackaged)).toBe(true)
          await waitForNativeStartup(await app.firstWindow(), 60000)
          return app
        } catch (error) { await app.close(); throw error }
      },
      async close() { await registry?.close() },
    }
  } catch (error) { await registry?.close(); throw error }
}
