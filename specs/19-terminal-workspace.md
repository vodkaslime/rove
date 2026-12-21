# Terminal workspace

## User workflow

The desktop opens a terminal in the current workspace. **New terminal** adds an independent shell. **Split right** and **Split down** create a new terminal beside the active one; splits can be nested. Drag an existing tab into another tab list to regroup terminals, or onto an edge to dock it in a separate pane. Dividers support pointer dragging and keyboard resizing.

Switching tabs, moving them between panes, resizing, renaming, and changing appearance preserve the same xterm instance and shell process. Hidden terminals continue to receive output. Each xterm retains 10,000 scrollback lines by default; **Settings → Terminal** changes this limit and its font/cursor preferences. **Find** or Ctrl/Command+Shift+F searches the focused terminal's buffer; see [Terminal search and preferences](59-terminal-search-and-preferences.md). **Rename**, double-clicking a tab, or F2 on a focused tab edits its label without changing the process.

Each terminal displays startup, shell-ready, exited, or failed state. Shell-ready describes the live connection; it does not claim that the foreground command is idle. An exited terminal retains its output and exit code. **Restart shell** creates a fresh shell in that tab. A startup failure offers **Retry shell** and leaves the rest of the application available. Closing the last tab leaves an empty state with **Open terminal**.

Closing a terminal tab closes that shell. [Page reconnection](103-terminal-page-reconnection.md) retains the same Host-owned shells across page replacement and reconnects their display after renderer recovery. It also preserves unsaved per-project arrangements and exited-shell state; a failed connection offers **Retry connection** without restarting the shell. Explicit terminal-capability disposal and application/Host shutdown terminate their processes. Application restart starts fresh shells. Saved terminal tabs can restore their bounded normal-buffer output through [Terminal output restoration](75-terminal-output-restoration.md) and their local Linux working directory through [Directory restoration](76-terminal-directory-restoration.md), with independent preferences. **Save layout** preserves tab names and the mixed terminal/plugin arrangement, reopening terminal tabs with fresh shells; see [Workspace layouts](31-workspace-layouts.md). Agent commands and background jobs remain separate from these interactive terminals.

Users can attach selected text, a parsed screen or a reported Bash command to a conversation. Agents and plugins can discover visible terminals, read bounded snapshots and command history, and observe changes without consuming output. Exited tabs retain their readable screen until closed. Submitted captures survive independently in conversation history; see [Terminal context](30-terminal-context.md) and [Terminal command context](49-terminal-commands.md).

## Keyboard controls

Use Ctrl on Linux/Windows and Command on macOS, together with Shift:

| Key | Action |
| --- | --- |
| T | Create a terminal, including when focus is in the agent sidebar. |
| D | Split the active terminal to the right. |
| E | Split the active terminal below. |
| N | Rename the active terminal. |
| W | Close the active terminal. |
| Left / Right | Focus the previous / next terminal across groups. |

Except for creating a terminal, these shortcuts apply only while focus is in the terminal workspace. Open dialogs retain their own keyboard handling. On a focused tab, arrow keys move focus, Enter selects and focuses the shell, F2 renames, and Delete or Backspace closes. Ctrl+M starts the layout library's keyboard docking mode: arrow keys choose a target, Enter docks, and Escape cancels. A focused divider resizes with arrow keys. The **Terminal shortcuts** dialog documents these controls in the app.

Escape closes terminal dialogs synchronously and restores native focus before another terminal shortcut is handled. IME composition retains its Escape event.

## Implementation and provenance

The presentation uses the public `Workspace` API from `react-resizable-panels` 4.27.0. The library owns tab navigation, drag targets, nested layout, divider resizing, and portal relocation. `hiddenTabBehavior="keep-mounted"` preserves React effects when a tab is hidden; moving a tab within the workspace also preserves its content owner. No separate docking engine is implemented in Rove.

`TerminalWorkspace.tsx` owns tab labels, terminal controls, shortcuts, and the current docking model. `terminal-workspace.ts` owns each project's retained xterm surfaces, addons and subscriptions; `TerminalPane.tsx` attaches their presentation. A stable tab ID reconnects to its existing Host terminal ID after page replacement. Resize observations schedule fits only for visible, nonzero-size containers. The actual resulting row and column counts are forwarded to node-pty. Theme changes update the original Harness palette without recreating the terminal.

Interactive desktop processes use Harness's original `subprocess.spawnTerminal` through the existing Electron IPC and Node Host carrier. The same provider owns foreground commands, PTYs, native managed ranges and shutdown. Its terminal handle supplies output, writes, exit outcomes and idempotent termination; Rove's importer adds direct node-pty resize and a terminal-name option. The terminal-name default remains `dumb` for existing consumers, while the visible desktop terminal selects `xterm-256color`. The original Harness persistent terminal tool service is agent-owned and has a different interaction contract; this display adapter does not mount it or claim equivalence. Plugin runners and operation policies are unchanged.

Terminal creation reserves the ID before the provider resolves the executable. Closing a pending allocation cancels it; if an asynchronous provider has already allocated a handle, cleanup awaits and terminates it. Missing shell paths and unavailable command names produce actionable startup failures through the original resolver. Ownership comparisons prevent an old allocation's failure or exit from removing a later session with the same ID. The Host likewise scopes output and exit publication to the current Host-owned allocation.

Each allocation owns a Cordis effect. Closing removes its visible identity, stops writes/output delivery and awaits the original terminal handle's termination. The effect remains visible to runtime teardown while that work is in flight. The provider owns process identities, descendant tracking, native managed-range selection, TERM-to-KILL escalation and synchronous Host-exit cleanup. Page release detaches browser presentation and closes the departing page's original Client requests. Explicit terminal-package disposal closes all native terminal owners, including projects the new page has not visited. The desktop no longer has a separate direct node-pty kill path or pipe-shell fallback. The visible user shell retains its explicit launch environment; Agent commands retain their original provider environment policy.

An early-allocation regression exposed an upstream Linux boundary: killing the launcher before systemd attaches it can leave its scope reporting `active` with zero tasks. The original provider then waits indefinitely for its state to change. Rove's importer adds one correction after a successful final SIGKILL: request `systemctl --user --no-block stop` for the exact owned scope. The existing state observer and failure handling still decide whether cleanup has completed. This does not replace native containment, invent a process manager, or treat a timeout as successful cleanup. Source, emitted ESM and bundled implementation receive the same recorded adaptation.

## Evidence and remaining work

`tests/terminals-desktop.spec.ts` uses real Electron and real PTYs. It checks independent shell variables and PIDs, hidden output and scrollback, switching, renaming, nested splitting, actual `stty` dimensions after keyboard resize, drag relocation without process replacement, keyboard docking and focus, closing one shell while another continues, exit-code presentation, restart, empty state, page cleanup, and retry after an unavailable shell becomes available. `.artifacts/rove-terminal-workspace.png` records the reviewed layout.

The terminal allocation regression in `packages/runtime/test/processes.test.ts` exercises duplicate refusal, closing an allocation before it spawns, reusing the same ID, and awaiting the replacement's real process exit. Additional cases verify a shell ignoring HUP/TERM with a TERM-resistant background child, runtime disposal joining already-started terminal cleanup, and eight consecutive pre-publication cancellations using real handles without inserting a shell-readiness delay. The real Electron terminal scenarios also verify closing a tab, replacing the page and quitting with those resistant processes. The managed-runtime scenario checks that a resistant shell is gone after a real package installation replaces the Host. Existing command-provider tests continue to verify their separate descendant cleanup and shutdown behavior.

Milestone validation passed: repository typecheck and build, 73 runtime tests and 4 desktop configuration tests, verification of all 1,482 imported Harness files and the generated API catalog, and 15 real Electron scenarios. After the explicit-shell-path check was added, the affected nine process tests and three terminal scenarios were rerun successfully, followed by the complete 15-scenario Electron suite.

The real terminal scenarios currently use Linux with POSIX shell fixtures. Windows and macOS qualification, exhaustive interactive descendant cleanup, high-throughput output handling and process/scrollback restoration are not established by these tests. Search and durable terminal settings are documented in [Terminal search and preferences](59-terminal-search-and-preferences.md). Mixed plugin/terminal docking and saved arrangements are implemented and verified separately in [Workspace layouts](31-workspace-layouts.md). Live conversation switching preserves the same terminal owners; see [Conversations](20-conversations-and-live-sessions.md). Local workspace selection is implemented in [Local workspace switching](38-workspace-switching.md).

The former direct node-pty close path could leave a shell alive after its SIGHUP request. The provider migration removes that path; new resistant-process tests establish awaited cleanup rather than relying on a passing rerun of the intermittent case. The later early-allocation test reproduced the empty-active-scope failure in both a full run and a focused run. Those runs needed manual cleanup of their exact test scopes and are not qualifying evidence for the fix.

After the recorded scope correction, all 12 focused process tests and the final full suite of 96 runtime plus four model-profile tests passed without intervention. All 2,961 pinned hashes and the generated API gate passed. A fresh `pnpm desktop:prepare` built 123 offline core packages. All four real source Electron terminal scenarios and the managed installation/update/recovery/removal/restart scenario passed against the final artifacts. No terminal scopes remained after those checks. Application typechecking had also passed after the terminal adapter changes. These cases do not establish every detached-process pattern or qualification on other operating systems.
