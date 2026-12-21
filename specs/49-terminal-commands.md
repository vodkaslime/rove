# Terminal command context

## User workflow

Visible integrated Bash, zsh and fish terminals expose a **Commands** disclosure below the shell. It lists recent commands, their reported working directory and running/completed status, including an exit code when the shell reports one. Choose **Attach command** to preview that command and its bounded parsed output in the current conversation. Sending uses the same original message admission, source attribution and canonical persistence as screen and selection captures. A delayed capture remains owned by the conversation that requested it.

The shell footer shows **Command running** while a reported command is active. Current dev.8 source displays **Ended without a status report** when neither a numeric exit code nor a PowerShell success boolean is available; missing status never implies success. Ctrl+C can complete a command with the shell's reported status 130. Shell exit without a completion marker interrupts the pending record without assigning the shell's exit code to the command.

The default history retains 100 completed commands plus the active command. History belongs to the live terminal; closing or restarting that shell removes its history. Submitted captures remain in conversation history across application restart. Completed output freezes at the shell completion marker, so later commands cannot change a historical command capture.

## Services and tools

- `ctx.terminal.listCommands(id)` returns command IDs, reported text/directory, start/end times, status and optional exit code, or the PowerShell `succeeded` boolean in dev.8 source.
- `ctx.terminal.readCommand(id, commandId)` returns a `TerminalContext` with `kind: 'command'`, command metadata, bounded parsed text and truncation/buffer information.
- `terminal_commands` and `terminal_command` expose the same read-only operations to the Agent through its preset tools.
- The existing `terminal/change` event signals updates and terminal withdrawal. Plugin subscriptions remain Fiber-owned; authors must prevent asynchronous results from publishing after disposal.

Command IDs are unique within the current runtime. Reads reject after terminal closure or history eviction. Captures retain a `$ <reported command>` header followed by output; the total is capped at 16,000 UTF-16 code units without cutting surrogate pairs. Output uses at most 200 physical screen lines. Command text is limited to 4,096 characters; longer reports are rejected instead of silently abbreviated. The history limit is configurable from 1 to 1,000 through `createRoveRuntime({ terminal: { commandHistoryLimit } })`. `shellIntegration: false` opts out without disabling ordinary terminal screens and selections. The same options are available through the terminal provider's original Host configuration entry.

## Implementation and provenance

Harness's existing subprocess provider still owns allocation, terminal I/O, process lifetime and cleanup. Rove's xterm projection consumes OSC 633 through xterm's native parser and uses owned scrollback markers to attribute displayed output. This introduces no new plugin evaluator, permission policy or process manager.

The Bash startup script is imported from Microsoft's MIT-licensed VS Code revision `c4453f8ea430795f941c1b2ff6c9321135a74a02`, at `src/vs/workbench/contrib/terminal/common/scripts/shellIntegration-bash.sh`. `scripts/import-shell-integration.mjs` records original and imported SHA-256 hashes and retains the license under `packages/runtime/config/shell-integration/`. `pnpm verify:shell`, also included in `pnpm test`, checks the installed script and license against that manifest.

One explicit, checked adaptation preserves Bash `PROMPT_COMMAND` arrays. The original script captures only the first array entry, and assigning its scalar wrapper leaves remaining entries active outside that wrapper. Systemd/VTE prompt hooks on the development machine then appeared as user commands. The import transformation copies the complete original array and unsets `PROMPT_COMMAND` before installing the original wrapper. The existing wrapper executes every captured hook and retains its saved command status. The `bash_preexec` branch is not unset. A real Bash fixture with two controlled hooks verifies hook preservation, command status and absence of phantom commands independently of the user's shell setup.

On POSIX, an executable resolved as `bash` starts with the shipped script as `--init-file`. The script sources the user's `.bashrc`. Its launch environment removes inherited `VSCODE_*` integration state and supplies a fresh per-shell nonce. Command-text reports require the matching nonce. The script's startup and user prompt conventions remain subject to the user's Bash configuration; changing or removing hooks can disable reporting. No user startup file is modified.

Harness's separate agent-owned persistent-terminal backend is not used as command history for the visible shell: it has a controlled prompt and a different readiness contract. Output silence or its `inferred_idle` result is not treated as command completion.

## Boundaries

Directory, command and exit reports are shell-supplied data, not OS-verified facts or operation authority. A local process with access to the shell environment can emit those sequences. Existing OSC 7 reports may also describe remote locations. `initialCwd` remains the launch directory; command `cwd` is the latest reported directory before execution.

Output is a parsed screen projection, not a byte-exact stdout/stderr log. Wrapping, cursor repaint, clearing, alternate-screen applications and scrollback eviction affect it. Physical wraps are represented as lines. Active alternate-buffer captures identify that buffer and cannot claim a retained normal-buffer start marker. Running captures are snapshots; completed captures retain their frozen text.

The original milestone supports Bash on POSIX; [Shell integration](77-shell-integration.md) adds zsh and fish with explicit startup and multiline limits. [Visible PowerShell](143-visible-powershell.md) adds dev.8 source integration with boolean success/failure, separately attributed location restoration and passing runtime/storage checks; desktop and packaged execution remain pending. Searchable/persistent shell command history remains outstanding. [Terminal output under load](118-terminal-output-load.md) records bounded Linux burst/concurrent-output qualification and broader performance limits. Linux process-observed local directories and saved-tab restoration are implemented in [Directory restoration](76-terminal-directory-restoration.md). Terminal buffer search and durable display preferences are integrated in [Terminal search and preferences](59-terminal-search-and-preferences.md). Agent Bash tools still execute separately from the user's visible terminal; [Visible terminal input](52-visible-terminal-input.md) adds explicit input to that existing shell through original operation policy. Non-Linux release behavior and real-model plugin generation quality are not established by local fixture tests.

## Verification

`packages/runtime/test/terminal-commands.test.ts` exercises real Bash failures, directory changes, completed output immutability, running snapshots, Ctrl+C, closure, opt-out and prompt-array compatibility. Synthetic xterm sequences exercise nonce refusal, escaping, bounded Unicode output, split sequences, interrupted execution, eviction and malformed historical captures. Existing screen/selection tests remain applicable.

`tests/terminal-command-scenarios.ts` drives a real Bash shell through Electron, attaches a failed command, and uses an actual AgentLoop with scripted model responses to inspect that command and create a live monitoring plugin through Harness's original tools. A later successful command updates the monitor while the earlier capture remains unchanged. Stop disposes the view, and application restart replays the submitted command capture with an empty fresh-shell history. Source and independently installed wrappers exercise the same scenario. Current screenshots include the shell name: `.artifacts/rove-terminal-commands-<shell>.png` and `.artifacts/rove-terminal-commands-<shell>-managed.png`.

Linux source verification passed 186 application tests (174 runtime, two CLI and ten desktop Host), application typechecking, generated API verification, all 4,012 Harness source/artifact hashes and both shell source/license hashes. Seven distinct source Electron scenarios passed across command context, existing screen/selection context and terminal lifecycle. The source command-monitor screenshot was reviewed. These checks use scripted model responses, not a live-model quality assessment.

After synchronizing the generated API catalog, a fresh 184-package offline seed passed both final managed Electron scenarios: registry installation/update/incompatible-Host recovery/removal/restart and the complete command-context/monitor/restart flow. The installed command-monitor screenshot was reviewed. This completes the Bash command-context checkpoint; the remaining terminal and product requirements stay active.
