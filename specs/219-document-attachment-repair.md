# Attachment integrity and recoverable repair

Date: 2026-12-11. Status: scoped Linux repair and recovery verified; the full editor program remains incomplete.

The attachment library distinguishes existence from integrity. Users can explicitly
check a selected file against the content digest in its canonical reference.
Hashing is streamed on the Host through the original filesystem, outside the
renderer and ordinary attachment-list startup. A changed read fails rather than
publishing a misleading result.

A damaged file is repaired only after that inspection and selection of the exact
original bytes. The original upload provider validates the replacement. The
existing DocumentFiles policy/path checks authorize local publication. A durable
repair record and verified replacement precede capture of the damaged inode;
no-replace publication preserves any competing occupant at the original path.
The editor never rewrites document, history or Trash references for repair.

Captured files remain under `.rove/documents/attachment-recovery/<id>/original`.
Their records appear in the ordinary attachment details with a download action.
They are retained after success. An interrupted repair retains its replacement
and can be continued from disk without another upload. If capture completed but
publication did not, the original path may remain missing; the preserved bytes
and continuation action remain visible. Before publication, changed preserved or
replacement files and occupied destinations are refused, not silently discarded
or overwritten. Retrying an already completed repair is idempotent when the
original still matches its reference. A newly allocated recovery directory is
owned only after exclusive creation, so failed setup never cleans another record.

The storage is a document-domain recovery directory, not a new runtime, permission
system or settings database. Operations reuse original Cordis RPC, filesystem
observations, attachment uploads, writable-root policy and document-session drain.
No app-level shutdown callback is replaced. Remote downloads of preserved bytes
use the same bounded resource reader; native reveal remains local-only. New ordinary
attachment publication now also checks the existing writable-root policy; it
previously relied on path checks alone for that native publication step.

Acceptance covers exact original and preserved bytes, unchanged document/history
references, wrong inputs, stale inspections, read-only policy, failed staging,
concurrent writers, symbolic links, restarted repositories and a real killed Host
between capture and publication. Desktop acceptance must exercise checking,
repair, downloads, restart, retained editor state, interrupted repair continuation,
EN/ZH and light/dark narrow layouts. Scoped process-death evidence does not qualify
power-loss durability or every filesystem/platform. Broader attachment cleanup,
ordinary Markdown resources and the rest of the three-layer program remain open.

## Verification ledger

| Evidence | Result and boundary |
| --- | --- |
| `.artifacts/document-corruption-tests-01.log` | 99/100 editor tests pass. The killed-Host test finishes its assertions but its cleanup removes the fixture directory before disposing the restarted runtime; fixture teardown order corrected |
| `.artifacts/document-corruption-tests-02.log` | 100/100 pass, including actual SIGKILL after capture and resumed publication from retained local bytes |
| `.artifacts/document-corruption-test-types-01.log` | Missing sandbox-policy Context augmentation in the new test entries; explicit type imports added |
| `.artifacts/document-corruption-desktop-01.log` | All three attachment journeys pass on build 01: browsing/missing repair, synchronized mounted refresh, and corruption checking/repair/preserved download/restart/continuation |
| `.artifacts/document-corruption-build-02.log` | Final product source builds after idempotence, exclusive recovery-directory ownership, clearer wrong-file copy and locale-aware dates; existing bundle/directive warnings remain |
| `.artifacts/document-corruption-tests-03.log` | 102/102 editor tests pass on final product source, adding outside writes during staging and resumed-repair session drain |
| `.artifacts/document-corruption-test-types-03.log` | The new request fixture inferred an unconstrained generic resolver; the fixture now explicitly types its response |
| `.artifacts/document-corruption-tests-final.log` | All seven repair tests pass with the final test source, including unchanged history, idempotent continuation and drained session disposal |
| `.artifacts/document-corruption-regressions-01.log` | 9/9 serial desktop journeys pass in 3.4 minutes on final build 02: attachment browsing, mounted refresh, corruption/recovery, file lifecycle, media, portable interchange, shared panes, delayed uploads and clipboard/image controls |
| `.artifacts/document-corruption-types-02.log`, `document-corruption-host-types-final.log`, `document-corruption-scenario-types-final.log`, `document-corruption-test-types-04.log` | Final renderer, Host, scenario and new domain/crash-fixture types pass |
| `.artifacts/document-corruption-i18n-final.log` | 1,775 EN/ZH messages and 186 owned sources pass |
| `.artifacts/document-corruption-harness-final.log`, `document-corruption-shell-final.log`, `document-corruption-api-final.log`, `document-corruption-slots-final.log`, `document-corruption-slot-tests-final.log` | Original integrity, API freshness, 73 Slot contracts and three Slot tests pass |

The initial screenshots establish the controls but showed English date formatting
in the Chinese view; final build 02 follows the application language, and its
520-pixel Chinese/light screenshot was inspected. The final dark/wide presentation
is also covered by the unchanged controls and regenerated screenshot. No horizontal
overflow is present and the close action is exercised with an ordinary pointer.
Real file-manager UI, remote-client repair, power-loss durability and cross-platform
behavior are not established by the local Linux scenarios. Interrupted staging
before a replacement is verified requires selecting the original file again;
cleanup of incomplete or old recovery records belongs to the remaining reviewed
storage-management work. Records and preserved bytes are not silently removed.

All test/build processes completed. This work used temporary profiles/workspaces,
no model inference, no daily-profile or frozen-runtime changes, no managed-runtime
preparation and no replacement shutdown hook. All three program layers remain open.
