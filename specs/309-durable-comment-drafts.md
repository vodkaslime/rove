# Durable private comment drafts

Status: scoped native private-draft implementation qualified on Linux. The complete three-layer editor program remains open.

This increment advances D12, D17 and A09 in [the original program](199-document-editor-program.md).
All forty requirements remain in scope. This checkpoint does not establish full
Notion/Obsidian parity or complete distributed collaboration.

## User behavior

Unposted native comments, replies and comment edits retain their rich paragraph
content locally. Switching documents, closing/reopening a tab, stopping the module
and restarting the desktop preserve the draft. A small indicator on the existing
comment button identifies a retained draft; the composer states its local saving
status. A private draft is not written into the shared document or its exports.
Posting still uses the original native document autosave and file conflict owners.

Two panes can compose independent drafts for the same note. Closing one pane does
not erase it. **Continue draft from other pane** explicitly brings an inactive
pane's draft into the current empty composer; it cannot steal a visible peer's
composer or overwrite the current draft. Discard removes only that pane's draft.
Drafts remain associated with the original document identity, including while its
tab is closed. A removed document must be made available under that identity to use its retained
draft again. There is no separate global draft browser in this increment.

A new comment retains the original quote, selected block identities, local offsets
and block content. Posting validates that reference again. Unrelated block moves
or discussion marks do not invalidate it. Changed surrounding text, formatting,
missing blocks or reordered selections refuse to guess a target. **Use current
selection** explicitly retargets the preserved content. Reply drafts retain their
thread identity; edited-comment drafts retain the original body and timestamp.
A missing thread or changed/deleted original cannot receive a stale replacement.

## Original ownership

Private `DocumentCommentDraft` records join the existing `DocumentSession` recovery
snapshot, original Harness Store persistence/readback and original module lifetime.
No new file writer, runtime, saving queue or shutdown mechanism is introduced.
`anyDirty` and `allDurable` include private drafts. Failed or unreadable storage
therefore uses the original close refusal and same-page module restart fallback.
This is browser-profile recovery, not a power-loss/fsync or cross-device guarantee.

The maintained BlockNote paragraph comment editor emits rich body snapshots to the
session. Recovery restores them lazily when a document with a draft is shown.
Unknown or malformed recovery records remain retained with an error before any
canvas mounts. Valid long unposted input is recoverable even when it exceeds the
original published-comment limits; posting still enforces those limits.

Captured passages contain serializable data, never ProseMirror nodes. Native
comment marks are removed using the original ProseMirror transform before comparing
block content, which also joins text nodes split by those marks. Posted-comment
marks, original document transactions, undo, history and guarded file writes keep
their existing owners. Shared EN/ZH dictionaries contain the new labels and errors.

## Qualification

The final source has **54** passing domain/Host cases in
`.artifacts/comment-drafts-domain-05.log`. Its pre-run input record and completion
record cover **264** unchanged source/test inputs. Coverage includes independent
pane drafts, tab close/reopen, stop before mounting, restart, original recovery
readback and fallback, stale references, malformed records, published-comment
validation, actual Host write denial and existing source/reuse/merge behavior.

Desktop run **04** passes **14** Linux workflows together on build **04**, including
the new private-draft workflow, both existing discussion workflows, media,
independent/shared panes, reading, all four writing/clipboard/table/search cases,
linked-note creation and both Markdown file journeys. Build 04's **838** compiled
outputs were checked unchanged after that run and before rebuilding. The one-line
malformed-record retention fix is the only product difference in build **05**;
all **three** discussion workflows pass again on final build **05** in desktop
run **05**. This includes rich private drafts, two panes, tab close/reopen,
module stop/restart, application restart, restored replies and edits, explicit
retargeting, stale-edit refusal, original window-close protection during injected
recovery-storage failure, same-page module fallback while storage remains denied,
subsequent storage recovery and Chinese/light/narrow presentation.

Four final-build screenshots were inspected and recorded in
`.artifacts/comment-drafts-reviewed-screenshots.json`. The final validation record
`.artifacts/comment-drafts-final-validation.json` checks **258 product inputs / 838
compiled outputs**, final domain inputs, all **40** original requirements and
**five** terminal private desktop launchers with **no live owned desktops**.
The next build baseline is `.artifacts/comment-drafts-inputs-05.json`.

Renderer, Host and scenario types pass in
`comment-drafts-renderer-types-06.log`, `comment-drafts-host-types-02.log` and
`comment-drafts-scenario-types-06.log` under `.artifacts`. The original Harness,
shell, API, Slot and locale gates pass: **5,099** Harness files, **73** Slot
contracts and **2,799** EN/ZH messages. Locale evidence uses
`comment-drafts-verify-i18n-05.log`; the other gate logs use suffix `02`.

Historical failed attempts are retained:

- An initial build-helper adaptation left old output prefixes. Exclusive creation
  refused an existing manifest before writing anything or building; no historical
  record was overwritten. The helper was corrected to the `comment-drafts` prefix.
- The initial domain fixture used a required ProseMirror block attribute without
  a default. Fixing that fixture allowed tests to run.
- Reference checks initially stripped comment marks from JSON without joining
  their adjacent text nodes. A domain assertion reproduced the resulting false
  stale reference; the product now removes those marks through ProseMirror.
- A later restart assertion compared a null-prototype in-memory dictionary with
  its ordinary JSON-restored object. Its fixture now uses the serialized reference
  representation. No product behavior was weakened.
- Desktop run 01 failed during collection because the scenario imported the
  existing module action helper from the wrong file; its import was corrected.
- Desktop run 02 passed both existing discussion workflows and reached recovered
  independent drafts in the new scenario, then tried to close a pane through its
  open comments overlay. The test now closes that panel first. Screenshot review
  also identified the new quote preview inheriting default blockquote margins;
  a scoped CSS correction and overflow assertions cover that layout defect.
- Run 03 passed the complete new desktop journey on build 03. Screenshot review
  led to restoring the composer into view and explicitly naming private drafts in
  the original recovery warning. Build 04 contains those presentation changes.
- A separate malformed-record probe reproduced lost own-property data for the
  `__proto__` key. The recovery owner now retains that rejected record using an
  object spread. The running build-04 desktop suite kept its unchanged compiled
  outputs; the source boundary and pre-fix file are retained separately. Final
  rebuilding occurred only after that owned launcher terminated.

## Remaining boundaries

Markdown annotations, cross-format comment interchange, suggestions, authenticated
participants and simultaneous distributed editing remain open. Comments still use
rich paragraphs and supported links; attachments, mentions and comment search are
outside this increment. Private drafts stay in the local browser profile and are
not part of synchronization or publishing. Removing that profile removes its saved
private drafts. Broader multi-window recovery ownership, stale-target guidance,
input methods, performance, accessibility and platform qualification remain part
of the full editor program.
