import type { RoveModule } from '@rove/runtime'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ClientRuntime } from './client-types.js'

/** A project load prepares source; the user's gesture authorizes the original Client orchestration. */
export async function runProjectClient(client: ClientRuntime, sessionId: string, module: RoveModule) {
  if (!module.hasClientHalf) return
  if (!module.pluginId || !module.packageId) throw new Error('The saved module has no prepared package')
  const plugin = await window.rove.plugins.inspect(module.pluginId, module.packageId)
  await client.runner.startUserRun({
    agentId: (module.sessionId ?? sessionId) as SessionId, pluginId: plugin.pluginId, packageId: plugin.packageId,
    mode: plugin.currentPackageId && plugin.currentPackageId !== plugin.packageId ? 'update' : 'run', hasClientHalf: true,
  })
  await window.rove.plugins.activated(plugin.pluginId)
}
