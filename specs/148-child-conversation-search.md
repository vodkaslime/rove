# Search and open child conversations

**Status:** Implemented in the frozen `0.1.0-alpha.10-dev.17` candidate. Its independent build, types and 24 search/navigation/transport cases pass. The actual source desktop and independent installed application pass cold child search, no-model access, continuable/one-shot navigation, catalog retry, keyboard focus and draft/terminal retention through reload/restart. Matching runtime, SDK creation and dev.16-to-dev.17 author upgrade pass. Both packaging variants, exact contents and local release-bundle verification pass; complete release qualification is running. The prepared default remains alpha.9.

## Problem and behavior

Harness's original Session search already returns child-message hits, and its Client session summaries retain their direct-parent identities. Rove's Conversations dialog previously joined those hits only to the native ordinary-conversation list, silently discarding child results. The native list intentionally excludes children because child access must retain the original parent address and continuation mode.

A nonempty search includes child titles, IDs and original user/assistant message hits. Child results identify their parent and use the original updated timestamp. They do not offer native Rename or Delete actions. The empty search retains the ordinary-conversation list.

Opening a child validates every ancestor through the original direct-child catalogs before changing selection. The final catalog supplies its continuation mode; one-shot histories remain read-only. Missing, diagnostic or cyclic ancestry must not open an ordinary writable conversation. A failed catalog read preserves the selected conversation and permits retry. The same navigation handles saved-module author links.

Back to parent refreshes the original summaries and resolves a nested parent's catalog address before opening it. A cold page retains only the selected child's address, so directly selecting the parent could otherwise lose its subagent mode. The button stays disabled during that request; failure keeps the current child open and displays an error beside the same retryable navigation control.

Native workspace bookkeeping resolves an ordinary ancestor while the original Client displays a nested child. Original runners, Session APIs, persistence and authorization remain unchanged. This work does not implement raw-event exhaustive search: the original search still covers current-surface user and assistant messages.

## Required desktop acceptance

- Search cold child history without configuring a model or creating additional model requests.
- Open both a continuable child and a nested one-shot child; retain the original composer and read-only behavior respectively.
- Navigate back through each parent, including after page reload and application restart while the nested child is selected. Ancestor catalogs on cold restoration still require verification.
- Retain native ordinary-conversation selection, terminal identity and parent/child drafts.
- Preserve the query, result and previous selection after a catalog failure; retry through the same original API.
- Retain ordinary-conversation search, source-author navigation, existing subagent controls and matching source/installed/packaged behavior.

## Evidence and limits

Evidence is retained in `.artifacts/child-conversation-search/`. Seven navigation cases pass for nested catalog validation, retry, diagnostic refusal, missing/cyclic ancestry, author navigation, cold nested-parent restoration and failed-parent retry. These tests use a controlled Client store and do not establish browser behavior.

A separate diagnostic using the original SessionManager and controlled Remotes reproduces the cold unaddressed-parent failure and passes after routing through the navigation helper. It verifies the actual continuable Session binding, preservation of the selected child on catalog failure, retry and ordinary-root navigation. `original-manager-check-final.log` records the result; the earlier raw-import and incorrect-null-expectation failures are retained. This diagnostic is not browser acceptance.

The search-service driver uses frozen dev.11 Host/runtime packages with the new test sources, because no Host search implementation changes are required. Five cases pass, including actual nested delegation followed by cold search, original parent catalogs, continuable/one-shot modes and no search-triggered Agent activation. The initial fixture incorrectly expected foreground delegation to be continuable; Harness uses its one-shot path when `run_in_background` is false. The corrected fixture requests a background child and waits for its independently owned work to settle before closing the seed runtime. The original failed run is retained.

Renderer typechecking passes after explicitly annotating the recursive ancestry lookup. Its original failure is retained. The real desktop scenario covers cold search without extra model requests, continuable and one-shot navigation, catalog failures, nested selection through page reload and application restart, parent/child drafts, retained live terminal identity on reload and restored output without command replay on restart. Scenario and complete-release scenario types pass. A first scenario typecheck failure is retained; the corrected environment excludes undefined values as required by the Electron launcher. All four application carriers include the new scenario in the maintained release command; the frozen dev.11 command remains unchanged.

The independent candidate contains 6,577 input files and 6,888 built files. Offline installation and production build pass. All twelve navigation/search tests pass against that candidate, as do 5,058 Harness records, eight shell records and the generated API check. The independently copied Electron 44.11.6 matches all 73 recorded files/modes. The matching 234-package runtime passes offline installation and executable verification. Its SDK consumer creates, migrates, repairs, relocates and exports an independent plugin workspace and performs an actual dev.11-to-dev.12 author upgrade in 71.4 seconds. Four release qualification/preflight cases pass; an earlier unmatched test-name filter supplied no case-level evidence and is retained separately.

The queued source and installed commands retain ordinary search, original subagent and module-author regression scenarios. They launch only after the confirmed live dev.11 coordinator exits with both complete qualification variants passed. No dev.12 Electron or packaged success is claimed yet. All 224 compiled main-desktop files and the frozen dev.11 candidate remain untouched. All remaining [product completion requirements](09-product-completion.md) stay active.

## Subsequent native findings

The first actual dev.15 source run stops before search because the seeded historical model is unavailable and its composer correctly refuses editing. A separate driver configures the same fixture model for draft checks and reaches the child view without extra model requests. It then fails when reopening Conversations from that child: the native child pane has no such control. These are retained failures in `.artifacts/history-read-scheduling` and `.artifacts/host-preset-release/search-execution.json`; the remaining source and managed cases did not execute. The maintained scenario now preserves an explicit no-model search/open/back preflight before configuring the model for draft retention and captures failures before closing Electron. The subsequent correction and prototype evidence are recorded below; matching successor delivery remains required.

## Child-pane access correction

The child pane now offers Conversations beside Back to parent. It opens the same SessionsPane with the exact selected child identity and existing Client; selection, original catalog validation, message/event search and close behavior keep their existing owners. Header actions wrap when space is limited. A one-shot child can open search without gaining a composer; Escape closes the dialog and returns focus to the invoking button.

The source prototype journey passes in 29.0 seconds under `.artifacts/child-conversation-controls/prototype-ready-results`. It first searches and opens child history without a configured model, then configures the original fixture route for editable draft checks. Its model request count remains six before and after the entire journey. Reload retains the original terminal; restarting creates a fresh shell and restores output without replaying commands. The three screenshots were visually reviewed, including nested results and the original parent-catalog failure/retry surface.

This is nonfrozen integration evidence, not versioned delivery. The accompanying event-search scenario failed its Host cancellation observation, so the remaining ordinary-search scenario did not run in that command. The separate diagnostic and uninstrumented verification are tracked in [Complete conversation event search](150-conversation-event-search.md). The frozen dev.11–dev.16 candidates and all 224 compiled main-desktop files remain unchanged.

## Dev.17 candidate checkpoint

The independent frozen dev.17 candidate contains 6,605 source inputs and 6,933 built files. Offline installation, the complete production build, renderer/release-scenario and event Host/Client types, import/shell/API checks and 24 behavior cases pass. These comprise nine event search/Gateway/HTTP cases and fifteen child-navigation, Client transport and original message-search cases. Its Electron binary matches all 73 recorded files and modes. The 5,439 non-manifest runtime/event-service/vendor inputs match the preceding qualified dev.16 sources; this records lineage without relabeling predecessor performance evidence. Matching runtime/SDK preparation, native source/installed/packaged acceptance and complete delivery remain required. The candidate and main's retained desktop binaries stay unchanged.

The matching frozen candidate subsequently passes all three source and all three initial managed search journeys. A supplemental test driver starts the installed desktop before every child assertion, including the no-model preflight, and records each actual application path/version. That child journey passes in 58.9 seconds; its observed model request count remains five before and after. The complete event-search supplement passes in 48.2 seconds, and ordinary message search independently passes from the installed entry in 49.2 seconds. Source and installed screenshots were reviewed. The test-only driver corrections leave the frozen application and its original test inputs unchanged. Exact runtime preparation supplies 235 packages; independent SDK creation and the dev.16-to-dev.17 author upgrade pass in 83.4 seconds. Reports remain under `.artifacts/child-conversation-controls/`. Both application packaging variants pass exact content and release-bundle checks; portable/AppImage and complete release acceptance are running and remain required.
