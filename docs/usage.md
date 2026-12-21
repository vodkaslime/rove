# Rove usage reference

Start with [Get started with Rove](getting-started.md) for a first terminal, module and Agent conversation. This reference covers model setup, everyday controls, saved capabilities and advanced configuration. [Capability status](../specs/101-capability-status.md) records release evidence and remaining limits; individual specifications retain the detailed implementation history.

- [Desktop setup](#desktop-setup)
- [Local models](local-models.md)
- [Upgrade an installation](#upgrade-an-existing-installation)
- [Create a temporary capability](#create-a-temporary-capability)
- [Create a saved module](#ask-the-agent-to-create-a-saved-module)
- [Share a module](#share-a-saved-module)
- [Agent controls](#agent-controls)
- [Remote workspaces](#remote-workspaces)
- [Stop work](#stop-work)
- [Core configuration](#core-configuration)
- [CLI and custom modules](#cli-and-custom-modules)

## Desktop setup

Use Node.js 22.19+ within the 22 release line, or Node.js 24+, and pnpm 10.33.0. From this repository:

```sh
pnpm install
pnpm desktop:build
pnpm desktop:start
```

Build once after installation and again after source changes. `desktop:start`
launches the existing build. `pnpm desktop:dev` rebuilds and launches.
Ordinary startup shows a small loading indicator; detailed progress is reserved
for actual managed-runtime installation or updates, with diagnostics on failure.

Windows and Linux windows use the app header without a native menu-bar row. The usual editing, reload, zoom and window shortcuts remain available; Alt does not reveal another bar. Check for app updates in **Settings → General → Application updates**. Plugin packages remain under **Modules → Library actions (…) → Install packages…**; a startup failure also offers **Manage plugins…**. In a managed installation, `Ctrl/Cmd+Shift+,` opens Desktop Plugins even when the workspace interface cannot load. macOS retains its system-wide application menu.

Use **Workspace menu → Open workspace…** or `Ctrl/Cmd+O` to choose a folder or reopen a recent workspace. Ordinary switching retains terminals, running tasks, temporary plugins, drafts and unsaved layouts in their projects. Importing legacy data and recovery restarts close terminals and jobs; save temporary plugins and use **Save layout** before those restarts. The app remembers the last workspace and conversation; an explicit launch setting takes precedence:

```sh
ROVE_WORKSPACE=/absolute/path/to/project pnpm desktop:start
```

Model configuration remains active across workspace switches, and ordinary navigation retains running Agents. Legacy imports and recovery that restart the Host require active work to finish or be cancelled first. The startup error screen can open another folder or retry with a new conversation, and a failed target startup attempts to restore the previous workspace. See [Local workspace switching](../specs/38-workspace-switching.md).

Startup failures show a concise error with expandable **Error details**. Correct the indicated plugin or configuration, then choose **Retry**. **Open workspace…** remains available if you need another project. Installer output and **Copy startup details** appear separately when an installation was attempted. See [Startup failure recovery](../specs/146-startup-failure-recovery.md) for its behavior and [capability status](../specs/101-capability-status.md) for current delivery evidence.

Open **Modules → New module** to describe a tool for the Agent, or expand **Start from a template** and choose **System metrics** to see memory, load average and uptime without a model. **Terminal presets** saves selected appearance preferences; **Output filter** and **Output inspector** combine a reusable filter with real command captures. Follow the [configuration and composition walkthrough](getting-started.md#save-terminal-preferences-as-a-module). Modules is a separate library; returning to **Workspace** keeps running views, shells and unfinished module input. Search finds tools without stopping them. Pending reviews remain visible in the list. **Library actions (…)** contains source import, package installation and refresh. Disable a module to stop it and keep its files. Enabled, unchanged templates restore on restart, and disabled modules stay stopped. See [Module management](../specs/78-module-management.md).

Use **＋ → New terminal** in a pane’s tab bar to open an independent shell. Each pane’s **…** menu provides **Split right**, **Split down**, **Rename**, and **Close pane**. Drag terminal and plugin tabs to regroup or dock them; switching and moving tabs preserve their live content. **Rename** changes a tab's label. Exited shells keep their output and offer **Restart shell**; failed startup offers **Retry shell**. **Workspace menu → Terminal shortcuts** lists keyboard shortcuts. Refreshing the page reconnects the same shells, foreground programs and unsaved terminal arrangement; a failed connection offers **Retry connection**. Closing a terminal ends its shell. Application exit or Host replacement closes all terminal processes. See [Terminal workspace](../specs/19-terminal-workspace.md) and [Page reconnection](../specs/103-terminal-page-reconnection.md) for behavior and qualification.

Use the arrow button beside a pane’s tabs to maximize it, then press it again to restore the arrangement. Other terminals and plugins keep running. The button works with Enter or Space when focused. In small terminal panes, command history and actions scroll independently to preserve output space.

**＋** in a pane’s tab bar opens available plugin interfaces and module cards beside that pane. Closing a view keeps its plugin running; reopening preserves Host state and initializes its React component again. **Workspace menu → Save layout** remembers pane sizes, names, tab order and closed-view preferences for this workspace. Restart restores that arrangement with fresh shells; unavailable views show placeholders until their plugins are enabled. Saved terminal tabs retain their normal output when restoration is enabled in Settings → Terminal. Restoring output starts fresh shells and does not rerun commands. On Linux, saved tabs also restore their last observed local working directory, with an independent Settings → Terminal preference. Missing or inaccessible directories fall back to the workspace with an explanation. See [Directory restoration](../specs/76-terminal-directory-restoration.md). See [Terminal output restoration](../specs/75-terminal-output-restoration.md). A layout never restores temporary plugin code. Invalid data and failed saves offer recovery without replacing the live workspace. See [Workspace layouts](../specs/31-workspace-layouts.md).

Use the terminal’s bottom-right **…** menu for **Attach selection** or **Attach screen** to include terminal output with your next message. In an integrated Bash, zsh or fish terminal, expand **Commands** and choose **Attach command** to include a particular command, its reported exit code and bounded parsed output. Preview or remove captures above the composer; each conversation keeps its own draft, with at most four captures per message. The agent can discover and read live terminals and commands and create plugins that react to changes. Captures retain their original text in conversation history after the terminal changes or closes.

Live command history resets with its shell, and reported directories are unverified. The pinned fish script does not report multiline commands; use screen or selection captures for them. See [Shell integration](../specs/77-shell-integration.md) for startup behavior and qualification, and [Terminal context](../specs/30-terminal-context.md) and [Terminal commands](../specs/49-terminal-commands.md) for capture limits.

PowerShell command captures show **Succeeded**/**Failed** status. PowerShell reports a success boolean, so these captures do not supply a numeric exit code. Saved tabs can restore its reported filesystem location independently of the process directory. PowerShell must be installed separately. This integration is included in the prepared default and has Linux source, installed, portable and AppImage verification; native Windows/macOS behavior remains unqualified. See [Visible PowerShell](../specs/143-visible-powershell.md) and [current delivery status](../specs/101-capability-status.md).

Use the access selector above the agent input to choose Read Only, Workspace Write, or Full access. New sessions default to Workspace Write; Settings can change the default for future sessions. When a denied operation needs wider access, the original approval panel offers Allow once or Reject. **Agent options → Stop generating** withdraws the request while the approval panel occupies the composer. These policies govern file and shell tools; trusted plugins retain Harness's cooperative runtime.

Choose **Model settings** in the unconfigured Agent, or **Agent options (…) → Model settings**, to open **Settings → Models** directly. Add a provider from the built-in catalog or configure a custom endpoint using Chat Completions, Responses or Anthropic Messages. Fetch the endpoint’s available models or enter them manually, then select a model from the conversation input menu. Provider settings and conversation selections survive restart; deleting a selected provider requires explicit model reselection. In a remote window, Models configures that remote Host. Opening and closing Settings preserves your unsent message and running terminals. See [Model provider settings](../specs/80-model-provider-settings.md).

[Use a cloud model](cloud-models.md) gives a complete Responses example with model
reasoning capabilities, the original compatibility option and an environment
credential. It also explains how to select the desktop profile containing those
settings.

The sidebar’s **Agent options (…) → Saved profiles** retains single-model Chat Completions connections, native encrypted keys and connection testing. Enter a profile name, provider label, model ID, API base URL, and optional key. **Save and use** remembers the profile and startup selection; **Use for this session** keeps the configuration in memory for this app run. The saved-profile list supports switching, editing, and deletion. Saved connections have independent routes, including when they share a model ID. The original composer model menu and `/model` command select a model for one conversation and the default for new conversations; existing conversations retain their own selections through restart. The Plugins settings page includes the original Subagent model selection controls for new sessions. See [Saved model routing](../specs/66-saved-model-routing.md). **Test connection** sends one small model request without tools or conversation history and can be cancelled. Environment configuration is also supported: `ROVE_MODEL`, `ROVE_PROVIDER`, `ROVE_BASE_URL`, and `ROVE_API_KEY`. Optional `ROVE_CONTEXT_WINDOW` and `ROVE_MAX_TOKENS` configure capacity and output limits; the same fields are available in the model editor. The base URL should end at the API root, such as `/v1`; the model adapter appends `/chat/completions`. Keyless local endpoints receive the non-secret placeholder `Bearer rove-local` required by the upstream client.

Keys saved through **Saved profiles** are encrypted with the operating system through Electron `safeStorage` in the user-data directory. Keys entered through **Settings → Models** instead use Harness’s original `.credentials.yaml` store beside the settings document; that store does not use Electron encryption. Saved values are never returned to the editor. If secure storage is unavailable, the Saved profiles editor refuses to persist keys and still supports session-only keys or saved keyless profiles. A missing or locked saved key shows a recovery message. An explicit `ROVE_MODEL` launch configuration takes precedence over the saved startup selection. See [Model profiles and credentials](../specs/18-model-profiles-and-credentials.md).

To reuse a native connection from the CLI, SDK or ACP, select **Move to Models…** in Saved profiles. Review the connection and storage paths, then explicitly confirm the move to Harness’s local credential file. Its existing route and conversation selections are preserved. The completion view gives the `ROVE_SETTINGS_PATH` to use; future edits belong to **Settings → Models**. No key is migrated automatically. See [Move native profiles to Models](../specs/98-native-model-migration.md) for failure recovery and qualification.

Without a model, the desktop keeps terminals and manual module controls available. Connect a model to enable Agent messages. **Clear default** removes the default for future conversations; existing saved-profile conversations and their reminders retain their selected routes. It also disconnects any temporary/environment connection; explicit launch environment settings apply again on restart. Deleting a profile only makes that route unavailable. See [Session-owned model execution](../specs/67-session-owned-model-execution.md). The interactive CLI also uses original Session model selection and reports unavailable models without generating template answers.

Open **Conversations** in the sidebar or a subagent pane to search titles, IDs and user/assistant messages, rename conversations, or continue an earlier discussion. Child search results identify their parent; opening a one-shot child preserves its read-only history, and **Back to parent** follows the original conversation hierarchy. Message matches show excerpts and use whole-word/phrase matching; refine a query when more than 20 conversations match. **Refresh search** updates results, and a failed message search leaves title matches available with a retry action. See [Conversation message search](../specs/65-conversation-message-search.md) for indexing and scope. **New conversation** starts independent model history in the same workspace. Switching preserves terminal shells, running Agents, background jobs, and loaded plugin views; the sidebar links back to other running conversations. Unsent drafts survive switching within the page. Plugin approvals and controls remain available across conversations. See [Conversations and live sessions](../specs/20-conversations-and-live-sessions.md).

The agent can delegate with original Harness spawn and fork tools. Open the subagent control in the conversation header to inspect child history, send a follow-up, interrupt work, or return to the parent. One-shot children are read-only records. Child history survives restart; a continuable child is reconstructed when prompted again. A child can save exact module source as a durable draft for workspace review and installation; see [Child-authored module delivery](../specs/68-child-module-delivery.md). Continuable children accept image attachments through the original picker, paste and drop paths, including durable previews and cold continuation; see [Images in child conversations](../specs/96-child-image-input.md). Terminal screen, selection and command attachments are connected in [Child terminal context](../specs/97-child-terminal-context.md), which records the current qualification. Generic child files use the parent-staged upload workflow in [Files in child conversations](../specs/100-child-file-input.md). Direct child Client-plugin activation and transfer of live plugin state remain unavailable. See [Subagent conversations](../specs/39-subagents.md).

Optional external delegation uses Harness's original Codex, Claude Code, ACP and SDK providers. Configure a Host provider and add its delegation tool to a copied Agent preset. Calls can return a result or run as stoppable background jobs; credentials and permissions remain owned by the selected external product. See [External subagents](../specs/46-external-subagents.md) for the supplied examples and verification limits.

Reuse supported Codex or Claude Code command hooks by explicitly composing the original bridge with your hook configuration. Hooks can block tool calls, add context or request another step; Claude Code hooks can also use the normal approval panel. See [Hook bridges](../specs/55-hook-bridges.md) for setup, process ownership and the upstream compatibility limits.

Use **Chat** for the conversation or **Trajectory** to inspect its recorded execution. Expand a completed turn's process to inspect tools and Workflow phases; **Settings → General → Conversation display → Normal** keeps process details visible by default. **Load earlier** retrieves older history. **Branch into a new conversation** starts from the selected completed turn. Ask explicitly for a workflow to coordinate delegated work, or a Ralph loop for bounded iterative work; **Stop generating** stops the active run. See [Workflows and original Conversation views](../specs/40-workflows-and-conversation.md).

Choose **Search in → Complete events** for tool arguments/results, earlier message versions, attempts, metadata and plugin events. **View event** displays the exact stored event as text. Load more results, cancel a pending search/read, or retry a failed page without losing earlier results. Search does not call a model. This workflow is included in the prepared default; see [Complete conversation event search](../specs/150-conversation-event-search.md) and [current delivery status](../specs/101-capability-status.md).

Conversations persist through Harness's original JSONL backend. In the CLI, `/sessions` lists saved IDs. To continue one after closing its previous app instance, launch with the same workspace and `ROVE_SESSION_ID`:

```sh
ROVE_WORKSPACE=/absolute/path/to/project ROVE_SESSION_ID='session-<saved-id>' pnpm desktop:start
```

Replace `session-<saved-id>` with the complete ID from `/sessions` and quote it in your shell. The desktop restores its selected saved model; session-only keys must be entered again, and the CLI can use original saved provider settings or launch-environment configuration. Conversation history and tool results recover without repeating tool calls; temporary plugin definitions and running jobs are process-local. Existing saved module files remain available through their usual controls. Old display-only logs are retained but cannot be resumed as model history. See [Durable session recovery](../specs/17-durable-session-recovery.md).

The desktop now stores canonical history, storage and attachments under `<userData>/application-data`. Startup imports known previous project homes through Harness's original migration transaction and retains the originals. Saved modules keep their original directories; native settings, credentials and presets keep their native locations. `ROVE_DATA_HOME=/absolute/path/to/application-data` selects an explicit home without importing old data; CLI and SDK/ACP launchers otherwise retain their project-local default. Ordinary folder navigation retains the Host, running tasks and temporary plugins. A newly encountered legacy project requires an explicit one-time import and restart. Migration conflicts, recovery and remaining navigation work are described in [Application data](../specs/86-application-data.md).

Use **Review legacy data…** from the Workspace chooser or startup error page when an older project changes after import. **Import compatible changes** adds compatible history and data through the original transaction; conflicts retain both copies. **Continue with existing data** keeps the shared home and records your decision for the exact reviewed source versions. Later changes require another review. See [Application data](../specs/86-application-data.md).

## Upgrade an existing installation

The managed runtime upgrades known earlier profiles through the original staged installer and retains local profile files and migration backups. Before the first session opens, older user presets are copied into `agent-presets-v2`; the original `agent-presets` directory remains unchanged. Existing new-generation edits are never overwritten on restart. Settings → Diagnostics reports preset migration warnings; custom source using old package names may need author repair. See [Installed profile migration](../specs/63-installed-profile-migration.md) for compatible-plugin requirements, reports and qualification limits.

## Create a temporary capability

With a model configured, ask the agent to create a temporary Host plugin for your current task. It can inspect live APIs, define source without writing project files, and run the plugin. Open **Cordis Plugin** in the workspace footer for Harness's original global panel: select a version and **Run** it, **Stop** it while keeping its versions, or **Remove** its temporary definition. The panel groups the current and other conversations and keeps their approvals accessible. The **Temporary plugins** section retains exact-version source inspection and saving. See [Global plugin panel](../specs/23-global-plugin-panel.md).

Type `@` in the agent composer to find files, folders, earlier conversations and plugins owned by the current conversation. File references carry paths for the Agent to read as needed; conversation references add a durable context snapshot. Plugin candidates show the Plugin ID and purpose. Arrow keys select; Enter or Tab inserts a reference without sending the message, and folders support drilling into their contents. Escape dismisses suggestions. Defined but unstarted plugins appear too, and removed plugins disappear from the menu. See [Plugin references](../specs/21-plugin-input-and-client-scopes.md) and [File workflows](../specs/74-file-workflows.md).

Open **Files** to browse the workspace and preview Markdown, code, images, PDF, HTML or plain text beside your terminals. The Workspace and Creator Agents can use `present` to deliver output files as cards with preview, default-app and file-manager actions. Cards survive conversation restart and open the current file; they do not preserve a copy of its contents. Missing files show a retryable error. Preview tabs are transient. See [File workflows](../specs/74-file-workflows.md) for renderer behavior and qualification limits.

Cordis operations appear as original Harness cards in the conversation. Expand a definition to inspect its recorded Host and Client source. Plugins can register `tool.view.cordis` with `key: 'self'` to show an interactive interface in the current run result, or register `tool.call.toolview` under a tool name to display its results. Stopping a presenter restores the generic result. Cards recover from canonical history after restarting; temporary interfaces require a live plugin. See [Plugin cards and business views](../specs/22-plugin-cards-and-business-views.md).

Use **Source and save** to inspect one exact version. Choose a **Module name** and use **Save draft** to keep both source halves for review. The temporary instance keeps running. Installing while its conversation remains open associates that instance with the saved module when it is not owned by another module, preserving its Host state even after switching conversations. Saved source is not rewritten when you choose a different saved module name. **Open view** in the module's details returns to its live view, including when the view key differs from the saved module name. Temporary definitions disappear after application restart; review drafts and installed files remain.

For an interactive capability, ask for a Client component in the `rove.workspace` slot. The agent can inspect the live slot and define a plugin with both Host and Client source. The original panel opens for approval: choose **Allow this version only**, **Allow future versions of this plugin**, or **Decline**. Buttons can call their plugin's Host handlers through `host.call()`. Runtime and rendering failures reach the agent so it can inspect and revise the same plugin. Both source halves can be saved, reviewed, and reopened as saved modules. See [Saved plugin packages](../specs/14-saved-plugin-packages.md).

Open **Settings** for the Palette selector and conversation font size. The built-in palettes include light Citrus with orange signals and dark Rose Noir with pink signals, alongside the original Rove, Carbon, Aurora, Amber, Frost, Paper and High contrast presets. These preferences persist in Electron's user-data directory. Palette changes also update the terminal colors without restarting its shell. Plugins can contribute to the toolbar, sidebar, status bar, and Settings and use the shared theme tokens; stopping a plugin retracts its contributions and color overrides. See [Palette system](../specs/407-palette-system.md) and [Application slots and appearance](../specs/15-application-slots-and-theme.md).

Use **Ctrl/Command+F** or terminal **… → Find** to search the focused view. **Ctrl/Command+Shift+F** searches across modules. The shared overlay includes terminal output, documents and live buffers, workspace files, conversation text, modules and settings. **Advanced find** retains each module's case, whole-word, regex and replacement controls. **Settings → Terminal → Terminal native shortcuts** optionally keeps Ctrl+F in the shell. Terminal preferences preserve running shells; reducing scrollback discards older output. See [Application search](application-search.md) for coverage and the module extension contract.

In **Terminal → Colors**, set background, text, cursor or selection colors. Expand
**ANSI palette** to customize command output colors. Empty fields follow the app
theme or xterm defaults; **Use default colors**, then **Save terminal settings**,
clears only color overrides. Minimum text contrast can adjust rendered colors
for readability; set it to 1 when exact colors matter.

You can also ask the Agent: “Make my terminal background #101820 and font size
15, and remember it.” It can use the same original Settings namespace as the
form. These preferences are shared across the connection's workspaces, including
other clients of a remote Host; they are not per-tab styles.

The Agent can inspect live settings exposed by other modules as well, including
their accepted values and whether changes apply immediately. Existing preferences
can be changed without creating another saved module. Each module must expose
its configuration through the shared Settings service; internal state and
hardcoded behavior are not automatically configurable.

In **Modules**, **Configure** opens a module's registered Settings page. Modules
that contribute a configuration card use the original **Plugins** page. The
entry follows the currently active module and its available settings.
**Customize with Agent** prepares a message that checks existing preferences
first; source changes remain available when the requested behavior needs them.

**Settings → Diagnostics** shows Host warnings and errors with their source and plugin entry. Search, filter, copy or clear captured messages; a notice beside Settings reports entries. A Running plugin can still have configuration warnings, such as a hook file that failed to parse. Messages survive page reload, and a new workspace Host starts a fresh capture. Clearing history does not change plugin behavior. See [Host diagnostics](../specs/56-host-diagnostics.md).

Refreshing the page retains Host definitions and pending approvals. Saved modules selected for workspace startup reopen their Client interfaces through the original runner and attach to an active Host without restarting its handlers. Other temporary interfaces use the original panel's page-reload action. Exiting the app clears all temporary definitions. Panel Stop/Remove actions preserve disabled state for saved modules; panel Run restores enablement after successful activation.

## Ask the agent to create a saved module

With a model configured, try:

> Propose a saved module named laptop-stats for review. It should show the hostname and memory usage, refreshing every five seconds. Include a last-refresh timestamp and stop the timer when disabled.

The agent reads the module API and proposes JavaScript source. A card appears under **Module drafts**; no generated code runs at this point. Choose **Review draft** to inspect the manifest and full source, then **Install and run**. **Dismiss** keeps the installed workspace unchanged.

You can then ask for a change, such as adding system uptime. Updates show current and proposed files side by side. Applying an update requires the installed manifest and source to still match the version the agent read. Previous files are retained in `.rove/module-history/`; auxiliary files such as a module's README are preserved. Drafts remain available across app restarts. Installed custom modules remain manual until selected for startup. Open **Review source → Run and start with workspace** to remember the inspected source for this project. Reopening restores its interface and saved layout; changed source pauses automatic startup for a new review. **Use manual startup** changes future launches without stopping the current run. **Disable** prevents startup until enabled again. A new Host starts fresh plugin state. See [Saved module startup](../specs/99-saved-module-startup.md) for qualification and limits. The CLI can inspect both source halves with `/module review NAME`, remember that digest with `/module startup NAME DIGEST`, or choose `/module startup NAME off`; these commands retain the current run, and Client interfaces still require the desktop.

If installation is interrupted, Rove reconciles the saved files on reopening. A complete replacement stays **disabled** with a recovery notice; use **Review source**, then **Enable** when ready. When the old files were restored, the draft remains available for review and retry. Recovery preserves source conflicts and backups and does not run generated code. See [Saved module installation recovery](../specs/64-module-installation-recovery.md) for retained records and filesystem limits.

Syntax checking parses code without executing it; it does not prove that the module works or is safe. The agent can inspect failure details and propose a correction. Generation quality depends on the configured model.

## Share a saved module

Choose **Manage → Export plugin** on a saved module, enter an npm package name and version, and save its `.tgz` archive. The export retains the exact saved Host/Client source and leaves the current run unchanged. It excludes auxiliary files, workspace data and stored model keys; source text is included as written. The CLI equivalent is `/module export NAME PACKAGE VERSION OUTPUT.tgz`.

Open **Desktop Plugins… → Install from file…** in a managed installation and select the exported `.tgz`. The app retains its own copy; you can share the file without publishing it to npm. Published bundles can also be installed by package name. Exported modules appear in Modules with their package version and initially require **Enable** before running through the original Harness runners. **Review source → Run and start with workspace** also retains a per-project startup choice; changed package source requires a fresh review. Review source, Disable and saving repairs as an editable copy remain available. **Replace from file…** installs a new archive of the same package, with the original failed-update recovery. See [Local plugin packages](../specs/79-local-plugin-packages.md) and [Saved-module package export](../specs/37-module-package-export.md).

## External MCP tools

Rove includes Harness's original MCP bridge for local stdio servers and remote Streamable HTTP endpoints. Duplicate an Agent preset in Settings, open its folder, and add `@deepseek-ai/dsh-mcp-client` entries to `agent.cordis.yml`. Select that preset in an empty conversation; discovered tools become available to its Agent and appear in ordinary tool history. Cancellation, list refresh, stdio reconnect and connection cleanup use the original implementation. No server is enabled by default. See [External MCP tools](../specs/43-mcp-tools.md) for configuration, diagnostics and inherited limits.

## Web search

The Workspace preset now includes `web_search`. Configure a search key under **Settings → Plugins → Plugin configuration → Web search**; the original DeepSeek card also controls its endpoint and per-request search budget. Search uses a separate provider endpoint and credential reference from the conversation model. Results show source links, excerpts and dates, and survive conversation restart; HTTP/HTTPS links open in your browser. Exa and Perplexity are also available through explicit Host patches. See [Web search](../specs/45-web-search.md) for configuration, credential storage and provider limits.

## Language-server navigation

Rove includes Harness's original LSP service, stdio provider and model-facing tool. Configure installed language servers in an explicit Host patch and add `@deepseek-ai/dsh-tool-lsp` to a copied Agent preset. That preset can query definitions, references, implementations and hover information; cancellation, current-source reads, result limits and process cleanup retain the original behavior. No server or LSP tool is enabled by default. See [Language-server navigation](../specs/44-lsp-navigation.md) for configuration and the read-only navigation limits.

## Context compaction

Rove uses Harness's original automatic compaction and tool-result pruning. Use `/compact` to condense older model context while idle; the sidebar shows progress, cancellation and a durable expandable checkpoint. Earlier transcript records remain available. After the provider reports usage, the composer’s context ring opens the original usage breakdown. Set the model’s context window to match your server; leaving it blank retains the adapter’s 262,144-token default. The original summarizer follows the last routed model: after changing model IDs, run an ordinary turn before manually compacting. See [Context compaction](../specs/36-context-compaction.md) for policy, recovery and current limits.

## Stop work

**Stop generating** in the composer aborts an outstanding model request and prevents later tools or model rounds from starting. A file mutation that has already begun is allowed to finish; completed changes and installed modules remain available. The app shows **Cancelling** until the current action settles, then accepts a new task.

Stop remains available beside Send while you have an unsent draft. When an approval or question replaces the composer, or manual context compaction is running, use **Agent options → Stop generating**. Stopping preserves unsent drafts and queued messages.

Input already sent to a visible user terminal remains there when an Agent task ends or is cancelled. Use that terminal's **Interrupt** button to send Ctrl+C to its foreground application, or close its tab to terminate the owned process tree.

Use a module’s **… → Disable** to dispose a saved module's Cordis Fiber and its registered effects. **Modules → … → Stop all modules** stops saved modules, temporary plugins, and pending plugin activation requests while leaving terminal sessions available. The source-review dialogs also provide **Stop module** during installation. Stopped saved modules stay disabled after restart; temporary definitions remain available until the process exits.

The default five-second VM timeout covers only synchronous evaluation of the Host body. Plugin callbacks, asynchronous work, and cleanup cooperate with the host; disposal awaits them without a force-kill mechanism. Reload retracts the previous run before evaluating the replacement, matching Harness.

## Core configuration

Rove reads applicable `AGENTS.md` and `CLAUDE.md` project instructions through Harness's original instruction plugin. Global guidance lives in `~/.rove/AGENTS.md`; project-local overlays use `AGENTS.local.md` and `CLAUDE.local.md`. Successful file tools discover nested instructions and refresh changed or removed files, and resumed conversations reconcile the saved context. The default budget is 64 KiB. Configure or disable the `agent-instructions` row with a Host patch; see [Workspace instructions](../specs/70-workspace-instructions.md) for behavior and qualification limits.

The Workspace Agent can search earlier conversations in the same workspace, trace related events and read exact historical results through Harness's original session-query tools. Ask it to find relevant prior work; its searches and reads appear as ordinary tool cards and remain in conversation history. Copied presets can opt in by adding `@deepseek-ai/dsh-tool-session-query`. See [Agent history retrieval](../specs/71-agent-history-retrieval.md) for access rules, configuration and qualification limits.

Core services and extension packages now share Harness's original bundle/profile/patch composition. Select an overlay with `ROVE_CONFIG_PATCH=/absolute/path/core.patch.yml`, or an installed source/CLI profile with `ROVE_PLUGIN_PROFILE=/absolute/path/profile`. Existing `ROVE_PLUGIN_CONFIG` entry lists remain supported. Configuration is explicitly selected; opening a workspace does not execute a project configuration file automatically.

The desktop frame, terminal workspace and native application contributions have separate entries: `desktop-frame`, `desktop-terminal` and `desktop-integration`. Replacing the frame retains live terminals and unsaved pane arrangements. Disabling the terminal package closes its shells and removes its workspace view while leaving conversations and module controls available. Disabling native integration removes terminal attachments, its presentation and diagnostics contributions while shells keep running. See [Application composition](../specs/84-application-composition.md) for ownership, qualification and current limits.

Native terminal and layout actions can operate without the selected Agent while the terminal frame remains mounted. If history storage is unavailable, shells display a persistence warning and continue running; output becomes durable only after storage returns and saving succeeds. Desktop Plugins uses original execution activity to check whether a configuration repair can restart the workspace. See [Native terminal controls](../specs/90-native-terminal-controls.md) for live-provider operations and [Terminal-only startup](../specs/91-terminal-only-startup.md) for the qualified conversation-free composition.

Managed desktop changes apply on Host restart through the original installation transaction. Source/CLI profiles can opt into the original live patch watcher. See [Core profiles](../specs/28-core-profiles.md) for layer order, provider replacement, reload behavior and current limits.

In a managed installation, open **Desktop Plugins… → Core configuration** to edit the Host's YAML patch. **Apply and restart** checks the candidate through the original installer before activation. Failed checks retain your draft and the previous saved profile; external changes require an explicit reload. Drafts survive management-window replacement while the app is open. The editor also remains available when an invalid configuration prevents the workspace from starting. See [Core configuration editor](../specs/72-core-profile-editor.md) for restart effects and current qualification.

## CLI and custom modules

External programs can start the built CLI with `node apps/cli/dist/main.js --profile sdk` or `--profile acp`. Set `ROVE_WORKSPACE` and either select saved providers with `ROVE_SETTINGS_PATH` or configure `ROVE_MODEL`, `ROVE_BASE_URL` and `ROVE_API_KEY`. The native model's protocol route is `rove`. Each process owns one workspace; its Agents use the original Rove preset, tools and plugin runtime. ACP includes original session close/resume/cancel, MCP declarations, images and permission requests. Configure clients to invoke the built executable directly so build output stays outside protocol stdout. See [SDK and ACP entry points](../specs/57-automation-entry-points.md) for wire semantics, lifecycle and verification limits.

```sh
pnpm dev
```

The CLI reads original provider settings from `<data-home>/settings.json`; `ROVE_SETTINGS_PATH` selects another document and its adjacent original credential file. `/models` lists available routes, `/model PROVIDER MODEL` selects one, and `/model` shows the conversation selection. Choices survive canonical session restart and also set the future default. Native profiles can be explicitly [moved to Models](../specs/98-native-model-migration.md); profiles whose keys remain OS-encrypted stay desktop-only. See [Saved CLI models](../specs/87-cli-saved-models.md).

Inside the CLI:

```text
/module create laptop-stats system-metrics Local machine overview
/views
/module disable laptop-stats
/module load laptop-stats
/module stop laptop-stats
/modules stop
/modules
/plugins
/plugin source PLUGIN_ID PACKAGE_ID
/plugin run PLUGIN_ID PACKAGE_ID
/plugin stop PLUGIN_ID
/plugin save PLUGIN_ID PACKAGE_ID PROJECT_NAME
/plugin remove PLUGIN_ID
/drafts
/draft review DRAFT_ID
/draft apply DRAFT_ID REVIEW_DIGEST
/draft dismiss DRAFT_ID
/permission read-only
/allow approval-1
/reject approval-1
/cancel
/help
```

To try a custom module, copy [`examples/modules/workspace-clock`](../examples/modules/workspace-clock/) into your workspace's `.rove/modules/`. Select **Modules → … → Discover modules**, then **Enable**, or **Review source** and **Run module** to inspect it first. In the CLI, use `/module scan` and `/module load workspace-clock`. `/module review workspace-clock` and `/module trust workspace-clock DIGEST` also allow activation bound to inspected source bytes. Custom code is never automatically executed merely by opening a project.

The CLI prints structured questions while the Agent waits. Use `/questions` to see pending requests and their controls. `/question REQUEST choose QUESTION OPTION[,OPTION...]`, `answer QUESTION TEXT`, and `skip QUESTION` prepare answers; `submit` sends the complete batch and `dismiss` closes the request. Question and option numbers start at one. No recommended choice is submitted automatically. In `/plan` mode, review the printed plan and use `/question REQUEST approve`, `refuse [feedback]`, or `discuss`. See [Structured user questions](../specs/47-user-questions.md#interactive-cli).

The CLI accepts `/cancel` while an Agent request is waiting. In an interactive CLI, Ctrl-C cancels the Agent and disposes modules. `/quit`, `/exit` and stdin EOF cancel pending work and exit; unanswered drafts are discarded. Submitted answers remain in conversation history.

Saved custom modules use Harness's async-function-body format in `index.js`: `return` a Cordis plugin rather than exporting one. Declare required services in `inject` and use `ctx.interval` or `ctx.timeout` for owned timers. Rove currently composes workspace, terminal, filesystem, Bash, subprocess, system metrics, views, tools, system-prompt, timer, jobs, shell environment, spill storage, and public Web fetch services. The desktop additionally mounts the Harness Client runner, application slots, and theme/settings services; see [Plugin settings and inventory](../specs/24-plugin-settings-and-inventory.md). Its original Settings shell provides General and Plugins navigation, and the Host uses actual Loader entries for its composition; the CLI has no Client page. Harness's full provider graph is not included. The [runtime specification](../specs/08-harness-runtime.md), [execution providers](../specs/10-execution-providers.md), [tool and prompt contract](../specs/11-tools-and-prompts.md), and the Agent's original Cordis inspection tools describe the supported API and live service schemas.

The agent also uses the original Harness file, search, Bash, background job, Web search and public Web fetch tools. Expand a task-history row to see file content, changes, search results, or command output. Background tasks have live status and a Stop action; the agent collects their output with `job_output`. These commands run separately from the visible terminal. See [Development tools and background tasks](../specs/16-development-tools-and-jobs.md).

The desktop runs its composition in one upstream Node Host using Harness's original framed-pipe transport. `pnpm desktop:start` passes the development Node executable; a direct source-mode Electron launch uses `ROVE_NODE_BINARY` or Node on PATH. Host plugins still share the original cooperative runtime.

`pnpm desktop:managed` prepares real core packages, pnpm and Node, installs an independent runtime under Electron's user-data directory, and enables **Modules → Library actions (…) → Install packages…** for compatible npm bundles. The original Harness installer owns staging, Host checks and activation. Package changes restart the workspace and close terminals and unsaved temporary plugins. Source mode keeps package mutations disabled. See [Managed plugin packages](../specs/26-managed-plugin-packages.md) for the installation workflow, qualification status and limitations. Public signed releases and hosted update delivery remain pending.

Installed plugins can publish their own strictly typed Host APIs and Client subscriptions through Harness Typert and Gateway. The agent can inspect mounted Host contracts through `RoveRuntime` and published Client service/event contracts through `RoveClient`; declarations retract with their owning package. The independent starter now demonstrates both faces, including a Client service that other generated plugins can use. For Host services, query a live service key for member signatures, follow `nextOffset` for more members, then query an exact `member` and its named `type` declarations as needed. For Host events, query an exact `event` for listener documentation and referenced type names, then add `type` to read a complete declaration. See [Event payload discovery](../specs/160-event-payload-discovery.md), [Service member discovery](../specs/159-service-member-discovery.md), [Plugin Remotes and discovery](../specs/27-plugin-remotes-and-discovery.md) and [Published Client APIs](../specs/50-client-plugin-reflection.md).

## Agent controls

Agents can also open their own interactive shells through Harness's original `terminal_open`, `terminal_send`, `terminal_read`, `terminal_signal`, `terminal_close` and `terminal_list` tools. These sessions are separate from visible user terminals, whose screen reader is `terminal_screen`. Choose **Persistent shell** before starting a conversation to retain Bash/PowerShell state across command calls. Close Agent sessions before changing their permission mode. See [Agent terminal sessions](../specs/104-agent-terminal-sessions.md) for current qualification, inherited limits and the prepared-default status.

Enable **Screen reader support** in Settings → Terminal. Press **Ctrl/Command+Shift+F6** in a terminal to focus its tab, then Tab or Shift+Tab to reach interface controls; Enter on the tab returns to the shell. Inputs use their pane names. [Terminal accessibility](../specs/111-terminal-accessibility.md) describes the behavior; the [versioned release](../specs/113-ptc-accessibility-release.md) qualifies its delivery to existing installations. [Actual Orca integration](../specs/123-terminal-screen-reader.md) passes source, installed, portable and AppImage workflows on Linux/Xwayland. Audible usability, other assistive technologies and other platforms remain unqualified.

The agent can ask structured questions in the desktop sidebar. Choose options, add a custom answer or skip a question; drafts stay with their conversation while you switch, and submitted answers remain in history. See [Structured user questions](../specs/47-user-questions.md).

Ask the Agent for a reminder after a delay, at a specific time, or every five minutes or longer. The conversation header lists active reminders; ask the Agent to cancel them. Delivery waits for the conversation's Agent to become idle. Closing Rove stops delivery until that conversation is reopened, when overdue reminders resume under the original Schedule rules. See [Session reminders](../specs/54-session-reminders.md).

Use `/plan <request>` to plan before implementation and review the proposed plan in the sidebar. Use `/goal <objective>` for work that continues across agent turns in the same conversation; the Goal bar offers pause, resume, edit and clear. Pausing stops the current execution, and reopening a conversation never resumes a goal automatically. See [Planning and goals](../specs/48-planning-and-goals.md).

New conversations can choose **Workspace**, **Shell**, or **Creator mode** as their Agent preset. **Settings → Agent presets** lets you duplicate a composition, open its files and choose the default for future conversations. **Draft a custom preset with Creator mode** starts a separate authoring conversation that can copy, edit and validate a reusable preset through the original tools and file permissions. Tools, prompts and Skills belong to the selected composition. See [Agent presets](../specs/42-agent-presets.md) and [Creator mode](../specs/73-creator-mode.md) for ownership, history recovery and current qualification.

Choose **PTC mode** in a new conversation to let the Agent write TypeScript programs that combine tools through Harness's original `run_code` and generated SDK. Native and PTC conversations coexist; plugin approvals and tool permissions keep their original owners. See [Programmatic tool calling](../specs/112-programmatic-tool-calling.md) for execution trust and behavior, and the [versioned release](../specs/113-ptc-accessibility-release.md) for upgrade qualification.


Type `/` for commands and Skills, or `@` for plugins in the current conversation. Rove includes Harness's plugin-development Skill and discovers project instructions under `.agents/skills`. Creating, editing or deleting a Skill refreshes the original input menu, including an already-open menu, through Harness's existing registry events. The original session editor also accepts completion sources and commands contributed by plugins. See [Skills and extensible input](../specs/34-skills-and-composer.md).

While the agent works, **Queue message** schedules another task and **Send now** adds guidance at the next step. Edit, remove or steer queued messages in the original queue dock. Settings controls the busy-state Enter behavior; Ctrl/Cmd+Enter uses the other action. Cancel keeps unclaimed messages for the next send. See [Queued messages](../specs/35-queued-input.md).

Editing queued text retains its images, files and terminal context. Attachment previews remain visible while editing; clear the message text when files/images remain, or add text to an attachment-only message. Enter saves and Escape cancels the edit. See [Queued attachment editing](../specs/94-queued-attachment-editing.md) for ownership, restart behavior and verification limits.

## Remote workspaces

Open the workspace picker and choose **Connect to Host…** to connect to an existing authenticated Host, forward an existing Host through system OpenSSH, or choose **SSH project** to prepare a Host for an existing remote project directory. SSH authentication uses the native prompt. You can save named connections for later opening; optional remembered sign-in uses OS encryption when available. A remote project opens in its own terminal-first window, with its own conversation and drafts.

Files, commands and modules in that window belong to the selected remote Host. Preview-tab downloads explicitly save a copy to this computer. Saved modules can be exported as local npm archives for sharing. Disconnecting preserves supported live remote work; reconnecting to a restarted Host restores saved work with fresh shells. The connection controls identify these different states. See [Remote workspaces](../specs/124-remote-workspaces.md), [SSH project preparation](../specs/129-remote-host-provisioning.md) and [Remote file downloads](../specs/126-remote-file-downloads.md).

For an application-managed SSH project, **Modules → Library actions (…) → Install packages…** installs, replaces or removes packages on that Host. The manager names the target machine and project. **Core configuration** edits its YAML patch and retains your draft across manager closure and SSH reconnection while the desktop remains open. Apply uses the original staged installer, conflict checks and Host validation. If an installed plugin or configuration prevents startup, the connection recovery flow can open the same manager for repair; reconnect after a successful repair. See [Remote plugin management](../specs/132-remote-plugin-management.md) and [Remote configuration](../specs/134-remote-core-configuration.md).

Package and configuration changes can restart the Host and its terminals; save temporary modules and layouts first. Direct HTTP connections and independently managed forwarded Hosts do not have this application-owned installer.

Alpha.10 development supports reviewed permanent conversation deletion for managed SSH projects through **Conversations → Delete…**. Its confirmation identifies the remote Host and affected children, preserves independent branches and restarts that Host. If history changes after review, review it again before deleting. [Remote deletion](../specs/137-remote-conversation-deletion.md) describes confirmation and recovery.

Multiple independent desktop profiles can connect to one Host. They share project data, conversations and plugins, while each retains its own saved layout, terminal output, working directories and browser drafts. Closing one desktop closes its own terminals; disconnecting preserves them on the Host. A Host restart affects all connected desktops. The first connection copies legacy shared layouts and histories; subsequent saves stay with that desktop profile. Shared package and configuration changes use the original transaction lock; a stale configuration requires explicit reload before applying it. [Independent clients](../specs/138-remote-clients.md) describes ownership, managed operations and remaining coverage.

Same-app duplicate Host windows remain deduplicated, and cross-target Host acquisition is incomplete. These remote workflows are included in the prepared default and have complete local Linux release qualification. [Capability status](../specs/101-capability-status.md) records the verified version, current development candidates and remaining platform/release work.

## Development startup

The desktop needs a graphical session and a working PTY provider. Electron downloads its platform binary during installation; `pnpm --filter @rove/desktop exec install-electron` prepares it explicitly. Platforms without a matching node-pty prebuild require native build tools. A shell allocation failure appears in startup recovery instead of falling back to a noninteractive desktop shell.

See [Contributing](../CONTRIBUTING.md) for builds, focused tests, display setup and release checks. [Vendored dependencies](../vendor/README.md) records the Harness revision, adaptations and licenses.

For original Client service contracts, use `cordis_inspect_query` with `platform:"client"`, `provider:"Service"`, and `method:"listService"`. Omit input for the directory; supply `service` for member signatures, add an exact returned `member` for documentation and `typeNames`, then add `type` for a complete declaration. See [Client service discovery](../specs/161-client-service-discovery.md).
