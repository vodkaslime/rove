# Conversation message search

## User workflow

**Conversations** searches titles and IDs immediately and searches user/assistant message content through Harness's original Session Client API. Message hits show plain-text excerpts beneath the conversation title. Opening a result resumes the existing canonical history through the normal native selection path. Searching does not select, activate, run or rename a saved Agent.

Title/ID matches appear first, followed by message matches in the provider's original rank order; duplicate conversations appear once. Search shows at most the original `sessions.searchResultLimit` (currently 20). When more matches exist, the dialog asks the user to refine the query. Clearing the field restores the ordinary list. **Refresh search** reads current matches again, including messages committed since the previous query.

Message search matches whole words and phrases using the original SQLite tokenizer; a substring inside a longer token is not a match. Titles and IDs retain their substring matching. Queries accept up to 500 UTF-16 code units, matching the original controller boundary. No model configuration or model request is needed.

The dialog presents loading, empty, unavailable and retry states. A message-search failure leaves title and ID matches usable and does not imply that no message matches exist. **Retry message search** retries the original Remote. A changed query or closed dialog aborts its previous request; an obsolete completion cannot overwrite current results. Snippets render as React text, without interpreting HTML or Markdown supplied by a conversation.

## Original owners

The app composes `@deepseek-ai/dsh-session-query-sqlite` with `openAt: first-search` and `<dataHome>/search.sqlite`. Desktop data normally lives under `<userData>/application-data`; an explicit `ROVE_DATA_HOME` selects another home. CLI/SDK defaults and legacy project data can remain project-local. See [Application data](86-application-data.md). The database is a derived index over the original Session store, separate from `<dataHome>/history`. Canonical message events, including cold histories without Rove's optional display files, remain authoritative.

`SessionsPane` calls `client.ctx.sessions.search(query, signal)` directly. The original Session manager, typed Remote descriptor, Gateway and native transport deliver the request and cancellation to `ApiSessionList.search`. The original controller owns query validation, visible-session checks, provider pagination, cursor restart, result limits and Unicode snippet bounds. SQLite owns indexing, phrase quoting, ranking and reconciliation. Rove adds only native dialog presentation and joins hits to its workspace conversation list. Its cancellation/debounce behavior follows the original Harness WorkspaceBrowser.

The application runtime includes this original query provider and controller. No replacement search index, scan engine, persistence format or plugin execution mechanism is introduced.

## Boundaries and recovery

The native dialog's empty query lists root conversations in its current workspace. A search also includes [child results](148-child-conversation-search.md), opened through their original parent catalogs and continuation modes. The original Session message search filters to `user/message` and `assistant/message` on the current conversation surface. Tool output, hidden/replaced surface events and other logical event types use the separate [Complete events mode](150-conversation-event-search.md). Neither mode searches attachment file contents; message search must not be described as exhaustive archive search.

SQLite reads are synchronous during each statement. Cancellation stops queued/subsequent work but cannot interrupt a synchronous statement already executing. If concurrent persistence observation fails to stabilize, the original service reports an error and the user can retry; the app does not return invented partial results.

The original provider caches an index-open failure for its lifetime. A corrupt or foreign database is preserved, and titles/history remain available. Repairing a test-owned damaged derived index and restarting its provider restores search; the UI's ordinary Retry does not reset that cached failure or delete files. User recovery must first identify the active data home and establish that its `search.sqlite` is the disposable search index, preserve any unrelated file, repair it, and restart Rove. Do not assume a legacy project-local index is still active after desktop import. Canonical history must remain untouched.

Harness's persistence interface has no durable session-delete operation. Its `session/disposed` event and controller removal event release a live instance, while its workspace archive operation records a hidden identity. Neither is permanent log deletion. Rove's [native conversation deletion](114-conversation-deletion.md) handles writer ownership, child records and retained source relationships through its separate reviewed transaction; it requires the documented original provider composition.

## Verification

`session-search.test.ts` uses the real desktop composition and typed Remote. It searches cold canonical histories after display-file removal, checks that canonical bytes and Agent activation remain unchanged, searches live updates and restart history, exercises literal token/phrase behavior, preserves a damaged database, repairs it across restart, rejects invalid queries, propagates cancellation to a held provider call, and verifies bounded results and well-formed Unicode excerpts.

`session-search-scenarios.ts` runs in source and independently installed Electron. It seeds actual Agent conversations with unrelated titles, removes display logs, exercises an invalid index and restart repair, finds user and assistant content, renders an HTML-shaped snippet as text, retains cold Agents, retries a temporary provider failure, cancels superseded and closed-dialog calls, and opens the saved conversation without a configured model. A test-owned cooperative plugin holds/fails provider calls while the actual Remote, Gateway and IPC remain in use. Existing conversation switching, plugin ownership and terminal retention scenarios remain regressions.

Linux qualification passed all 269 repository tests, the four focused runtime cases, typechecking, production builds and the API/import gates (4,289 Harness files). Three source Electron scenarios passed search, durable reopen and live conversation switching. A fresh 200-package installed runtime passed message search and registry install/update/rejection/removal. Source and installed screenshots were reviewed. Retained logs and hashes are recorded in `.artifacts/session-search-checkpoint.json`; the [product completion plan](09-product-completion.md) preserves the remaining scope. This feature does not establish permanent deletion, exhaustive event search, real-model authoring quality, public releases or other-platform qualification.

## Current application-data regression

Subsequent desktop migration moves canonical data and the derived search index into the application profile. The source scenario now completes that import, obtains the actual data directory from the running application, closes it and corrupts that exact derived index. It retains the original assertions for the SQLite error, title-only fallback, repair/restart, cold message results, escaped excerpts, retry, cancellation of replaced queries and closed dialogs, unchanged live Agents and operation without a model. Three consecutive native prototype runs pass in `.artifacts/child-conversation-controls/prototype-data-path.log`; the earlier wrong-index failure is retained. Matching successor installed and packaged qualification remains required.

Matching frozen dev.17 source and the managed Host journey subsequently pass. The maintained driver additionally switches its native entry to the installed desktop after preparation, runs from outside the checkout and records actual application paths and versions. Its independent installed message-search journey passes in 49.2 seconds, including the actual index failure/repair and both cancellation paths. Evidence is retained in `.artifacts/child-conversation-controls/installed-search-review.json`; packaged and complete delivery remain separate requirements.

## Packaged message-search acceptance

The maintained release command now includes this same message-search scenario in source, independently installed, relocated portable and actual AppImage stages. Packaged runs use the supplied executable and its bundled runtime from outside the checkout, without a source-application argument or prepared-runtime override. Each of the three launches records the actual application path, version and process executable; the version must match the selected candidate. The original index-failure, repair/restart, retry, text-only snippet and cancellation assertions and their deadlines remain unchanged.

The frozen dev.17 candidate and its running full-release driver remain unchanged. A separate test-only driver will qualify the added packaged entry against those application bytes. Its successful typecheck or test discovery alone does not establish portable/AppImage behavior; actual results remain required.
