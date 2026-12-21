import { readRemotePluginMutation, type RemotePluginResult } from './remote-plugin-types.js'
import { withRemoteHostInstallation } from './remote-host-install.js'
import { desktopApplicationVersion } from './remote-host-info.js'
import { RemoteHostClient } from './remote-host-client.js'
import { invokeHost } from './native-host-request.js'
import { CoreProfileEditor, type CoreProfileSnapshot } from './core-profile.js'

/** Package mutations outlive their SSH reader and retain the original stage/check/activate owner. */
export async function manageRemoteHostPlugins(runtime: string, input: unknown, output: (text: string) => void): Promise<RemotePluginResult | { profile: CoreProfileSnapshot }> {
  if (!input || typeof input !== 'object') throw new Error('Choose a managed SSH project.')
  const action = Reflect.get(input, 'action')
  if (action !== 'plugins-list' && action !== 'plugins-mutate' && action !== 'profile-read') throw new Error('Choose a plugin package operation.')
  const mutation = action === 'plugins-mutate' ? readRemotePluginMutation(Reflect.get(input, 'mutation')) : undefined
  const expected = Reflect.get(input, 'expectedInstanceId')
  if (expected !== undefined && (typeof expected !== 'string' || !expected || /[\u0000-\u001f]/.test(expected))) throw new Error('Invalid remote Host identity.')
  return withRemoteHostInstallation(runtime, input, output, async ({ manager, control, hooks }) => {
    // Package commands never silently upgrade the application or install a new profile.
    if (manager.releaseVersion() !== desktopApplicationVersion) throw new Error('Reconnect with the matching remote Host release before managing its plugins.')
    const editor = new CoreProfileEditor(control.options.profileDir!)
    const profile = (): CoreProfileSnapshot => {
      const { path, revision, source } = editor.reload()
      return { path, revision, source }
    }
    if (action === 'profile-read') return { profile: profile() }
    const current = await control.status()
    if (mutation && (current ? expected !== current.info.instanceId : expected !== undefined)) {
      throw new Error('The remote Host process changed. Refresh its plugin inventory before changing packages.')
    }
    const idle = async () => {
      const record = await control.status()
      if (!record) return
      const signal = AbortSignal.timeout(10000)
      const client = await RemoteHostClient.connect(record.loginUrl, { signal })
      try {
        const carrier = { fetch: (request: Request) => client.fetch(new Request(request, { signal })) }
        const state = await invokeHost(carrier, undefined, 'rove:activity') as { agentBusy: boolean }
        if (state.agentBusy) throw new Error('Finish or cancel all remote agent tasks before changing plugin packages or core configuration.')
      } finally { client.disconnect() }
    }
    if (mutation) {
      await idle()
      if (mutation.type === 'profile-refresh') {
        await manager.mutate({ type: 'profile-refresh' }, editor.prepare(mutation.revision, mutation.source, hooks(idle)))
      } else await manager.mutate(mutation, hooks(idle))
    }
    const record = await control.status()
    return { plugins: manager.listPlugins(), running: Boolean(record), ...(mutation?.type === 'profile-refresh' ? { profile: profile() } : {}),
      ...(record ? { info: record.info, loginUrl: record.loginUrl } : {}) }
  })
}
