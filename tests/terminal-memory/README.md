# Fixed-setting terminal memory investigation

This diagnostic follows the varied-setting sustained terminal workload. Its
successful collection is not a memory-stability pass. Analyze the resulting
process series before making a performance claim or changing application code.

The default run warms four original output producers for five minutes, then
observes them for at least thirty minutes. It retains a 1100 by 760 content area,
10,000 scrollback lines, the same terminal identities and the same unsent draft.
It performs no reload, forced garbage collection or model request. Both Host
capture and rendered output must remain fresh. Unexpected main-frame navigation
invalidates the observation. Cleanup checks the original process identities,
including kernel start ticks, so a reused numeric PID is not treated as an orphan.

Every sample records Electron process metrics and main-process memory alongside
Linux RSS, PSS, private memory (clean plus dirty) and swap. Kernel boot identity and
process start ticks identify a process across samples; executable and command
arguments help attribute Node Host and other processes that Electron does not
classify. Environment variables are never read. The collector reads only the
test-owned desktop descendants' command lines and memory. Descendants are found
from a process-parent snapshot, including children started by other threads.
It validates identity around each group of process reads. Missing, exited or inaccessible
entries remain explicit gaps rather than zero-valued measurements. Sequential
sampling can miss newly spawned or reparented processes; the report says so.

Run the collector checks without a desktop:

```sh
node --test tests/terminal-memory/proc-memory.test.mjs
pnpm exec tsc -p tests/tsconfig.terminal-memory.json --noEmit
pnpm exec playwright test --config tests/terminal-memory.config.ts --list
```

Run the native investigation in an isolated graphical session, with no other
graphical suite, packaging, inference or sustained workload. Select the exact
application version using `ROVE_TEST_MEMORY_VERSION`. `ROVE_TEST_MEMORY_TARGET`
accepts `source`, `managed` or `packaged`; the default is `managed`. Managed runs
use `ROVE_TEST_RUNTIME`, complete the source bootstrap and verify the independently
installed desktop path before collecting. A frozen source bootstrap can be
selected with `ROVE_TEST_SOURCE_APPLICATION`. Packaged runs additionally require
`ROVE_TEST_EXECUTABLE` and verify packaged execution. Use
`ROVE_TEST_MEMORY_ARTIFACTS` for a dedicated evidence directory.

```sh
pnpm exec playwright test --config tests/terminal-memory.config.ts
```

`ROVE_TEST_MEMORY_MINUTES` and `ROVE_TEST_MEMORY_WARMUP_MINUTES` accept integers
from one to 120 for explicit investigative runs. Shortened runs are driver
smokes; they do not satisfy the default sustained investigation. Preserve the
original varied-setting workloads and their failures and measurements.

`report.json` distinguishes failed collection, collected data awaiting analysis,
and collected data with gaps awaiting analysis. Compare post-warm-up PSS/private
memory for the same process identities, use the recorded Electron roles and
command lines, and account for incomplete samples and process replacement.
Increasing summed RSS alone does not establish a leak, and a finite flat series
does not establish that all application workloads are leak-free.

Summarize retained data without changing the original report:

```sh
node --test tests/terminal-memory/analyze.test.mjs
node tests/terminal-memory/analyze.mjs /path/to/report.json /path/to/new-analysis.json
```

The analyzer records source hashes and refuses to overwrite an existing output.
It excludes warm-up, separates kernel process identities, retains parent and
Electron role observations, checks aggregate sums and producer progress, and
reports missing samples or reused PIDs. Complete samples alone contribute to
aggregate statistics; available individual observations remain in their own
series. Statistics include sample-weighted first/last five-minute means, peaks,
and elapsed-time regression slopes for the complete measured interval and final
ten minutes. Short intervals leave those windows unavailable. Partial or failed
collection stays explicitly incomplete. These statistics do not assign a memory
stability verdict; review the workload, native screenshots and cleanup evidence
alongside the process series.
