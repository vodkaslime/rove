# Completing the document Trash lifecycle

Status: implemented with scoped Linux desktop qualification. D13/K09 and
sustainable storage remain part of the original forty-requirement program;
no layer is complete.

Document Trash currently restores native and Markdown notes but offers no way to
dispose of retained document copies. Add age-based review, individual/batch
selection, explicit permanent deletion and recoverable continuation of interrupted
deletion in the existing Trash surface. Keep everything by default.

Use the original repository serialization, DocumentSession operation lifetime,
Harness calls and guarded filesystem owner. Only explicitly reviewed files under
the selected original Trash entry can be removed. Native document payloads and
Markdown reviewed/captured/staged copies are reviewed together with their manifest.
Saved notes, drafts, undo, histories, attachments and provider objects are outside
this operation. In-progress restoration must finish before disposal.

Record admitted deletion before the first unlink. Validate every selected file,
its bytes/version, the exact directory leaves and the complete selection before
removing anything. Delete payloads before their original manifest; never recursively
delete a caller-supplied path. Changed bytes, new leaves, symlinks, read-only policy
and damaged records refuse work. Preserve partial operations with their remaining
files; resume only through a new explicit action, including after restart or module
withdrawal. Restoration must refuse entries owned by unfinished cleanup.

Review must identify a Markdown capture containing later outside writes, retaining
the original Trash warning and download route before permanent disposal. This
warning is retained in an admitted operation and must not disappear on restart.
Never silently treat the reviewed snapshot and a changed captured original as
interchangeable copies.

Qualification covers actual native/Markdown files, ages, stale previews, retained
history/assets, outside writes, restored hard links, cancellation/interruption,
restart, policy and malformed records. Actual desktop flows must cover review,
selection, cancellation, deletion, restoration of unselected notes, continuation,
EN/ZH and narrow layouts. Complete background retention, cross-platform/provider
quality and the full three-layer goal remain open. No model inference or daily
profile changes apply.

## Qualification and remaining scope

All 31 affected domain/Host cases pass on final source, including real directory
write denial, cancellation before and after admission, stale complete selections,
symlinks, malformed records, unfinished restoration, retained hard links and
repository restart. The initial domain run failed because its fixture did not
supply the original filesystem policy owner; corrected fixtures retain that
owner rather than relaxing the product policy.

Final build 02 has 268 matching source inputs and 846 matching compiled outputs.
Four desktop journeys have passing evidence on that build across runs 03 and 04:
document Trash retention, file organization, mixed-document Trash and history
retention. The new journey verifies actual-file deletion, cancel, stale-preview
refusal, unselected restoration, unchanged history/assets, a downloaded capture
containing later outside writes, actual Host SIGKILL after the first unlink,
explicit continuation after restart and Chinese/light/narrow controls. Its three
screenshots have been inspected. Run 02 additionally passed ten original save,
permission, attachment and crash-recovery cases on build 01, before the final
outside-write warning and shared cleanup-row CSS correction. Those ten cases
are not represented as final-build reruns.

The original file-organization fixture assumed a docked library both before and
after restart and addressed folded folder filters. Runs 02 and 03 retain these
failures. The corrected scenario explicitly maximizes the editor and opens its
filters through the existing controls; all original data assertions remain and
the complete scenario passes in run 04. Its artifacts now use the per-run output
directory. Renderer, Host and affected scenario types pass, as do the original
Harness, shell, API, Slot and i18n gates (2,882 EN/ZH messages).

Run 02's wrapper omitted three legacy fixed artifact directories. Its new
file-organization failure outputs and some recovery screenshots replaced older
files before this omission was noticed. A late snapshot preserves the observed
state but cannot establish the overwritten files' prior contents. Mixed-Trash
artifacts were captured before that scenario started and restored afterward;
the updated wrapper preserves all three directories for subsequent runs. This
evidence-management limitation is recorded explicitly, not reconstructed as an
unchanged historical run. Current source/build hashes, run results, screenshot
hashes and these boundaries are in `.artifacts/trash-retention-final-validation.json`.

This completes reviewed disposal of copies still in document Trash. Scheduled
retention, cleanup of originals retained after completed Markdown restoration,
power-loss durability, broader filesystem/provider concurrency and cross-platform
qualification remain open. The original forty-requirement inventory and complete
three-layer objective remain active and incomplete.

Follow-up [321](321-automatic-document-retention.md) adds opt-in scheduled cleanup
of verifiable, unchanged completed Trash copies through these original operations.
Its qualification and remaining scope are recorded separately; the historical
evidence above is unchanged.
