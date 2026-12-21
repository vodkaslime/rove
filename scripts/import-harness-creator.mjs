/** Adapt original authoring guides to the actual Rove deployment and inspection contracts. */
export function adaptPluginDevelopmentSkill(source) {
  let output = source
  const replace = (before, after) => {
    if (output.split(before).length !== 2) throw new Error(`Missing plugin development guide anchor: ${before}`)
    output = output.replace(before, after)
  }
  replace('1. Call `cordis_inspect_list` to obtain the Providers, methods, and schemas currently registered on Host and Client.',
    '1. Call `cordis_inspect_list` for the registered Host/Client Provider and method names. Directory pages contain names, not schemas. Follow `nextOffset` using the list tool\'s top-level `offset`. Select `platform`, `provider`, and `method` on that same tool to obtain one complete method schema.')
  replace('2. Select the smallest set of `cordis_inspect_query` calls needed to read the exact Services, Events, Builtins, Slots, Theme tokens, or Tools that the implementation will use.',
    '2. Query only the contracts needed for the implementation. Put the selected method\'s arguments inside `cordis_inspect_query.input`. For a Rove workspace view, inspect the Client `Slots.listSubTree` schema, then query `{"platform":"client","provider":"Slots","method":"listSubTree","input":{"root":"rove.workspace"}}`. Repeating a query without `input` returns the same directory; it does not descend or advance a page.')
  replace('Discover current Host/Client Providers and method schemas in one call; refresh after the runtime capability directory changes',
    'Discover Provider/method names, follow directory pages, then select one exact method for its complete schema; refresh after capability changes')
  replace('- `Service.listService`: without `service`, returns every callable Service with its purpose and exact method signatures. Query the selected `service` again for access rules, structured method descriptions/parameters/returns, and only its referenced types.',
    '- `Service.listService`: Host directories return paginated service keys; follow `nextOffset` using `input.offset`. The Client directory retains its original service summaries. On either platform, select `input.service` for member signatures, then add the exact returned `member` signature for complete documentation and `typeNames`; add a returned `type` name for complete declarations. Host member directories also paginate; keep `service` when passing `offset`. Omit `offset` on exact member/type queries; Client queries do not accept it.')
  replace('- `Event.listEvents`: without `event`, returns every Event with its purpose, dispatch mode, and exact listener signature. Query the selected `event` again for its structured listener contract and only its referenced types; a Waterfall listener must call `next()`.',
    '- `Event.listEvents`: Host directories return paginated event names and dispatch modes; follow `nextOffset` using `input.offset`. Select `input.event` for its complete listener contract and `typeNames`, then add a returned `type` for complete declarations. Omit `offset` on exact event/type queries. Client Event discovery retains its original directory and exact-event contracts; inspect its schema before querying. A Waterfall listener must call `next()`.')
  replace('- `Tool.listTools`: returns Tool schemas actually visible to the current Agent, including dynamically registered Tools.',
    '- `Tool.listTools`: lists Tool names visible to the current Agent, including dynamic Tools. Follow `nextOffset` using `input.offset`, then select `input.name` for the complete original Tool description and parameter schema. Omit `offset` when selecting a name. Registration, Agent scope and disposal determine visibility.')
  replace('- `Slots.listSubTree`: without `root`, returns compact live trees with each Slot\'s purpose, kind, scope, registration keys, replacement risk, and children. With an exact `root`, it also returns that selected Slot\'s full contract, props, and current occupants while keeping descendants compact.',
    '- `Slots.listSubTree`: without `input.root`, returns live roots and their immediate children. Query a returned child name as `input.root` to descend; `childCount` counts unexpanded direct children. An exact root returns that Slot\'s full contract, props and current occupants, plus one level of child topology. Read the exact target contract before registration.')
  replace('On both platforms, the timer is a Service named `timer` with the same interface; it is not a Builtin. Query `{ "service": "timer" }` through the corresponding platform\'s `Service.listService` before using it.',
    'On both platforms, the timer is a Service named `timer` with the same interface; it is not a Builtin. Query `input:{service:"timer"}` through the corresponding platform\'s `Service.listService`, then select the needed member signature and referenced types before using it.')
  replace('Query `Slots.listSubTree` without `root` to choose a target from the compact purpose and topology tree, then query the exact Slot with `root` before writing its registration.',
    'Query `Slots.listSubTree` without `input` to inspect roots and immediate children. Descend using a returned child name as `input.root`, or select a known target directly. Read the exact Slot contract before writing its registration.')
  replace('1. Global theme: first query `Theme.listTokens`, then query `{ "service": "theme" }` through Client `Service.listService`.',
    '1. Global theme: first query `Theme.listTokens`, then query `input:{service:"theme"}` through Client `Service.listService` and select the required member signature and types.')
  return output
}

/** Keep every original section readable through the existing Skill and read tools. */
export function pluginDevelopmentSkillResources(source) {
  const guide = adaptPluginDevelopmentSkill(source)
  const [introduction, ...parts] = guide.split(/(?=^## )/m)
  const sections = new Map(parts.map(part => [part.slice(3, part.indexOf('\n')), part]))
  if (sections.size !== parts.length) throw new Error('Duplicate plugin development guide section')
  const take = (...titles) => titles.map(title => {
    const content = sections.get(title)
    if (!content) throw new Error(`Missing plugin development guide section: ${title}`)
    sections.delete(title)
    return content
  }).join('')
  const entry = introduction + take('Standard workflow', 'Execution environment')
  const resources = {
    'references/discovery.md': take('Tool usage guidance', 'Choose a platform', 'Provider navigation'),
    'references/runtime.md': take('Access Services', 'Manage side effects', 'Host and Client timers', 'Listen to Events'),
    'references/client-ui.md': take('Register Client UI', 'Themes and styles'),
    'references/host-client.md': take('Call Host from Client', 'Register a dynamic model Tool', 'Handle internal live data'),
    'references/lifecycle.md': take('Versions, approval, and repair', 'Modify @pluginId', 'Common failure checks'),
  }
  if (sections.size) throw new Error(`Unassigned plugin development guide sections: ${[...sections.keys()].join(', ')}`)
  return {
    'SKILL.md': entry + `## Read the relevant reference

The full instructions are split by task. Use the original \`read\` tool to read
the relevant files below before writing that part of a Plugin. Resolve each
path relative to the \`Base directory for this skill\` supplied above by the
Skill tool. Each file fits in one ordinary read; do not load every file for a
task that needs only some of them.

| Work | Read |
| --- | --- |
| Choose Host/Client, discover exact APIs and use the Cordis tools | [Discovery](references/discovery.md) |
| Access Services, own effects, run timers or listen to Events | [Runtime](references/runtime.md) |
| Register UI, use Slot props, add Settings or style components | [Client UI](references/client-ui.md) |
| Call Host from Client, register model Tools or handle live data | [Host and Client](references/host-client.md) |
| Activate, update, roll back, modify an existing Plugin or repair a failure | [Lifecycle and repair](references/lifecycle.md) |

For a Host/Client view, read Runtime, Client UI and Host and Client, then
inspect the actual APIs you need. Read Lifecycle and repair before updating
an existing Plugin. These files retain the complete Harness guidance; their
examples do not replace inspection of the current application composition.
`,
    ...resources,
  }
}

export function adaptCreatorSkill(source) {
  let output = source
  const replace = (before, after) => {
    if (!output.includes(before)) throw new Error(`Missing Creator guide anchor: ${before}`)
    output = output.replaceAll(before, after)
  }
  replace('the `agent-presets` directory beside the deployment\'s own config, which supplies `standard`, `ptc`, `minimal`, and `cordis`',
    'the runtime package\'s `config/presets` directory, which supplies `rove` (Workspace), `shell`, and `cordis` (Creator mode)')
  replace('its compaction policy. One instance per session, mounted under that session\'s scope and unwound with it.',
    'its scoped policies. The original preset service owns composition generations and joins sessions to their selected generation; do not implement another preset lifetime.')
  replace('`${DSH_HOME:-$HOME/.dsh}/.agent-presets/`',
    'the configured user preset root (the desktop uses `agent-presets-v2` beside its settings file)')
  replace('— which is also where `copy()` reports what it just created.',
    'after `copy()` completes. The copy operation returns no path; resolve the new id to obtain it.')
  replace('`cordis_mount` returns only the mount acknowledgement',
    '`cordis_define` records source and `cordis_run` activates it')
  replace('Read `cordis_inspect what:"api" name:"agentPresets"` for the current signatures before writing the code.',
    'Read `cordis_inspect_query` with `platform:"host", provider:"RoveRuntime", method:"services", input:{service:"agentPresets"}` for the current signatures before writing code. Use `cordis_inspect_list` to discover other available providers.')
  replace('Unmount the plugin with `cordis_unmount`', 'Stop and remove the plugin with `cordis_stop` and `cordis_undefine`')
  replace('`standard` is the full coding agent and the usual source.',
    '`rove` is Rove\'s Workspace preset and the usual source; `cordis` is Creator mode.')
  replace('Registering a service without an isolate realm puts it in the process-global realm, so the second session mounting that preset collides with the first. The mount rejects it rather than letting the collision surface later.',
    'Registering a service without an isolate realm publishes into the process-global realm instead of its owning preset composition. The original mount audit rejects that contribution; a name already supplied by the Host fails at registration.')
  replace('The user preset root lies outside the session workspace, so under the default `workspace-write` policy the first write there is denied.',
    'The desktop user preset root normally lies outside the writable workspace and platform temporary directories, so under the default `workspace-write` policy the first write there is denied. Standalone deployments can place that root inside an allowed location; use the actual path and policy result.')
  replace('`cordis_inspect what:"services"` lists every service with the fiber that owns it',
    '`cordis_inspect_query` with `platform:"host", provider:"RoveRuntime", method:"services"` lists live services; use an exact service lookup for its contract. The original Service provider is a reference catalog, so its entries alone do not establish live availability. Use the original plugin inventory for Loader ownership')
  replace(', so a service attributed to a fiber other than the row you are adding is one that row consumes rather than provides.',
    '. Confirm which row provides a service before changing its ownership.')
  replace('Only writes are: reading any composition by absolute path needs no escalation.',
    'Reading a composition is subject to the current file policy; copying grants no additional file permissions.')
  replace('The shipped `standard` composition does this for `workflows`, which nothing outside an agent reads — its `delegation` group, with the delegation tools omitted here:',
    'For example, a composition that owns a workflow engine and every consumer of that engine can use this group. Rove already supplies a Host workflow engine; its shipped presets consume that shared engine and do not need this group:')
  replace('    workflows: true', '    workflowEngine: true')
  replace('`true` means a realm private to each mounting session.',
    '`true` means a realm private to each composition mount. The original preset service can join multiple sessions to the same standing generation; it does not create an independent service instance for every joined session.')
  replace('sit loose in `standard`, which explains in comments which host instance each one resolves and why a realm would break it.',
    'consume the corresponding Host services in the Rove Workspace preset.')
  replace('`cordis_inspect` reports THIS session\'s composition, so it confirms what a row does in the runtime you are already in, never what your new preset will do.',
    'Inspection observes the current runtime or published contracts. It does not establish what a different preset will contribute to a new session.')
  replace('**Do not treat the roster\'s `broken` field as validation.** `list()` reports `broken` from a shape check — the file parses in the loader\'s YAML dialect and holds named rows — which every failure above passes. It catches a damaged file, not an unusable composition.',
    '**Do not treat the absence of the roster\'s `broken` field as full validation.** Discovery checks file shape and whether certainly enabled plugin modules exist without importing them. It does not validate every plugin configuration, required service, activation or ownership rule. Use `standingKeyFor(id)` for the actual mount check.')
  replace('`cordis_mount` evaluates JavaScript against the live runtime and disappears on restart. It is for probing, not for shipping a capability: a capability belongs in a composition file.',
    '`cordis_define` and `cordis_run` create temporary runtime capabilities that disappear on restart. Save a reusable Agent composition in its user preset directory. A reusable workspace module can instead follow Rove\'s existing source-draft review and installation flow.')
  const start = output.indexOf('Codex and Claude Code providers are independent optional Profile Bundles.')
  const end = output.indexOf('Copy these disabled templates', start)
  if (start < 0 || end < 0) throw new Error('Missing Creator provider-installation guidance')
  output = output.slice(0, start) + 'Codex and Claude Code providers belong to the Host. Rove includes their packages and offers explicit Host composition examples under `config/examples/external-agents`. Inspect the active provider registry before adding a preset tool. Use the existing Core configuration workflow to configure a missing Host provider; never place it in the preset or invent a product-specific settings field. The preset only grants its Agent a delegation tool.\n\n' + output.slice(end)
  replace('Copy these disabled templates from a shipped full preset and remove `disabled` only for the products the user requested:',
    'Add these original consumer rows to the user copy and remove `disabled` only for the products the user requested and whose Host providers are configured:')
  replace('Production `dsh` does not install either optional provider: before enabling a row, install the matching `@deepseek-ai/dsh-subagent-codex` or `@deepseek-ai/dsh-subagent-claude-code` Bundle in the Profile and restart it. Each Bundle registers its dormant default provider and exclusively uses its pinned package-local platform CLI;',
    'Rove ships both packages, but that does not mean their provider rows are configured. Configure the corresponding Host row and restart through the original application workflow before enabling its consumer. Each provider exclusively uses its pinned package-local platform CLI;')
  output += '\n## Rove application composition\n\nRove already composes shared workflow, compaction, instruction, sandbox and permission providers on its Host. Start from `agentPresets.copy("rove", id, name)` and inspect the actual copied rows before changing service ownership. Add the original `@deepseek-ai/dsh-persona` row to customize one preset\'s identity. Its `prefix` and `suffix` can use `{{model}}` and `{{cwd}}`. Other preset tools and prompt sections remain unless explicitly removed. Never edit the shipped preset directory; resolve the new user id to obtain its exact path. The desktop package manager and Core configuration editor manage Host composition; copied preset files manage one Agent\'s consumers.\n'
  return output
}
