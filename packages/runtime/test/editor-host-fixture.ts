import assert from 'node:assert/strict'
import type { Context } from '@deepseek-ai/cordis'
import { ToolCallId } from '@deepseek-ai/dsh-llm'
import type { JsonValue } from '@deepseek-ai/dsh-util-values'
import type { CordisDynamicPluginId, CordisDynamicPackageId } from '@deepseek-ai/dsh-cordis-host-runner/types'
import type { DynamicCordisRunnerService } from '@deepseek-ai/dsh-cordis-host-runner'
import { templateManifest, templateSource } from '../dist/module-manifest.js'

/** Install the shipped Host through its original tools and invoke its own handlers. */
export async function editorHostFixture(ctx: Context, name: string) {
  // Mixed Client/Host tests import both Context faces; this fixture runs only
  // against the actual desktop Host, whose runner is checked before use.
  const runner = ctx.dynamicCordisRunner as unknown as DynamicCordisRunnerService
  assert.equal(typeof runner.snapshot, 'function'); assert.equal(typeof runner.invoke, 'function')
  const agent = ctx.agent.native()
  const execute = async (name: string, args: unknown) => {
    const result = await ctx.agents.withInitiator(agent, () => ctx.tools.execute({ name, arguments: args, agent, callId: ToolCallId(crypto.randomUUID()), signal: new AbortController().signal }))
    assert.equal(result.isError, false, JSON.stringify(result.content))
    return result.value as { pluginId: CordisDynamicPluginId; packageId: CordisDynamicPackageId }
  }
  const source = templateSource(templateManifest({ name, description: 'Document discovery fixture', template: 'text-editor' }, 'local'))
  const plugin = await execute('cordis_define', { plugin: { kind: 'new', idPrefix: 'edlib' }, name, purpose: 'Document library', code: { host: source } })
  await execute('cordis_run', { ...plugin, mode: 'run' })
  return async <T>(method: string, args: Record<string, unknown> = {}): Promise<T> => {
    const run = runner.snapshot(agent).find(row => row.pluginId === plugin.pluginId)!.activeRun!
    const response = await runner.invoke(plugin.pluginId, run.pluginRunId, method, args as JsonValue)
    assert.equal(response.ok, true, JSON.stringify(response))
    const reply = (response as { ok: true; value: { ok: boolean; message?: string; value: T } }).value
    if (!reply.ok) throw new Error(reply.message)
    return reply.value
  }
}
