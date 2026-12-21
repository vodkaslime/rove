# Direct native table image resizing

Status: scoped implementation and qualification complete. The complete three-layer
program and all forty requirements remain active and incomplete.

## User contract

Local native inline images, including images in table cells, expose a compact
resize handle on hover or keyboard focus in primary documents and private block
suggestions. Dragging previews the size without changing source, history or saved
files. Releasing commits one original native edit; Escape, pointer cancellation,
lost capture, window blur, disposal or intervening document/selection changes
discard the transient geometry. Changed or removed images cannot redirect a drag.

Arrow keys adjust width by ten pixels and Shift plus an arrow by one pixel. The
slider exposes its current width and 1–8000 pixel bounds. Explicit heights scale
with width; automatic height remains automatic. Dimensions, metadata and neighboring
rich content remain owned by the original image target. Individual gestures have
independent undo/redo. Reading and detached preview surfaces have no resize handle.
Original image details/reset, upload, attachment, autosave and private recovery
remain authoritative; no storage, history, module or runtime is introduced.

## Acceptance

Source verification covers independent undo, native wire replay/reopen, exact
non-size attributes, bounds, automatic height, stale/deleted targets and read-only
refusal. Actual isolated desktop workflows cover pointer preview and commit,
Escape cancellation, keyboard fine adjustment/focus, native details reset,
unaffected neighbors, local saving, private isolation/restart/acceptance, EN/ZH
dark/light controls and independent offline export. Existing insertion, metadata,
native composition, Markdown sizing and shared conversion paths remain regression
coverage. Wider input/platform/accessibility, live peer interactions, image
clipboard/drop insertion, cropping and sustained-use qualification remain open.

## Qualification findings

The first source runner did not start its cases because its wrapper and internal
log accidentally used the same exclusive path. That failed log remains retained;
the corrected second runner passes all 98 affected cases on build 87 inputs.
No case failure was hidden by the runner correction. Source coverage includes six
new native sizing cases alongside original target, table, attachment, suggestion
and retention checks.

Desktop 111 passes both complete primary/private workflows on build 87. Gates 60
reports three type-check failures for an error label inferred as an arbitrary
string. Explicitly retaining the locale-key type fixes those checks; builds 87
and 88 have identical runtime/declaration outputs, with only the client source
map changing to reflect the type annotation. Screenshot review then finds a real style
collision: generic comment-panel button rules made private inline image controls
transparent. More specific image control rules restore the same compact controls
in both owners. The final desktop fixture records actual EN/dark and ZH/light
control styles, rather than inferring consistency from shared components.

Build 89 retains 667 captured inputs and 926 compiled outputs. Desktop 112 passes
both strengthened sizing journeys, including unchanged files during pointer
preview, actual pointer release and Escape, independent undo/redo per gesture,
keyboard focus and one-pixel adjustments, automatic heights, reset/undo,
private source isolation, graceful restart, acceptance and independent HTML.
All ten browser conversion workflows and all ten checks in gates 61 pass.
The final six screenshots have been inspected, including actual controls in both
writing surfaces and both independent exports. Primary/private control styles
match in both themes. The stacked private viewport remains visibly constrained;
this increment does not claim to redesign discussion layout.

The remaining source changes after the 98-case run are the type-only error state,
image-control CSS presentation assertions in the sizing fixture and the table fixture's restart
wait described below. The actual sizing/target logic and its source cases remain
unchanged.

Desktop 113 passes eleven of twelve affected workflows. Its table-composition
journey completes editing, merge/split and undo but fails after restart: the
fixture observes a transient Enable button and waits to click it after the
persisted module has already started. The retained screenshot shows Running and
an enabled Open view button, with no renderer errors. The fixture now enables
only its first fresh-profile launch, then waits for Open view on every launch.
It does not change product startup or suppress a failed assertion. Desktop 114
passes the entire corrected table journey, including export/import, exact saved
structure, restart and localized keyboard actions.

Build 90 captures that fixture correction and retains all 667 inputs and 926
outputs. All outputs are identical to build 89. The affected final fixture type
check passes separately. Together, runs 112–114 qualify fourteen distinct desktop
workflows on identical runtime outputs. The 98 source cases retain their build-87
boundary; ten conversion workflows and ten engineering checks pass on build 89.
Six inspected final-runtime screenshots, two exact saved documents, two verified
PNGs, matching primary/private styles and two independent offline HTML exports
are recorded. Twenty-five prior immutable records remain unchanged. No owned
build/test/private desktop process remains.

The immutable record is `.artifacts/native-image-resize-progress.json`, produced
once by `.artifacts/qualify-native-image-resize.py 90 112 113 114 61`. The failed
runner, initial type checks, screenshot-detected style collision and failed
restart fixture remain documented with their evidence. This qualification covers
the contract above; it does not complete specs 199/200, any full program layer or
all forty requirements.
