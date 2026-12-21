import type { Context } from '@deepseek-ai/cordis'
import type { CordisRunnerFace, CordisDynamicPluginId, CordisDynamicPackageId } from '@deepseek-ai/dsh-cordis-client-runner/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '../../../../apps/desktop/renderer/src/client-types.js'

/** Reopen explicitly retained saved source through the original user-run path without waking an Agent. */
export function installModuleStartup(ctx: Context) {
  const runner = ctx.get('dynamicCordisRunner') as unknown as CordisRunnerFace
  const selections = ctx.roveClient.sessionList.store
  const attempted = new Set<string>()
  let stopped = false, transitioning = false, revision = 0
  let work = Promise.resolve()
  const refresh = () => {
    const version = ++revision
    const selection = selections.getSnapshot()
    const sessionId = selection.currentAddress?.parentSessionId ?? selection.current
    if (stopped || transitioning || !sessionId) return
    work = work.then(async () => {
      if (stopped || transitioning || version !== revision) return
      const candidates = await window.rove.modules.startup(sessionId)
      if (stopped || transitioning || version !== revision) return
      for (const { module, plugin } of candidates) {
        if (stopped || transitioning || version !== revision) return
        const pluginId = plugin.pluginId as CordisDynamicPluginId
        const key = `${pluginId}/${module.packageId}/${plugin.latestRun?.pluginRunId ?? 'prepared'}`
        if (attempted.has(key) || runner.isLoaded(pluginId)) continue
        attempted.add(key)
        await runner.startUserRun({ agentId: module.sessionId as SessionId, pluginId,
          packageId: module.packageId as CordisDynamicPackageId, mode: 'run', hasClientHalf: true })
      }
    }).catch(error => { if (!stopped && !transitioning) ctx.logger.warn('Saved module startup could not finish: %s', error) })
  }
  const transition = (value: boolean) => { transitioning = value; ++revision; if (!value) refresh() }
  ctx.effect(() => selections.subscribe(refresh))
  ctx.effect(() => window.rove.modules.onChanged(refresh))
  ctx.effect(() => window.rove.onSessionEvent(refresh))
  ctx.effect(() => window.rove.workspaces.onChanging(transition))
  ctx.effect(() => window.rove.onRuntimeChange(transition))
  ctx.effect(() => () => { stopped = true; ++revision; return work })
  refresh()
}
