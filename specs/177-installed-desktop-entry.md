# Installed desktop entry qualification

## Observed coverage gap

The managed-profile qualifier includes both an installed Host and an independently installed desktop. Those are distinct execution paths. The shared attachment fixture initially launches the source desktop to install its profile, then selects the installed desktop for subsequent launches. Before this correction, sidebar interactions and the short output workloads ran through the first desktop. Sidebar restart and crash-draft recovery reached the installed desktop later. The directory-restoration scenario always launched the source desktop, including after restart.

Those completed results remain evidence for their actual paths. They do not establish that every operation in the managed stage ran through the independently installed desktop. The package-manager scenario intentionally exercises its source carrier with an installed managed Host; it remains separately described. Existing native-window, discovery, search, PowerShell and layout scenarios already have their own installed-entry checks.

## Acceptance correction

`tests/desktop-launch-receipt.ts` finishes the original managed-profile bootstrap before returning a desktop for behavior assertions. It permits the known source bootstrap, closes it normally, launches the installed application through the fixture's existing path, and checks the actual `app.getAppPath()` against that installation. Source and packaged launches retain their respective paths. Every returned launch records the application path, version, executable, packaging state, main process ID and AppImage identity in the case's `desktop-launches.jsonl`.

The three sidebar scenarios, two short output scenarios and local draft-crash scenario use this launcher. The directory-restoration scenario retains its own fixture and settings but likewise switches to its installed desktop before beginning assertions and records every subsequent launch. All seven original workflows, assertions and deadlines remain required, including pointer/keyboard presentation, questions and approvals, independent windows, output freshness, independent interruption, directory failures, real process crashes and draft retirement.

This changes acceptance code only. Harness execution, authorization and lifecycle, application source, frozen dev.39 drivers, the full release sequence and the original sustained workloads remain unchanged. The main source version stays dev.40 for the separately prepared SDK work; no version promotion follows from this correction.

## Verification and remaining work

The release-scenario TypeScript check and seven-case discovery pass. The actual follow-up now also passes all seven original cases in 315.644 seconds, with zero skipped, flaky or unexpected results. Fourteen launch receipts identify the independent dev.39 desktop before behavior assertions. All eleven original screenshots have been reviewed, including the narrow sidebar, question/plugin interaction, independent windows, restored crash draft, directory fallback and both output workflows. `native-review.json` under `.artifacts/installed-desktop-entry/` records the reviewed results and hashes.

The 14,942,208-byte burst becomes visibly complete after 874 ms. Two streaming terminals retain their processes and shell variables through reload, retain the unsent draft and stop independently: recorded interaction takes 132 ms, reload 879 ms and interruptions 76/133 ms. These are short-workload observations, not memory-stability guarantees. The directory fallback warning measures 6.47:1 against its actual white background. The supervisor exits successfully, all fourteen recorded desktop PIDs and the retained sidebar shell PID are absent at review, and the temporary fixture directories are removed. Receipts do not record process start identities, so no broader process-tree claim follows.

The prepared record under `.artifacts/installed-desktop-entry/` identifies the exact changed acceptance files and checks. It does not alter or retroactively strengthen the previous managed-stage reports. Broader product requirements remain in [Product completion](09-product-completion.md).

The separate `run-native.py` helper now prepares that exact seven-case command
inside an isolated graphical session. Its read-only `--check` requires both
complete dev.39 release variants and both reviewed original thirty-minute
workloads, verifies the prepared acceptance inputs and matching application
versions, and refuses competing workloads or existing output. The initial syntax
and admission checks recognize completed delivery and managed review while the
live AppImage workload and missing review prevent execution. After both workload
reviews finish, the same read-only check reports ready with no conflicts. The
model evaluation finishes with its original failure and reviewed cleanup before
the unchanged native follow-up runs under `rove-installed-entry-01.service`.
`native-execution.json`, `native.log` and `native-results.json` retain the completed
command and original results; `native-review.json` supplies the separate review.

The helper retains list output and a JSON reporter, requires seven passed cases
without skips or flaky retries, and checks each case's launch receipts for the
independently installed dev.39 desktop. The successful command's original
`passed-awaiting-review` record remains unchanged after the separate review.
The command changes only reporting and output
retention, not scenarios or deadlines. Subsequent source/packaged regression and
complete dev.40 delivery requirements remain unchanged.
