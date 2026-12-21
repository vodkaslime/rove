# Fixed-setting terminal memory investigation

## Observed gap

The completed dev.39 source workload records summed RSS increasing from
1,481,412 to 1,842,532 KiB across sixty observations. It also changes scrollback,
window dimensions and reloads the page five times. Its records lack process
start times, complete roles and proportional/private memory. Those measurements
establish neither a leak nor stabilization. The original workload and its scoped
pass remain intact in [Small terminal panes](175-terminal-pane-space.md).

## Separate diagnostic

[The fixed-setting collector](../tests/terminal-memory/README.md) adds an explicit
investigation after the unchanged delivery and sustained workloads. It keeps four
terminals at fixed dimensions and scrollback, warms them for five minutes and
collects at least thirty minutes after the first measured sample. Every sample
checks fresh Host and visible output, original shell/producer identities, no
model requests and no page replacement. It records Electron process metrics,
main-process memory, kernel boot identity/start ticks and Linux RSS/PSS/private
memory. Missing observations remain gaps. Cleanup checks identities rather than
numeric PIDs alone. No application/runtime behavior or Harness execution,
authorization or lifecycle is changed.

The kernel collector checks cover unusual process names and precise start ticks,
missing memory fields, and actual child sampling and exit. All three checks pass.
The dedicated scenario types and test discovery pass. These checks do not run a
native terminal workload or resolve the observed memory question.

## Execution and remaining work

The original configured/manual dev.39 qualification and both original managed
and AppImage thirty-minute workloads now pass with completed reviews. The seven
installed-entry cases and dev.40 SDK delivery/independent author workflow also
pass with separate reviews. Do not run another graphical suite, packaging, inference or a
sustained workload alongside memory collection. Use the unchanged frozen dev.39
application and matching bootstrap/runtime for the first investigation, retain
the evidence separately and recheck the recorded inputs before starting.

The original preparation record in `.artifacts/terminal-memory-investigation/`
identifies the driver, collector, original producer, command and environment.
Three native setup failures and their exact drivers remain retained in
`managed-01` through `managed-03`, each with zero samples/producers and reviewed
cleanup. Native unmaximization can apply restored bounds after its maximized
flag clears. Setup now records each observed size and reconciles the requested
1100×760 content area within the original bounded wait. It also clears and
enters the explicit 10000-line scrollback value before saving: filling the same
default value did not make the Settings form dirty. The driver typecheck passes.
Application bytes, original producers, measurement durations and all collection
assertions remain unchanged; no resize occurs during sampling.

The fourth attempt completes under `rove-terminal-memory-managed-04.service`.
`managed-04-preparation.json` records the corrected driver and original inputs;
all 7,053 frozen application inventory entries are checked before launch.
`managed-04/startup-review.json` records the independently installed dev.39
application, exact settled dimensions, four live producers and the reviewed
starting screenshot. Complete collection, both screenshot reviews, identity
cleanup and process-by-process analysis now finish as recorded below. The development source stays dev.40
for SDK release discovery, and the prepared application stays dev.20. This
diagnostic does not complete the broader [product requirements](09-product-completion.md).

## Offline analysis preparation

The [offline analyzer](../tests/terminal-memory/analyze.mjs) summarizes retained
samples without changing the collector or application. It separates process
identities and parent relationships, checks recorded sums and producer progress,
excludes warm-up and missing aggregate observations, and exposes gaps and PID
reuse. It reports proportional/private memory, sample-weighted first/last
five-minute means, peaks, elapsed-time slopes and the final ten-minute slope.
Incomplete intervals remain incomplete; the output assigns no stability verdict.

All six analyzer checks pass, including irregular cadence, missing observations,
PID reuse, incomplete collection, inconsistent sums and output-file preservation.
The initial gap test used exact equality for a floating-point regression result;
its numerical comparison now allows only rounding error. The actual retained
partial native report also parses with zero consistency issues or missing
observations. That snapshot contains 24 samples, of which 14 cover only 6.53
measured minutes, and does not meet the original thirty-minute requirement.
Its input and analysis are retained in
`.artifacts/terminal-memory-investigation/analysis-preparation/`. That partial
snapshot remains separate from the completed collection below.

## Completed fixed-setting observation

The original native case passes in 35.8 minutes and its service exits zero.
The report retains ten warm-up samples and 61 complete measured samples covering
1,808,574 ms (30.14 minutes). Fifteen process identities remain present throughout
measurement, with no unavailable memory observations, PID reuse, navigation or
model requests. Two `bwrap` processes and a glycin SVG loader appear only in the
first warm-up sample and do not enter measured statistics. All eighteen observed
process identities are absent after cleanup and the fixture directory is removed.
The four producers each deliver about 451 MB; sampled interaction takes at most
155 ms and memory collection at most 99 ms. The final complete screenshot retains
all four terminal panes, their controls, fresh output and the exact unsent draft.
All 7,053 frozen application files and the original runtime driver inputs remain
unchanged. Updated root documentation and the offline analyzer do not alter them.

`managed-04/analysis.json` records the report/analyzer hashes, identity series and
statistics. An independent Python calculation agrees with all 576 checked totals,
process metrics, window means, peaks and slopes. `managed-04/review.json` records
the native, numerical and visual review without overwriting the raw report.

| Process or total | First five-minute mean private MiB | Last five-minute mean private MiB | Final ten-minute private slope, MiB/min |
| --- | ---: | ---: | ---: |
| All observed processes | 1122.225 | 1135.528 | 0.0132 |
| Desktop main | 140.073 | 145.418 | 0.0641 |
| Node Host | 539.110 | 546.577 | 0.0012 |
| Renderer | 381.301 | 381.790 | -0.0521 |

Aggregate PSS first/last means are 1283.460 and 1296.817 MiB; its final ten-minute
slope is -0.0020 MiB/min. Swap PSS stays zero. The aggregate series reaches a
largely level final window in this workload; earlier growth is concentrated in
the Host and desktop main. The main process still has a small positive late
slope. This finite observation does not prove universal stabilization, explain
the earlier varied-setting RSS increase, or establish leak-free overnight,
model/plugin or other-platform workloads. The roughly 1.11 GiB private and
1.27 GiB proportional footprint also remains a separate product consideration.
The completed diagnostic permits subsequent independent delivery work; it does
not promote an application version or close the full product objective.
