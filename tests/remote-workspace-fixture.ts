import { spawn } from 'node:child_process'
import { resolve, join } from 'node:path'
import { RemoteHostClient } from '../apps/desktop/electron/remote-host-client.js'
import { invokeHost } from '../apps/desktop/electron/native-host-request.js'

/** Start an independent compiled Host; its credential-bearing stdout never enters test diagnostics. */
export async function remoteWorkspaceHost(root: string, extra: Record<string, string> = {}, application = process.env.ROVE_TEST_SOURCE_APPLICATION) {
  const env: NodeJS.ProcessEnv = { ...process.env, ROVE_WORKSPACE: root, ROVE_DATA_HOME: join(root, '.rove-data'), ROVE_SETTINGS_PATH: join(root, '.rove-data/settings.json'), SHELL: '/bin/bash' }
  for (const key of ['ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_CONFIG', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_PROFILE', 'ROVE_SESSION_ID', 'ROVE_MODEL', 'ROVE_PROVIDER', 'ROVE_BASE_URL', 'ROVE_API_KEY']) delete env[key]
  Object.assign(env, extra)
  const command = application
    ? [resolve('tests/remote-workspace-host-process.mjs'), resolve(application)]
    : [resolve('scripts/remote-host.mjs'), '--port', '0']
  const child = spawn(process.execPath, command, { env, stdio: ['ignore', 'pipe', 'pipe'] })
  let diagnostics = ''
  child.stderr.on('data', data => { diagnostics = (diagnostics + data).slice(-24000) })
  const exit = new Promise<void>((done, reject) => { child.once('error', reject); child.once('exit', () => done()) })
  let client: RemoteHostClient | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  const stop = async () => {
    client?.disconnect()
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM')
    const deadline = setTimeout(() => child.kill('SIGKILL'), 10000)
    try { await exit } finally { clearTimeout(deadline) }
  }
  try {
    const loginUrl = await new Promise<string>((done, reject) => {
      let output = ''
      timer = setTimeout(() => reject(new Error(`Remote startup timed out: ${diagnostics}`)), 20000)
      child.stdout.on('data', data => {
        output += data
        const login = /Sign in with the original Harness session: (http:\/\/[^\s]+)/.exec(output)?.[1]
        if (login) { clearTimeout(timer); done(login) }
      })
      exit.then(() => reject(new Error(`Remote Host exited: ${diagnostics}`)), reject)
    })
    client = await RemoteHostClient.connect(loginUrl)
    return { loginUrl, root, info: client.info, stop,
      async crash() { client?.disconnect(); child.kill('SIGKILL'); await exit },
      invoke: (channel: string, ...args: unknown[]) => invokeHost(client!, undefined, channel, ...args),
      diagnostics: () => diagnostics,
    }
  } catch (error) { await stop(); throw error }
  finally { clearTimeout(timer) }
}
