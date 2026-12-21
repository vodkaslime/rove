# Native terminal Client plugin

This package owns Rove's xterm surfaces, search, preferences and terminal instance views. The original Harness subprocess provider owns the Host PTYs. It requires Rove's native `window.rove` transport; it is an application integration package, not a replacement terminal process provider.

The `rove-terminal` Settings namespace includes a `colors` dictionary using
xterm's background, foreground, cursor, selection and 16 ANSI color names.
Values are opaque `#RGB` or `#RRGGBB` strings. Set or unset individual entries
through the original revision-checked Settings mutation; an empty dictionary
follows the app theme and xterm palette. The Settings form and Agent use the same
provider. Overrides survive theme changes and restart, apply to every terminal
connected to that Host, and do not restart PTYs. Per-workspace and per-tab color
overrides are not implemented. The native UI exposes basic colors and a folded
ANSI palette, with help kept separate from ordinary controls.

Agents can discover this live namespace through the existing
`cordis_inspect_query` tool with `platform: "host"`, `provider: "RoveRuntime"`,
`method: "settings"` and `input: { ns: "rove-terminal" }`. The response includes
the current values, user overrides, revision and the original serialized schema
in `schemaJson`. The same method lists other modules' registered namespaces when
input is omitted. Writes still use the original `settings.mutate` service through
the Cordis runner; pass the inspected revision, verify the new values and stop
the temporary plugin. Configuration does not require creating a saved module.

Terminal text contrast uses xterm's original `minimumContrastRatio` option through the existing Settings subscription. Current dev.9 source defaults to 4.5; Settings accepts 1–21 in steps of 0.1, and 1 retains original colors. Existing profiles without the field adopt the default. [Terminal text contrast](../../specs/145-terminal-text-contrast.md) records the observed light-theme failure and the required rendered-output and delivery qualification.

Terminal settings expose xterm's original screen reader mode through the shared Settings namespace. Its accessible rows and live announcements follow retained terminal lifetimes. Each input carries its current pane name and keyboard instructions. Ctrl/Command+Shift+F6 focuses the corresponding workspace tab; ordinary terminal keys continue to reach the shell. See [Terminal accessibility](../../specs/111-terminal-accessibility.md) for qualification and remaining assistive-technology coverage.

The desktop profile mounts the package through the original Host-generated Client graph. Its Client entry provides `roveTerminalWorkspace`; a nested Settings dependency provides `roveTerminalPreferences`. The `rove.workspace.terminal` contribution renders one terminal instance. The application independently owns `rove.workspace.layout`, its pane memory, and the `rove.workspace` outlet for other module views. The terminal owner has no Settings or presentation dependency. Nested Cordis injections own its settings subscriptions, slot contributions and theme presentation. Withdrawing Settings retains the existing terminal options and shell processes; a restored provider supplies a fresh subscription and current preferences. Each restored presentation consumes the current service instances.

Replacing the desktop frame detaches its terminal views while retaining this package's surfaces and the desktop's unsaved arrangement. Disabling this package closes its PTYs, releases listeners and removes its settings and views. Conversations, module management and the application frame remain available. Re-enabling it loads the saved arrangement and opens fresh shells. It does not preserve shell processes across provider disposal or application restart.

`roveTerminalWorkspace.forWorkspace(directory)` retains each project's terminal surfaces. `roveDesktop.workspaceMemory` retains generic pane layouts. The `rove.workspace.layout` owner supplies the selected original Session's `workspaceRoot`. Changing that directory remounts presentation and detaches the previous project's DOM; selecting another conversation in the same directory retains the current presentation. Terminal creation and layout reads/saves carry their captured directory through the native transport. A pending save updates its original project's saved revision even after navigation. The original Settings namespace retains its shared revision and conflict handling. Explicit terminal-package disposal closes shells in every retained project. The Terminal switch in Modules has a narrower scope: it persists through the original Settings provider for this project and desktop profile, closes only those sessions, and prevents new visible-terminal allocation until re-enabled. It does not withdraw the provider or the Agent shell services. Other module views remain available in both cases.

The original plugin build preset produces both Host and Client artifacts through `pnpm desktop:build`; the desktop renderer program checks the native Client types. Source and independently installed lifecycle scenarios live in `tests/native-capability-composition-*.spec.ts`, `tests/renderer-composition-*.spec.ts` and `tests/core-services-composition-*.spec.ts`. See [Application composition](../../specs/84-application-composition.md) for qualification evidence and remaining provider-replacement requirements.

Current dev.8 source presents PowerShell command status as **Succeeded** or **Failed** from the original shell integration's success boolean; it does not label that boolean as a native exit code. Missing completion status remains unknown. Command attachments and Agent tools retain the same distinction. [Visible PowerShell](../../specs/143-visible-powershell.md) records runtime/storage verification and pending desktop/packaged delivery.

The application-level [module library](../../specs/190-module-library-implementation.md) hides and retains the workspace while browsing. It is never a terminal tab. Terminal configuration reuses the original settings editor through `rove.module.terminal.settings`.
