import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { DesktopProjectManager, verifySeedIntegrity, type DesktopProjectHooks } from '@rove/harness-desktop/project-manager'
import { resolveDesktopPaths } from '@rove/harness-desktop/paths'
import { DesktopHostProcess } from '@rove/harness-desktop/host-process'
import { parseDesktopRelease } from '@rove/harness-desktop/release'
import { readManagedHostOptions, withManagedRemoteHost, type ManagedRemoteHostControl } from './remote-host-process.js'
import { profileMigrationHooks } from './profile-migration.js'
import { desktopApplicationVersion } from './remote-host-info.js'

/** Validate the bundled runtime and hold the original controller around an installer operation. */
export async function withRemoteHostInstallation<T>(runtime: string, input: unknown, output: (text: string) => void,
  operation: (installation: { manager: DesktopProjectManager; control: ManagedRemoteHostControl; seed: string;
    hooks(beforeStop?: () => Promise<void>): DesktopProjectHooks }) => Promise<T>) {
  if (!input || typeof input !== 'object') throw new Error('Choose a remote project and Host data directory.')
  const home = Reflect.get(input, 'home')
  if (typeof home !== 'string') throw new Error('Choose a remote Host data directory.')
  const options = await readManagedHostOptions({ workspace: Reflect.get(input, 'workspace'), home })
  const paths = resolveDesktopPaths(options.home)
  const seed = join(runtime, 'seed')
  verifySeedIntegrity(seed)
  const release = parseDesktopRelease(JSON.parse(await readFile(join(seed, 'desktop-release.json'), 'utf8')))
  if (release.version !== desktopApplicationVersion) throw new Error('The installer and offline Host release versions differ.')
  const platform = JSON.parse(await readFile(join(seed, 'executables.json'), 'utf8')) as { platform: string; architecture: string }
  if (platform.platform !== process.platform || platform.architecture !== process.arch) throw new Error('The remote Host runtime does not match this operating system and CPU.')
  if (process.versions.node !== release.nodeVersion) throw new Error('Use the Node executable supplied with this remote Host release.')
  const pnpm = JSON.parse(await readFile(join(runtime, 'pnpm/package.json'), 'utf8')) as { version: string }
  if (pnpm.version !== release.pnpmVersion) throw new Error('The bundled package manager does not match this release.')
  const executables = { node: process.execPath, pnpm: join(runtime, 'pnpm/bin/pnpm.mjs') }
  // An admitted original package transaction owns completion and crash recovery.
  // The SSH channel is not allowed to turn a partial profile into an active one.
  return withManagedRemoteHost({ ...options, profileDir: paths.profile }, async control => {
    const manager = new DesktopProjectManager(paths, executables, output)
    const hooks = (beforeStop?: () => Promise<void>): DesktopProjectHooks => ({
      ...profileMigrationHooks,
      async healthCheck(projectDir) {
        await beforeStop?.()
        const active = await control.status()
        await control.stop()
        output('Checking the candidate Host…\n')
        let failure: unknown
        const probe = new DesktopHostProcess(executables.node, projectDir)
        try {
          const resolve = createRequire(join(projectDir, 'package.json'))
          const startup = pathToFileURL(join(dirname(resolve.resolve('@rove/desktop/host')), 'application-data-startup.js')).href
          const { prepareDesktopApplicationData } = await import(startup) as typeof import('./application-data-startup.js')
          const data = await prepareDesktopApplicationData({ userData: control.options.home, workspace: control.options.workspace, recent: [] })
          process.env.ROVE_WORKSPACE = control.options.workspace
          process.env.ROVE_DATA_HOME = data.home
          process.env.ROVE_SETTINGS_PATH = join(control.options.home, 'settings.json')
          await probe.start()
        } catch (error) { failure = error }
        finally { await probe.stop() }
        if (active) {
          try { await control.start() }
          catch (error) { if (failure) throw new AggregateError([failure, error], 'The candidate failed and the previous Host could not restart.'); throw error }
        }
        if (failure) throw failure
      },
      async beforeActivate() { await beforeStop?.(); output('Activating the checked Host…\n'); await control.stop() },
      async afterActivate() { await control.start() },
    })
    return operation({ manager, control, seed, hooks })
  }, AbortSignal.timeout(30 * 60 * 1000))
}

/** Install and launch a matching offline release through the original desktop transaction. */
export async function installRemoteHost(runtime: string, input: unknown, output: (text: string) => void) {
  return withRemoteHostInstallation(runtime, input, output, async ({ manager, control, seed, hooks }) => {
    const installed = await manager.applyRelease(seed, desktopApplicationVersion, hooks())
    const record = await control.start()
    if (record.info.applicationVersion !== desktopApplicationVersion) throw new Error('The active Host does not match the requested release.')
    return { installed, running: true, info: record.info, loginUrl: record.loginUrl }
  })
}
