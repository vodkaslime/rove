/** Original Harness stdio apps over one Rove workspace and preset composition. */
import { realpath } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { createRoveRuntime, redactModelError, type RoveRuntime } from '@rove/runtime'
import type { Context } from '@deepseek-ai/cordis'
import { provideCmdline } from '@deepseek-ai/dsh-cmdline'
import { createProcessShutdown } from '@rove/harness-launcher/process-shutdown'
import { createAppReady } from '@rove/harness-launcher/app-ready'
import * as SdkStartup from '@deepseek-ai/dsh-sdk-app'
import * as AcpStartup from '@deepseek-ai/dsh-acp-app'
import * as SdkServer from '@deepseek-ai/dsh-sdk-jsonrpc-server'
import * as AcpServer from '@deepseek-ai/dsh-acp'
import type {} from '@deepseek-ai/dsh-agent-default-model'

/** Serve the original protocol until shutdown, EOF or a process signal. */
export async function runAutomation(profile: 'sdk' | 'acp', args: readonly string[]): Promise<void> {
  let runtime: RoveRuntime | undefined
  let current: Context | undefined
  let exiting = false
  const readiness = createAppReady()
  const shutdown = createProcessShutdown(async () => {
    if (runtime) await runtime.dispose()
    else await current?.fiber.dispose()
  }, undefined, code => {
    process.exitCode = code
    process.off('SIGINT', interrupt)
    process.off('SIGTERM', terminate)
  })
  const requestExit = (code: number) => { exiting = true; void shutdown.shutdown(code) }
  const interrupt = () => { exiting = true; shutdown.interrupt(130) }
  const terminate = () => { exiting = true; shutdown.interrupt(0) }
  process.on('SIGINT', interrupt)
  process.on('SIGTERM', terminate)
  try {
    const rootDir = await realpath(process.env.ROVE_WORKSPACE ?? process.cwd())
    if (exiting) return
    runtime = await createRoveRuntime({ rootDir, dataHome: process.env.ROVE_DATA_HOME, deferSessionStart: true,
      composition: { profileDir: process.env.ROVE_PLUGIN_PROFILE,
        settingsPath: process.env.ROVE_SETTINGS_PATH,
        installAnchor: fileURLToPath(new URL('../package.json', import.meta.url)),
        bundles: ['@rove/runtime', '@rove/cli'],
        pluginConfig: process.env.ROVE_PLUGIN_CONFIG,
        patches: process.env.ROVE_CONFIG_PATCH ? [process.env.ROVE_CONFIG_PATCH] : undefined },
      prepare(ctx) {
        current = ctx
        provideCmdline(ctx, { args, exit: requestExit, ready: readiness.service })
      },
    })
    if (exiting) { await runtime.dispose(); return }
    const ctx = runtime.ctx
    await ctx.plugin(profile === 'sdk' ? SdkStartup : AcpStartup)
    if (exiting) return
    await ctx.model.configure(ctx.model.profile)
    await ctx.modules.loadProjectModules(false)
    if (exiting) return
    if (profile === 'sdk') {
      // The original SDK flushes its shutdown reply and disposes its root
      // before this callback. Its exit hook must also release an open stdin.
      await ctx.plugin(SdkServer, { workspace: rootDir, exit: code => { exiting = true; shutdown.interrupt(code) } })
    } else {
      await ctx.plugin(AcpServer, { workspace: rootDir, ...ctx.agentDefaultModel.currentSelection() })
    }
    if (exiting) return
    readiness.commit()
  } catch (error) {
    if (!exiting) {
      process.stderr.write(`rove: ${redactModelError(error, process.env.ROVE_API_KEY)}\n`)
      exiting = true
      await shutdown.shutdown(1)
    }
  }
}
