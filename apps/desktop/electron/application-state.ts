import { symbols } from '@deepseek-ai/cordis'
import type { RoveRuntime } from '@rove/runtime'

const unavailable = () => new Error('Conversations are unavailable. Restore their required plugins to continue. Your terminals remain usable.')
// Cordis traces a service through the calling Context. Compare the underlying
// provider so a fresh trace does not look like a replacement.
const original = (service: object | undefined) => (service as { [symbols.original]?: object } | undefined)?.[symbols.original] ?? service

/** Native reads must not span different original conversation owners. */
export function conversationOwner(ctx: RoveRuntime['ctx']) {
  const agent = ctx.get('agent'), agents = ctx.get('agents'), controller = ctx.get('sessionController')
  if (!agent || !agents || !controller) throw unavailable()
  return {
    agent, agents,
    assertCurrent() {
      if (original(ctx.get('agent')) !== original(agent)
        || original(ctx.get('agents')) !== original(agents)
        || original(ctx.get('sessionController')) !== original(controller)) throw unavailable()
    },
  }
}

/** Native restart/package checks need execution activity, not an open projection. */
export function readApplicationActivity(ctx: RoveRuntime['ctx']) {
  return {
    sessionId: ctx.session.selectedId,
    conversationAvailable: ctx.get('agent') !== undefined,
    agentBusy: Boolean(ctx.get('agent')?.hasRunningTasks()
      || ctx.get('agents')?.list().some(agent => agent.status === 'running')),
  }
}

export async function readApplicationState(ctx: RoveRuntime['ctx'], id?: string) {
  const owner = conversationOwner(ctx)
  const selected = await owner.agent.select(id ?? ctx.session.selectedId)
  owner.assertCurrent()
  const initiator = owner.agent.native(selected)
  return owner.agents.withInitiator(initiator, async () => {
    const drafts = await ctx.modules.listDrafts()
    owner.assertCurrent()
    if (owner.agents.get(initiator.id) !== initiator) throw unavailable()
    // No further await: every projection belongs to these current providers
    // and the exact initiating conversation, even if selection changed.
    return {
      sessionId: ctx.session.sessionId,
      sessionWarning: ctx.session.projectionWarning,
      liveSessions: ctx.session.live(),
      agentBusy: owner.agent.hasRunningTasks(),
      drafts,
      workspace: ctx.workspace.describe(), model: ctx.model.status(), agent: owner.agent.status(),
      modules: ctx.modules.list(), plugins: ctx.dynamicModules.all(), views: ctx.moduleViews.list(), events: ctx.session.events,
      jobs: owner.agent.listJobs(),
    }
  })
}
