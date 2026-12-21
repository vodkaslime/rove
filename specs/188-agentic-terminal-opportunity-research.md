# Agentic terminal opportunities

Research date: 2026-12-09.

Status: product research and proposed priorities. This document does not mark new
features implemented, authorize implementation or model evaluations, or replace
the existing Harness runtime, settings, approval and lifecycle contracts.

## Recommendation

Rove has a credible opportunity to make small, personal developer tools much
cheaper to create and maintain. Its strongest promise is:

> Turn a repeated piece of terminal work into a tool you can keep.

The existing [product charter](00-product-charter.md) already supports this
direction. The next step is to prove three complete user journeys: configure a
working environment, reproduce a project's working setup, and turn recurring
output inspection into an interactive tool. Infrastructure dashboards are one
possible application, alongside application development, tests, data processing,
release work and external coding-agent workflows.

Cordis provides composition and lifecycle; Harness supplies the Agent, discovery,
dynamic Host/Client authoring, settings and execution mechanisms. User value
depends on the quality of the services exposed through that architecture and on
reliable end-to-end workflows. The architecture alone does not establish demand,
arbitrary generation quality, terminal performance or community adoption.

## Research method and limits

- Queried the 15 most-commented open issues in each of Ghostty, WezTerm,
  Alacritty, kitty, Windows Terminal, Warp, Wave and Zellij. Kitty returned five,
  giving 110 issue entries in this initial sample.
- Added title-filtered searches for configuration, sessions, widgets, plugins,
  environment and login. Reviewed selected issue bodies and comment samples,
  including maintainer replies. Comment collection was limited to the first 30
  comments per selected thread; this is not a review of every reply.
- Read official extension documentation and current READMEs, including Wave and
  cmux. Compared those claims with Rove source and existing qualification records.
- Local collection scripts and snapshots are retained in the Git-ignored
  `.artifacts/community-research-2026-12-09/` directory. Public references below
  make the conclusions independently reviewable without those local files.

This is qualitative opportunity research. Sorting by comments favors older,
controversial issues, and open-only sampling misses resolved requests. Targeted
searches were mixed in relevance; unrelated keyboard-layout and crash results
were not counted as demand for workspace layouts. Some broad searches were rate
limited. Stars, reactions and issue counts are not market-size estimates. An open
issue does not establish that every current version still lacks the feature, and
a closed issue does not by itself establish the reason it was closed. No new
interviews, comparative usability trials or model evaluations were performed.

## What the architecture actually makes possible

| Layer | Existing mechanism | Product value | Boundary |
| --- | --- | --- | --- |
| Configuration | Original settings namespaces, schemas, layered values, revisions and live/restart metadata | A model and a conventional settings page can operate on the same authoritative values | Only exposed, writable settings are configurable; opaque internals do not become settings automatically |
| Composition | Cordis services, dependency injection, events and effect ownership; original Loader | Combine capabilities and replace composed providers without making every combination a core feature | A dependent capability still needs a real provider, correct contract and compatible lifecycle |
| Behavior | Harness temporary Host packages, handlers, tools and source versions | Create an observer, parser, command adapter or workflow for a particular task | External APIs, credentials, platform support and execution semantics still require engineering |
| Interface | Original Client runner, inspectable UI slots, theme service and Host communication | Add an interactive view, settings card or contextual action next to the terminal | Extensions use declared slots and APIs; arbitrary native/window/renderer changes are not implied |
| Reuse | Exact-source saving, project modules, enable/disable, package delivery and SDK | Keep, inspect, modify and share useful work | Saving a module is not yet a complete portable project environment |

This is deeper than a collection of dashboard templates. A capability can combine
data collection, state, UI, commands and Agent tools. A developer can also write
it manually. Runtime discovery helps an Agent use the actual installed services
instead of assuming a fixed list of product features.

The capability ceiling differs by layer. Project-specific business logic can be
very deep when services are available. Terminal rendering, IME behavior, native
window effects and multiplexer protocols depend on the terminal/platform stack.
Cordis cannot remove those boundaries by making the application modular.

### Natural-language terminal styling

The current `rove-terminal` namespace already exposes `fontFamily`, `fontSize`,
`minimumContrastRatio`, `cursorStyle`, `cursorBlink`, `screenReaderMode`,
`scrollback`, `restoreOutput` and `restoreDirectory`. Font sizes are bounded to
8–32. The Client subscribes to preference changes and updates existing xterm
instances without restarting their shells.

The original settings controller exposes redacted discovery plus `update`,
`replace` and path-based `mutate`, with schema validation and optional expected
revision checks. The current preferences UI uses revision-fenced writes. There
is already a sound path for implementing requests such as “Use JetBrains Mono
at 14 and stop blinking the cursor.” A requested font must also exist or have an
understood fallback; accepting its family name does not install it.

Current limits matter:

- Terminal preferences apply across terminals and workspaces. Dedicated
  project-level and pane-level overrides are not currently exposed here.
- Background, foreground, cursor and selection colors come from shared semantic
  theme tokens. The terminal settings schema has no separate persistent
  background or ANSI palette fields.
- The persistent `ui-theme` schema exposes light/dark/system preference and
  conversation font size. The original theme service also supports layered
  token overrides that retract when the owning plugin stops. Such an override
  can change appearance live, but is not a durable per-terminal color setting.
- A saved theme plugin can be re-enabled, which is distinct from persisting a
  simple preference. Cross-platform transparency and background images need
  explicit support and cannot be inferred from token overrides.
- Existing integration tests demonstrate a generated settings card writing a
  theme preference through the real transport. They do not qualify arbitrary
  natural-language customization with preview, scope selection and undo.

The next product increment should route ordinary settings requests to existing
settings operations, present the affected scope and values, and support restoring
the changed values with conflict checks. This should reuse the original settings
engine. Generating a new plugin for every font adjustment adds unnecessary delay
and state. A narrowly scoped style preview is useful when a request is subjective.

Source: [terminal schema](../apps/desktop/electron/terminal-preferences.ts),
[live terminal options and theme](../packages/desktop-terminal/src/client/terminal-workspace.ts),
[settings controller](../vendor/harness-api-settings-controller/src/index.ts),
[theme settings](../vendor/harness-client-ui-theme/src/theme-settings.ts),
[settings integration fixture](../tests/plugin-settings-desktop.spec.ts).

### Oh My Zsh-like setup

Terminal appearance, shell behavior and shell frameworks are separate layers.
Oh My Zsh configures zsh; completions, aliases, prompt behavior and shell plugins
do not come from the terminal renderer. Its [official project](https://github.com/ohmyzsh/ohmyzsh)
already offers a substantial reusable ecosystem.

Rove could deliver “Keep my current prompt, add history suggestions, improve Git
completion and make directory navigation easier” by inspecting the actual shell,
installed tools and startup files, then configuring mature tools such as existing
Oh My Zsh plugins, Starship, fzf or zoxide as appropriate. It should preserve
existing user choices, explain a concrete patch, test it in the right shell, and
retain a way to restore the files it changed. Some changes need a new shell.

This is a proposed complete workflow, not a claim that Rove already has a
qualified shell-setup assistant. Its existing filesystem/shell tools and
[shell integration](77-shell-integration.md) provide building blocks. Reusing
them is preferable to creating a replacement shell framework. Shell startup
behavior and plugin compatibility still need explicit qualification.

### Configuration of other modules

Yes, if a module exposes the relevant contract. Original Host settings namespaces
and Client `settingsScope.bind` already support shared validated configuration.
Shell and Agent-loop cards are examples. A Client settings card is displayed only
when its matching Host namespace is served.

An agent-friendly module should describe its settings, defaults, writable scope,
effective values, live/restart behavior and relevant operations through the
existing services and inspection providers. Examples include a log filter, test
command, refresh interval, selected data source or notification threshold. These
should be configuration changes when the implementation already supports them;
changing the actual behavior can use the original source-update workflow.

Do not assume that every installed package already exposes such a contract, or
that a module's project ownership makes every Host setting project-scoped.
See [plugin settings](24-plugin-settings-and-inventory.md) and
[plugin Remotes](27-plugin-remotes-and-discovery.md).

### Lifecycle and latency limits

The original plugin ownership model is cooperative, not per-plugin process
isolation. Stopping a plugin retracts its owned contributions; it does not undo
external file writes or completed commands. Failed replacement does not retain a
running fallback automatically, although an earlier immutable version can be run
again. Configuration undo, source-version recovery and reversal of external work
must not be presented as the same operation. See
[temporary plugins](12-temporary-plugins.md).

Existing [cloud qualification](179-cloud-model-qualification.md) records six
source-desktop and six AppImage journeys across two randomized tasks. Source
creation took 111–159 seconds; repair took 58–67 seconds and saving 19–32 seconds.
The tested modules refreshed and restarted without another model request.
These are selected-model/task results, not general generation-quality estimates.

That evidence supports a useful product distinction: spending two minutes once
to build a tool may be worthwhile; spending two minutes to change font size is
not. Prefer **configure existing behavior → compose available capabilities →
generate missing behavior → validate and save**. Ordinary refresh, clicking,
filtering and reusing the resulting tool should not require ongoing inference
unless the chosen feature explicitly needs it.

## What developers are asking for

| Observed need and primary evidence | Rove opportunity | Work that remains |
| --- | --- | --- |
| A widget cannot find a command that works interactively: [Wave #1511](https://github.com/wavetermdev/waveterm/issues/1511). Layout commands miss Fish functions and nix-direnv: [Zellij #2705](https://github.com/zellij-org/zellij/issues/2705). | Reproducible project actions that execute in the intended shell and environment, with useful diagnostics | Distinguish direct argv, shell commands, visible interactive sessions and remote execution. Blindly sourcing every RC file is not a universal fix |
| Users want different themes for sessions/SSH: [Warp #478](https://github.com/warpdotdev/warp/issues/478). Font configuration attracts substantial discussion: [Alacritty #957](https://github.com/alacritty/alacritty/issues/957). | Natural-language personalization and context-dependent visual cues | Add explicit supported settings and scopes; distinguish validated environment identity from user-supplied terminal text |
| Export themes, backgrounds, settings and presets: [Wave #1608](https://github.com/wavetermdev/waveterm/issues/1608). Share settings across machines: [Windows Terminal #2933](https://github.com/microsoft/terminal/issues/2933). | Reviewable project recipes combining existing modules, settings, launch actions and layouts | Parameterize paths and prerequisites; exclude credentials. Existing module export is only part of this journey |
| Want a GPU widget alongside existing CPU/RAM views: [Wave #2824](https://github.com/wavetermdev/waveterm/issues/2824). | Generate a small tool for a long-tail task without waiting for a core release; allow it to evolve with the task | Real platform/vendor collectors, bounded sampling and clear unsupported states are necessary. Generation does not supply a missing hardware API |
| Want native splits for coding-agent teams: [kitty #10534](https://github.com/kovidgoyal/kitty/issues/10534). | Let existing CLI agents coexist with workspace tools, contextual attention and project views | Use actual integration contracts. The maintainer explains why incomplete tmux impersonation breaks launched tools |
| Local plugin edits are cumbersome to test: [WezTerm #7396](https://github.com/wezterm/wezterm/issues/7396). | A tight inspect/edit/run/update loop shared by human and Agent authors | Clear diagnostics, stable documented APIs, usable examples and compatibility discipline remain essential |
| Lost scrollback after restart: [Ghostty #1847](https://github.com/ghostty-org/ghostty/issues/1847). Native integration with persistent sessions: [Ghostty #1935](https://github.com/ghostty-org/ghostty/issues/1935). | Reliable continuity and contextual restoration | Rove restores saved layout/output/directory with fresh shells; it does not preserve processes across Host exit. Multiplexer integration is substantive engineering |
| Terminal features interfere with shell completion: [Warp #1811](https://github.com/warpdotdev/warp/issues/1811). Shortcut collisions: [Zellij #1399](https://github.com/zellij-org/zellij/issues/1399); configurable navigation: [Wave #1943](https://github.com/wavetermdev/waveterm/issues/1943). | Customizable behavior while preserving users' shells and muscle memory | Default input handling and explicit, conflict-aware keybinding support are core product requirements |
| Model/data control: [Warp #4339](https://github.com/warpdotdev/warp/issues/4339). Historical login friction: [Warp #900](https://github.com/warpdotdev/warp/issues/900), now closed. | Useful ordinary terminal operation without a model account; user-controlled providers and clear data flow | These are trust requirements, not unique advantages. Historical reports do not establish Warp's current login policy |

Resource use, freezes, international input and terminal rendering also appear in
the sample: [WezTerm #3214](https://github.com/wezterm/wezterm/issues/3214),
[#2665](https://github.com/wezterm/wezterm/issues/2665),
[Alacritty #2528](https://github.com/alacritty/alacritty/issues/2528) and
[#663](https://github.com/alacritty/alacritty/issues/663). These are examples of
core quality work. Agent-generated plugins cannot substitute for a fast, stable,
correct terminal, especially on a resource-limited developer machine.

The useful modular opportunity is the changing combination of data, commands,
conditions and presentation specific to a person or repository. Supporting every
combination in a product's fixed settings and built-in features is expensive.
Extensions can address that long tail; Rove needs to reduce the cost of creating
and maintaining the extension, rather than claiming other terminals cannot do it.

## Competitive reality

| Project | Verified existing approach | Implication for Rove |
| --- | --- | --- |
| [WezTerm](https://wezterm.org/config/plugins.html) | Lua configuration and plugins | Programmability and configuration depth are already established expectations |
| [kitty](https://sw.kovidgoyal.net/kitty/kittens/custom/) | Custom kittens, [remote control](https://sw.kovidgoyal.net/kitty/remote-control/) and [sessions](https://sw.kovidgoyal.net/kitty/sessions/) | Mature scripting can already solve substantial personal workflows |
| [Zellij](https://zellij.dev/documentation/plugins) | A terminal workspace with a plugin system | Runtime extension is not unique; its implementation is not a reason to replace Rove's Harness runtime |
| [Wave](https://github.com/wavetermdev/waveterm) | Terminal/editor/browser/AI blocks, customization, [custom widgets](https://docs.waveterm.dev/customwidgets) and [user-selected providers](https://docs.waveterm.dev/waveai-modes) | AI plus terminal plus widgets already has a close alternative. Investigate and compare complete workflows instead of claiming that combination as novel |
| [cmux](https://github.com/manaflow-ai/cmux) | Ghostty-based native macOS terminal with coding-agent notifications, programmable panes, project commands and contextual workspace metadata | There is an adjacent product focused on existing CLI agents and attention. Rove should accommodate those workflows rather than require migration into its sidebar Agent |

Wave's inspected custom-widget documentation describes configuration for CLI and
web widgets. That is not an exhaustive audit of every current Wave extension
capability. cmux's positioning and adoption are a useful signal, not proof of
demand for Rove's different implementation. Its sampled issue listing included
automated CI reports, which were excluded as user-demand evidence.

An external coding agent can also edit a WezTerm configuration or create a script
and web dashboard. Rove must outperform that real alternative in setup effort,
reliability and continued use. Its potential advantage is the complete loop:
discover the current workspace, create or change a capability in place, keep its
behavior inspectable, and reuse it without a separate application project.

Rove already imports external subagent providers and hook compatibility bridges.
Those do not establish a general attention/status integration for arbitrary
visible CLI-agent sessions: the bridges execute supported hook configurations
inside Rove's Agent lifecycle. See [external providers](46-external-subagents.md)
and [hook bridges](55-hook-bridges.md).

## Proposed product priorities

### 1. Make configuration immediate and understandable

Example: “Use a larger font, a charcoal background, and keep my current zsh
completion. Make this project visually distinct.”

Complete the explicit terminal style settings and scope model through the
original settings owner. Provide a fast Agent path for existing preferences,
read back the accepted values, report scope and restart requirements, and allow
conflict-aware restoration of changed values. Keep conventional settings usable.
Use existing module configuration contracts for analogous changes elsewhere.

Deliver shell configuration as a separate, inspectable setup workflow using
existing tools and mature shell packages. Do not turn a font adjustment into a
plugin installation or make basic terminal use depend on a model response.

Acceptance: the change affects the intended terminals, survives restart where
specified, preserves running shells, and can be restored without discarding an
unrelated concurrent edit. Test font availability and actual shell compatibility.

### 2. Make a project easy to resume and share

Example: “Open the frontend, API and test watcher using this repository's
existing environment. Keep their logs nearby. Save this setup for tomorrow.”

A recipe is a user-facing composition of existing project modules, commands,
settings and layout persistence, not a proposed second configuration engine.
It should describe required tools and execution environment, reuse known-good
commands, make process ownership visible and show partial failures. A second
run must not silently duplicate servers. A colleague should be able to supply
machine-specific paths and credentials without editing generated internals.

Acceptance: repeat use in the same project and a clean second checkout; realistic
shell/environment cases; understandable startup failure and stop behavior.
Restoring a layout must remain clearly distinct from reconnecting to a surviving
process. Do not rerun destructive operations merely because the app reopened.

### 3. Turn recurring inspection into a small tool

Example: “Watch this test output. Group failures by package, let me open the
relevant log and rerun the selected failure. Keep my filters next time.”

Start with a few high-quality patterns for command output, structured files and
known event sources. Reuse the original Host/Client lifecycle, saved-source
workflow and theme components. The Agent can adapt parsing, presentation and
actions to the user's real data. The resulting view should remain useful while
the Agent is idle and should support ordinary configuration without regeneration.

Other examples include a CSV validation view, a release checklist backed by real
checks, a local resource monitor, or an external-agent attention view. These are
candidate applications, not evidence that all those integrations already exist.

Acceptance: real changing data, actionable failure states, bounded CPU/memory,
stop cleanup, repair, saved-source restart and no model request for ordinary
refresh. Use genuine shell/agent events where available; do not infer permission
or completion state from an ambiguous terminal screenshot.

## Open-source adoption plan

Start with developers who already use terminal-based development and have one
repeated project workflow worth improving. Offer immediate use alongside their
current shell, CLI tools and coding agent. Avoid requiring them to replace their
whole setup before seeing the first benefit.

The first public release should make these qualities concrete:

1. **Useful in the first session.** Reliable installation, an immediately usable
   terminal, optional Agent configuration and a small set of working examples.
   Publish the actual supported platforms and release state; Linux evidence does
   not qualify macOS or Windows.
2. **Three honest demonstrations.** Show a real settings change, repeatable project
   setup, and a live tool adapted to actual output. Show elapsed generation time,
   the saved result and use after restart. A short edited demo can link the full
   run; it should not imply instant generation.
3. **A small, trustworthy starting collection.** Prefer several maintained recipes
   with prerequisites, screenshots, example inputs and known limits to a large
   unreviewed plugin catalog. Test against the shipped SDK and app version.
4. **Easy ownership and contribution.** Users can inspect and edit source, export
   modules, report a reproducible problem, and contribute a recipe or adapter
   without understanding the whole runtime. Document configuration and lifecycle
   contracts and provide a fast authoring loop for human contributors too.
5. **Visible operating costs.** Measure idle and active CPU/memory, startup-to-input
   latency, generation time and model usage. Refresh existing tools without
   inference. Preserve normal terminal operation when a model is unavailable.
6. **Feedback through real work.** Recruit a small initial cohort, observe their
   existing workflow, and demonstrate how Rove handles that exact task. Share
   useful examples in relevant communities; do not treat upstream issue threads
   as advertising channels or imply maintainer endorsement.

A registry may help discovery later. Ordinary Git repositories and the existing
package/module delivery paths are enough to validate whether people actually
reuse and share capabilities. The compounding asset would be reliable examples,
connectors, contracts and contributor knowledge, rather than the count of
generated plugins.

## Validation before expanding scope

Proposed first study: 8–12 developers with a recurring terminal workflow, using
their actual repositories. Observe initial setup, a second independent use and
a return visit after roughly one week. This is a research design, not a promised
adoption or retention result.

Measure:

- Completion and elapsed time for a small settings change, compared with a normal
  settings page or editing the user's current terminal configuration.
- Time to a first useful project setup or tool, and how much manual repair was
  needed. Compare with the user's existing terminal plus a coding assistant.
- Whether the saved capability is used again without regeneration, works after
  restart, and can be adapted by a second person.
- Whether users keep their existing shell behavior and trust the resulting tool.
- Idle and active resources, authoring requests/cost, and latency separated into
  model interpretation, configuration application and module execution.

Success should mean repeated useful work, not a demo that attracts stars but is
never reopened. If users only change colors once, configuration is onboarding
value rather than the retention engine. If repeat use requires a fresh prompt
and new source every time, the reuse loop is incomplete. If they prefer an
existing terminal plus scripts after trying both, identify the missing advantage
before building more framework machinery.

No new runtime, sandbox, model route or automatic external communication is
needed to investigate these opportunities. Further implementation should reuse
the current Cordis/Harness mechanisms and be qualified as concrete user journeys.
