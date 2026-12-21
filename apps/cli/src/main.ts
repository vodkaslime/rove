#!/usr/bin/env node
import { installCliLanguage, helpLanguage, cliTranslate } from './locale.js'
import { installApprovals } from './approvals.js'
import { installQuestions, isQuestionCommand } from './questions.js'
import { createInterface } from 'node:readline/promises'
import { stdin as input, stdout as output } from 'node:process'
import { spawn } from 'node:child_process'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRoveRuntime } from '@rove/runtime'
import type {} from '@deepseek-ai/dsh-agent-default-model'
import type {} from '@deepseek-ai/dsh-api-session-controller'
import type {} from '@deepseek-ai/dsh-session-projection'

function printHelp(t: import('@rove/runtime/i18n').Translate) {
  console.log(t('CLI help'))
}

async function openShell(cwd: string, t: import('@rove/runtime/i18n').Translate) {
  const shell = process.env.SHELL ?? (process.platform === 'win32' ? 'powershell.exe' : '/bin/sh')
  const ptyModule = await import('node-pty').catch(() => null)
  if (!ptyModule) {
    console.log(t("node-pty is unavailable; using an inherited shell fallback."))
    await new Promise<void>((resolve, reject) => {
      const child = spawn(shell, [], { cwd, env: process.env, stdio: 'inherit' })
      child.once('error', reject)
      child.once('exit', () => resolve())
    })
    return
  }
  const { spawn: spawnPty } = ptyModule
  const pty = spawnPty(shell, [], {
    name: 'xterm-color',
    cols: process.stdout.columns || 100,
    rows: process.stdout.rows || 30,
    cwd,
    env: process.env as Record<string, string>,
  })
  console.log(t("\nEntering shell. Press Ctrl-D or type exit to return to Rove.\n"))
  const wasRaw = input.isRaw
  if (input.isTTY) input.setRawMode(true)
  input.resume()
  const onData = (data: Buffer) => pty.write(data.toString())
  input.on('data', onData)
  const outputData = pty.onData((data) => output.write(data))
  await new Promise<void>((resolve) => pty.onExit(() => resolve()))
  input.off('data', onData)
  outputData.dispose()
  if (input.isTTY) input.setRawMode(wasRaw ?? false)
  console.log(t("\nReturned to Rove.\n"))
}

async function main() {
  let t = cliTranslate()
  const args = process.argv.slice(2)
  if (args.length === 1 && ['--help', '-h'].includes(args[0]!)) { printHelp(await helpLanguage()); return }
  if (args.length) {
    const inline = args[0]?.startsWith('--profile=')
    const profile = inline ? args[0]!.slice('--profile='.length) : args[0] === '--profile' ? args[1] : undefined
    if (profile !== 'sdk' && profile !== 'acp') throw new Error(t("Usage: rove [--profile sdk|acp [--help]]"))
    const { runAutomation } = await import('./automation.js')
    await runAutomation(profile, args.slice(inline ? 1 : 2))
    return
  }
  const runtime = await createRoveRuntime({ rootDir: process.env.ROVE_WORKSPACE ?? process.cwd(), dataHome: process.env.ROVE_DATA_HOME, resumeSessionId: process.env.ROVE_SESSION_ID,
    deferSessionStart: true,
    composition: {
      installAnchor: fileURLToPath(new URL('../package.json', import.meta.url)),
      bundles: ['@rove/runtime', '@rove/cli', '@rove/cli-workspace'],
      profileDir: process.env.ROVE_PLUGIN_PROFILE,
      settingsPath: process.env.ROVE_SETTINGS_PATH,
      pluginConfig: process.env.ROVE_PLUGIN_CONFIG,
      patches: process.env.ROVE_CONFIG_PATCH ? [process.env.ROVE_CONFIG_PATCH] : undefined,
    },
  })
  const { ctx } = runtime
  t = await installCliLanguage(ctx)
  const currentModel = () => {
    const state = ctx.sessionProjections.stateOf(ctx.agent.native().session, 'modelSelection')
    if (!state) throw new Error(t("The interactive CLI requires the original Session model-selection projection"))
    return state.pending ?? state.lastUsed ?? ctx.agentDefaultModel.currentSelection()
  }
  try {
    for (const name of ['sessionController', 'sessionProjections', 'agentDefaultModel'] as const) {
      if (!ctx.get(name)) throw new Error(t("The interactive CLI requires the original {value1} service", { value1: name }))
    }
    // Mount the original settings-backed adapter before a Session selects a route.
    await ctx.model.configure(ctx.model.profile)
    await runtime.startSession()
    currentModel()
  } catch (error) {
    await runtime.dispose()
    throw error
  }
  const rl = createInterface({ input, output, prompt: 'rove> ' })
  const stopApprovals = installApprovals(ctx, rl, text => console.log(text))
  const stopQuestions = installQuestions(ctx, rl, text => { console.log(text); if (input.isTTY) rl.prompt() })
  let interactive = true
  rl.once('close', () => {
    interactive = false
    void ctx.agent.cancel().catch(error => console.error(String(error)))
  })
  // Control input must not wait behind the async command loop.
  rl.on('line', line => {
    if (line.trim() === '/cancel') void ctx.agent.cancel().catch(error => console.error(String(error)))
    if (['/quit', '/exit'].includes(line.trim()) && ['running', 'cancelling'].includes(ctx.agent.status().phase)) rl.close()
  })
  rl.on('SIGINT', () => {
    void Promise.all([ctx.agent.cancel(), runtime.stopModules()]).catch(error => console.error(String(error)))
    console.log(t("\nStopping the agent and module plugins. Type /quit to exit."))
  })

  console.log(t("Rove MVP — {value1}", { value1: ctx.workspace.rootDir }))
  console.log(t("Model: {value1}/{value2}", { value1: currentModel().provider, value2: currentModel().model }))
  console.log(t("Session: {value1}", { value1: ctx.session.sessionId }))
  if (ctx.session.projectionWarning) console.error(ctx.session.projectionWarning)
  console.log(t("Type /help for commands.\n"))
  if (input.isTTY) rl.prompt()

  try {
    for await (const line of rl) {
      const command = line.trim()
      if (!command) {
        if (interactive) rl.prompt()
        continue
      }

      if (command === '/quit' || command === '/exit') break
      if (command === '/cancel' || /^\/(allow|reject)(?: |$)/.test(command) || isQuestionCommand(command)) continue
      try {
      if (command === '/help') {
        printHelp(t)
      } else if (command === '/language' || command.startsWith('/language ')) {
        const language = command.slice('/language'.length).trim()
        if (language && !['en', 'zh'].includes(language)) throw new Error(t('Usage: /language en|zh'))
        if (language) await ctx.settings.update('locale', { preference: language })
        const preference = (ctx.settings.get('locale') as { preference?: string })?.preference
        console.log(t('Language: {language}', { language: preference ?? 'auto' }))
      } else if (command === '/workspace') {
        console.log(JSON.stringify(ctx.workspace.describe(), null, 2))
      } else if (command === '/model') {
        console.log(JSON.stringify(currentModel(), null, 2))
      } else if (command === '/models') {
        console.log(JSON.stringify(await ctx.sessionController.modelCatalog(), null, 2))
      } else if (command.startsWith('/model ')) {
        const match = /^\/model\s+(\S+)\s+(.+)$/.exec(command)
        if (!match) throw new Error(t("Usage: /model PROVIDER MODEL; use /models to list available routes"))
        console.log(JSON.stringify(await ctx.sessionController.selectModel({ sessionId: ctx.agent.native().id,
          provider: match[1]!, model: match[2]! }), null, 2))
      } else if (command === '/modules') {
        for (const module of ctx.modules.list()) console.log(`- ${module.name}@${module.version} [${module.status}]${module.startup ? t(" [startup: {value1}]", { value1: module.startup }) : ''} — ${module.error ?? module.description}`)
      } else if (command === '/modules stop') {
        console.log(t("Stopped: {value1}", { value1: (await runtime.stopModules()).join(', ') || t('no module plugins') }))
      } else if (command === '/plugins') {
        console.log(JSON.stringify(ctx.dynamicModules.list(), null, 2))
      } else if (command.startsWith('/plugin ')) {
        const [, action, id, version, name] = command.split(/\s+/)
        if (!id) throw new Error(t("Provide a plugin ID from /plugins"))
        if (action === 'stop') await ctx.dynamicModules.stop(id)
        else if (action === 'remove') await ctx.dynamicModules.remove(id)
        else if (action === 'source' && version) console.log(JSON.stringify(ctx.dynamicModules.inspect(id, version), null, 2))
        else if (action === 'run' && version) console.log(JSON.stringify(await ctx.dynamicModules.run(id, version), null, 2))
        else if (action === 'save' && version && name) console.log(JSON.stringify(await ctx.dynamicModules.save(id, version, name), null, 2))
        else throw new Error(t("Use /plugin source|run ID VERSION, /plugin stop|remove ID, or /plugin save ID VERSION NAME"))
      } else if (command.startsWith('/module stop ')) {
        const name = command.slice('/module stop '.length).trim()
        console.log(await ctx.modules.stop(name) ? t("Stopped {value1}. Source retained.", { value1: name }) : t("Module not found: {value1}", { value1: name }))
      } else if (command === '/drafts') {
        for (const draft of await ctx.modules.listDrafts()) console.log(`- ${draft.id} ${draft.name} [${draft.status}] — ${draft.error ?? draft.summary}`)
      } else if (command.startsWith('/draft review ')) {
        const draft = await ctx.modules.inspectDraft(command.slice('/draft review '.length).trim())
        console.log(JSON.stringify(draft, null, 2))
        console.log(t("Review the project file changes before installing this version.\n/draft apply {value1} {value2}", { value1: draft.id, value2: draft.digest }))
      } else if (command.startsWith('/draft apply ')) {
        const [, , id, digest] = command.split(/\s+/)
        if (!id || !digest) throw new Error(t("Usage: /draft apply ID DIGEST"))
        const module = await ctx.modules.applyDraft(id, digest)
        console.log(t("Installed and mounted {value1}@{value2}.", { value1: module.name, value2: module.version }))
      } else if (command.startsWith('/draft dismiss ')) {
        const draft = await ctx.modules.dismissDraft(command.slice('/draft dismiss '.length).trim())
        console.log(t("Dismissed {value1}; installed files unchanged.", { value1: draft.id }))
      } else if (command.startsWith('/module create ')) {
        const [name, ...parts] = command.slice('/module create '.length).trim().split(/\s+/)
        const template = parts[0] === 'system-metrics' ? 'system-metrics' : 'note'
        if (parts[0] === 'note' || parts[0] === 'system-metrics') parts.shift()
        const module = await ctx.modules.createGenerated({ name: name ?? '', description: parts.join(' ') || 'My workspace module', template }, 'local')
        console.log(t("Mounted {value1}@{value2} ({value3}). Source: {value4}", { value1: module.name, value2: module.version, value3: template, value4: module.manifestPath ?? module.name }))
      } else if (/^\/module (disable|remove) /.test(command)) {
        const name = command.split(/\s+/)[2] ?? ''
        console.log(await ctx.modules.unregister(name) ? t("Disabled {value1}. Source retained.", { value1: name }) : t("Module not found: {value1}", { value1: name }))
      } else if (/^\/module (load|reload) /.test(command)) {
        const name = command.split(/\s+/)[2] ?? ''
        const module = await ctx.modules.mountManifest(name)
        console.log(t("Mounted {value1}@{value2}.", { value1: module.name, value2: module.version }))
      } else if (command.startsWith('/module review ')) {
        const item = await ctx.modules.inspect(command.slice('/module review '.length).trim())
        console.log(JSON.stringify(item.manifest, null, 2))
        if (item.source !== undefined) console.log(t("Host source:\n{value1}", { value1: item.source }))
        if (item.clientSource !== undefined) console.log(t("Client source:\n{value1}", { value1: item.clientSource }))
        console.log(t("Digest: {value1}\nReview before using /module trust NAME DIGEST or /module startup NAME DIGEST. Host plugins use the Harness cooperative runtime; this is not a security sandbox.", { value1: item.digest }))
      } else if (command.startsWith('/module startup ')) {
        const match = /^\/module startup\s+(\S+)\s+(off|[a-f0-9]{64})$/.exec(command)
        if (!match) throw new Error(t("Usage: /module startup NAME DIGEST|off; use /module review NAME to inspect the saved source"))
        const [, name, choice] = match
        await ctx.modules.setStartup(name!, choice !== 'off', choice === 'off' ? undefined : choice)
        console.log(choice === 'off' ? t("Manual startup saved for {value1}. Current run unchanged.", { value1: name })
          : t("Workspace startup saved for {value1}. Current run unchanged; Client interfaces require the desktop.", { value1: name }))
      } else if (command.startsWith('/module export ')) {
        const match = /^\/module export\s+(\S+)\s+(\S+)\s+(\S+)\s+(.+)$/.exec(command)
        if (!match) throw new Error(t("Usage: /module export NAME PACKAGE VERSION OUTPUT.tgz"))
        const [, name, packageName, version, destination] = match
        const item = await ctx.modules.inspect(name!)
        console.log(JSON.stringify(await ctx.modules.exportPackage(name!, item.digest, { name: packageName!, version: version! }, resolve(destination!)), null, 2))
      } else if (command.startsWith('/module trust ')) {
        const [, , name, digest] = command.split(/\s+/)
        if (!name || !digest) throw new Error(t("Usage: /module trust NAME DIGEST"))
        await ctx.modules.mountManifest(name, digest)
        console.log(t("Mounted reviewed module {value1}.", { value1: name }))
      } else if (command === '/module scan') {
        console.log(JSON.stringify(await ctx.modules.loadProjectModules(), null, 2))
      } else if (command === '/views') {
        console.log(JSON.stringify(ctx.moduleViews.list(), null, 2))
      } else if (command === '/events') {
        for (const event of ctx.session.events) console.log(`${event.id} ${event.timestamp} ${event.type} ${JSON.stringify(event.data)}`)
      } else if (command === '/sessions') {
        for (const session of await ctx.session.list()) console.log(t("{value1} {value2} {value3} events{value4}", { value1: session.id, value2: new Date(session.createdAt).toISOString(), value3: session.eventCount ?? 0, value4: session.id === ctx.session.sessionId ? ' (current)' : '' }))
      } else if (command === '/shell') {
        rl.pause()
        await openShell(ctx.workspace.rootDir, t)
        rl.resume()
      } else if (command.startsWith('/run ')) {
        const result = await ctx.terminal.run('sh', ['-lc', command.slice(5)])
        if (result.stdout) process.stdout.write(result.stdout)
        if (result.stderr) process.stderr.write(result.stderr)
        console.log(t("\n[exit {value1}]", { value1: result.code }))
      } else {
        try {
          const result = await ctx.agent.run(command)
          console.log(`\n${result.text}\n`)
        } catch (error) {
          console.error(t("Agent error: {value1}", { value1: error instanceof Error ? error.message : String(error) }))
        }
      }
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error))
      }
      if (interactive) rl.prompt()
    }
  } finally {
    stopQuestions()
    stopApprovals()
    rl.close()
    // Release the input pipe even when readline closed during an active turn.
    input.destroy()
    await runtime.dispose()
  }
}

void main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})

