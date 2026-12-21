import { Context, Service } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { CordisDynamicPluginId, CordisDynamicPackageId, type DynamicCordisPluginInspection, type DynamicCordisPackageInspection } from '@deepseek-ai/dsh-cordis-host-runner'
import { installRuntimeInspection } from './runtime-inspection.js'

export type DynamicPlugin = DynamicCordisPluginInspection & { sessionId: string; parentSessionId?: string; projectName?: string; workspaceRoot?: string; viewKeys?: string[] }
export type DynamicPackage = DynamicCordisPackageInspection

declare module '@deepseek-ai/cordis' {
  interface Context { dynamicModules: DynamicModules }
}

/** Rove controls and persistence over Harness's dynamic package service. */
export class DynamicModules extends Service {
  static inject = ['agent', 'agents', 'dynamicCordisRunner', 'cordisInspect', 'modules', 'moduleViews', 'session', 'systemPrompt']
  constructor(ctx: Context) {
    super(ctx, 'dynamicModules')
    installRuntimeInspection(ctx)
  }

  list(): DynamicPlugin[] {
    return this.forAgent(this.ctx.agent.native())
  }

  private forAgent(agent: Agent): DynamicPlugin[] {
    const runs = new Map(this.ctx.dynamicCordisRunner.snapshot(agent).map(plugin => [plugin.pluginId, plugin.activeRun]))
    return this.ctx.dynamicCordisRunner.listPlugins(agent).map(plugin => {
      const run = runs.get(plugin.pluginId), workspaceRoot = agent.session.header.cwd
      return { ...plugin, sessionId: agent.id, workspaceRoot,
        viewKeys: run?.fiber && workspaceRoot ? this.ctx.moduleViews.ownedBy(run.fiber, workspaceRoot) : [],
        ...(agent.session.header.origin === 'subagent' ? { parentSessionId: agent.session.header.parentSession } : {}),
        projectName: this.ctx.modules.projectForPlugin(plugin.pluginId) }
    })
  }

  /** Frame-wide user controls, matching the Harness panel's inventory across live Agents. */
  all(): DynamicPlugin[] {
    return this.ctx.agents.list().flatMap(agent => this.forAgent(agent))
  }

  inspect(pluginId: string, packageId: string): DynamicPackage {
    return this.ctx.dynamicCordisRunner.inspectPackage(this.ctx.agent.native(), CordisDynamicPluginId(pluginId), CordisDynamicPackageId(packageId))
  }

  async run(pluginId: string, packageId: string) {
    const runner = this.ctx.dynamicCordisRunner, agent = this.ctx.agent.native()
    const plugin = runner.inspectPlugin(agent, CordisDynamicPluginId(pluginId))
    const pkg = this.inspect(pluginId, packageId)
    if (pkg.code.client !== undefined) throw new Error('Client packages must run from a connected desktop Client runner')
    // Match the Harness panel's Host-only path: attach to a live version, or
    // activate it. Only Client packages need settleUserRun after a page loads.
    return this.ctx.agents.withInitiator(agent, async () => {
      const result = await runner.runHostHalf(agent, CordisDynamicPluginId(pluginId), CordisDynamicPackageId(packageId), plugin.currentPackageId && plugin.currentPackageId !== packageId ? 'update' : 'run', null, false)
      if (!result.ok) throw new Error(result.message)
      await this.ctx.modules.markEnabled(pluginId)
      await this.ctx.session.append('module/mount', { action: 'dynamic-run', pluginId, packageId, result })
      return result
    })
  }

  async stop(pluginId: string) {
    const agent = this.ctx.agent.native()
    this.ctx.dynamicCordisRunner.inspectPlugin(agent, CordisDynamicPluginId(pluginId))
    return this.ctx.agents.withInitiator(agent, async () => {
      const project = this.ctx.modules.projectForPlugin(pluginId)
      if (project) { await this.ctx.modules.stop(project); return }
      const result = await this.ctx.dynamicCordisRunner.stopFromPanel(agent, CordisDynamicPluginId(pluginId))
      if (!result.ok && result.reason !== 'not-running') throw new Error(result.message)
      await this.ctx.session.append('module/mount', { action: 'dynamic-stop', pluginId })
    })
  }

  async stopAll() {
    const plugins = this.all().filter(plugin => !plugin.projectName && (plugin.activeRun || plugin.latestRun?.approvalRequestId))
    const results = await Promise.allSettled(plugins.map(plugin => this.ctx.agents.withInitiator(this.ctx.agent.native(plugin.sessionId), () => this.stop(plugin.pluginId))))
    const errors = results.flatMap(result => result.status === 'rejected' ? [result.reason] : [])
    if (errors.length) throw new AggregateError(errors, 'Some temporary plugins could not stop')
    return plugins.map(plugin => plugin.pluginId)
  }

  async remove(pluginId: string) {
    const agent = this.ctx.agent.native()
    this.ctx.dynamicCordisRunner.inspectPlugin(agent, CordisDynamicPluginId(pluginId))
    return this.ctx.agents.withInitiator(agent, async () => {
      const project = this.ctx.modules.projectForPlugin(pluginId)
      if (project) await this.ctx.modules.stop(project)
      const result = await this.ctx.dynamicCordisRunner.undefineFromPanel(agent, CordisDynamicPluginId(pluginId))
      if (!result.ok) throw new Error(result.message)
      await this.ctx.session.append('module/mount', { action: 'dynamic-remove', pluginId })
    })
  }

  /** Save both source halves as a review draft without rewriting either. */
  async save(pluginId: string, packageId: string, name: string, signal?: AbortSignal, icon?: string) {
    signal?.throwIfAborted()
    return this.ctx.agents.withInitiator(this.ctx.agent.native(), async () => {
      const pkg = this.inspect(pluginId, packageId)
      let baseDigest: string | null = null
      let existingIcon: string | undefined
      try {
        const current = await this.ctx.modules.inspect(name)
        baseDigest = current.digest
        existingIcon = current.manifest.icon
      }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error }
      return this.ctx.modules.proposeSource({ name, description: pkg.purpose, source: pkg.code.host,
        clientSource: pkg.code.client, summary: `Save ${pkg.name} as an editable module.`, capabilities: [], baseDigest,
        ...(icon === undefined && existingIcon === undefined ? {} : { icon: icon ?? existingIcon }), }, signal,
        { sessionId: this.ctx.session.sessionId, pluginId, packageId })
    })
  }
}
