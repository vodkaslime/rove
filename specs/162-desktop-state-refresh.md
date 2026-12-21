# Desktop state refresh under session events

## Observed failure

The dev.26 delivery run fails the Workspace authoring scenario after Client
approval: `window.rove.state()` still reports `agentBusy` within the existing
five-second assertion deadline. The unchanged Host diagnostic run reproduces
the failure while recording the original Agent as idle and Rove's native
adapter as completed. A further snapshot diagnostic passes that assertion and
reaches frame restoration, but exceeds the existing 90-second scenario deadline.
Its final receipt is absent; partial output and Host samples remain retained.

The renderer starts a full native state refresh for each session event. Revision
checks discard obsolete responses but do not prevent concurrent full-state reads.
The failing workspace display log contains about 9 MB of recorded events. This
establishes unnecessary overlapping work; the observations do not identify a
single sufficient cause for every timing failure.

## Correction

Development source `0.1.0-alpha.10-dev.27` coalesces native state refreshes to one
active read and one pending follow-up. Further events invalidate the current
revision and request that follow-up without creating additional concurrent
reads. The existing conversation selection, Host transition, stale-response and
independent module-view revision checks remain in use. Unmount invalidates the
current response and clears pending work. Failures still use the existing error
presentation and can be retried by a later refresh.

This changes renderer scheduling only. The original Agent, plugin runners,
Gateway, provider policies, persisted events and native state response are
unchanged. It does not bound the size or cost of an individual snapshot.

## Verification and delivery

Production build, scenario types and API/import/shell gates pass. Two retained
independent upstream builds reproduce all 5,058 import records; only the
versioned build-package manifest changes.

All five source desktop scenarios pass with the original assertions and
deadlines: Workspace, Creator and PTC discovery/view restoration, Client
service discovery/approval/interaction/cleanup, and live Host event listening,
updates and stop cleanup. The formerly failing Workspace scenario completes in
35.5 seconds. Its full Slot traversal and later model-context checks remain in
place. All three presets receive the new Client and Host discovery guidance.
The five screenshots and actual source application receipts are reviewed.
These timings are scoped observations, not a general performance benchmark.

Three additional source desktop scenarios pass conversation switching with live
views and background Agents, workspace switching with a running Agent, and
late picker completion after cancellation. Their original assertions and
deadlines are unchanged.

Evidence is retained in `.artifacts/state-refresh/`; the original dev.26 failure
and diagnostics remain under `.artifacts/client-members/`. The latter's matching
235-package runtime and independently consumed SDK, including the dev.24 author
upgrade, pass preparation but do not establish native release qualification.

The matching dev.27 235-package runtime and SDK pass preparation. Independent
SDK consumption and the actual dev.26 author upgrade pass. All five discovery
and lifecycle journeys also pass after closing the source bootstrap and
relaunching the independently installed desktop entry. Their ten launch receipts
and five screenshots are reviewed. The 6,292 recorded application inputs remain
unchanged through this acceptance.

Both manual-download and configured-update variants pass packaging, exact
contents comparison and local release-bundle staging and verification. Five
relocated-portable and five actual AppImage discovery/lifecycle journeys pass
with the original assertions and deadlines. All ten screenshots and packaged
application identities are reviewed in `packaged-review.json` and its carrier
reviews. All 6,292 application inputs remain unchanged. Configured archive
packaging ran concurrently with portable acceptance; AppImage acceptance
followed completed packaging. These lifecycle results do not establish isolated
performance measurements.

Complete release qualification remains required. The release command includes
the separate Host event and Client service scenarios in source, independent
installation, relocated portable and AppImage stages. The prepared default
remains dev.20. Real-model authoring/repair and the full
[product completion](09-product-completion.md) scope remain open.
