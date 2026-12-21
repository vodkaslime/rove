# Terminal output under load

## User outcome

A developer can keep working while a command produces substantial output. Output reaches both the Agent's Host screen projection and the visible terminal, interface controls remain usable, reconnecting retains the existing process, and Interrupt stops only the selected foreground command. The original Harness subprocess provider continues to own PTYs, signals and cleanup.

## Qualification workload

`tests/terminal-throughput-scenarios.ts` exercises real Linux Bash/Python processes through the application. The same scenarios can run against source, an independent managed installation or a packaged executable.

- A burst emits 14,942,208 bytes of log rows followed by 32 ordered, colored Unicode records and a completion marker. The Host capture must contain the tail records, the visible terminal must reach completion, and a subsequent command entered through the terminal must run.
- Two independent panes continuously emit log output while a developer edits a conversation draft and opens Settings. A page reload must reconnect the same terminal and producer identities, retain the draft and continue displaying output. Each pane's Interrupt control must stop its own foreground producer while the other continues; subsequent commands must retain their shell variables.

The scenarios record output-to-screen time, interface interaction time, page restoration time and interrupt response time. Their deadlines detect an unusable or stuck workflow; these observations are not portable performance guarantees. They make no model requests. Success does not establish unlimited output buffering, complete historical output retention or application-restart process continuity.

## Evidence and remaining coverage

Two source, two independent managed-installation and two actual AppImage scenarios pass sequentially on Linux x64. Raw logs, measurements and reviewed screenshots are under `.artifacts/terminal-throughput/`. The source application build, test typecheck, 5,035 Harness import records, seven shell records and generated API gate pass. The prepared alpha.7 runtime and release artifacts remain unchanged; the AppImage is the retained-application build from [Native desktop platforms](117-desktop-platforms.md), not a new current-source release.

| Observation | Source | Managed installation | Actual AppImage |
| --- | --- | --- | --- |
| Burst reaches Host and visible screen | 377 ms | 887 ms | 886 ms |
| Edit draft and open/close Settings during output | 160 ms | 144 ms | 144 ms |
| Page reload with both producers retained | 932 ms | 938 ms | 935 ms |
| Interrupt first / second producer | 84 / 81 ms | 73 / 82 ms | 86 / 79 ms |

These are single-run observations on the available machine. The workload revealed no need to change the process provider or output path. The release qualifier now includes both scenarios in its source, managed, portable and AppImage stages, with separate evidence directories. Adding these gates does not replace the failed full-release results in [Release delivery](116-release-delivery.md); the complete command has not been rerun after this addition.

Long-running output, additional concurrent panes, varying terminal sizes and scrollback, macOS/Windows, and slower hardware require separate measurements. Introduce flow control or tune buffering only in response to a reproduced failure, keeping the existing process and Cordis lifetime owners.

## Sustained output qualification

`tests/terminal-soak.config.ts` provides a separate four-terminal workload. It
defaults to 30 minutes and is excluded from the ordinary desktop suite. The
frozen dev.36 release qualifier does not contain or execute this new test.

Four real Bash/Python producers emit paced colored Unicode output into separate
panes. Every 30 seconds the scenario edits an unsent draft, changes scrollback
between 1,000 and 10,000 lines, resizes the native window and checks output in
both the Host capture and visible terminal. Periodic page reloads must retain
the same terminals, shell PIDs, producer PIDs and draft. Each producer publishes
atomic progress receipts so checks require newly produced bytes, not just a
retained screen. Both Host capture and visible terminal must reach at least the
sequence recorded in that checkpoint's receipt. UI actions have a ten-second
deadline and page navigation has a thirty-second deadline. Three producers are interrupted independently while the fourth
continues. Closing the fourth terminal must stop its shell and producer; exiting
the application must clean up the remaining owned processes. No model requests
are expected, and the original Harness subprocess owner remains unchanged.

The test records the actual application path/version/executable, output progress,
interaction/reload/interrupt durations and the desktop process tree's RSS samples.
Summed RSS counts shared pages more than once; it is a diagnostic observation,
not a physical-memory measurement or a portable memory limit. Original process
identities and fresh output are acceptance conditions; no unmeasured performance
or leak-free guarantee is implied.

Run it by itself in a graphical Linux x64 session, using the existing built
application:

```sh
pnpm exec playwright test --config tests/terminal-soak.config.ts
```

Set `ROVE_TEST_SOAK_TARGET=managed` and `ROVE_TEST_RUNTIME` to the matching prepared
runtime for independent installation. That path relaunches the actual installed
desktop entry before starting the workload. Set `ROVE_TEST_SOAK_TARGET=packaged`
and `ROVE_TEST_EXECUTABLE` to a real portable or AppImage executable for packaged
qualification. Use a fresh `ROVE_TEST_TERMINAL_SOAK_ARTIFACTS` directory for each
carrier; otherwise evidence goes under that test's Playwright output directory.
Do not run it alongside another graphical suite or a local inference server.

`ROVE_TEST_SOAK_MINUTES` accepts 1–120, with a default of 30. A short run can check
the driver; its report explicitly identifies durations below 30 minutes as smoke
coverage. It does not satisfy sustained-output qualification. The test records
partial samples and original failure screenshots rather than replacing a failed
long run with a shorter success.

The scenario passes strict typechecking, discovery for all three targets and
exclusion from the ordinary desktop suite. Its standalone Python producer emits
colored Unicode output, publishes progress and exits on interruption with its
final receipt. Evidence is in
`.artifacts/workspace-agent-guidance/terminal-soak-preflight/review.json`.
The first one-minute source smoke on dev.37 fails at its first visible-output
checkpoint. A delayed focus change makes its rapid split sequence create three
stacked panes in one column instead of a two-by-two layout. Shrinking and reloading
leaves two output surfaces too small to display text; their producers remain
alive and normal test cleanup stops all owned processes. No model requests occur.
The original driver, screenshots, receipts and failure are retained under
`.artifacts/update-check-readiness/soak-source-1m/`. Archive compression ran
alongside this short driver check, so no performance qualification is claimed.

A separate native regression confirms the focus loss without continuous output.
[Terminal focus during startup](174-terminal-focus-retention.md) records the
dev.38 correction and remaining small-pane usability work. The unchanged workload,
deadlines and fresh-output acceptance subsequently pass a one-minute dev.38 source
retry: 53,654,400 cumulative bytes, reload/interaction checkpoints, independent
interruption, retained shells and complete cleanup, with zero model requests.
Screenshots and hashes are reviewed in `.artifacts/terminal-focus-retention/review.json`.
Compression again ran alongside the short smoke; sustained output remains
unqualified. Frozen dev.37 release inputs retain their original test source.

[Small terminal panes](175-terminal-pane-space.md) subsequently verifies deliberate
stacking, readable output, controls and maximize/restore in four dev.39 native
layout cases. Its unchanged four-terminal source workload passes for 1,800,367 ms
with 1,540,425,600 cumulative bytes and 60 recorded samples. Five page reloads
retain all four original shells and producers, the unsent draft and fresh visible
and Host output. Three independent interrupts take 160, 146 and 152 ms; closing
the fourth pane and exiting clean up all owned processes. There are zero model
requests. The maximum recorded settings/draft/resize interaction is 400 ms;
reloads take 1,043–1,085 ms. All 6,308 retained application inputs and the original
workload inputs remain unchanged.

The three screenshots, exact input hashes, exit result and process cleanup are
reviewed in `.artifacts/terminal-pane-space/soak-source-30m/review.json`. No other
graphical suite, model inference or packaging was launched alongside this run.
Brief static types/discovery checks, documentation edits, source inspection and
small model-document downloads did occur. Summed process-tree RSS rises from
1,481,412 to 1,842,532 KiB; it double-counts shared pages and does not establish
steady-state or leak-free memory behavior. These measurements apply to this
machine and workload. Matching installed and packaged sustained runs, broader
hardware/platform coverage and complete release qualification remain open.
