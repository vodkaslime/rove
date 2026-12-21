/** Checked application composition in the original SDK/ACP bridges and launcher helpers. */
import { readFile, writeFile, mkdir, copyFile, readdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'

function once(text, pattern, replacement, label) {
  const matches = typeof pattern === 'string' ? text.split(pattern).length - 1 : [...text.matchAll(new RegExp(pattern.source, 'g'))].length
  if (matches !== 1) throw new Error(`Expected one ${label}, found ${matches}`)
  return text.replace(pattern, replacement)
}

/** Preserve wire/lifecycle algorithms; join the existing roster at original Agent setup. */
export function adaptAutomation(name, file, text) {
  const source = file.startsWith('src/'), declaration = file.endsWith('.d.ts')
  const ownPlugins = `\n        const runner = ctx.get("dynamicCordisRunner");\n        if (runner) agentCtx.effect(() => async () => {\n          for (const plugin of runner.listPlugins(agent)) await runner.undefine(agent, plugin.pluginId);\n        });`
  if (['@deepseek-ai/dsh-sdk-app', '@deepseek-ai/dsh-acp-app'].includes(name)) {
    if (!declaration) text = text.replaceAll('dsh --profile', 'rove --profile').replaceAll('Serve DeepSeek Harness SDK clients', 'Serve Rove SDK clients')
    return text
  }
  if (name === '@deepseek-ai/dsh-sdk-jsonrpc-server') {
    if (['src/server.ts', 'lib/types/server.js', 'lib/index.js'].includes(file)) {
      text = `import { realpath } from 'node:fs/promises';\n${source ? "import type {} from '@deepseek-ai/dsh-agent-presets';\nimport type {} from '@deepseek-ai/dsh-cordis-host-runner';\n" : ''}${text}`
      text = once(text, 'const cwd = resolve(params.cwd)', 'const cwd = this.options.workspace === undefined ? resolve(params.cwd) : await realpath(resolve(params.cwd))\n    if (this.options.workspace !== undefined && cwd !== this.options.workspace) throw new Error(`This Rove process owns workspace ${this.options.workspace}; start a separate process for ${cwd}`)', `${file}: SDK workspace`)
      text = once(text, /async createSession\(sessionId(?:: string)?\)(?:: Promise<SessionRecord>)? \{/, '$&\n    const presets = this.ctx.get("agentPresets");\n    const preset = await presets?.resolve();', `${file}: SDK preset`)
      text = once(text, 'meta: { cwd: this.cwd }', 'meta: { cwd: this.cwd, ...(preset ? { agentPreset: preset.id } : {}) }', `${file}: SDK metadata`)
      text = once(text, /([ \t]*)sessionId: brandString(?:<SessionId>)?\(sessionId\),/, '$&\n$1setup: async (agentCtx, agent) => { if (presets && preset) await presets.mount(agentCtx, preset.id);' + ownPlugins.replace('ctx.get(', 'this.ctx.get(') + '\n$1},', `${file}: SDK setup`)
      text = text.replace(/([ \t]*)\/\/ No preset composition:[\s\S]*?\/\/ \(@deepseek-ai\/dsh-agent-presets README, "Composing a child agent"\)\./, '$1// Join the original per-Agent roster before publishing the Rove session.')
    }
    if (['src/index.ts', 'lib/types/index.js', 'lib/index.js'].includes(file)) {
      text = once(text, /maxTokensAsSuccess: resolvedConfig.maxTokensAsSuccess,?/, 'maxTokensAsSuccess: resolvedConfig.maxTokensAsSuccess,\n    workspace: config.workspace,', `${file}: SDK options`)
      text = once(text, /maxTokensAsSuccess: Schema.boolean\(\).default\(false\),?/, 'maxTokensAsSuccess: Schema.boolean().default(false),\n  workspace: Schema.string(),', `${file}: SDK schema`)
    }
    if ((source || declaration) && /(?:JsonRpcConfig|HarnessSdkJsonRpcServerOptions)/.test(text)) {
      text = text.replace(/(export interface (?:JsonRpcConfig|HarnessSdkJsonRpcServerOptions) \{)/g, '$1\n  /** Fixed application workspace; separate workspaces use separate processes. */\n  workspace?: string')
    }
  }
  if (name === '@deepseek-ai/dsh-acp') {
    if (['src/session.ts', 'lib/types/session.js', 'lib/index.js'].includes(file)) {
      if (source) text = "import type {} from '@deepseek-ai/dsh-agent-presets';\nimport type {} from '@deepseek-ai/dsh-cordis-host-runner';\n" + text
      text = once(text, /([ \t]*)const modelControl = new AcpModelControl\(ctx.llm, options.fallbackSelection\);?/, '$&\n$1const presets = ctx.get("agentPresets");\n$1const preset = await presets?.resolve();', `${file}: ACP preset`)
      text = once(text, 'meta: { cwd: options.cwd }', 'meta: { cwd: options.cwd, ...(preset ? { agentPreset: preset.id } : {}) }', `${file}: ACP metadata`)
      text = once(text, /setup: async \(agentCtx, agent\) => \{/, '$&\n        const presets = ctx.get("agentPresets");\n        if (presets) {\n          const preset = ctx.get("sessionProjections")?.stateOf(agent.session, "agentPreset");\n          if (preset === undefined) throw new Error("Agent preset projection is unavailable");\n          await presets.mount(agentCtx, preset ?? undefined);\n        }' + ownPlugins, `${file}: ACP resume setup`)
      text = once(text, /setup: async \(?agentCtx\)? => \{/, 'setup: async (agentCtx, agent) => {\n        if (presets && preset) await presets.mount(agentCtx, preset.id);' + ownPlugins, `${file}: ACP create setup`)
    }
    if (['src/index.ts', 'lib/types/index.js', 'lib/index.js'].includes(file)) {
      // Both create and resume must reject a different project before creating an Agent.
      const pattern = /^[ \t]*validateWorkspaceParams\(params\);?$/gm
      if ([...text.matchAll(pattern)].length !== 2) throw new Error(`Missing ACP workspace validation in ${file}`)
      text = text.replace(pattern, '$&\n      if (config.workspace !== undefined && !await sameDirectory(config.workspace, params.cwd)) throw invalidParams(`This Rove process owns workspace ${config.workspace}; start a separate process for ${params.cwd}`);')
      text = text.replaceAll('cwd: params.cwd,', 'cwd: config.workspace ?? params.cwd,')
      text = once(text, /provider: Schema.string\(\),?/, 'provider: Schema.string(),\n  workspace: Schema.string(),', `${file}: ACP schema`)
    }
    if (source || declaration) text = text.replace('export interface AcpConfig {', 'export interface AcpConfig {\n  /** Fixed application workspace; separate workspaces use separate processes. */\n  workspace?: string')
  }
  return text
}

/** Copy the original bounded shutdown and private readiness helper without changing their algorithms. */
export async function importLauncher(upstream, destination, hashes) {
  const root = join(destination, 'harness-launcher')
  await mkdir(join(root, 'src'), { recursive: true })
  const shutdown = await readFile(join(upstream, 'apps/cli/src/process-shutdown.ts'), 'utf8')
  const profile = await readFile(join(upstream, 'apps/cli/src/profile-boot.ts'), 'utf8')
  const cmdline = await readFile(join(upstream, 'packages/boot/cmdline/src/index.ts'), 'utf8')
  const ready = profile.slice(profile.indexOf('function createAppReady()'), profile.indexOf('\n/**', profile.indexOf('function createAppReady()')))
  if (!ready.startsWith('function createAppReady()') || !ready.endsWith('\n')) throw new Error('Missing original createAppReady helper')
  const type = cmdline.slice(cmdline.indexOf('export interface AppReady {'), cmdline.indexOf('\ndeclare module', cmdline.indexOf('export interface AppReady {')))
  const files = { 'process-shutdown.ts': [shutdown, shutdown], 'app-ready.ts': [profile + cmdline, `${type}\n/** Launcher readiness, copied from the original profile boot. */\nexport ${ready}`] }
  const hash = content => createHash('sha256').update(content).digest('hex')
  for (const [name, [original, content]] of Object.entries(files)) {
    await writeFile(join(root, 'src', name), content)
    hashes[`harness-launcher/src/${name}`] = { source: hash(original), imported: hash(content) }
  }
  const manifest = JSON.stringify({ name: '@rove/harness-launcher', version: '0.0.0', private: true, type: 'module', license: 'MIT', exports: { './*': { types: './lib/*.d.ts', default: './lib/*.js' } }, files: ['lib', 'LICENSE', 'UPSTREAM.md'] }, null, 2) + '\n'
  await writeFile(join(root, 'package.json'), manifest)
  hashes['harness-launcher/package.json'] = { source: hash(manifest), imported: hash(manifest) }
  await copyFile(join(upstream, 'LICENSE'), join(root, 'LICENSE'))
  await writeFile(join(root, 'UPSTREAM.md'), '# Harness launcher helpers\n\nOriginal apps/cli/src/process-shutdown.ts and createAppReady from apps/cli/src/profile-boot.ts, with the original AppReady declaration. Readiness is exported for the Rove launcher; algorithms are unchanged. See ../harness-import.json for the pinned revision and hashes.\n')
  await writeFile(join(root, 'tsconfig.json'), JSON.stringify({ extends: '../../tsconfig.json', compilerOptions: { rootDir: 'src', outDir: 'lib', noEmit: false }, include: ['src/**/*.ts'] }, null, 2) + '\n')
  execFileSync(process.execPath, [resolve(destination, '../node_modules/typescript/bin/tsc'), '-p', join(root, 'tsconfig.json')], { stdio: 'inherit' })
  for (const name of await readdir(join(root, 'lib'))) {
    const content = await readFile(join(root, 'lib', name))
    hashes[`harness-launcher/lib/${name}`] = { source: hash(content), imported: hash(content) }
  }
}
