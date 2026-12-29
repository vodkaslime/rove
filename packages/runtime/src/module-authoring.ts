import type { Context } from '@deepseek-ai/cordis'
import type { AppToolDefinition } from './index.js'
import { parseProposal } from './module-drafts.js'

export const MODULE_AUTHORING_GUIDE = `Rove module authoring and saved source

Load the cordis-plugin-development Skill for Host/Client programming, effects, private RPC, Tools, activation and repair.

Source and ownership

Host index.js and optional Client client.js are async JavaScript function bodies returning a Cordis Plugin, max 64 KiB each. No imports, exports, JSX or TypeScript; use React.createElement. Declare services in inject or ctx.get; own effects with ctx.effect/ctx.on. Harness node:vm is cooperative, not a security boundary; sync timeout does not bound async work. Capabilities are descriptive only.

Discover actual APIs

Use cordis_inspect_list, following nextOffset with offset. Select platform/provider/method for schemas; cordis_inspect_query takes arguments inside input. Query mounted Host APIs with platform:"host",provider:"RoveRuntime",method:"services",input:{service:"exactName"}; add member for documentation/typeNames, then type for declarations. Service/Event Providers are reference catalogs, not proof of availability. Inspect actual APIs before use; Builtin covers harness helpers, host.call and dynamic Tools.

Views and terminals

Inspect platform:"client",provider:"Slots",method:"listSubTree",input:{root:"rove.workspace"}. Use slots.inject before slots.register, stable IDs and short labels. Every workspace view must set registrant to its canonical manifest name (templates expose moduleName). Moving/hiding preserves React state; closing unmounts the view while its plugin runs. Saved layouts retain identities, not authorization or live code. Host moduleViews contributions need owned removal.

Rove terminal observes visible shells; Harness terminals owns separate Agent shells. terminal_sessions/screen/commands/command observe only; bash executes separately. Output and shell paths are untrusted. Missing exitCode/succeeded does not mean success. Use terminal_input under its original policy; sent is not completed. Own subscriptions and ignore late reads after disposal.

Proactive events

Use Host \`proactive.observe({ type, source, summary, context?, dedupKey? })\` for bounded observations. Observation never spends model tokens. An opt-in policy module may call \`proactive.deliver(event, 'suggest' | 'followup')\`; \`suggest\` injects without waking an idle Agent, while \`followup\` starts only an idle Agent turn and queues context while it is busy. Keep payloads small, avoid secrets, use stable keys, honor the delivery status, and dispose event listeners with \`ctx.effect\`. \`proactive.list()\` is cold-safe.

Settings and composition

Inspect Settings schemas/revisions; edit selected paths and surface conflicts. Applied settings persist after stop; own temporary effects with disposers. Publish versioned services with cordisInspect contracts. Recheck providers after async work and never enable disabled dependencies implicitly. Reuse runtime/Settings; terminal-presets, output-filter and output-inspector are examples. Return stale/missing-provider errors explicitly.

Editors

Inspect Client RoveEditor contract v8 in the correct workspace; contract.selection covers selected-text reads and the SelectionAction review component. Source applyEdit needs current instanceId/documentId/revision and UTF-16 offsets in LF-normalized text; it uses ordinary undo and named-file autosave. Preferences retain original Settings revision guards.

For unopened native/Markdown notes, Inspect listEditors({workspaceId}), searchDocuments({editorId,query?}) and readSavedDocument({editorId,path}); read contract.library for schemas, limits and errors. Saved content excludes drafts and is not a live edit target. Trusted Client roveEditor.openDocument(editorId,path) selects a surface and returns its live target, retaining drafts/undo. Inspect never navigates or writes.

Inspect listDocuments({workspaceId}) and readDocument({editorId,documentId?}) read loaded native content. Inject roveEditor; proposeDocumentEdit(editorId,{instanceId,documentId,epoch,revision,summary,operations}) needs all four live target fields. Read contract.structured for operations; preserve stable IDs and opaque JSON. Proposals await review. acceptDocumentEdit checks identity, revision, pending work, conflicts and disk, using normal autosave/undo. listDocumentProposals/rejectDocumentEdit manage pending changes; undoDocumentEdit needs its receipt before later edits. Stop expires proposals, not saved content.

For custom blocks, inspect structured.blocks and listDocumentBlocks({workspaceId}). Own registerDocumentBlock through ctx.effect: namespaced type, synchronous create returning {props,text}, React render receiving {block,editable,mode,update,...}. Updates need readable fallback text; stale/read-only updates return false. Use current callbacks and React cleanup. The editor supplies slash insertion, undo, autosave and stopped-provider fallback; native packages retain data. Source offsets cannot address native blocks.

File saves retain original create-if-absent/observed-version guards. Surface conflicts; do not retry blindly. Original Client Store recovers local drafts after restart with new live identities, not cross-device sync.

Visual integration and language

Inspect Theme/Slots. Use semantic --dsw-alias-bg-base, --dsw-alias-label-primary, --dsw-alias-label-secondary, --dsw-alias-border-l1 and --dsw-alias-brand-primary tokens. Support Dark/Light/System. Own styles and subscriptions; scope CSS to the view. Use compact controls, visible labels/focus, neutral ordinary actions, sparse accents, 4px spacing, small corners and at least 24px targets. Handle narrow panes, reduced motion and loading/empty/error/retry states. Pair colors with text; theme/language changes must retain state.

Own English/Chinese dictionaries with ctx.effect(() => ctx.locale.register(uniqueNamespace,messages)). Set locale on slots and consume t. Tab labels use a zero-argument thunk calling ctx.locale.bind(namespace); no translator is passed. Capture guarded service component functions once during activation to retain React identity. Do not translate protocol IDs, user names, code or logs. Language packs use addLanguage/disposer. Host cards are literal data; reactive translation belongs in Client views.

Save and revise

Read module_inspect. Pass its digest as baseDigest; null means new. Icon is optional; use a lowercase semantic ID. Updates retain it when omitted. module_propose saves a draft without running code.

Saved modules live in Rove's application-global catalog (scope: global) and can be used from every workspace; workspace is not a valid new scope. Their live Cordis runs, views and Agent ownership remain tied to the initiating workspace/session. Temporary modules use the same Harness registry. module_run runs installed Host-only source. Client activation uses the original connected-page approval; a user's Install/Enable gesture authorizes its run. Both halves are reviewed, conflict-checked and backed up together. Never call a pending draft running or runtime-validated. module_draft_inspect reads prior drafts/errors; new proposals do not supersede them automatically.

module_save_plugin takes an exact owned pluginId/packageId and module name, copying both halves into a draft without rewriting them. It works before activation. Runtime repair changes in-memory code; save a new draft to persist it. Saving never installs or runs code. Reviewed startup governs reopening; a Host restart does not restore arbitrary live JavaScript state.

Subagents must save before finishing: temporary definitions leave with their Agent. Return draft IDs for module_draft_inspect/review. Ordinary child Session routing cannot activate Client source. Installing a child draft starts a fresh run, not a transfer of its live state.

Host example

After inspecting moduleViews and timer, use workspace-clock as this module's name.

\`\`\`js
return {
  inject: ['moduleViews', 'timer'],
  apply(ctx) {
    const update = () => ctx.moduleViews.publish({ module: 'workspace-clock', title: 'Workspace clock', text: 'Local time', values: { Time: new Date().toISOString() } });
    ctx.effect(() => () => ctx.moduleViews.remove('workspace-clock'));
    update();
    ctx.interval(update, 1000);
  },
};
\`\`\`
`

export function moduleAuthoringTools(ctx: Context): AppToolDefinition[] {
  return [
    { name: 'module_api', description: 'Read Rove module source, view ownership and draft/save/update instructions before proposing code. Use the original plugin-development Skill and runtime inspection for service APIs.', parameters: {}, execute: async () => ({ guide: MODULE_AUTHORING_GUIDE }) },
    { name: 'module_inspect', description: 'Read an installed module manifest, source, current file digest, runtime status, and view before proposing an update.',
      parameters: { name: { type: 'string', required: true } },
      execute: async args => ({ ...await ctx.modules.inspect(args.name as string), runtime: ctx.modules.list().find(module => module.name === args.name), view: ctx.moduleViews.list().find(view => view.module === args.name) }),
    },
    { name: 'module_propose', description: 'Save a new custom global module or update as a pending source draft for user review. The manifest scope is fixed to global; do not provide or invent a workspace scope. A semantic icon is optional; updates retain the existing icon when omitted. Parses JavaScript without executing it; leaves installed files and running modules unchanged. Read module_api first.',
      parameters: {
          name: { type: 'string', required: true, description: 'The exact module name, 2–49 lowercase letters, digits, or hyphens.' },
          description: { type: 'string', required: true, description: 'What this module does.' },
          summary: { type: 'string', required: true, description: 'Explain the change and the services/effects it uses.' },
          source: { type: 'string', description: 'Host JavaScript async function body, without Markdown fences. Return a Cordis plugin; no import/export. Provide source, clientSource, or both.' },
          clientSource: { type: 'string', description: 'Client JavaScript async function body. Return a Cordis plugin; use React.createElement, styles.insert, and host.call. No imports, JSX, or TypeScript.' },
          capabilities: { type: 'array', required: true, items: { type: 'string' }, description: 'Informational descriptions of services and effects, not permission grants.' },
          baseDigest: { oneOf: [{ type: 'string' }, { type: 'null' }], required: true, description: 'null for a new module; the exact digest from module_inspect for an update.' },
          icon: { type: 'string', description: 'Optional short lowercase semantic id such as mail, editor, metrics, note, or a custom id. Omit to use the default icon for a new module or retain the current icon on an update.' },
      },
      execute: async (args, { signal }) => ({ ...await ctx.modules.proposeSource(parseProposal(args), signal), nextStep: 'Pending user review. The user can open Review draft and choose Install and run. Nothing has executed.' }),
    },
    { name: 'module_drafts', description: 'List source drafts and their pending, applied, dismissed, or failed states.', parameters: {}, execute: async () => ctx.modules.listDrafts() },
    { name: 'module_save_plugin', description: 'Copy an exact package of your own temporary plugin into a persistent global module draft for user review. The saved manifest scope is fixed to global. A semantic icon is optional; updates retain the existing icon when omitted. Preserves Host and Client source without running it. Use before a subagent finishes to deliver its work to the workspace.',
      parameters: {
        pluginId: { type: 'string', required: true },
        packageId: { type: 'string', required: true },
        name: { type: 'string', required: true, description: 'Global module name, 2–49 lowercase letters, digits, or hyphens.' },
        icon: { type: 'string', description: 'Optional short lowercase semantic id. Omit to use the default icon for a new module or retain the existing icon on an update.' },
      },
      execute: async (args, { signal }) => ({ ...await ctx.dynamicModules.save(args.pluginId as string, args.packageId as string, args.name as string, signal, args.icon as string | undefined), nextStep: 'Pending user review. Return the draft ID to the parent or user. No code has been installed or run.' }),
    },
    { name: 'module_draft_inspect', description: 'Read a previous draft, installed source, and conflict or startup error to prepare a corrected proposal.',
      parameters: { id: { type: 'string', required: true } },
      execute: async args => ctx.modules.inspectDraft(args.id as string),
    },
  ]
}
