# Develop usable, composable modules

Date: 2026-12-10. Status: first checkpoint implemented and functionally verified
in the Linux source desktop. Terminal presets and command-output composition are
available as optional editable modules. Later stages remain proposed; cloud
authoring, performance benchmarks and packaged release qualification are not
established by this checkpoint.

Builds on [community research](../docs/ai-native-developer-demand-2026-12.md),
[module product design](189-module-product-experience.md), and the
[lightweight workspace direction](194-developer-workspace-delivery.md).

## Product outcome

A developer can turn a concrete need into a tool, use it directly, combine it
with existing capabilities, and keep using it after the authoring conversation
has ended. Terminal is the default module and can be disabled independently.
Modules may supply views, background behavior, configuration actions or shared
services. Their presentation should match their purpose.

The three acceptance principles are independent use, useful composition and
deep customization. Fine-grained underlying capabilities should produce coherent
user tools, rather than require users to manage every internal component.

## Audited starting point

| Area | Current evidence | Work to establish next |
| --- | --- | --- |
| Everyday use | Full Modules destination, search, Open/Configure/Customize, retained views, background-only presentation and independent Terminal lifecycle | Measure find-to-open and keyboard use in actual work; improve existing entry points only where they add unnecessary steps |
| Save and reuse | Exact-source saving, reviewed activation, cold restart, disabled state, editable copies and package export/install | Reuse a cooperating set of modules with understandable prerequisites and configuration |
| Configuration | Original Settings schema discovery, revisions, persistence, live namespace availability and native editors | A reusable configuration tool, explicit affected scope and conflict behavior |
| Composition | Original Cordis services, dependency injection, events, effects, Slots and Harness Host/Client communication | Prove independent saved modules can discover and consume each other's public capabilities in the intended scope |
| Terminal depth | Visible-terminal identities, bounded screen/command reads, shell metadata, command-change events and persistent appearance settings | Identify only the missing operations required by the reference workflows; document unavailable or partial observations |
| Agent authoring | Live service/event/type/Settings discovery and create/repair/save journeys | Reliable reuse of existing capabilities, smaller discovery cost and editing the selected module instead of making duplicates |
| Portability | Source import transfers manifest and declared Host/Client source; package installation remains original Harness behavior | Declared setup, selected non-secret configuration and dependency compatibility across environments |

Evidence and source:

- [Current acceptance](194-developer-workspace-delivery.md#acceptance-against-the-lightweight-direction)
  includes six recent cloud create/repair/save/restart journeys for two synthetic
  workflows. This is not evidence for arbitrary inter-module composition.
- [Module navigation](191-module-navigation.md) and
  [source reuse limits](192-module-source-reuse.md#verification-and-limits).
- [Library implementation](../apps/desktop/renderer/src/ModulesLibrary.tsx),
  [module manifest](../packages/runtime/src/module-manifest.ts), and
  [source transfer](../packages/runtime/src/module-source.ts).
- [Live inspection](../packages/runtime/src/runtime-inspection.ts),
  [published APIs](../packages/runtime/src/runtime-api.ts), and
  [authoring guidance](../packages/runtime/src/module-authoring.ts).

The manifest currently records informational capability descriptions and
workspace scope. It is not a typed dependency resolver or a declaration of
portable data sources. Source import excludes settings and auxiliary files;
renaming a copy does not rewrite embedded identifiers. Appearance settings
currently affect terminals connected to the same Host, not individual tabs.

## Implementation rules

Use the original Cordis dependency scopes, services, typed events, reversible
registrations and Slots. Use original Harness inspection, Settings, authorization,
execution, package management and persistence. Extend the responsible existing
owner when a demonstrated gap requires it. Do not introduce a parallel runtime,
general wiring engine, dependency registry or settings store.

Keep capability declarations descriptive; they do not grant permissions.
Never infer that a declaration proves a live service is available, that a
declared event currently emits, or that two plugins can see each other across
Host/Client, agent or workspace scopes. Establish those facts with real providers.

For each capability touched by a reference workflow, record its existing owner,
public methods/events, input/output types, configuration schema, identity and
scope, availability and disposal behavior. Preserve that information in the
owner's documentation and existing inspection metadata. Avoid a second catalog
that must be synchronized by hand.

## Delivery sequence

### 1. Make reusable configuration useful

Deliver one optional Terminal configuration module using the existing Settings
service. It offers named, editable presets covering a small selection of font,
color and cursor preferences supported by the actual schema. Its ordinary Apply
action uses deterministic code; an agent may create or customize the presets.
Keep presets in the module's original Settings namespace or reviewed source,
according to their intended persistence. Do not create another storage system.

Show the selected fields and affected Host before applying. Write only those
fields with the current revision; reject conflicting changes and let the user
inspect refreshed values. Preserve unrelated settings and the running shell.
Use existing locale, theme and settings controls.

Two configuration behaviors must remain distinct:

- **Apply a preset:** writes persistent user preferences. Stopping the module
  removes its running contributions but leaves those preferences in place.
- **Temporarily contribute an effect:** requires the target capability to expose
  a scoped, disposable contribution with defined precedence. Reuse that owner's
  existing mechanism when available. Missing support is an explicit capability
  gap, not permission to restore an old settings snapshot blindly.

Original Settings resolves schema defaults, a composition base and one user
layer. It does not provide an arbitrary stack of reversible user writes.
Multiple namespaces also do not imply a cross-namespace atomic transaction.
Do not promise reversible multi-module presets before their semantics exist.

Acceptance: configure, apply, edit, save and reuse the preset after restart;
ordinary use makes zero model requests. Another writer's changes are preserved,
affected scope is accurate, and disablement has the documented effect. Measure
the agent's creation/customization cost separately from routine use.

### 2. Prove composition with real command output

Deliver an optional output inspector assembled from independently replaceable
capabilities: the existing Terminal source, a filter/transform provider, and a
result view. Let a user choose a real terminal/command, filter its output, inspect
the source, and replace the filter without rewriting the source or view.

Start with existing bounded command reads and relevant change events. Do not
describe a screen snapshot as a lossless log stream. Preserve terminal/command
identity, capture time, truncation and shell-status uncertainty. If continuous
stream processing becomes necessary, document the specific missing source API
and implement it at the current terminal owner with bounded resource use.

Use a small typed service/event interface specific to this workflow. Check
provider visibility in actual saved-module scopes before choosing registration
placement. Host/Client communication remains on original Harness transports.
Use original reflection/inspection for installed packages; where a generated
module publishes a new service, verify that its contract is discoverable through
an existing inspection mechanism rather than assuming a service name suffices.

Acceptance:

- Source, filter and view are independently owned and replaceable. A second
  consumer can reuse the filter without copying its implementation.
- Disabling the filter withdraws only dependent behavior; the terminal remains
  usable. Re-enabling reconnects once through original dependency lifetimes.
- Closing a view, stopping a consumer and stopping a shared provider retain
  their distinct effects. There are no duplicate subscriptions or orphan timers.
- Missing dependencies identify what is unavailable and how to recover.
  Consumers do not silently enable disabled dependencies.
- The saved combination works after restart without a new model request or
  reliance on temporary authoring-session identifiers. Ephemeral terminal IDs
  are reselected or explicitly rebound, never assumed to survive restart.
- Two open folders/windows do not silently read the wrong source or share
  mutable filter settings unintentionally.

This is the first composition proof. It does not justify a visual node editor,
new permanent navigation or a universal pipeline language.

### 3. Reduce the friction exposed by those workflows

Use the existing library, view picker and action infrastructure for direct
opening and configuration. Measure before adding a separate launcher. Preserve
source review and meaningful lifecycle distinctions while reducing repeated
navigation. Background modules must remain discoverable without fake views.

Agent behavior should inspect the selected tool and its settings first, reuse
existing services next, and generate source only when necessary. Publish missing
method documentation, examples and small schemas through the existing discovery
path. Verify same-module customization and stop after the requested result is
confirmed. Ordinary refresh, apply, filter and open must remain model-free.

The recorded terminal-preference evaluation used 14 requests and 73.7 seconds
for its agent phase. Treat it as one observed baseline, not a benchmark or an
acceptable target by default. Compare the same user journey, provider, protocol
and reasoning settings; inspect errors and repairs as well as elapsed time.

Acceptance: independently perform each workflow through the actual desktop,
including keyboard use and narrow panes; inspect rendered output. Record manual
steps, time to a working result, model requests, repair effort and retained state.

### 4. Keep and move useful combinations

Build on existing package/bundle composition and source-review flows. Distinguish
implementation, user configuration, machine-specific bindings and transient
runtime state. Transfer selected non-secret preferences deliberately; require
destination-specific paths, endpoints and credential references to be bound on
the receiving environment. Keep saved terminal/command identities out of claims
of portable running state.

First make the reference combination reusable in an independent folder/profile.
Use original dependency/package ownership for compatible components and surface
missing prerequisites. Treat optional module metadata as descriptive information,
not a competing resolver. Preserve editable copies without implying that renamed
copies automatically get isolated service keys or configuration namespaces.

Acceptance: import/install, bind required inputs, open and use on an independent
destination; disable, restart and remove cleanly. Preserve the source and unrelated
destination preferences. Do not transfer credentials or silently install tools.

A personal/global library can follow evidence that existing package installation
and workspace adoption impose repeated friction. It is not a prerequisite for
the first two workflows.

### 5. Generalize using a second kind of tool

The first editor increment is now recorded in
[Composable text editor](197-composable-text-editor.md). The sequence below retains
its broader acceptance direction; the linked checkpoint states what is delivered.

After the composition proof, use a small editor module backed by a maintained
editor library to test whether the same approach works beyond Terminal. Select
the library against the actual editing scope and resource budget.

Expose the operations needed by a real workflow: document identity, text and
selection, version-checked edits, commands, settings and disposable decorations.
Add diagnostics or language-service integration when the workflow needs them.
Verify a separate configuration module and a separate behavior extension using
these operations. Reuse file ownership, original policies and existing settings;
do not couple other modules to the editor component's private state.

The editor validates generality. A complete IDE, automatic application-wide
reconfiguration and an exhaustive API for every internal field are outside this
increment. Keep navigation and core controls recognizable while users change
their chosen tools.

## Verification and decision gates

Extend existing owner and integration tests where the implementation changes.
Test meaningful composition failures: provider withdrawal, restart, configuration
conflicts, stale identities and incorrect cross-window binding. Do not create
large speculative suites or tests that only mirror a new metadata declaration.

Run focused build/type/integrity checks and actual desktop journeys appropriate
to each increment. Review screenshots and interaction state; a test pass alone
does not establish useful UI. Existing library/navigation/reuse/Settings and
terminal-context cases provide the starting coverage.

Use only the previously approved cloud provider for any real-model qualification,
via the existing evaluation configuration and original Harness runtime. Read
credentials from the named environment reference without printing or persisting
them. No local models. This checkpoint runs no model evaluation.

Measure startup, idle resource use and terminal responsiveness before and after
the implemented flows. Inactive optional modules should not perform their own
polling or inference. Keep source-development evidence separate from packaged
release qualification; preserve frozen release inputs and the prepared default.

Observe a small group of habitual CLI-agent users using their own inputs. Compare
against their existing scripts and tools. Continue broadening the system when
tools are reused after a week with acceptable repair cost and the terminal
remains pleasant for ordinary work. Repeated generation, module counts and busy
screenshots are not success measures.

The first development checkpoint consists of the configuration module and the
command-output composition, with necessary owner-level API fixes and focused
desktop verification. Later stages follow what those workflows actually expose.

## First checkpoint delivered

Open **Modules → New module → Start from a template**. The new templates create
ordinary manifest, Host and Client source files using the existing save, review,
activation, disablement and startup paths. They are optional, and use the original
locale, Slots and theme services. No model connection is needed to use them.

| Module | Delivered behavior | Ownership and limits |
| --- | --- | --- |
| Terminal presets | Named editable presets for selected font, cursor and color fields; separate Save and Apply actions; revision-checked writes | Original Settings owns values. Only selected paths change. Applied preferences affect all terminals on the Host and remain after disablement. Blank included colors unset overrides. Running PTYs and unrelated preferences are retained. |
| Output filter | Literal include/exclude text, case sensitivity, bounded result count and sample preview | Own Settings namespace; public Cordis service with API version, workspace identity and activation identity; contract discoverable through original Inspect. At most 131,072 input characters and 1,000 returned lines. |
| Output inspector | Select a terminal, recorded command and enabled filter; show matching lines, source identity, status, capture time, truncation and original capture | Existing bounded terminal command reads; no terminal input. Multiple consumers reuse the provider. Source refresh and reads are manual. Provider withdrawal or replacement during a read is an explicit failure; reads can resume after re-enablement. |

Settings and filter service identities include the workspace root and module
name. A shared-Host test establishes that same-name modules in two folders retain
different mutable settings and only discover their own folder's filters. Ordinary
refresh/apply/filter actions are deterministic; no new registry, runner, dependency
resolver, settings store or polling loop was introduced.

The original Host runner already depended on Schemastery but did not expose its
constructor to generated Host function bodies. A documented, reproducible import
adaptation now exposes that constructor as **Schema**, including original Builtin
inspection metadata. Schema validation, Settings persistence, permissions and
execution lifecycle remain owned by Harness. See the
[runner provenance](../vendor/harness-cordis-host-runner/UPSTREAM.md) and
[import adaptation](../scripts/import-harness-module-schema.mjs).

Creation prepares interactive source before the existing explicit user activation
flow, avoiding competing activation requests. Automatic template recognition now
compares both source halves; changing only Client source withdraws automatic trust.
Expected RPC failures return visible action results instead of reporting a plugin
crash that wakes an Agent for repair. Preset Reload refreshes both the revision and
displayed saved values after an external write. The
[authoring guide](../packages/runtime/src/module-authoring.ts) documents these
patterns for future generated modules.

New workspace tabs follow live translated source labels. A user rename becomes
an explicit title and survives locale changes and saved-layout restart. Existing
layout titles retain their prior behavior because their origin is unknown. These
labels are presentation state; language changes do not remount the module view.

### Verification evidence

All checks below used temporary profiles. User desktop settings, frozen releases
and the prepared runtime were left unchanged.

- `pnpm desktop:build` passed; the existing Vite chunk-size warning remains.
  Evidence: `.artifacts/module-composition-build-07.log`.
- The focused runtime suite passed **21/21** tests across module composition,
  module storage, startup and reuse. It covers selected-field preservation,
  revision conflicts, real command output, two independent consumers, provider
  withdrawal/re-enablement, cross-folder binding and Client-only source edits.
  Evidence: `.artifacts/module-composition-runtime-05.log`.
- Original layout persistence tests passed **3/3**, including preservation of
  the source-label preference. Evidence:
  `.artifacts/module-composition-layout-unit-01.log`.
- Actual Electron composition, existing module navigation and existing source
  reuse scenarios passed **3/3** in 48.7 seconds. The composition journey used
  actual template creation, a real shell, external Settings writers, two app
  restarts, disable/re-enable, Chinese/light and English/dark switching, keyboard
  rename and saved layout restoration. It asserts no page errors, zero recorded
  model requests and no missing-adapter failure across its app lifetimes.
  Evidence: `.artifacts/module-composition-desktop-09.log`.
- Scenario type checking, generated API, i18n, Harness import integrity, shell
  integrity, Slot contract verification and Slot catalog tests passed. Current
  catalogs contain 1,189 English/Chinese messages and 73 Client Slot contracts.
- Rendered screenshots were inspected, including the narrow preset pane, filter
  editor, real output, and Chinese/light presentation. Evidence:
  `.artifacts/module-composition/01-terminal-presets.png` through
  `05-output-zh-light.png`.

Earlier failed runs remain in the artifact directory. They exposed competing
activation, an invalid label thunk, expected RPC failures triggering repair and
stale preset display on reload. Stale test assumptions about translated status
labels, the canonical `zh-CN` locale, and asynchronous Settings-file reload were
also corrected. The final passing run includes the resulting fixes; earlier
failures are not successful qualification evidence.

### Remaining scope

- Source export transfers implementation, not the module's saved Settings values
  or machine bindings. Cross-profile configuration transfer and reusable package
  combinations remain stage 4 work. Renaming imported source does not rewrite
  identifiers embedded in that source.
- Filter selection and terminal/command bindings are ephemeral. After a full app
  restart, presets and filter settings return, and users select a fresh source.
  This is bounded command inspection, not a continuous or lossless output stream.
- No dependency is enabled implicitly. Optional service lookup on each action
  provides recovery without a new activation or wiring system.
- Agent authoring of arbitrary cooperating modules, generation cost, startup/idle
  resource comparisons, broader keyboard/accessibility evaluation, packaged
  release qualification and sustained real-user reuse remain unqualified here.
- The subsequent editor increment is recorded in
  [Composable text editor](197-composable-text-editor.md). Portable configurations
  and a personal/global library remain later work. No Project, Task or board
  product concept was introduced.

The [getting-started walkthrough](../docs/getting-started.md#save-terminal-preferences-as-a-module)
explains both workflows and their persistence behavior.
