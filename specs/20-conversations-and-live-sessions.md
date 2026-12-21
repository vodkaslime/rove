# Conversations and live sessions

## User workflow

The agent sidebar offers **Conversations** and **New conversation**. The history dialog lists conversations from the current workspace with their title, creation time, live Agent status, and background task count. Search matches titles and IDs and uses the original Session API for message excerpts; see [Conversation message search](65-conversation-message-search.md). **Rename** saves an explicit title through Harness's session-title service. Reading the history list does not activate saved Agents. Loading, no-match, failed reads, retry, and failed selection have visible states; a failed selection retains the current conversation.

Selecting an already open conversation changes the visible transcript and controls. Selecting a saved conversation resumes its original canonical history without repeating tools. Creating a conversation starts an independent model history in the same workspace. Unsent composer text persists through the original Conversation store; terminal captures remain page-local. The desktop remembers the selected conversation per workspace, with explicit `ROVE_SESSION_ID` taking precedence. See [Local workspace switching](38-workspace-switching.md).

Switching keeps interactive terminal processes, scrollback, layout, loaded module runs, and loaded root-scope Client views alive. Agent turns and background jobs continue in their original conversations. The sidebar offers a return action for other conversations with running Agents or background jobs. Cancel and job Stop carry the identity displayed by the initiating control. Model profiles remain application-wide; changing the active model is refused while any retained Agent is running or cancelling.

## Ownership and plugin controls

One original Harness AgentRegistry, AgentLoop, DynamicCordisRunner, and Client runner serve the workspace. Each opened conversation retains its original AgentHandle. Selection does not dispose or reconstruct those handles. App operations capture the initiating Agent before asynchronous work; original `agents.withInitiator` carries that identity through tools, module mutation queues, and display-log writes. This is attribution, not a new permission or isolation system.

Temporary plugin controls enumerate all retained Agents, matching Harness's frame-wide panel semantics. Each row uses the defining Agent for inspection, run, stop, remove, saving, and Client activation. Pending approvals remain answerable while another conversation is selected. Rows outside the current conversation offer **Open owning conversation**. Original Cordis conversation cards, business views, and the global panel are integrated; see [Global plugin panel](23-global-plugin-panel.md).

Saved modules record the owner of their live Harness definition. Global user controls may reload or stop them from another conversation while preserving that owner and Plugin ID. Reviewed installation can promote a still-live originating plugin after the user has switched conversations. Model-facing module run/remove tools refuse another conversation's owned definition, consistent with the upstream model tool ownership rule. **Stop all modules** reaches definitions and pending runs across retained conversations while keeping terminals open.

The Client session scope adapter retains stable bindings for open conversation IDs and publishes selection changes through the original Client store engine. Root-scope app slots remain mounted. This does not automatically scope a plugin's Host effects: authors still use the original Harness scope facilities where required.

## History and titles

Canonical history remains in the original JSONL provider under `.rove/history/`. The per-conversation files under `.rove/sessions/` are display projections only. Each asynchronous projection resolves its exact Agent rather than whichever conversation is selected when it finishes.

The imported session-title, session-projection-cache, storage, storage-json, and storage-domain packages retain their original implementation. Titles are canonical events, with deterministic fallback naming from human model-conversation messages; no title model is configured. Explicit rename and shutdown await the original projection-cache write API so a recently renamed empty conversation is available in the next history listing. Header-only listing reads compatible cached title hints; absent hints display **Untitled conversation** until the conversation is opened or renamed. Preview-only messages do not generate canonical fallback titles.

Shutdown cancels every retained Agent, drains its work, removes its dynamic definitions, flushes its history and title checkpoint, and disposes its original handle. The closed Agent API rejects subsequent runs with its stopped-state error before accessing disposed services.

## Evidence and remaining work

Runtime session tests exercise concurrent model requests in distinct conversations, continuation without mixed history, title recovery, cold listing, failed selection, queued module ownership, shared project identity, cross-session model refusal, global stop, concurrent shutdown, and writer release. The existing canonical recovery, crash repair, and cancellation tests remain applicable.

Real Electron session tests exercise history, search, rename, cold reopen, composer draft retention, background Agent completion, model-switch refusal, approving a plugin from another conversation, continued Client and Host state, global stop, and retention of an actual terminal PID and environment variable. Foundation tests switch away from and back to a live background job before stopping and collecting its output. `.artifacts/rove-conversation-history.png` records the history dialog.

Milestone validation passed: `pnpm typecheck`, `pnpm build`, and `pnpm test` (78 runtime tests, 4 desktop configuration tests, all 1,555 pinned Harness source/artifact hashes, and the generated API catalog). All 16 real Electron scenarios passed on Linux. The history screenshot was visually reviewed. The session suite was rerun after extending cross-conversation live-plugin promotion coverage; all nine session scenarios passed.

Temporary definitions, Client page instances, background jobs, interactive shells, queued messages and unsent terminal captures are not restored across application restart. Original Conversation/Chat, Trajectory, history paging and completed-turn branching are integrated in [Workflows and Conversation](40-workflows-and-conversation.md). [Conversation message search](65-conversation-message-search.md) integrates the original current-surface user/assistant search. Session deletion, child-result navigation and exhaustive search across all raw events remain in the product backlog. Retained conversations stay open until their workspace Host stops. Saved layouts and workspace switching are implemented in their corresponding specifications. Release-platform and live-model quality qualification remain pending.

Plugin-reference completion and the original Client scope primitives are now integrated; see [Plugin references and Client scopes](21-plugin-input-and-client-scopes.md).

Original Cordis cards replay canonical results, and session-scoped business views follow conversation selection; see [Plugin cards and business views](22-plugin-cards-and-business-views.md).
