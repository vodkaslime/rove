/** Import pinned Harness snapshots with explicit, hash-recorded integrations. */
import { readFile, writeFile, mkdir, readdir, copyFile } from 'node:fs/promises'
import { resolve, join, dirname } from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { importDesktop } from './import-harness-desktop.mjs'
import { importDesktopRelease } from './import-harness-desktop-release.mjs'
import { importPluginBuild } from './import-harness-build.mjs'
import { importClientCatalog } from './import-harness-client-catalog.mjs'
import { adaptTypertPackagePaths } from './harness-typert-package-paths.mjs'
import { adaptHistoryScheduling } from './harness-history-scheduling.mjs'
import { adaptClientArtifacts } from './harness-client-artifacts.mjs'
import { importFoundations } from './import-harness-foundations.mjs'
import { adaptAutomation, importLauncher } from './import-harness-automation.mjs'
import { adaptCreatorSkill, pluginDevelopmentSkillResources } from './import-harness-creator.mjs'
import { adaptConversation } from './import-harness-conversation.mjs'
import { adaptQueue } from './import-harness-queue.mjs'
import { adaptStatusText } from './import-harness-status-text.mjs'
import { adaptSkills } from './import-harness-skills.mjs'
import { adaptChildImages } from './import-harness-child-images.mjs'
import { adaptChildFiles } from './import-harness-child-files.mjs'
import { adaptDrafts } from './import-harness-drafts.mjs'
import { adaptClientLifecycle } from './import-harness-client-lifecycle.mjs'
import { adaptSlotInspection } from './import-harness-slot-inspection.mjs'
import { adaptClientServiceInspection } from './import-harness-client-service-inspection.mjs'
import { adaptModuleNavigation } from './import-harness-module-navigation.mjs'
import { adaptModelPresentation } from './import-harness-model-presentation.mjs'
import { adaptInspectCatalog } from './import-harness-inspect-catalog.mjs'
import { adaptHostReferenceInspection } from './import-harness-host-reference-inspection.mjs'
import { adaptWebServerTls } from './import-harness-webserver-tls.mjs'
import { adaptHostLifecycle } from './import-harness-host-lifecycle.mjs'
import { adaptPresets } from './import-harness-presets.mjs'
import { adaptLayout } from './import-harness-layout.mjs'
import { adaptSettingsWatch } from './import-harness-settings-watch.mjs'
import { adaptSettingsValues } from './import-harness-settings-values.mjs'
import { adaptSettingsLifecycle } from './import-harness-settings-lifecycle.mjs'
import { adaptModuleSchema } from './import-harness-module-schema.mjs'
import { adaptAppearance, appearanceUpstreamNotes } from './import-harness-appearance.mjs'
import { adaptPresentation } from './import-harness-presentation.mjs'
import { adaptDirectoryBrowser } from './import-harness-directory-browser.mjs'
import { importBrowserBoot, adaptBrowserLocale } from './import-harness-browser-boot.mjs'
import { ROVE_DOCKKIT, UPSTREAM_DOCKKIT, syncRoveDockkitPackage } from './import-harness-dockkit.mjs'

const upstream = resolve(process.argv[2] ?? '../deepseek-harness')
const destination = resolve(import.meta.dirname, '../vendor')
const revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: upstream, encoding: 'utf8' }).trim()
const roots = ['@deepseek-ai/dsh-subprocess-local', '@deepseek-ai/dsh-fs-local', '@deepseek-ai/dsh-bash-local', '@deepseek-ai/dsh-tools', '@deepseek-ai/dsh-system-prompt', '@deepseek-ai/dsh-tool-call-timeout-policy', '@deepseek-ai/dsh-agent-loop', '@deepseek-ai/dsh-cordis-host-runner', '@deepseek-ai/dsh-tool-cordis', '@deepseek-ai/dsh-llm-pi-ai']
roots.push('@deepseek-ai/dsh-cordis-client-runner', '@deepseek-ai/dsh-client-modules', '@deepseek-ai/dsh-client-ui-renderer', '@deepseek-ai/dsh-client-ui-slots', '@deepseek-ai/dsh-client-store', '@deepseek-ai/cordis-plugin-loader', '@deepseek-ai/dsh-api-gateway', '@deepseek-ai/dsh-api-remotes', '@deepseek-ai/dsh-typert-registry', '@deepseek-ai/dsh-client-connection')
roots.push('@deepseek-ai/dsh-settings-file', '@deepseek-ai/dsh-api-settings-controller', '@deepseek-ai/dsh-client-ui-settings', '@deepseek-ai/dsh-client-ui-theme', '@deepseek-ai/dsh-client-locale', '@deepseek-ai/dsh-client-ui-primitives')
roots.push('@deepseek-ai/dsh-tool-fs', '@deepseek-ai/dsh-fs-observation-policy', '@deepseek-ai/dsh-tool-fs-search', '@deepseek-ai/dsh-spill-local', '@deepseek-ai/dsh-tool-bash', '@deepseek-ai/dsh-shell-env', '@deepseek-ai/dsh-jobs-local', '@deepseek-ai/dsh-tool-jobs', '@deepseek-ai/dsh-web-fetch-http', '@deepseek-ai/dsh-tool-web')
const catalog = new Map()
roots.push('@deepseek-ai/dsh-sdk-app', '@deepseek-ai/dsh-acp-app')
roots.push('@deepseek-ai/dsh-session-persistence-jsonl', '@deepseek-ai/dsh-session-checkpoint-policy')
roots.push('@deepseek-ai/dsh-session-title', '@deepseek-ai/dsh-session-projection-cache', '@deepseek-ai/dsh-storage-json', '@deepseek-ai/dsh-storage-domain')
roots.push('@deepseek-ai/dsh-session-query-sqlite')
roots.push('@deepseek-ai/dsh-agent-instructions')
roots.push('@deepseek-ai/dsh-tool-session-query')
roots.push('@deepseek-ai/dsh-file-reference-local', '@deepseek-ai/dsh-session-reference', '@deepseek-ai/dsh-api-workspace-files', '@deepseek-ai/dsh-tool-present')
roots.push('@deepseek-ai/dsh-client-resources', '@deepseek-ai/dsh-client-ui-sidebar-right', '@deepseek-ai/dsh-client-ui-sidebar-files', '@deepseek-ai/dsh-client-ui-sidebar-documentpreview')
roots.push('@deepseek-ai/dsh-host-plugin-inventory')
roots.push('@deepseek-ai/dsh-client-ui-settings-models')
roots.push('@deepseek-ai/dsh-api-workspace-controller', '@deepseek-ai/dsh-host-directory-picker-native')
roots.push('@deepseek-ai/dsh-host-directory-picker-browse')
roots.push('@deepseek-ai/dsh-client-ui-dockkit')
roots.push('@deepseek-ai/dsh-host-webserver')
roots.push('@deepseek-ai/dsh-app-boot')
roots.push('@deepseek-ai/dsh-typert-loader')
roots.push('@deepseek-ai/dsh-typert-generator')
roots.push('@deepseek-ai/dsh-client-hmr', '@deepseek-ai/dsh-credentials-local')
roots.push('@deepseek-ai/dsh-skill-filesystem', '@deepseek-ai/dsh-tool-skill')
roots.push('@deepseek-ai/dsh-token-meter', '@deepseek-ai/dsh-compaction-basic', '@deepseek-ai/dsh-command-compact', '@deepseek-ai/dsh-compaction-tool-result-pruner')
roots.push('@deepseek-ai/dsh-subagent-spawn-in-process', '@deepseek-ai/dsh-subagent-fork-in-process', '@deepseek-ai/dsh-tool-subagent', '@deepseek-ai/dsh-tool-subagent-control')
roots.push('@deepseek-ai/dsh-subagent-acp', '@deepseek-ai/dsh-subagent-codex', '@deepseek-ai/dsh-subagent-claude-code', '@deepseek-ai/dsh-subagent-dsh-sdk')
roots.push('@deepseek-ai/dsh-workflow-worker-thread', '@deepseek-ai/dsh-tool-workflow', '@deepseek-ai/dsh-tool-ralph')
roots.push('@deepseek-ai/dsh-spill-policy')
roots.push('@deepseek-ai/dsh-mcp-client')
roots.push('@deepseek-ai/dsh-lsp-stdio', '@deepseek-ai/dsh-tool-lsp')
roots.push('@deepseek-ai/dsh-web-search-deepseek', '@deepseek-ai/dsh-web-search-exa', '@deepseek-ai/dsh-web-search-perplexity')
roots.push('@deepseek-ai/dsh-tool-ask-user')
roots.push('@deepseek-ai/dsh-plan-mode', '@deepseek-ai/dsh-goal-round-driver', '@deepseek-ai/dsh-command-goal', '@deepseek-ai/dsh-tool-goal')
roots.push('@deepseek-ai/dsh-schedule', '@deepseek-ai/dsh-time-context')
roots.push('@deepseek-ai/dsh-hooks-codex', '@deepseek-ai/dsh-hooks-claude-code')
roots.push('@deepseek-ai/dsh-sandbox-local', '@deepseek-ai/dsh-sandbox-policy', '@deepseek-ai/dsh-fs-sandbox', '@deepseek-ai/dsh-bash-sandbox', '@deepseek-ai/dsh-pwsh-sandbox', '@deepseek-ai/dsh-tool-pwsh', '@deepseek-ai/dsh-permission-presets', '@deepseek-ai/dsh-attachment-local')
roots.push('@deepseek-ai/dsh-terminal', '@deepseek-ai/dsh-terminal-bash', '@deepseek-ai/dsh-tool-terminal', '@deepseek-ai/dsh-tool-bash-persistent', '@deepseek-ai/dsh-tool-pwsh-persistent')
roots.push('@deepseek-ai/dsh-code-runtime-worker-thread', '@deepseek-ai/dsh-agent-tool-presentation')
const uiArtifacts = ['@deepseek-ai/dsh-client-ui-cordis', '@deepseek-ai/dsh-client-ui-input-trigger', '@deepseek-ai/dsh-api-session-controller', '@deepseek-ai/dsh-client-ui-conversation', '@deepseek-ai/dsh-client-ui-chat', '@deepseek-ai/dsh-client-ui-session', '@deepseek-ai/dsh-client-ui-settings-general', '@deepseek-ai/dsh-client-ui-settings-plugins', '@deepseek-ai/dsh-client-ui-settings-plugin-inventory']
uiArtifacts.push('@deepseek-ai/dsh-client-ui-approval', '@deepseek-ai/dsh-client-ui-commands', '@deepseek-ai/dsh-client-ui-permission-presets')
uiArtifacts.push('@deepseek-ai/dsh-client-ui-skill')
uiArtifacts.push('@deepseek-ai/dsh-client-ui-subagent', '@deepseek-ai/dsh-client-ui-agent-preset')
uiArtifacts.push('@deepseek-ai/dsh-client-ui-workflow-run', '@deepseek-ai/dsh-client-ui-tool')
uiArtifacts.push('@deepseek-ai/dsh-client-ui-trajectory', '@deepseek-ai/dsh-client-ui-attachment')
uiArtifacts.push('@deepseek-ai/dsh-client-ui-user-questions')
uiArtifacts.push('@deepseek-ai/dsh-client-ui-plan', '@deepseek-ai/dsh-client-ui-goal')
uiArtifacts.push('@deepseek-ai/dsh-client-ui-schedule', '@deepseek-ai/dsh-client-ui-model-selection')
uiArtifacts.push('@deepseek-ai/dsh-client-ui-reference', '@deepseek-ai/dsh-client-ui-deliverables', '@deepseek-ai/dsh-client-ui-layout')
uiArtifacts.push('@deepseek-ai/dsh-client-ui-workspace')
uiArtifacts.push('@deepseek-ai/dsh-client-ui-directory-picker-browse')
roots.push(...uiArtifacts, '@deepseek-ai/dsh-file-reference', '@deepseek-ai/dsh-client-ui-conversation', '@deepseek-ai/dsh-client-ui-tool', '@deepseek-ai/dsh-client-ui-chat', '@deepseek-ai/dsh-client-ui-sidebar', '@deepseek-ai/dsh-client-ui-session')
// Use the published, versioned upstream native package with its original
// platform selection and prebuilt addons. It is not a rescopable TS workspace.
// The SDK client's child is an independent original Harness CLI, not Rove's
// in-process Host. Keep its exact same-version runtime dependency unchanged.
const external = new Map([['@deepseek-ai/node-addon-system', '0.1.2'], ['@deepseek-ai/dsh', '0.1.5-alpha.2']])
// The published CLI relies on auto-installed peers. Desktop intentionally
// disables that mechanism, so explicitly supply the tested original child
// runtime's peer closure without rescoping it into Rove's Host services.
const sdkRuntimePeers = {
  '@deepseek-ai/cordis-plugin-group': '1.0.2',
  ...Object.fromEntries([
    'code-runtime', 'jobs', 'output-retention', 'workflow', 'attachment',
    'util-time', 'session-persistence', 'shell', 'sandbox', 'settings',
    'compaction', 'session-query', 'anonymous-user-id', 'fs',
    'util-workspace-path', 'spill', 'sdk-protocol', 'hook-protocol',
    'subagent-in-process-driver', 'session-title-llm', 'session-telemetry',
    'authorization', 'bash-local',
  ].map(name => [`@deepseek-ai/dsh-${name}`, '0.1.5-rc.3'])),
}
for (const group of await readdir(join(upstream, 'packages'), { withFileTypes: true })) {
  if (!group.isDirectory()) continue
  for (const entry of await readdir(join(upstream, 'packages', group.name), { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const path = `packages/${group.name}/${entry.name}`
    try { const manifest = JSON.parse(await readFile(join(upstream, path, 'package.json'), 'utf8')); catalog.set(manifest.name, { path, manifest }) }
    catch (error) { if (error.code !== 'ENOENT') throw error }
  }
}
for (const entry of await readdir(join(upstream, 'vendor'), { withFileTypes: true })) {
  if (!entry.isDirectory()) continue
  const path = `vendor/${entry.name}`
  try { const manifest = JSON.parse(await readFile(join(upstream, path, 'package.json'), 'utf8')); catalog.set(manifest.name, { path, manifest }) }
  catch (error) { if (error.code !== 'ENOENT') throw error }
}
const aliases = new Map([['@deepseek-ai/cordis', '@deepseek-ai/cordis'], ['@deepseek-ai/cosmokit', '@deepseek-ai/cosmokit']])
roots.push('@deepseek-ai/dsh-persona')
const packages = new Map()
const pending = [...roots]
while (pending.length) {
  const name = pending.pop()
  if (aliases.has(name)) continue
  const entry = catalog.get(name)
  if (!entry) throw new Error(`Missing upstream workspace: ${name}`)
  aliases.set(name, name)
  packages.set(name, entry)
  for (const dependency of Object.keys({ ...entry.manifest.dependencies, ...entry.manifest.peerDependencies })) {
    if (dependency.startsWith('@deepseek-ai/') && !external.has(dependency)) pending.push(dependency)
  }
}
// The vendor snapshot remains under its upstream identity for provenance, while
// every generated consumer resolves the maintained Rove fork. This alias is set
// after graph discovery so the upstream package is still copied and hashed.
aliases.set(UPSTREAM_DOCKKIT, ROVE_DOCKKIT)
const adapt = text => text.replace(/@deepseek-ai\/[a-z0-9-]+/g, name => aliases.get(name) ?? name)
const hashes = {}
await importFoundations(upstream, destination, hashes, adapt)
for (const [originalName, { path }] of packages) {
  const source = join(upstream, path)
  const name = `harness-${originalName.replace('@deepseek-ai/', '').replace(/^dsh-/, '')}`
  const target = join(destination, name)
  await mkdir(target, { recursive: true })
  const copy = async relative => {
    for (const entry of await readdir(join(source, relative), { withFileTypes: true })) {
      const local = join(relative, entry.name)
      if (entry.isDirectory()) await copy(local)
      else if (/\.(?:ts|tsx|js|mjs|cjs|json|css)$/.test(entry.name)) {
        const original = await readFile(join(source, local), 'utf8')
        let output = adaptPresentation(originalName, local, adaptLayout(originalName, local, adaptPresets(originalName, local, adaptClientLifecycle(originalName, local, adaptConversation(originalName, local, adaptAutomation(originalName, local, adapt(original)))))))
        output = adaptAppearance(originalName, local, output)
        output = adaptSettingsWatch(originalName, local, output)
        output = adaptSettingsValues(originalName, local, output)
        output = adaptSettingsLifecycle(originalName, local, output)
        output = adaptModuleSchema(originalName, local, output)
        output = adaptDirectoryBrowser(originalName, local, output)
        output = adaptSlotInspection(originalName, local, output)
        output = adaptClientServiceInspection(originalName, local, output)
        output = adaptModuleNavigation(originalName, local, output)
        output = adaptModelPresentation(originalName, local, output)
        output = adaptInspectCatalog(originalName, local, output)
        output = adaptHostReferenceInspection(originalName, local, output)
        output = adaptBrowserLocale(originalName, local, output)
        output = adaptHostLifecycle(originalName, local, output)
        output = adaptWebServerTls(originalName, local, output)
        output = adaptQueue(originalName, local, output)
        output = adaptStatusText(originalName, local, output)
        output = adaptSkills(originalName, local, output)
        output = adaptChildImages(originalName, local, output)
        output = adaptChildFiles(originalName, local, output)
        output = adaptDrafts(originalName, local, output)
        output = adaptClientArtifacts(originalName, local, output)
        if (originalName === '@deepseek-ai/dsh-session-persistence-jsonl' && ['src/index.ts', 'lib/types/index.js', 'lib/index.js'].includes(local)) {
          output = adaptHistoryScheduling(output, local)
        }
        // Preserve project enablement through the existing native actions while
        // the original Cordis UI plugin owns all inventory and registrations.
        if (originalName === '@deepseek-ai/dsh-client-ui-cordis' && ['src/client/index.ts', 'lib/types/client/index.js', 'lib/client.js'].includes(local)) {
          const typed = local.endsWith('.ts')
          const nativeGlobal = typed ? `(globalThis as typeof globalThis & { rove?: {
            plugins: { stop(id: string): Promise<unknown>; remove(id: string): Promise<unknown>; activated(id: string): Promise<unknown> };
            onSessionEvent(listener: (event: { type: string; data: Record<string, unknown> }) => void): () => void;
            sessions: { onChanged(listener: () => void): () => void };
          } })` : 'globalThis'
          const replace = (pattern, replacement, label) => {
            if ([...output.matchAll(pattern)].length !== 1) throw new Error(`Missing original Cordis UI ${label} in ${local}`)
            output = output.replace(pattern, replacement)
          }
          replace(/const port(?:: CordisDynamicPort)? = \{/g, match => `const desktop = ${nativeGlobal}.rove;\n${match}`, 'port')
          for (const action of ['stop', 'remove']) {
            replace(new RegExp(`${action}: async \\(sessionId, pluginId\\) => \\{`, 'g'), match => `${match}
              if (desktop) {
                try { await desktop.plugins.${action}(pluginId); return { ok: true }; }
                catch (error) { return { ok: false, message: error instanceof Error ? error.message : String(error) }; }
              }`, action)
          }
          replace(/onRun: \(?request\)? => runner\.startUserRun\(request\)/g, `onRun: async (request) => {
            await runner.startUserRun(request);
            if (desktop) await desktop.plugins.activated(request.pluginId);
          }`, 'run action')
          replace(/const runner = ctx\.dynamicCordisRunner/g, match => `if (desktop) {
            ctx.effect(() => desktop.onSessionEvent(event => {
              if (event.type === 'agent/status' || event.type.startsWith('module/')
                || (event.type === 'agent/action' && event.data.phase !== 'requested' && String(event.data.tool).startsWith('cordis_'))) inventory.refresh();
            }));
            ctx.effect(() => desktop.sessions.onChanged(() => inventory.refresh()));
          }
          ${match}`, 'native inventory invalidation')
        }
        if (originalName === '@deepseek-ai/dsh-client-ui-cordis' && ['src/client/locales.ts', 'lib/types/client/locales.js', 'lib/client.js'].includes(local)) {
          const hint = 'Run controls live in the Cordis panel above Settings'
          if (output.split(hint).length !== 2) throw new Error(`Missing original Cordis panel hint in ${local}`)
          output = output.replace(hint, 'Run controls are in Cordis Plugin at the bottom of the workspace')
        }
        // Keep original Client Session navigation and report fork failures
        // through the original conversation notice surface.
        if (originalName === '@deepseek-ai/dsh-client-ui-chat' && ['src/client/apply.ts', 'lib/types/client/apply.js', 'lib/client.js'].includes(local)) {
          const typed = local.endsWith('.ts')
          const report = `ctx.get('conversation')?.input.for(binding.ctx).notify('error', error instanceof Error ? error.message : String(error))`
          const navigation = /\.then\(\(childId\) => \{\s*ctx\.sessions\.open\(childId\);?\s*\}\)\s*\.catch\(\(\) => \{\s*(?:\/\/ Fork or child-title failure leaves the source view unchanged\.)?\s*\}\)/g
          if ([...output.matchAll(navigation)].length !== 1) throw new Error(`Missing original Chat fork navigation in ${local}`)
          output = output.replace(navigation, `.then((childId) => {
            ctx.sessions.open(childId);
          }).catch((error${typed ? ': unknown' : ''}) => { ${report}; })`)
        }
        // Rove uses the original Models page without Harness's product-specific
        // internal-testing notice and official-provider onboarding dialogs.
        if (originalName === '@deepseek-ai/dsh-client-ui-settings-models' && ['src/client/index.ts', 'lib/types/client/index.js', 'lib/client.js'].includes(local)) {
          const onboarding = /ctx\.slots\.inject\(['"]settings\.onboarding['"], \(\) => ctx\.slots\.register\(\{[\s\S]*?\}, (?:WelcomeNotice|DeepSeekOnboardingDialog)\)\);?/g
          if ([...output.matchAll(onboarding)].length !== 2) throw new Error(`Missing original Models onboarding registrations in ${local}`)
          output = output.replace(onboarding, '')
        }
        // Keep the original delivery controllers and authenticated handlers;
        // the native resource scheme supplies their HTTP carrier.
        if (originalName === '@deepseek-ai/dsh-client-ui-deliverables' && ['src/client/present-open.ts', 'lib/types/client/present-open.js', 'lib/client.js'].includes(local)) {
          const hostFetch = 'fetch(PRESENT_HOST_PATH,'
          const openFetch = "fetch(action === 'open' ? url : `${url}&action=reveal`,"
          const bundledOpen = 'fetch(action === "open" ? url : `${url}&action=reveal`,'
          if (!output.includes(hostFetch) || !output.includes(openFetch) && !output.includes(bundledOpen)) throw new Error(`Missing delivery carrier in ${local}`)
          output = output.replace(hostFetch, "fetch(new URL(PRESENT_HOST_PATH, 'rove-plugin://app'),")
            .replace(output.includes(openFetch) ? openFetch : bundledOpen, "fetch(new URL(action === 'open' ? url : `${url}&action=reveal`, 'rove-plugin://app'),")
        }
        // Workspace session creation is asynchronous. Keep the original Creator
        // entry open on failure so its existing error surface remains visible.
        if (originalName === '@deepseek-ai/dsh-client-ui-agent-preset' && ['src/client/AgentPresetSection.tsx', 'lib/types/client/AgentPresetSection.js', 'lib/types/client/AgentPresetSection.d.ts', 'lib/client.js'].includes(local)) {
          output = output.replace('startCreatorDraft?: () => void', 'startCreatorDraft?: () => void | Promise<void>')
          if (!local.endsWith('.d.ts')) {
            const start = /props\.startCreatorDraft\?\.\(\);?\s+props\.close\(\);?/g
            if ([...output.matchAll(start)].length !== 1) throw new Error(`Missing Creator session action in ${local}`)
            output = output.replace(start, 'void Promise.resolve().then(() => props.startCreatorDraft?.()).then(() => props.close(), () => { /* The preset controller keeps the failure in this section. */ });')
            output = output.replace('disabled={!state.authorable}', "disabled={!state.authorable || state.status === 'loading'}")
              .replace('disabled: !state.authorable,', "disabled: !state.authorable || state.status === 'loading',")
          }
        }
        // A repeated Cordis effect disposal returns undefined. Keep the
        // original cleanup and diagnostic sink without assuming a Promise.
        if (['@deepseek-ai/dsh-tool-subagent', '@deepseek-ai/dsh-file-reference-local'].includes(originalName) && ['src/index.ts', 'lib/types/index.js', 'lib/index.js'].includes(local)) {
          const marker = 'fiber.dispose().catch('
          if (output.split(marker).length !== 2) throw new Error(`Missing original scoped disposal in ${originalName}/${local}`)
          output = output.replace(marker, 'Promise.resolve(fiber.dispose()).catch(')
        }
        // Search has its own credential card in Rove; the native Models page
        // only configures conversation credentials.
        if (originalName === '@deepseek-ai/dsh-web-search-deepseek' && ['src/provider.ts', 'lib/types/provider.js', 'lib/index.js'].includes(local)) {
          const marker = '(the web Models page writes it)'
          if (output.split(marker).length !== 2) throw new Error(`Missing search credential guidance in ${local}`)
          output = output.replace(marker, '(Settings > Plugins > Plugin configuration > Web search)')
        }
        // Node fetch attaches a non-enumerable stack accessor to the shared
        // abort cause. Copy its declared fields before strict Session logging.
        if (originalName === '@deepseek-ai/dsh-agent-loop' && ['src/agent.ts', 'lib/types/agent.js', 'lib/index.js'].includes(local)) {
          const cause = /reason: signal\.reason(?: as AgentCancelCause)?/g
          if ([...output.matchAll(cause)].length !== 1) throw new Error(`Missing turn cancellation cause in ${local}`)
          output = output.replace(cause, local.endsWith('.ts')
            ? 'reason: { ...(signal.reason as AgentCancelCause) }'
            : 'reason: { ...signal.reason }')
        }
        // Preset activation may await an external service. Hold the original
        // Agent maintenance lane so a prompt cannot start with the old tools
        // while the pending composition is later committed to its history.
        if (originalName === '@deepseek-ai/dsh-agent-presets' && ['src/index.ts', 'lib/types/index.js', 'lib/index.js'].includes(local)) {
          const commit = /const preset = await this\.recompose\(agent\.ctx, agentPreset\);?[\s\S]*?return preset\.id;?/
          if (!commit.test(output)) throw new Error(`Missing preset selection commit in ${local}`)
          output = output.replace(commit, body => `return agent.runMaintenance(async () => {\n${body}\n});`)
        }
        // Preserve the original standalone tool behavior. Rove presets explicitly
        // consume Host-owned providers; an independent SDK profile owns its own.
        if (originalName === '@deepseek-ai/dsh-tool-cordis' && ['src/index.ts', 'lib/types/index.js', 'lib/index.js', 'lib/types/index.d.ts'].includes(local)) {
          const configDoc = '/** Reuse process-owned providers when the app composes multiple presets. */'
          const configType = `${configDoc}\nexport interface Config { registerInspectProviders?: boolean }\n`
          if (local.endsWith('.d.ts')) {
            output = output.replace('apply(ctx: Context)', 'apply(ctx: Context, config?: Config)')
            output += `\n${configType}export declare const Config: import('@deepseek-ai/schemastery').default<Config>;\n`
          } else {
            const typed = local.endsWith('.ts')
            const signature = typed ? 'function apply(ctx: Context): void {' : 'function apply(ctx) {'
            if (!output.includes(signature)) throw new Error(`Missing Cordis apply in ${local}`)
            output = output.replace(signature, typed ? 'function apply(ctx: Context, config: Config = {}): void {' : 'function apply(ctx, config = {}) {')
            const registration = /for \(const provider of hostInspectProviders\(ctx\)\)/
            if (!registration.test(output)) throw new Error(`Missing Host inspect registration in ${local}`)
            output = output.replace(registration, 'if (config.registerInspectProviders !== false) $&')
            const declaration = `const Config${typed ? ': Schema<Config>' : ''} = Schema.object({ registerInspectProviders: Schema.boolean().default(true) });\n`
            const bundled = local === 'lib/index.js'
            output = `import Schema from '@deepseek-ai/schemastery';\n${typed ? configType : ''}${bundled ? '' : 'export '}${declaration}` + output
            if (bundled) output = output.replace('export { apply, inject, name };', 'export { Config, apply, inject, name };')
          }
        }
        // Rove histories predating presets used the Workspace composition.
        // Keep that identity independent of the user's current default. Bump
        // the projection generation so old cached nulls are reconstructed.
        if (originalName === '@deepseek-ai/dsh-agent-presets' && ['src/session.ts', 'lib/types/session.js', 'lib/index.js'].includes(local)) {
          if (!output.includes('header.agentPreset ?? null')) throw new Error(`Missing legacy preset projection in ${local}`)
          output = output.replace('header.agentPreset ?? null', "header.agentPreset ?? 'rove'")
          const start = output.indexOf('const agentPresetProjectionDefinition =')
          const end = output.indexOf('stateVersion: 1', start)
          if (start < 0 || end < 0) throw new Error(`Missing preset projection version in ${local}`)
          output = output.slice(0, end) + output.slice(end).replace('stateVersion: 1', 'stateVersion: 2')
        }
        // Share the original request-id deduplication with the native admission adapter.
        if (originalName === '@deepseek-ai/dsh-api-session-controller') {
          // Native admission supplies already validated, message-owned terminal
          // evidence. Keep the original model checks, receipts and inbox commit.
          const sourceType = 'import("@deepseek-ai/dsh-llm").MessageSource'
          if (['src/commands.ts', 'lib/types/commands.js', 'lib/index.js'].includes(local)) {
            const signature = local === 'src/commands.ts' ? 'async prompt(request: SessionPromptRequest)' : 'async prompt(request)'
            if (!output.includes(signature)) throw new Error(`Missing prompt admission in ${local}`)
            output = output.replace(signature, local === 'src/commands.ts'
              ? `async prompt(request: SessionPromptRequest, sourceOverride?: ${sourceType})`
              : 'async prompt(request, sourceOverride)')
            const source = /const source(?:: MessageSource)? = \{\s+kind: ['"]user['"],\s+rpcId: request\.requestId,/
            if (!source.test(output)) throw new Error(`Missing prompt source in ${local}`)
            output = output.replace(source, match => match.replace('= {', '= sourceOverride ?? {'))
          }
          if (local === 'lib/types/commands.d.ts') output = output.replace('prompt(request: SessionPromptRequest)', `prompt(request: SessionPromptRequest, sourceOverride?: ${sourceType})`)
          if (['src/index.ts', 'lib/types/index.js', 'lib/index.js'].includes(local)) {
            const marker = /prompt\(request(?:: SessionPromptRequest)?, signal(?:: AbortSignal)?\)(?:: Promise<SessionPromptValue>)? \{\s+signal.throwIfAborted\(\);?\s+return this.commands.prompt\(request\);?\s+\}/
            if (!marker.test(output)) throw new Error(`Missing native prompt delegate in ${local}`)
            const method = local === 'src/index.ts'
              ? `promptFromApp(request: SessionPromptRequest, source: ${sourceType}): Promise<SessionPromptValue> { return this.commands.prompt(request, source) }`
              : 'promptFromApp(request, source) { return this.commands.prompt(request, source); }'
            output = output.replace(marker, match => `${match}\n  /** Native app admission; not a Remote endpoint. */\n  ${method}`)
          }
          if (local === 'lib/types/index.d.ts') output = output.replace('prompt(request: SessionPromptRequest, signal: AbortSignal): Promise<SessionPromptValue>;', `prompt(request: SessionPromptRequest, signal: AbortSignal): Promise<SessionPromptValue>;\n    promptFromApp(request: SessionPromptRequest, source: ${sourceType}): Promise<SessionPromptValue>;`)
          // Match the original subagent completedTurnPrefix boundary. Extending
          // a conversation fork through inter-turn events copies the following
          // inbox admission and executes that future prompt in the new branch.
          if (['src/commands.ts', 'lib/types/commands.js', 'lib/index.js'].includes(local)) {
            const marker = /let cut = SessionLogOffset\(boundary\.seq \+ 1\);?\s+while \(cut < source\.events\.length && source\.events\[cut\]\?\.type !== ['"]turn\/start['"]\) (?:\{\s+cut = SessionLogOffset\(cut \+ 1\);?\s+\}|cut = SessionLogOffset\(cut \+ 1\);)/
            if (!marker.test(output)) throw new Error(`Missing conversation fork boundary in ${local}`)
            output = output.replace(marker, 'const cut = SessionLogOffset(boundary.seq + 1);')
          }
          if (['src/commands.ts', 'lib/types/commands.js'].includes(local)) {
            if (!output.includes('function hasPromptRequest(')) throw new Error(`Missing prompt identity helper in ${local}`)
            output = output.replace('function hasPromptRequest(', 'export function hasPromptRequest(')
          }
          if (local === 'lib/types/commands.d.ts') output += '\nexport declare function hasPromptRequest(agent: import("@deepseek-ai/dsh-agent").Agent, requestId: import("./types.js").SessionRequestId): boolean;\n'
        }
        // The original upload worker streams bytes and progress over the
        // desktop's existing Fetch carrier, just as Client HMR uses it.
        if (originalName === '@deepseek-ai/dsh-client-file-upload' && ['src/client/runtime.ts', 'lib/types/client/runtime.js', 'lib/client.js'].includes(local)) {
          const marker = /new URL\(path, origin === (?:undefined|void 0) \|\| origin === ['"]null['"] \? ['"]http:\/\/dsh.internal['"] : origin\)/
          if (!marker.test(output)) throw new Error(`Missing upload URL resolver in ${local}`)
          output = output.replace(marker, 'new URL(path, "rove-plugin://app")')
          const unusedOrigin = /(function resolveUrl\([^)]*\)(?:: URL)? \{)\s+const pageLocation = [\s\S]*?(?=\s+return new URL\(path,)/
          if (!unusedOrigin.test(output)) throw new Error(`Missing original upload origin lookup in ${local}`)
          output = output.replace(unusedOrigin, '$1')
        }
        // ClientSessions.refresh is the app's explicit Retry boundary. Relay
        // the original manager's retained failure instead of resolving a
        // failed pull as a successful refresh. No parallel error store.
        if (originalName === '@deepseek-ai/dsh-api-session-controller' && ['src/client/sessions/service.ts', 'lib/types/client/sessions/service.js', 'lib/client.js'].includes(local)) {
          const marker = 'return this.manager.refreshList()'
          if (!output.includes(marker)) throw new Error(`Missing Session refresh boundary in ${local}`)
          output = output.replace(marker, `return this.manager.refreshList().then(() => {
      const error = this.manager.getListSnapshot().error;
      if (error !== null) throw error;
    })`)
        }
        // A Lexical decoration pass re-tracks an unchanged hit before the
        // original lexicon refresh microtask runs. Keep its identity stable
        // so that refresh is not mistaken for a stale query. A real draft
        // revision still refreshes the menu and its insertion guard.
        if (originalName === '@deepseek-ai/dsh-client-ui-input-trigger' && ['src/client/controller.ts', 'lib/types/client/controller.js', 'lib/client.js'].includes(local)) {
          const marker = /this\.hit = hit;?\s+if \(same\)\s+return;?/
          if (!marker.test(output)) throw new Error(`Missing input-trigger hit identity guard in ${local}`)
          output = output.replace(marker, 'if (same && this.hit?.span.draftRev === hit.span.draftRev) return;\n    this.hit = hit;')
        }
        // Native caret movement can precede selectionchange. Reconcile it
        // before keyboard arbitration so the original pending-query guard
        // cannot pick a completion against the previous caret's span.
        if (originalName === '@deepseek-ai/dsh-client-ui-conversation' && ['src/client/input/facade.ts', 'lib/types/client/input/facade.js', 'lib/client.js'].includes(local)) {
          let getSelection = '$getSelection', isRangeSelection = '$isRangeSelection'
          if (local === 'lib/client.js') {
            const symbols = /const selection = ([\w$]+)\(\);\s+let range = null;\s+if \(([\w$]+)\(selection\)\)/.exec(output)
            if (!symbols) throw new Error('Missing bundled composer selection helpers')
            ;[, getSelection, isRangeSelection] = symbols
          }
          const marker = /(arbitrate\(key(?:: ArbitrateKey)?, composing(?:: boolean)?\)(?:: ArbitrateOutcome)? \{)\s+(return this\.deps\.inputTriggers\?\.\(\)\?\.arbitrate\(key, composing\) \?\? ['"]pass['"])/
          if (!marker.test(output)) throw new Error(`Missing composer keyboard arbitration in ${local}`)
          output = output.replace(marker, (_, signature, original) => `${signature}
    if (!composing && this.editor._updating) {
      const root = this.editor.getRootElement();
      const dom = root?.ownerDocument.getSelection();
      const selection = ${getSelection}();
      if (dom?.isCollapsed && dom.rangeCount > 0 && root?.contains(dom.anchorNode) && ${isRangeSelection}(selection)) {
        const next = selection.clone();
        next.applyDOMRange(dom.getRangeAt(0));
        if (!next.is(selection)) selection.applyDOMRange(dom.getRangeAt(0));
        const current = $projectComposer(key => this.occurrenceIdOf(key));
        if (current.caret !== null && current.caret !== this.projection.caret) {
          this.deps.inputTriggers?.()?.track(current.detectText, current.caret, { tier: guardOf(this.core.state.phase) }, this.rev);
        }
      }
    }
    ${original}`)
        }
        // The original EventSource/parser/swap chain rides the desktop's
        // resource scheme; only its URL differs from the Web carrier.
        if (originalName === '@deepseek-ai/dsh-client-hmr' && ['src/client/index.ts', 'lib/types/client/index.js', 'lib/client.js'].includes(local)) {
          const marker = 'new EventSource(EVENTS_ENDPOINT)'
          if (!output.includes(marker)) throw new Error(`Missing Client HMR EventSource in ${local}`)
          output = output.replace(marker, "new EventSource(new URL(EVENTS_ENDPOINT, 'rove-plugin://app').href)")
        }
        // The desktop is also a consumer of the original terminal primitive.
        // Expose node-pty resize and allow its TERM identity to be selected;
        // allocation, process ownership and teardown remain original code.
        if (originalName === '@deepseek-ai/dsh-subprocess' && ['src/types.ts', 'lib/types/types.d.ts'].includes(local)) {
          output = output.replace('export interface SubprocessTerminalSpawnSpec {', 'export interface SubprocessTerminalSpawnSpec {\n  /** Terminal capability name; defaults to dumb for agent tools. */\n  term?: string\n')
            .replace('export interface SubprocessTerminalHandle {', 'export interface SubprocessTerminalHandle {\n  /** Resize the live terminal; rejects after exit. */\n  resize(cols: number, rows: number): Promise<void>\n')
        }
        if (originalName === '@deepseek-ai/dsh-subprocess-local') {
          if (['src/linux-scope.ts', 'lib/types/linux-scope.js', 'lib/index.js'].includes(local)) {
            // A launcher killed before systemd attaches it can leave an empty
            // scope marked active. Complete final escalation with systemd's
            // own stop operation, then retain the original quiescence check.
            const result = 'const result = this.runSync(this.systemctl, ['
            const wake = 'this.wakeObservation()'
            if (!output.includes(result) || !output.includes(wake)) throw new Error(`Missing original scope signalling anchors in ${local}`)
            output = output.replace(result, 'let result = this.runSync(this.systemctl, [')
              .replace(wake, `if (signal === 'SIGKILL' && result.error === undefined && result.status === 0) {
      result = this.runSync(this.systemctl, ['--user', '--no-block', 'stop', this.unit], {
        encoding: 'utf8', env: managerEnvironment(), timeout: SYSTEMCTL_TIMEOUT_MS,
      });
    }
    ${wake}`)
          }
          if (['src/index.ts', 'lib/types/index.js', 'lib/index.js'].includes(local)) {
            output = output.replace(/name: ['"]dumb['"]/g, "name: spec.term ?? 'dumb'")
              .replace(/TERM: ['"]dumb['"]/g, "TERM: spec.term ?? 'dumb'")
          }
          if (['src/terminal.ts', 'lib/types/terminal.js', 'lib/index.js'].includes(local)) {
            const typed = local.endsWith('.ts')
            const marker = 'async write(data' + (typed ? ': string): Promise<void>' : ')') + ' {'
            if (!output.includes(marker)) throw new Error(`Missing original terminal write method in ${local}`)
            output = output.replace(marker, `async resize(cols${typed ? ': number' : ''}, rows${typed ? ': number' : ''})${typed ? ': Promise<void>' : ''} {\n    if (this.exited) throw new Error('terminal process has exited');\n    this.terminal.resize(cols, rows);\n  }\n\n  ${marker}`)
          }
          if (local === 'lib/types/terminal.d.ts') output = output.replace('    write(data:', '    resize(cols: number, rows: number): Promise<void>;\n    write(data:')
        }
        // Independent author workspaces resolve the protocol's published
        // declarations from node_modules, not an upstream source registration.
        if (originalName === '@deepseek-ai/dsh-typert-generator' && ['src/analyzer.ts', 'lib/types/analyzer.js', 'lib/index.js'].includes(local)) {
          const marker = /if \((?:registration|this\.registrationForFile\(declaration\.getSourceFile\(\)\.fileName\))\?\.name === ['"]@deepseek-ai\/dsh-typert-protocol['"]\)\s+return true;?/
          if (!marker.test(output)) throw new Error(`Missing Typert protocol identity check in ${local}`)
          output = output.replace(marker, "$&\n    if (externalModuleIdentityForFile(declaration.getSourceFile().fileName)?.package === '@deepseek-ai/dsh-typert-protocol') return true;")
          output = adaptTypertPackagePaths(output, local)
        }
        // Expose the original carrier operations without reproducing their
        // request validation, reserved-event dispatch or endpoint selection.
        if (originalName === '@deepseek-ai/dsh-api-gateway') {
          if (local === 'src/index.ts') output = output.replace('private claimsEndpoint(', 'claimsEndpoint(').replace('private async dispatchRpc(', 'async dispatchRpc(')
          if (local === 'lib/types/index.d.ts') output = output.replace('private claimsEndpoint;', 'claimsEndpoint(endpoint: string): boolean;').replace('private dispatchRpc;', "dispatchRpc(endpoint: string, payload: unknown, signal: AbortSignal): Promise<import('@deepseek-ai/dsh-client-connection').ConnectionRpcResult>;")
        }
        if (originalName === '@deepseek-ai/dsh-client-connection') {
          if (local === 'src/rpc-host.ts' || local === 'lib/types/rpc-host.js') output = output.replace('function rpcFetchHandler(', 'export function rpcFetchHandler(')
          if (local === 'lib/types/rpc-host.d.ts') output += "\n/** Original Connection envelope handler for the native carrier. */\nexport declare function rpcFetchHandler(channel: string, handler: import('./rpc.js').ConnectionRpcHandler): ConnectionFetchHandler;\n"
        }
        // Rove supports an explicit external Include tree as well as the core
        // tree. Resolve each package at its actual owning Loader tree.
        if (originalName === '@deepseek-ai/dsh-typert-loader' && ['src/index.ts', 'lib/index.js', 'lib/types/index.js'].includes(local)) {
          output = output.replace('const require = createRequire(ctx.baseUrl)', 'const baseUrl = ctx.baseUrl')
            .replace('require.resolve(`${pkgName}/package.json`)', 'createRequire([...ctx.loader.entries()].find(entry => entry.options.name === pkgName)?.parent.tree.ctx.baseUrl ?? baseUrl).resolve(`${pkgName}/package.json`)')
        }
        await mkdir(dirname(join(target, local)), { recursive: true })
        await writeFile(join(target, local), output)
        hashes[`${name}/${local}`] = { source: createHash('sha256').update(original).digest('hex'), imported: createHash('sha256').update(output).digest('hex') }
      }
    }
  }
  await copy('src')
  await copy('lib')
  // Original protocol fixtures exercise the real external products without
  // cloud credentials; retain them as test-only source with the same hashes.
  const fixture = {
    '@deepseek-ai/dsh-subagent-codex': 'responses-fixture.ts',
    '@deepseek-ai/dsh-subagent-claude-code': 'messages-fixture.ts',
    '@deepseek-ai/dsh-subagent-acp': 'mock-acp-server.ts',
    '@deepseek-ai/dsh-client-ui-sidebar-documentpreview': 'pdf-fixture.ts',
  }[originalName]
  if (fixture) {
    const local = `tests/${fixture}`
    const content = await readFile(join(source, local), 'utf8')
    await mkdir(join(target, 'tests'), { recursive: true })
    await writeFile(join(target, local), content)
    hashes[`${name}/${local}`] = { source: createHash('sha256').update(content).digest('hex'), imported: createHash('sha256').update(content).digest('hex') }
  }
  // The emitted ESM components retain relative CSS imports. Place the
  // styles beside them with the same checked queue presentation adaptation.
  if (uiArtifacts.includes(originalName)) {
    const styles = async relative => {
      for (const entry of await readdir(join(source, 'src', relative), { withFileTypes: true })) {
        const local = join(relative, entry.name)
        if (entry.isDirectory()) await styles(local)
        else if (entry.name.endsWith('.css')) {
          const original = await readFile(join(source, 'src', local), 'utf8')
          const output = adaptAppearance(originalName, `lib/types/${local}`, adaptStatusText(originalName, `lib/types/${local}`, adaptQueue(originalName, `lib/types/${local}`, adapt(original))))
          await mkdir(dirname(join(target, 'lib/types', local)), { recursive: true })
          await writeFile(join(target, 'lib/types', local), output)
          hashes[`${name}/lib/types/${local}`] = { source: createHash('sha256').update(original).digest('hex'), imported: createHash('sha256').update(output).digest('hex') }
        }
      }
    }
    await styles('')
  }
  if (originalName === '@deepseek-ai/dsh-agent-presets') {
    // Keep the original guides aligned with this deployment's discovery contracts.
    // The filesystem provider resolves these installed resources, including offline.
    for (const skill of ['cordis-plugin-development', 'editing-cordis-compositions']) {
      const resource = `presets/cordis/skills/${skill}/SKILL.md`
      const content = await readFile(join(source, resource), 'utf8')
      const resources = skill === 'editing-cordis-compositions'
        ? { 'SKILL.md': adaptCreatorSkill(content) } : pluginDevelopmentSkillResources(content)
      for (const [relative, output] of Object.entries(resources)) {
        const path = `presets/cordis/skills/${skill}/${relative}`
        await mkdir(dirname(join(target, path)), { recursive: true })
        await writeFile(join(target, path), output)
        hashes[`${name}/${path}`] = { source: createHash('sha256').update(content).digest('hex'), imported: createHash('sha256').update(output).digest('hex') }
      }
    }
  }
  const original = JSON.parse(await readFile(join(source, 'package.json'), 'utf8'))
  if (original.dsh?.bundle?.patch) {
    const resource = original.dsh.bundle.patch.replace(/^\.\//, '')
    const content = await readFile(join(source, resource), 'utf8')
    const output = adapt(content)
    await mkdir(dirname(join(target, resource)), { recursive: true })
    await writeFile(join(target, resource), output)
    hashes[`${name}/${resource}`] = { source: createHash('sha256').update(content).digest('hex'), imported: createHash('sha256').update(output).digest('hex') }
  }
  if (original.scripts?.postinstall) await copy('scripts')
  const dependencies = { ...original.dependencies, ...Object.fromEntries(Object.entries(original.peerDependencies ?? {}).filter(([name]) => !original.peerDependenciesMeta?.[name]?.optional)) }
  // The pure-React ESM artifact externalizes these dependencies upstream.
  // Resolve its actual imports when consuming the artifact outside that repo.
  if (['@deepseek-ai/dsh-client-ui-primitives', '@deepseek-ai/dsh-client-store', '@deepseek-ai/dsh-client-ui-dockkit'].includes(originalName)) {
    const artifact = await readFile(join(source, 'lib/index.js'), 'utf8')
    for (const match of artifact.matchAll(/^import .*?["']([^"']+)["'];/gm)) {
      if (match[1].startsWith('.')) continue
      const name = match[1].startsWith('@') ? match[1].split('/').slice(0, 2).join('/') : match[1].split('/')[0]
      dependencies[name] = name === 'react' || name === 'react-dom' ? '^19.1.0' : original.devDependencies[name]
      if (!dependencies[name]) throw new Error(`Missing artifact dependency: ${name}`)
    }
  }
  const mapped = Object.fromEntries(Object.entries(dependencies).map(([name, version]) => [aliases.get(name) ?? name, aliases.has(name) ? 'workspace:*' : external.get(name) ?? version]))
  if (['@deepseek-ai/dsh-sdk-jsonrpc-server', '@deepseek-ai/dsh-acp'].includes(originalName)) {
    mapped['@deepseek-ai/dsh-agent-presets'] = 'workspace:*'
    mapped['@deepseek-ai/dsh-cordis-host-runner'] = 'workspace:*'
  }
  // Rove's Node Host uses Loader's original bare-package resolver. Its
  // optional native peer is required by this composition, as in Harness boot.
  if (originalName === '@deepseek-ai/cordis-plugin-loader') mapped['node-addon-require-builtin'] = original.peerDependencies['node-addon-require-builtin']
  // Published declarations augment this protocol; upstream source builds resolve
  // its devDependency through workspace paths, while Rove consumes declarations.
  if (originalName === '@deepseek-ai/dsh-typert-registry') mapped['@deepseek-ai/dsh-typert-protocol'] = 'workspace:*'
  if (originalName === '@deepseek-ai/dsh-tool-cordis') mapped['@deepseek-ai/schemastery'] = 'workspace:*'
  // Upstream declarations refer to its workspace devDependencies. Link the
  // packages already selected for this composition so their type currency
  // remains intact outside the original workspace.
  for (const dependency of Object.keys(original.devDependencies ?? {})) {
    if (aliases.has(dependency)) mapped[aliases.get(dependency)] = 'workspace:*'
  }
  if (uiArtifacts.includes(originalName)) {
    for (const dependency of ['react', 'react-dom', 'clsx', '@tanstack/react-virtual', 'diff']) if (original.devDependencies?.[dependency]) mapped[dependency] = dependency.startsWith('react') ? '^19.1.0' : original.devDependencies[dependency]
  }
  if (originalName === '@deepseek-ai/dsh-client-ui-conversation') {
    mapped['@types/react'] = '^19.1.0'
    mapped['@types/react-dom'] = '^19.1.0'
    for (const dependency of ['lexical', '@lexical/plain-text', '@lexical/history', '@lexical/utils', '@lexical/text']) mapped[dependency] = original.devDependencies[dependency]
  }
  const manifest = { name: originalName, version: original.version, private: true, type: 'module', main: original.main, types: original.types, exports: original.exports, dsh: original.dsh, license: original.license, dependencies: mapped }
  if (uiArtifacts.includes(originalName)) manifest.exports['./ui/*'] = { types: './lib/types/client/*.d.ts', default: './lib/types/client/*.js' }
  if (originalName === '@deepseek-ai/dsh-client-ui-directory-picker-browse') {
    await writeFile(join(target, 'UPSTREAM.md'), `# Harness directory browser integration\n\nSource: deepseek-ai/deepseek-harness, commit ${revision}, ${path}.\n\nThe original BrowseDirectoryFlow additionally registers into the optional rove.workspace.directoryFlow slot. The terminal frame supplies the existing directory-flow owner props; the original plugin retains its injected services, locale, component, navigation and disposal. Its original two slot registrations are unchanged. Source, emitted JavaScript, declarations and Client bundle adaptations are checked in scripts/import-harness-directory-browser.mjs and recorded in ../harness-import.json. No cross-plugin value import or alternate directory browser is introduced. See ../../specs/124-remote-workspaces.md.\n`)
  }
  if (originalName === '@deepseek-ai/dsh-client-locale') manifest.exports['./locales'] = { types: './lib/types/locales/index.d.ts', default: './lib/types/locales/index.js' }
  if (originalName === '@deepseek-ai/dsh-workspace') manifest.exports['./paths'] = { types: './lib/types/paths.d.ts', default: './lib/types/paths.js' }
  if (originalName === '@deepseek-ai/dsh-session-persistence-jsonl') manifest.exports['./format'] = { types: './lib/types/format.d.ts', default: './lib/types/format.js' }
  if (originalName === '@deepseek-ai/dsh-api-session-controller') manifest.exports['./list'] = { types: './lib/types/list.d.ts', default: './lib/types/list.js' }
  if (originalName === '@deepseek-ai/dsh-api-session-controller') manifest.exports['./commands'] = { types: './lib/types/commands.d.ts', default: './lib/types/commands.js' }
  if (originalName === '@deepseek-ai/dsh-client-connection') manifest.exports['./rpc-host'] = { types: './lib/types/rpc-host.d.ts', default: './lib/types/rpc-host.js' }
  if (originalName === '@deepseek-ai/dsh-client-ui-input-trigger') manifest.exports['./types'] = { types: './lib/types/types.d.ts', default: './lib/types/types.js' }
  if (originalName === '@deepseek-ai/dsh-tool-cordis') manifest.exports['./catalog'] = { types: './lib/types/api-catalog.d.ts', default: './lib/types/api-catalog.js' }
  if (originalName === '@deepseek-ai/dsh-tool-cordis') manifest.exports['./providers'] = { types: './lib/types/providers.d.ts', default: './lib/types/providers.js' }
  if (originalName === '@deepseek-ai/dsh-cordis-host-runner') {
    for (const helper of ['sandbox', 'lifecycle']) manifest.exports[`./${helper}`] = { types: `./lib/types/${helper}.d.ts`, default: `./lib/types/${helper}.js` }
  }
  if (originalName === '@deepseek-ai/dsh-api-remotes') manifest.dependencies['@deepseek-ai/dsh-skill'] = 'workspace:*'
  const manifestSource = await readFile(join(source, 'package.json'), 'utf8')
  const adaptedManifest = JSON.parse(adapt(JSON.stringify(manifest)))
  // Keep the vendor snapshot's package identity explicit. Its consumers use the
  // Rove alias above; the snapshot itself is the upstream provenance record.
  if (originalName === UPSTREAM_DOCKKIT) adaptedManifest.name = originalName
  if (originalName === '@deepseek-ai/dsh-sdk-client') {
    for (const [peer, version] of Object.entries(sdkRuntimePeers)) adaptedManifest.dependencies[peer] ??= version
  }
  const manifestOutput = JSON.stringify(adaptedManifest, null, 2) + '\n'
  await writeFile(join(target, 'package.json'), manifestOutput)
  hashes[`${name}/package.json`] = { source: createHash('sha256').update(manifestSource).digest('hex'), imported: createHash('sha256').update(manifestOutput).digest('hex') }
  try { await copyFile(join(source, 'LICENSE'), join(target, 'LICENSE')) }
  catch (error) { if (error.code !== 'ENOENT') throw error; await copyFile(join(upstream, 'LICENSE'), join(target, 'LICENSE')) }
  await writeFile(join(target, 'UPSTREAM.md'), `# Harness provider snapshot\n\nSource: deepseek-ai/deepseek-harness, commit ${revision}, ${path}.\n\nSource, JavaScript build snapshots, and declarations are copied with package-name adaptations only. Runtime algorithms are unchanged. Import using \`node scripts/import-harness.mjs /path/to/deepseek-harness\`; review source and artifacts together. The application consumes the build snapshots. See ../harness-import.json for exact file hashes and ../README.md for integration notes.\n`)
  if (originalName === '@deepseek-ai/dsh-client-modules') {
    await writeFile(join(target, 'UPSTREAM.md'), `# Harness Client artifact reuse\n\nSource: deepseek-ai/deepseek-harness, commit ${revision}, ${path}.\n\nThe original registry, activation audits, graph composition, source-map format, revision rules and HMR lifecycle are retained. A measured startup optimization reuses each plugin's immutable combo response while its record and revision stay unchanged. Weak keys release removed records; rebuild revisions invalidate reuse. Line counting uses string search, and identity-map encoding avoids an intermediate array. The checked source, emitted ESM and Host bundle transformation is in scripts/harness-client-artifacts.mjs. See ../harness-import.json for original and adapted hashes and ../../specs/182-startup-cost.md for evidence.\n`)
  }
  if (originalName === '@deepseek-ai/dsh-workspace') {
    await writeFile(join(target, 'UPSTREAM.md'), `# Harness Workspace lifecycle\n\nSource: deepseek-ai/deepseek-harness, commit ${revision}, ${path}.\n\nThe private unchanged-record Error sentinel retains its original identity, message and no-op transaction behavior. Its unused stack is cleared so importing the package through a Host Loader cannot retain that Host through V8 call-site references. scripts/import-harness-host-lifecycle.mjs checks the source, emitted ESM and bundle adaptation. See ../harness-import.json and ../../specs/152-host-release.md.\n`)
  }
  if (originalName === '@deepseek-ai/dsh-host-webserver') {
    await writeFile(join(target, 'UPSTREAM.md'), (await readFile(join(target, 'UPSTREAM.md'), 'utf8')).replace('Runtime algorithms are unchanged.', 'Original request dispatch and lifecycle are retained.').trimEnd() + '\n\nOptional TLS reads explicit Host PEM certificate/key files and selects node:https inside the original WebServer. Request dispatch, routes, upgrades, compression and Cordis cleanup remain original. scripts/import-harness-webserver-tls.mjs applies the checked source, emitted code and declaration adaptation. No private key bytes are stored in Settings. See ../../specs/377-document-sharing-https.md.\n')
  }
  if (originalName === '@deepseek-ai/dsh-session-persistence-jsonl') {
    await writeFile(join(target, 'UPSTREAM.md'), `# Harness history scheduling\n\nSource: deepseek-ai/deepseek-harness, commit ${revision}, ${path}.\n\nThe original Zstandard reader yields between complete frames every 16 ms instead of 500 ms so large cold-history reads keep the desktop Host responsive. Frame decoding, JSONL validation, cancellation, ownership, recovery and cache algorithms remain original; an individual frame remains synchronous. scripts/harness-history-scheduling.mjs checks and reproduces the source, emitted ESM and package bundle adaptation. See ../harness-import.json for hashes and ../../specs/151-history-read-responsiveness.md for measurements and delivery status.\n`)
  }
  if (['@deepseek-ai/dsh-client-ui-input-trigger', '@deepseek-ai/dsh-client-ui-conversation', '@deepseek-ai/dsh-api-session-controller'].includes(originalName)) {
    await writeFile(join(target, 'UPSTREAM.md'), `# Harness Client integration\n\nSource: deepseek-ai/deepseek-harness, commit ${revision}, ${path}.\n\nPackage names and emitted UI exports are adapted for Rove. The input-trigger importer preserves unchanged hit identity across decoration passes so lexicon refresh is retained. The Conversation input shell reconciles native caret movement before keyboard arbitration, preserving the original pending-refinement guard. Session refresh relays the original manager's retained read error; conversation forks end at the selected turn/end. Native admission exposes hasPromptRequest and the unchanged resolvePromptFileReceipts helper through ./commands and adds a non-Remote promptFromApp delegate accepting Host-supplied message source metadata while retaining original prompt validation, attachment checks and receipt admission. Queue edits replace only text blocks while retaining admitted non-text content, source metadata and occurrence identity. The original Client projection exposes mixed-message text and the queue dock retains attachment previews during editing. scripts/import-harness-queue.mjs records the checked source and artifact adaptations. The Client create command also forwards the Host contract's existing agentPreset field for preset-specific Workspace navigation. Applicable source, emitted ESM, declarations and Host/Client bundles carry the recorded adaptations. See ../harness-import.json, ../README.md and ../../specs/41-attachments.md.\n`)
  }
  if (originalName === '@deepseek-ai/dsh-client-ui-layout') {
    await writeFile(join(target, 'UPSTREAM.md'), `# Harness Layout integration\n\nSource: deepseek-ai/deepseek-harness, commit ${revision}, ${path}.\n\nThe original entry owns the Layout store, main-panel lookup and withdrawal reconciliation, navigation cancellation, theme presentation and standard root slots. A checked adaptation adds the ordinary layout.frame slot and passes the original frame props to its occupant. The original AppFrame is the default contribution and waits for its actual UiSession dependency through Cordis injection; Rove supplies its terminal-first frame through the same slot registry. No second store, navigation controller or renderer is added. Source, emitted ESM, declarations and the Client bundle are adapted together by scripts/import-harness-layout.mjs. Source and independently installed Linux frame replacement is qualified; remaining native-capability packaging and its evidence are tracked in the application composition specification. See ../harness-import.json and ../../specs/84-application-composition.md.\n`)
  }
  if (originalName === '@deepseek-ai/dsh-client-ui-settings-models') {
    await writeFile(join(target, 'UPSTREAM.md'), `# Harness Models presentation\n\nSource: deepseek-ai/deepseek-harness, commit ${revision}, ${path}.\n\nRove retains the original Models forms, catalog discovery, protocol selection, validation, credential operations, Settings mutations and lifecycle. Product-specific internal-testing and official-provider onboarding registrations are omitted. A data-rove-models attribute on the original section and its error view scopes the native workbench styling. scripts/import-harness-model-presentation.mjs applies the same checked attribute to source, emitted ESM and the Client bundle. No provider fields, operations or storage paths are replaced. See ../harness-import.json for hashes.\n`)
  }
  if (originalName === '@deepseek-ai/dsh-client-ui-settings-general') {
    await writeFile(join(target, 'UPSTREAM.md'), `# Harness Settings shell integration\n\nSource: deepseek-ai/deepseek-harness, commit ${revision}, ${path}.\n\nThe original Settings shell, sections, persistence and connection controls remain in use. Conversation onboarding is rendered by a child component only when the real useSessions source is composed. Without that source, the original shell remains available and no conversation onboarding runs. This supplies no fabricated Session source and preserves React hook order when providers change. The checked source, ESM, declaration and Client-bundle adaptation is in import-harness-client-lifecycle.mjs; hashes are recorded in ../harness-import.json.\n`)
  }
  if (['@deepseek-ai/dsh-api-session-controller', '@deepseek-ai/dsh-client-ui-conversation'].includes(originalName)) {
    await writeFile(join(target, 'UPSTREAM.md'), (await readFile(join(target, 'UPSTREAM.md'), 'utf8')).trimEnd() + '\n\nContinuable child image input uses the original Subagent image admission and attachment store. scripts/import-harness-child-images.mjs connects the existing composer controls and submission retirement, preserves the caller request identity, and retains image-only intake when the native child-file carrier is absent. Original parent authorization, one-shot refusal, model checks and canonical image reads remain unchanged. Source, emitted JavaScript, declarations and browser bundles are adapted together. See ../../specs/96-child-image-input.md.\n')
  }
  if (originalName === '@deepseek-ai/dsh-api-session-controller') {
    await writeFile(join(target, 'UPSTREAM.md'), (await readFile(join(target, 'UPSTREAM.md'), 'utf8')).trimEnd() + '\n\nClient Session withdrawal uses an original ordered Cordis effect: withdraw the service and await its dependents before releasing Session scopes and the manager. An ordinary child Fiber owns the Session scope fibers, and its disposer belongs to that same ordered effect so parent unload cannot release them concurrently. The checked transformation in import-harness-client-lifecycle.mjs covers source, ESM and the Client bundle. It adds no state migration or replacement lifecycle. See ../../specs/84-application-composition.md.\n')
  }
  if (originalName === '@deepseek-ai/dsh-client-ui-session') {
    await writeFile(join(target, 'UPSTREAM.md'), `# Harness Session UI integration\n\nSource: deepseek-ai/deepseek-harness, commit ${revision}, ${path}.\n\nThe original UiSession service and its original slot adapter are owned by separate Cordis child fibers in an ordered effect. The adapter is installed before the service becomes available and remains installed until service dependents finish withdrawal. The original class, source registry, pending interactions, Session bindings and renderer semantics remain unchanged. Checked source, ESM, declarations and Client-bundle transformations live in import-harness-client-lifecycle.mjs; hashes are recorded in ../harness-import.json. See ../../specs/84-application-composition.md.\n`)
  }
  if (originalName === '@deepseek-ai/dsh-client-ui-renderer') {
    await writeFile(join(target, 'UPSTREAM.md'), `# Harness renderer integration\n\nSource: deepseek-ai/deepseek-harness, commit ${revision}, ${path}.\n\nThe original renderer's service availability predicate requires a root registration; original slots/changed notifications recheck it. The original browser kernel's dependency lifetime therefore unmounts an absent Layout and mounts its restoration. A mounted RootOutlet returns no content after its root registration is withdrawn, allowing asynchronous dependency cleanup to settle without a boot-order error. The initial SlotRegistry.renderSlot guard still rejects rendering before any root registration; a registered but abdicated root retains its original error face. Root-only applications render without a Session adapter. The root retains the same scope component, subscribes to the original adapter roster and binds its real source only while its provider is present; root outlets read an optional binding, while session and session-maybe outlets still reject a missing adapter. No substitute Session source is installed. Other slot validation and error reporting remain original. Checked source, ESM and Client-bundle transformations live in import-harness-client-lifecycle.mjs; hashes are recorded in ../harness-import.json. See ../../specs/84-application-composition.md.\n`)
  }
  if (originalName === '@deepseek-ai/dsh-cordis-client-runner') {
    await writeFile(join(target, 'UPSTREAM.md'), `# Harness Client runner integration\n\nSource: deepseek-ai/deepseek-harness, commit ${revision}, ${path}.\n\nThe original inspection registry gains an idempotent asynchronous disposer. It cancels active queries, prevents queued or later publication, waits for already admitted publication and clears the Host mirror. The original runner owns that disposer; the native desktop also awaits it before disposing the Client context and closing its transport. Diagnostics remain visible. Registry, evaluator, dynamic-package ownership and run orchestration remain original. Checked transformations in import-harness-client-lifecycle.mjs cover source, emitted ESM, declarations and the Client bundle; hashes are recorded in ../harness-import.json. See ../../specs/84-application-composition.md. Slot inspection returns one live topology level per query; childCount identifies unexpanded direct children, and existing exact-root queries retain full contracts and occupants. This checked source/ESM/Client-bundle adaptation lives in import-harness-slot-inspection.mjs. See ../../specs/158-progressive-slot-discovery.md. Client Service inspection selects exact member documentation and individual referenced type declarations; missing selectors settle with navigation notes. The checked source/ESM/Client-bundle adaptation lives in import-harness-client-service-inspection.mjs. The original service catalog, evaluator and query routing remain unchanged. See ../../specs/161-client-service-discovery.md. The original Slot generator and scanner now include Rove source roots; generated contracts include its native extension points in source, emitted ESM and the Client bundle. See ../../specs/167-rove-slot-contracts.md.\n`)
  }
  if (originalName === '@deepseek-ai/dsh-client-locale') {
    await writeFile(join(target, 'UPSTREAM.md'), `# Harness Locale integration\n\nSource: deepseek-ai/deepseek-harness, commit ${revision}, ${path}.\n\nThe original runtime, dictionaries, settings and Language UI implementations are unchanged. The importer exposes the existing common English dictionary beside LocaleRuntime in the Client entry, declaration, ESM and factory, as well as through the existing ./locales ESM export. Rove's ordinary desktop-client package consumes the original preloaded factory for its English-only composition, without bundling another plugin implementation or changing the Client purity gate. See ../harness-import.json, scripts/import-harness-browser-boot.mjs and ../../specs/84-application-composition.md.\n`)
  }
  if (originalName === '@deepseek-ai/dsh-client-ui-conversation') {
    await writeFile(join(target, 'UPSTREAM.md'), `# Harness Conversation integration\n\nSource: deepseek-ai/deepseek-harness, commit ${revision}, ${path}.\n\nThe complete original entry owns InputHub, submission policy, draft mirrors, Conversation controllers, slots and queue/todo docks. An optional native carrier admits source-attributed terminal captures through the existing input transaction, and releases their IDs. Preset preparation uses the original composer-block registry. Its optional publisher identity keeps preset and model-route blocks independent; editable blocks disable submission while retaining draft editing. Provider cleanup retracts its own block. Uploaded file/image serialization and receipt settlement remain original. The existing shell disposer also belongs to the Conversation provider so retained Sessions do not retain a withdrawn provider's editor, input listeners or attachments. Original Cordis child scopes and yielded disposers keep the assembly and input alive through presentation removal; view-selection subscriptions stop before removal can recreate bindings. Presentation callbacks retain their controller while their registrations drain. The earlier native caret reconciliation is retained. Accessible editor/file-picker labels and English action copy match Rove's terminal sidebar. Checked transformations in import-harness-conversation.mjs, import-harness-presets.mjs and import-harness.mjs cover source, emitted ESM, declarations and the Client bundle. No second input machine, attachment controller or plugin lifecycle is introduced. See ../harness-import.json and ../../specs/84-application-composition.md.\n`)
  }
  if (originalName === '@deepseek-ai/dsh-client-ui-theme') {
    await writeFile(join(target, 'UPSTREAM.md'), `# Harness Theme integration\n\nSource: deepseek-ai/deepseek-harness, commit ${revision}, ${path}.\n\nThe original ThemeRuntime, override layers and presenter remain in use. The checked status-text adapter darkens the default light success, warning-label and error aliases for normal text. It lightens the dark error alias for readable menu badges. Source CSS and the original Client factory carry the same adaptation; custom theme/token overrides retain their original precedence. See ../harness-import.json and ../../specs/153-plugin-status-text.md.\n`)
  }
  if (originalName === '@deepseek-ai/dsh-client-ui-cordis') {
    await writeFile(join(target, 'UPSTREAM.md'), `# Harness Cordis UI integration\n\nSource: deepseek-ai/deepseek-harness, commit ${revision}, ${path}.\n\nThe original plugin owns inventory, approvals, run cards, business-view slots and @plugin references. In the Electron carrier its stop/remove/run actions use the existing native project-aware endpoints so saved enablement remains durable, and native project/session events invalidate that same inventory. Other carriers retain the original actions. The English panel hint names Rove's existing location. Status labels use the existing secondary-text alias instead of the low-contrast caption alias; checked transformations cover source CSS, emitted CSS and the original Client factory. Failed Run cards also retain the original tool-result error when failed activation supplies no successful run identifier; the checked status adapter covers source, emitted ESM and the Client factory. Other checked transformations cover source, emitted ESM and the Client bundle. Registry, runner, approval, ownership and disposal algorithms are unchanged. See ../harness-import.json and ../../specs/83-cordis-ui-composition.md.\n`)
  }
  if (originalName === '@deepseek-ai/dsh-client-ui-chat') {
    await writeFile(join(target, 'UPSTREAM.md'), `# Harness Chat integration\n\nSource: deepseek-ai/deepseek-harness, commit ${revision}, ${path}.\n\nThe original Chat plugin owns its registries, views, settings and dictionaries. Successful branching uses the original sessions.open on every carrier. The native application reads the selected Session explicitly instead of overriding Client navigation. Fork failures reach the original Conversation input notices. Checked transformations cover source, emitted ESM and the Client bundle; projection, branching and paging implementations remain original. Rove contributes captured terminal evidence through the original context-node slot. The original ContextMessageNodeView, AssistantNodeView and commandOf helpers are provided through chatPresentation for the lifetime of this plugin. The public Client entry declares its service interface. Rove consumes it through original Cordis injection, so removing or replacing Chat also retracts dependent presentation without preventing application startup. No helper implementation is copied or re-evaluated. See ../harness-import.json and ../../specs/82-chat-composition.md.\n`)
  }
  if (originalName === '@deepseek-ai/dsh-client-ui-sidebar-documentpreview') {
    await writeFile(join(target, 'UPSTREAM.md'), `# Harness PDF presentation integration\n\nSource: deepseek-ai/deepseek-harness, commit ${revision}, ${path}.\n\nThe original openPdf and renderPdfPage helpers are provided through pdfPresentation for this plugin lifetime. Source, emitted ESM, declarations and the consumed Client factory are adapted together by scripts/import-harness-presentation.mjs. Loading, Worker ownership, same-version assets, rendering and cancellation algorithms remain unchanged. Rove consumes the existing factory through original Cordis service injection without bundling another PDF engine. See ../harness-import.json and ../../specs/245-inline-pdf-reading.md.\n`)
  }
  if (originalName === '@deepseek-ai/dsh-client-ui-tool') {
    await writeFile(join(target, 'UPSTREAM.md'), `# Harness Tool presentation service\n\nSource: deepseek-ai/deepseek-harness, commit ${revision}, ${path}.\n\nThe original ToolRow, toolRowModel and parsedToolCall helpers are provided through toolPresentation for this plugin lifetime, with a public Client service interface. Source, emitted ESM, declarations and the Client factory are adapted together by scripts/import-harness-presentation.mjs. Implementations and registries remain unchanged. Ordinary Rove contributions use original Cordis service injection, including dependency withdrawal and recovery; the original bundle purity gate remains in force. See ../harness-import.json and ../../specs/84-application-composition.md.\n`)
  }
  if (originalName === '@deepseek-ai/dsh-client-file-upload') {
    await writeFile(join(target, 'UPSTREAM.md'), `# Harness file upload integration\n\nSource: deepseek-ai/deepseek-harness, commit ${revision}, ${path}.\n\nUpstream package identities are preserved. The original upload worker resolves requests against rove-plugin://app for the native desktop carrier. Its Worker, progress, cancellation and response parsing remain original. A zero-byte Blob uses XHR.send(null) so Electron does not attempt to read an absent blob body; the original Host accepts that empty request through the same streaming upload route. Source, emitted ESM and Client bundle carry the same URL adaptation. The Host resolver registration retains its callback inside an identity-stable registration object so Cordis service tracing cannot defeat the existing disposer comparison. The original single-resolver contract and cold Session resolution remain unchanged; checked source, emitted ESM and Host bundle transformations are in scripts/import-harness-host-lifecycle.mjs. See ../harness-import.json and ../../specs/41-attachments.md.\n`)
  }
  if (['@deepseek-ai/dsh-client-file-upload', '@deepseek-ai/dsh-api-session-controller', '@deepseek-ai/dsh-client-ui-conversation'].includes(originalName)) {
    await writeFile(join(target, 'UPSTREAM.md'), (await readFile(join(target, 'UPSTREAM.md'), 'utf8')).trimEnd() + '\n\nNative child files use the original uploader under the exact ordinary parent and the original Host Subagent delivery adapters. The app exposes the unchanged Session receipt resolver. Conversation observes native-carrier availability through an original snapshot store and Cordis dependency effect; withdrawal restores image-only intake while existing drafts remain owned by the original Conversation. Original receipt binding, attachment storage, child lineage, cancellation and continuation remain authoritative. Checked source, ESM, declaration and Client-bundle transformations are in scripts/import-harness-child-files.mjs. See ../../specs/100-child-file-input.md.\n')
  }
  if (originalName === '@deepseek-ai/dsh-client-ui-conversation') {
    await writeFile(join(target, 'UPSTREAM.md'), (await readFile(join(target, 'UPSTREAM.md'), 'utf8')).trimEnd() + '\n\nUnsent attachment persistence is a Rove adaptation within the original ConversationController. IndexedDB retains browser File bytes and native capture payloads, never old Host upload receipts. Restored files use the original uploader. Original pending submissions, queued request identities and canonical user/message events reconcile interrupted sends before restoration. Native evidence uses the existing carrier and parser. Original Cordis disposal drains admitted writes; withdrawal releases live objects while retaining saved drafts. scripts/import-harness-drafts.mjs, harness-draft-controller.ts and harness-draft-storage.ts reproduce the source, ESM, declarations and Client bundle together. This adds no plugin evaluator, permission policy, upload registry or submission path. See ../../specs/102-durable-attachment-drafts.md for qualification status.\n')
  }
  if (originalName === '@deepseek-ai/dsh-typert-generator') {
    await writeFile(join(target, 'UPSTREAM.md'), `# Harness Typert generator\n\nSource: deepseek-ai/deepseek-harness, commit ${revision}, ${path}.\n\nThe importer preserves package names and recognizes the protocol's installed declarations in the existing isTypeMetaSymbol lookup. External declarations reached through physical workspace paths use their nearest package manifest, so vendored packages have the same identity as installed packages without preserving duplicate dependency symlinks. Upstream recognizes registered workspace sources and ambient protocol declarations; independent plugin workspaces also consume the published protocol package. The original analyzer, emitter, strict codec rules and build hook remain in use. The same adaptation is recorded in source, the ESM analyzer and the package bundle. See ../harness-import.json for hashes and scripts/import-harness.mjs for the checked transformation.\n`)
  }
  if (originalName === '@deepseek-ai/dsh-tool-subagent') {
    await writeFile(join(target, 'UPSTREAM.md'), `# Harness Subagent tools\n\nSource: deepseek-ai/deepseek-harness, commit ${revision}, ${path}.\n\nThe original scoped-tool cleanup accepts Cordis's single-shot disposer returning undefined after prior disposal. Promise.resolve normalizes that return before the existing rejection diagnostic. Ownership, release ordering, policies, model selection and tool execution are unchanged. The checked adaptation covers source, emitted ESM and the Host bundle; hashes are recorded in ../harness-import.json. See ../../specs/68-child-module-delivery.md.\n`)
  }
  if (originalName === '@deepseek-ai/dsh-file-reference-local') {
    await writeFile(join(target, 'UPSTREAM.md'), `# Harness local file references\n\nSource: deepseek-ai/deepseek-harness, commit ${revision}, ${path}.\n\nThe original Agent prompt cleanup accepts Cordis's single-shot disposer returning undefined after prior disposal. Promise.resolve normalizes that return before the existing rejection diagnostic and tracked cleanup task. Search, invalidation, prompt ownership and release ordering are unchanged. The checked adaptation covers source, emitted ESM and the Host bundle; hashes are recorded in ../harness-import.json. See ../../specs/78-module-management.md.\n`)
  }
  if (['@deepseek-ai/dsh-api-remotes', '@deepseek-ai/dsh-client-ui-skill'].includes(originalName)) {
    await writeFile(join(target, 'UPSTREAM.md'), `# Harness Skill invalidation\n\nSource: deepseek-ai/deepseek-harness, commit ${revision}, ${path}.\n\nThe original Remote assembly forwards the Skill registry's existing skills/change event. Its type-only declaration remains owned by the original Skill package. The original Skill UI subscribes and clears its per-session catalog through its existing invalidation path, preserving scoped reads, cancellation, preset/reset behavior and Fiber disposal. No additional watcher, cache or transport is introduced. Checked transformations in scripts/import-harness-skills.mjs cover source, emitted JavaScript, declarations and runtime bundles; ../harness-import.json records their hashes. See ../../specs/95-live-skill-discovery.md.\n`)
  }
  if (originalName === '@deepseek-ai/dsh-client-hmr') {
    await writeFile(join(target, 'UPSTREAM.md'), `# Harness Client development reload\n\nSource: deepseek-ai/deepseek-harness, commit ${revision}, ${path}.\n\nUpstream package identities are preserved. The browser EventSource resolves the original endpoint against rove-plugin://app so it uses Rove's native desktop carrier. The original WebServer route, bundle polling, SSE frame parser, serialized module invalidation and Loader/Fiber replacement are unchanged. Source, emitted ESM and the browser bundle carry the same URL adaptation. This package is composed only by explicit source development mode. See ../harness-import.json and specs/32-plugin-development.md.\n`)
  }
  if (originalName === '@deepseek-ai/dsh-agent-presets') {
    await writeFile(join(target, 'UPSTREAM.md'), `# Harness Agent presets\n\nSource: deepseek-ai/deepseek-harness, commit ${revision}, ${path}.\n\nOriginal discovery, authoring, standing composition and scope ownership are retained. Preset selection now holds the original Agent runMaintenance lane while mounting and recording the composition, so input arriving during a slow external connection cannot execute with the old tools and then acquire the new preset record. Rove's pre-preset histories map an absent creation-header preset to the fixed rove composition instead of the current default. The original projection state version becomes 2 to invalidate older cached null values. Checked transformations cover source, emitted ESM and bundle; immutable Session data is not rewritten. Rove supplies explicit preset roots and its own consumer compositions. The original composition-authoring Skill is also shipped, with checked deployment-path, tool-name, live-inspection and provider-configuration adaptations in import-harness-creator.mjs. The dynamic-plugin Skill retains its runtime instructions with checked discovery updates for paginated directories and exact member lookup. Its entry and five reference files are derived from the same original SKILL.md; each imported hash records that original source hash. Every adapted upstream section is retained once, and the original Skill resource directory and read tool provide access. See ../../specs/166-authoring-skill-discovery.md and ../../specs/169-authoring-skill-resources.md. Upstream package identities are preserved. See ../harness-import.json and specs/42-agent-presets.md.\n`)
  }
  if (originalName === '@deepseek-ai/dsh-client-ui-workspace') {
    await writeFile(join(target, 'UPSTREAM.md'), `# Harness Workspace navigation\n\nSource: deepseek-ai/deepseek-harness, commit ${revision}, ${path}.\n\nThe original UiWorkspace service retains navigation cancellation, workspace resolution, blank-session reuse and archive policy. An optional agentPreset on startSession/openWorkspace uses the original Session create command to prepare a separate preset-specific Session before selection. Explicit-preset failures and supersession reject to the original Settings Creator action; ordinary navigation retains its previous error reporting. The Host already accepts this field; its creation transaction and failure handling are unchanged. Checked transformations in import-harness-presets.mjs cover source, emitted ESM, declarations and the Client bundle. See ../harness-import.json and ../../specs/84-application-composition.md.\n`)
  }
  if (originalName === '@deepseek-ai/dsh-client-ui-agent-preset') {
    await writeFile(join(target, 'UPSTREAM.md'), `# Harness Creator entry\n\nSource: deepseek-ai/deepseek-harness, commit ${revision}, ${path}.\n\nThe complete original entry owns the chooser, header label, roster and Settings section. Registrations wait for their original slots, including after Conversation replacement. Preset preparation contributes an editable block to the original Conversation registry, scoped to its Cordis owner; transport failure releases the block and reports a retryable refusal. Concurrent projection echoes do not duplicate an admitted selection. Creator awaits original Workspace navigation with an explicit preset, closes only on success, and retains visible errors on failure. Workspace navigation creates a separate Session using the existing Host create contract before changing selection. Original controllers, roster, copy and Host preset policy remain in use. Checked transformations in import-harness-presets.mjs and import-harness.mjs cover source, emitted ESM, declarations and the Client bundle. See ../../specs/73-creator-mode.md and ../harness-import.json.\n`)
  }
  if (originalName === '@deepseek-ai/dsh-tool-cordis') {
    await writeFile(join(target, 'UPSTREAM.md'), `# Harness Cordis tools\n\nSource: deepseek-ai/deepseek-harness, commit ${revision}, ${path}.\n\nThe original Host inspect providers are exposed through ./providers and registered once by Rove's Host composition. The tool entry retains its original standalone registrations by default. Rove presets explicitly set registerInspectProviders: false so copied compositions consume those shared Host registrations. This preserves the published SDK child's original discovery when it composes the tool directly. The boolean Config schema, declaration, source, emitted ESM and bundle carry the same checked adaptation. The model-facing cordis_inspect_list tool now pages provider/method names and returns complete descriptions and input/output schemas for one exact platform/provider/method. The original full registry list, query validation, Host/Client routing, scopes and disposal remain unchanged. Checked source, emitted ESM, prompt and bundle transformations are in scripts/import-harness-inspect-catalog.mjs; see ../../specs/164-inspection-catalog.md. Original Host Service and Event reference queries page directories and expose complete selected member/listener and type documentation through scripts/import-harness-host-reference-inspection.mjs. The generated reference catalogs remain unchanged; see ../../specs/165-host-reference-discovery.md. Upstream package identities are preserved. See ../harness-import.json and specs/42-agent-presets.md.\n`)
  }
  if (originalName === '@deepseek-ai/dsh-agent-loop') {
    await writeFile(join(target, 'UPSTREAM.md'), `# Harness AgentLoop\n\nSource: deepseek-ai/deepseek-harness, commit ${revision}, ${path}.\n\nUpstream package identities are preserved. A checked correction copies the enumerable AgentCancelCause fields when recording an aborted turn. Node fetch can attach a non-enumerable stack accessor to its shared abort reason; passing that object directly to Session.append violates the original lossless-JSON rule and leaves the turn without its end event. Source, emitted ESM and bundle carry the same one-line correction. Cancellation causes, scheduling, dispatch and Session validation remain original. See ../harness-import.json and specs/45-web-search.md.\n`)
  }
  if (originalName === '@deepseek-ai/dsh-web-search-deepseek') {
    await writeFile(join(target, 'UPSTREAM.md'), `# Harness DeepSeek search\n\nSource: deepseek-ai/deepseek-harness, commit ${revision}, ${path}.\n\nUpstream package identities are preserved. The missing-key diagnostic points to Rove's original Web search card under Settings > Plugins > Plugin configuration instead of the upstream Models page. The checked copy-only transformation covers source, emitted ESM and Host bundle. Provider selection, credentials, requests and results remain original. See ../harness-import.json and ../../specs/45-web-search.md.\n`)
  }
  if (originalName === '@deepseek-ai/dsh-sdk-client') {
    await writeFile(join(target, 'UPSTREAM.md'), `# Harness SDK child client\n\nSource: deepseek-ai/deepseek-harness, commit ${revision}, ${path}.\n\nClient implementation, protocol algorithms and package identities are unchanged. The independent child retains @deepseek-ai/dsh@0.1.5-alpha.2 and its same-version launcher check. The manifest explicitly supplies that registry CLI graph's required original-namespace peers because the desktop installer disables automatic peer installation. These dependencies belong to the external child, not Rove's Host. Source and prepared lockfiles pin the tested registry graph. See ../harness-import.json and ../../specs/46-external-subagents.md.\n`)
  }
  if (['@deepseek-ai/dsh-sdk-jsonrpc-server', '@deepseek-ai/dsh-acp'].includes(originalName)) {
    await writeFile(join(target, 'UPSTREAM.md'), `# Harness automation bridge\n\nSource: deepseek-ai/deepseek-harness, commit ${revision}, ${path}.\n\nUpstream package identities are preserved. Checked application integration mounts the existing Agent Presets roster in the original pre-publication setup, records/restores its identity, and binds original dynamic-runner undefinition to that Agent's Context disposal. An optional workspace config restricts this one-workspace Rove Host at the existing request boundaries. Wire identities, protocol messages, attachment admission, scheduling, model selection, ACP MCP mounts and permissions, and original close/cancel/shutdown algorithms remain unchanged. Source, emitted ESM, bundles and declarations are adapted together by scripts/import-harness-automation.mjs. See ../harness-import.json and ../../specs/57-automation-entry-points.md.\n`)
  }
  if (['@deepseek-ai/dsh-subprocess', '@deepseek-ai/dsh-subprocess-local'].includes(originalName)) {
    await writeFile(join(target, 'UPSTREAM.md'), `# Harness subprocess provider\n\nSource: deepseek-ai/deepseek-harness, commit ${revision}, ${path}.\n\nUpstream package identities are preserved. The terminal primitive additionally exposes node-pty resize(cols, rows) and a term spawn option, defaulting to the original dumb value. Rove's visible xterm uses these display operations. A Linux correction follows successful final SIGKILL with systemctl --user --no-block stop for that exact owned scope. Killing the launcher before scope attachment can otherwise leave an empty scope marked active indefinitely. The original manager-observed quiescence and error handling still determine completion; no process-tree fallback or successful-timeout shortcut is added. The importer changes source, emitted implementation and declarations together. All other allocation, identity, managed-range, disposal and host-exit mechanics remain the original implementation. See ../harness-import.json and scripts/import-harness.mjs.\n`)
  }
  if (['@deepseek-ai/dsh-cordis-client-runner', '@deepseek-ai/dsh-client-ui-sidebar', '@deepseek-ai/dsh-client-ui-settings-general', '@deepseek-ai/dsh-client-ui-settings-plugins'].includes(originalName)) {
    await writeFile(join(target, 'UPSTREAM.md'), (await readFile(join(target, 'UPSTREAM.md'), 'utf8')).trimEnd() + '\n\nModule navigation uses a read-only projection of the original runner component-ownership WeakMap, fenced to the live activation. Slot liveness and shadowing remain owned by the original registry. An optional sidebar.settings owner callback exposes the original Settings shell section navigation and withdraws with that shell; retired callbacks reject. Settings navigation rows project live winners to avoid duplicate shadowed IDs; the configurable plugin directory also uses current keyed winners so one namespace renders one card. No additional runtime, ownership registry, settings editor or navigation service is introduced. The checked adaptation in scripts/import-harness-module-navigation.mjs covers source, emitted ESM, declarations and Client bundles. See ../../specs/191-module-navigation.md.\n')
  }
  if (['@deepseek-ai/dsh-settings', '@deepseek-ai/dsh-api-remotes', '@deepseek-ai/dsh-client-ui-settings'].includes(originalName)) {
    await writeFile(join(target, 'UPSTREAM.md'), (await readFile(join(target, 'UPSTREAM.md'), 'utf8')).trimEnd() + '\n\nSettings namespace registration and disposal emit a distinct invalidation through the original contained event fan-out. The existing Remote event path forwards it and the original shared describe mirror reloads through its existing in-flight queue. Document writes, revisions, validation and persistence are unchanged. The checked source, emitted ESM, declaration and bundle adaptation is scripts/import-harness-settings-lifecycle.mjs.\n')
  }
  if (['@deepseek-ai/dsh-settings', '@deepseek-ai/dsh-util-values'].includes(originalName)) {
    await writeFile(join(target, 'UPSTREAM.md'), (await readFile(join(target, 'UPSTREAM.md'), 'utf8')).trimEnd() + '\n\nSettings reuses the original util-values intrinsic Object-prototype predicate across JavaScript realms. The importer exposes that existing helper and replaces Settings\' realm-local prototype identity comparison, which rejected ordinary object literals from the original code runner. Class instances and lossy JSON still fail the existing validation; persistence, revision fencing, queues and authorization are unchanged. Source, ESM and declarations are covered by scripts/import-harness-settings-values.mjs.\n')
  }
  if (originalName === '@deepseek-ai/dsh-cordis-host-runner') {
    await writeFile(join(target, 'UPSTREAM.md'), (await readFile(join(target, 'UPSTREAM.md'), 'utf8')).trimEnd() + '\n\nThe Host closure exposes its existing Schemastery dependency as Schema so generated modules can register their own settings through the original Settings service. Inspection documents the constructor. No Settings persistence, authorization, validation or runner lifecycle is replaced. Source, ESM and declarations use scripts/import-harness-module-schema.mjs.\n')
  }
  if (originalName === '@deepseek-ai/dsh-client-ui-conversation') await writeFile(join(target, 'UPSTREAM.md'), (await readFile(join(target, 'UPSTREAM.md'), 'utf8')) + "\nStopping a running conversation is owned by the original composer. Its existing independent Stop control also remains visible for ordinary sessions while a draft makes Send primary. Source, emitted ESM and the Client bundle use the checked transformation in scripts/import-harness-conversation.mjs. Session cancellation, queue retention and subagent routing are unchanged.\n")
  if (appearanceUpstreamNotes[originalName]) await writeFile(join(target, 'UPSTREAM.md'), (await readFile(join(target, 'UPSTREAM.md'), 'utf8')) + '\n## Rove appearance adaptation\n\n' + appearanceUpstreamNotes[originalName] + '\n')
  if (originalName === '@deepseek-ai/dsh-client-ui-chat') await writeFile(join(target, 'UPSTREAM.md'), (await readFile(join(target, 'UPSTREAM.md'), 'utf8')) + '\nThe status-copy adapter in `scripts/import-harness-status-text.mjs` replaces the original branded activity label with the shared Rove `Roving…` translations. The original Chat locale key, language-pack contract, status lifetime and elapsed-time indicator remain unchanged. Source, emitted locale ESM and the consumed Client bundle carry the same copy.\n')
}
const browserStub = await readFile(join(upstream, 'apps/web/src/node-module-stub.ts'), 'utf8')
await mkdir(join(destination, 'harness-browser'), { recursive: true })
await writeFile(join(destination, 'harness-browser/package.json'), JSON.stringify({ name: '@rove/harness-browser', version: '0.0.0', private: true, type: 'module', license: 'MIT', dependencies: { '@deepseek-ai/cordis': 'workspace:*', '@deepseek-ai/cordis-plugin-loader': 'workspace:*', '@deepseek-ai/dsh-client-modules': 'workspace:*', '@deepseek-ai/dsh-client-ui-renderer': 'workspace:*', '@deepseek-ai/dsh-client-ui-theme': 'workspace:*', '@deepseek-ai/dsh-client-store': 'workspace:*', '@deepseek-ai/dsh-client-ui-slots': 'workspace:*', '@deepseek-ai/dsh-client-ui-primitives': 'workspace:*', [ROVE_DOCKKIT]: 'workspace:*', react: '^19.1.0', 'react-dom': '^19.1.0', '@types/react': '^19.1.0', '@types/react-dom': '^19.1.0' } }, null, 2) + '\n')
await copyFile(join(upstream, 'LICENSE'), join(destination, 'harness-browser/LICENSE'))
await writeFile(join(destination, 'harness-browser/node-module-stub.ts'), browserStub)
hashes['harness-browser/node-module-stub.ts'] = { source: createHash('sha256').update(browserStub).digest('hex'), imported: createHash('sha256').update(browserStub).digest('hex') }
const presenter = await readFile(join(upstream, 'packages/client/ui-layout/src/client/theme-presenter.ts'), 'utf8')
const adaptedPresenter = adapt(presenter)
await writeFile(join(destination, 'harness-browser/theme-presenter.ts'), adaptedPresenter)
hashes['harness-browser/theme-presenter.ts'] = { source: createHash('sha256').update(presenter).digest('hex'), imported: createHash('sha256').update(adaptedPresenter).digest('hex') }
for (const name of ['seed.ts', 'platform.ts', 'loader-status.ts']) {
  const source = await readFile(join(upstream, 'packages/client/web/src', name), 'utf8')
  const output = adapt(source)
  await writeFile(join(destination, 'harness-browser', name), output)
  hashes[`harness-browser/${name}`] = { source: createHash('sha256').update(source).digest('hex'), imported: createHash('sha256').update(output).digest('hex') }
}
await importBrowserBoot(upstream, destination, hashes, adapt)
await importDesktop(upstream, destination, hashes)
await importDesktopRelease(upstream, destination, hashes)
await importPluginBuild(upstream, destination, hashes, adapt)
await importLauncher(upstream, destination, hashes)
await importClientCatalog(upstream, destination, hashes)
await syncRoveDockkitPackage(resolve(import.meta.dirname, '..'), join(destination, 'harness-client-ui-dockkit'))
await writeFile(join(destination, 'harness-import.json'), JSON.stringify({ revision, roots, external: Object.fromEntries(external), foundations: ['vendor/cordis', 'vendor/cosmokit'], packages: [...packages.values()].map(entry => entry.path), aliases: Object.fromEntries(aliases), files: hashes }, null, 2) + '\n')
console.log(`Imported ${packages.size} Harness packages from ${revision}`)
