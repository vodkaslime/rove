# Application slots and appearance

## Product behavior

Interactive plugins can contribute to the terminal toolbar, agent sidebar, workspace content, status bar, and Settings dialog. They use the same Harness Slots registry, lifecycle, approval flow, Host calls, and rendering diagnostics as workspace-only plugins. The application declares workspace extension points and the original Settings shell owns its section tree; contributors may declare nested slots inside their own components.

| Slot | Location | Owner props |
| --- | --- | --- |
| `rove.workspace` | Dockable plugin views alongside terminals | None |
| `rove.terminal.toolbar` | Compact actions above the terminal | None |
| `rove.sidebar.actions` | Actions below the agent's workspace path | None |
| `rove.status` | Status items below the workspace | None |
| `rove.settings` | Additional content in the Settings dialog | None |
| `settings.general.item` | Individual preference rows in Settings | None |

These are additive list slots with root scope. Each workspace entry becomes a dockable view using its stable list ID and optional label; see [Workspace layouts](31-workspace-layouts.md). Settings content mounts when its section opens. Root scope does not imply a selected terminal or multiple workspaces. Visible-terminal observation is available through the Host APIs in [Terminal context](30-terminal-context.md); local folder switching is documented in [Local workspace switching](38-workspace-switching.md). Agents discover live declarations and occupants through the original Client `Slots.listSubTree` inspection provider. Plugins still use the no-import JavaScript body format, `React.createElement`, declared services, and `host.call`.

Settings offers the original Harness Appearance and Font size rows. Light, Dark, and System update the application and xterm palette; System follows operating-system changes. Font size changes conversation content, preserving the upstream row's behavior. Changing appearance does not replace the PTY or restart its shell. Escape and Close dismiss the original Settings shell and restore focus to its trigger.

Plugins can inspect theme tokens, consume `--dsw-*` variables, and use `theme.overrideTokens(source, tokens)` with both light and dark values. The original Client guard attributes overrides to the immutable package and owns their disposal. Stopping a plugin retracts its components, nested slots, and override layers. It does not revert the user's selected appearance.

## Upstream composition

The pinned revision remains `b2e3b2a0125854567a4a5fcba75782e42fe84901`. The importer retains the complete source and built artifacts for `ui-theme`, `ui-settings`, `locale`, `ui-primitives`, the settings file provider and controller, and their dependency closure. It also copies `ui-layout/src/client/theme-presenter.ts` with package-name adaptation only. Exact source/artifact hashes and licenses remain in `vendor/`.

- The original SettingsController, generated Host Typert contribution, generated Client descriptor, Gateway, and Connection carry settings calls over Electron IPC. This extends the existing transport with the `settings` namespace; credentials are not enabled by this change.
- The original FileSettingsProvider stores `settings.json` in Electron's user-data directory, separate from the global module catalog. Atomic writes, schema validation, revision conflicts, file watching, and forwarded settings events remain upstream behavior. Runtime transport tests supply an isolated path; the non-desktop default is `.rove/settings.json` under the runtime workspace.
- The original client SettingsScopeBinder and describe mirror drive the original ThemeRuntime, including queued writes and adoption of Host values. The original theme stylesheet installer and ThemePresenter project the palette, overrides, and content font size onto the document.
- Rove instantiates the original LocaleRuntime as an English dictionary registry and installs its locale face into Slots. It does not mount a language selector for an untranslated application. Theme preference rows retain their upstream English dictionaries and components.
- The ModuleLoader now uses the original complete platform seed, including stores, primitives and docking kit; see [Client package delivery](25-client-package-delivery.md). This does not change the temporary-source symbol set.
- The app itself is now the root Slot entry. It passes its bound child renderer into the relevant shell components. Only `root` is rendered through the service API; no arbitrary child rendering bypass is introduced.

Rove styles consume semantic upstream tokens. Xterm reads the resolved palette when the theme emits a change, without recreating its session. No new evaluator, theme registry, settings persistence protocol, or permission mechanism is introduced.

## Verification and limits

`settings-transport.test.ts` verifies generated input codecs, schema refusal, change forwarding, atomic field mutation, stale-write rejection, persisted values, and reopening a new runtime over the same document. `slots-theme-desktop.spec.ts` uses real Electron with a streamed model fixture to inspect slots/tokens, generate contributions, approve activation, call a Host handler from the toolbar, render nested content and settings, switch palettes, preserve the visible terminal's shell state, stop contributions, confirm nested-slot removal, restart with saved preferences, follow system appearance, and restore keyboard focus. Light/dark workspace and settings screenshots are saved in `.artifacts/`.

Original Settings navigation, Shell/Agent loop cards, and static inventory are now integrated; see [Plugin settings and static inventory](24-plugin-settings-and-inventory.md). Original Client graph delivery and explicit local package composition are integrated. Registry dependency acquisition and managed bundle installation are covered by [Managed plugin packages](26-managed-plugin-packages.md). Complete conversation presentation and authoring/publication tooling remain pending. The UI supports multiple retained conversations in one workspace; local folder switching is documented in [Local workspace switching](38-workspace-switching.md). Settings write recovery follows the original scope behavior; complete app-wide connection/error recovery and optimized first-paint bootstrap remain pending. The full platform component kit is delivered; smaller renderer artifacts remain product integration work.
