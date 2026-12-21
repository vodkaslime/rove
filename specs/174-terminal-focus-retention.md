# Retain the user's terminal focus during startup

Splitting a terminal schedules focus for the new pane and starts its shell
asynchronously. If the user selects another existing pane before that work
settles, the new terminal must not take focus back. Subsequent workspace actions
must apply to the pane the user selected.

## Reproduction

The first native four-terminal load smoke on dev.37 fails after shrinking the
window and reloading. Its intended two-by-two setup becomes three panes in one
column and one in the other. The smaller stacked panes lose visible output
while their real producers continue. Original screenshots, the executed test,
logs and successful owned-process cleanup remain under
`.artifacts/update-check-readiness/soak-source-1m/`.

A separate native inspection reproduces the layout difference: immediately
selecting the right pane after creating a lower-left pane still splits the left
column next. Waiting for each shell before selecting the next pane produces the
intended two-by-two arrangement. On the small viewport, the stacked terminal
surfaces measure only 11.5 pixels without continuous output, while the two-by-two
surfaces measure 157.5 pixels. These observations are retained in
`soak-layout-inspection/`; they do not establish sustained-load performance.

The maintained workspace-layout regression selects another existing terminal
before a new split and shell settle. Against unchanged compiled dev.37, it fails
because that terminal loses focus. This independently confirms the focus defect
without a load test or mocked Host. Evidence is retained in
`.artifacts/terminal-focus-retention/before/`.

## Behavior

Development source `0.1.0-alpha.10-dev.38` uses the existing active-tab reference
to discard a deferred focus request after a later pane selection. The terminal
connection callback only focuses when the document body or that same terminal
owns focus; it no longer takes focus from another terminal. The original Cordis
ownership, subprocesses, terminal connections and layout library remain in use.

The production build, renderer/scenario types and import/API/Slot/shell gates
pass. All three native workspace-layout cases pass, including the new focus
regression and existing provider/layout recovery cases. The original unchanged
four-terminal workload also passes its one-minute source smoke: 53,654,400
cumulative bytes, reload and interaction checkpoints, independent interruption,
retained shell state and complete owned-process cleanup, with no model requests.
Screenshots and evidence hashes are reviewed in
`.artifacts/terminal-focus-retention/review.json`.

Archive compression ran alongside this short smoke; it does not establish
sustained-load performance. Small intentionally stacked panes still need
separate usability work. Matching installed/package delivery and the full
successor release remain unqualified.

The frozen dev.37 source and package build remain unchanged. Its update-readiness
delivery is tracked in [Client readiness during update checks](173-update-check-readiness.md).
The prepared default stays dev.20. Successful real-model authoring, complete
release qualification and all requirements in
[Product completion](09-product-completion.md) remain open.
