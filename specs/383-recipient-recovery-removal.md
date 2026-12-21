# Review and remove retained recipient writing

Status: implementation complete; scoped verification recorded. Part of A09
and local-retention quality. The complete forty-requirement program remains open.

Existing local-copy entries now offer explicit removal of one original recovery
record. The confirmation identifies its documents, explains that all retained
drafts in that record are included, and offers the original exact-record download.
Existing recovery-package export remains available before removal. There is no
automatic expiry, replacement recovery store or implicit attachment deletion.

Removal acquires the same exclusive browser ownership used by the original
recipient editor, verifies the captured key and exact raw contents, and performs
one synchronous localStorage deletion. Changed or absent records, an active editor,
cancelled acquisition, unsupported coordination and storage failure prevent a
misleading successful result. The original lock is released on every path.
Other records, saved reading copies, private files and owner documents are kept.
Unused files remain separately reviewable through existing attachment cleanup.

Damaged or future records remain downloadable and can be explicitly removed
without parsing them into an editor. The original identity boundary is shared
with recovery validation. Clean legacy current documents, retained bases without
a preview and unknown source/native fields are no longer silently hidden by the
local-copy projection. Earlier native records are labelled separately, and
removing one never removes a current sibling record.

The existing disclosure and review presentation are reused. Confirmation and
success receive keyboard focus, failure is announced and focused, operations
report busy state, and English/Chinese messages use the shared dictionaries.

## Verification

Focused domain tests cover exact single-record removal, siblings, legacy and
damaged records, unknown fields, origin boundaries, stale snapshots, failed and
silent deletion, cancellation and browser ownership. Actual-browser journeys
cover private writing and media, cancellation, a real second editing tab,
stale-review refusal, denied deletion/retry, cold restart, unchanged reading and
binary stores, recovery-package restoration and continued private writing.
Build 155 passes all 53 affected domain cases, all 21 recipient browser workflows,
comprehensive types and ten engineering gates. Both new native/Markdown browser
journeys verify exact single-record removal, unchanged reading/binary stores,
cold-restart absence, exported recovery restoration and continued private writing.
Their private-work request and page-error lists are empty. Six final browser
screenshots and four desktop screenshots were inspected.

Desktop run 178's inner runner completed all nine original close, autosave,
permission-failure and crash-recovery workflows with exit code zero. Its outer
execution had already ended with code 143 while the inner process continued;
the cause is unknown. This is not recorded as a normally completed launcher.
After the inner run finished, its evidence was collected, all 345 preceding
desktop artifact hashes were restored and checked, and no private processes
remained. The unrecorded temporary runtime path could not be attributed reliably;
unknown temporary directories were not removed. The passing inner checks do not
establish reliable outer-launcher cleanup.

Browser attempts 01 and 02 failed in the fixture: the first selected collapsed
records using an invisible action, and the second checked a removed key before
the asynchronous removal completed. The fixture now selects the original entry
disclosures and waits for confirmation to close. Both failed attempts remain
preserved; the final 03 run passes without product changes for those corrections.

The receipt `.artifacts/recipient-recovery-removal-progress.json` and verifier
`.artifacts/verify-recipient-recovery-removal.py` capture the final boundary:
748 base inputs, 1,188 compiled outputs and the separate overlapping final input
inventory, with all 1,561 preceding artifacts and 48 prior receipts unchanged.
No product changes followed the accepted build. The complete program stays open.

## Remaining work

This manages recipient browser recovery records only. It does not implement
retention of every desktop operation original, automatic record eviction or
identity-free raw JSON import. Browser eviction, broader interrupted/concurrent
media, verified personal identity, deployment, physical devices/platforms,
accessibility and sustained-use acceptance remain open. No complete layer or
forty-requirement acceptance is claimed.
