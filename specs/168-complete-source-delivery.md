# Complete source delivery

The Cordis and cosmokit package manifests include declaration maps, and their
checked-in emitted files reference 30 source maps. Rove's foundation importer
previously skipped `.map` files and its Git ignore rules excluded them. The
working checkout and prepared packages retained those files, but an independent
Git-selected source snapshot did not. The dev.30 release preparation therefore
needed an explicit supplemental copy after its initial comparison failed.

## Source completeness correction

The foundation importer now includes the original maps in its source/imported
hash records, and the Git rules retain them alongside the emitted foundation
files. All 30 retained maps match both independent pinned upstream builds
byte-for-byte. Existing source, executable and declaration bytes are unchanged;
this does not change the dev.32 runtime or require another application version.

The import inventory grows from 5,062 to 5,092 records. Every prior record is
unchanged. Each of the 30 emitted map references resolves to a Git-selected
file. These maps remain original upstream build artifacts; they are not claimed
as newly compiled Rove outputs.

## Verification and delivery

Evidence is retained under `.artifacts/rove-source-delivery/`.
`maps-baseline.json` records comparisons with both retained upstream builds.
`provenance-review.json` verifies the additional records, all map references and
unchanged application bytes apart from the import manifest. `import-review.json` reproduces all 5,092 records from both retained independent
upstream builds. `preparation.json` passes ten independent installation, build,
import/API/shell/Slot, catalog-test and renderer/scenario-type steps. All 6,701
Git-selected inputs retain their hashes and executable modes. The build matches
all 6,297 current application files and freezes 7,029 files without a supplemental
map copy. `electron.json` records exact retained binary hashes/modes used after
the offline dependency installation; no fresh Electron download is claimed.

The matching dev.32 runtime and SDK already contain the retained original maps;
their preparation, independent author build and dev.31 upgrade remain recorded
in [Rove Slot contracts](167-rove-slot-contracts.md). `package-comparison.json` verifies every member of the 235 prepared runtime
packages and 106 SDK packages against the frozen source: 5,576 and 2,019
non-manifest files respectively, plus normalized manifests. Both contain all
15 original foundation declaration maps. These existing dev.32 artifacts match
the new source snapshot; no application byte change or requalification of model
quality is inferred from the source-completeness correction.

The frozen source, independently installed desktop, relocated manual-download
portable and actual configured AppImage journeys now pass. Each uses the loaded
Skill's exact workspace Slot query, retains the complete
registration description in subsequent model context, and verifies approval,
actual file refresh without another model call, Stop cleanup and terminal
identity. `source-review.json`, `managed-review.json` and `packaged-review.json`
record actual application paths and reviewed screenshots. These are scripted
model decisions, not real-model authoring evidence. The 7,029 frozen inputs
remain unchanged.

The manual-download and qualification-only configured-update packaging variants
complete eight packaging, exact-contents, local staging and verification steps
in total.
`packaging-review.json` checks the completed reports, staged manifests, archive
and SDK hashes, and unchanged frozen inputs. Each content report compares 235
runtime packages and 5,576 non-manifest files; the staged bundles contain five
and six assets respectively. The configured origin is a test fixture, not a
published update service.

The frozen dev.30 coordinator was intentionally superseded to prioritize these
corrections and the real-model follow-up. Its original source, failed terminal
reports, initial preparation failure and completed results remain retained;
[Host reference discovery](165-host-reference-discovery.md) records the scope.
All recorded owned processes exited before the dev.32 native journeys began.
The complete dev.32 qualifier was intentionally superseded by dev.35 after
the successor's independent build and matching runtime/SDK qualification passed.
It used the same frozen source/driver, retained dev.20
application/SDK predecessors and dev.4 remote Host predecessor, including
PowerShell, X11/Wayland and actual single-/two-window AppImage replacement.
All 43 source and 36 independently installed cases pass. The installed-stage
review confirms the actual installed application path and the four published
fixture packages: three external packages match exactly, while the pinned core
reference provider retains its 20 matching runtime files and four expected
metadata/documentation differences. `configured-managed-stage-review.json`
records that provenance and six reviewed screenshots covering the file reader,
package controls/progress, published jobs Client and multiwindow recovery.
The screenshots retain terminal color-environment warnings; this review does
not attribute them to an application defect or claim clean terminal output.
Portable qualification passed 34 cases before the exact Playwright runner
received SIGINT. One two-window package transaction case is recorded as
interrupted, with eight remaining cases unexecuted. Later configured stages
and the entire manual variant did not run. `complete-delivery-execution.json`
and `qualification-configured/qualification.json` retain the original failed
terminal reports; they do not represent a complete release pass. The dependent
dev.34 and dev.35 queues stopped at their failed prerequisite without starting
their native journeys. The reviewed transition in
`.artifacts/tool-schema-discovery/delivery-transition.json` confirms the old
coordinator and queues exited before direct dev.35 acceptance began. All
current native, real-model and complete release requirements remain active
for that successor. The prepared default remains dev.20;
real-model quality, public delivery, hosted CI and native macOS/Windows
qualification remain open.
