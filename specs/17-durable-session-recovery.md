# Durable session recovery

**Status:** Runtime persistence and explicit restart resume implemented. Desktop history selection, rename, and live switching are described in [Conversations](20-conversations-and-live-sessions.md). The desktop also remembers each project’s selected conversation; see [Local workspace switching](38-workspace-switching.md).

## Upstream composition

Rove mounts the original `session-persistence-jsonl` and `session-checkpoint-policy` packages from Harness commit `b2e3b2a0125854567a4a5fcba75782e42fe84901`. The existing original AgentLoop creates or resumes a session through `ctx.sessionPersistence` and owns its writer handle. No model transcript is reconstructed from Rove's UI log.

The backend retains its default checksummed Zstandard encoding, immutable generation layout, validation, migrations, torn-tail handling, and exclusive writer ownership. The original checkpoint policy flushes before model dispatch, before top-level tool effects, and at step boundaries. Rove additionally awaits the original session flush before returning a completed task to the application and before disposing its agent.

The native dependency is the published upstream `@deepseek-ai/node-addon-system@0.1.2`, pinned in the importer and dependency lockfile. Its original optional platform packages provide POSIX flock. Windows retains the backend's original semaphore implementation. Rove adds no replacement locking scheme. The supported Node engines now match Harness: `^22.19.0 || >=24`. Local verification uses Linux x64 and Node 24; macOS and Windows release validation remains pending.

## Storage and recovery

- `.rove/history/` contains the original canonical persistence generations.
- `.rove/sessions/<id>.jsonl` retains Rove's existing display and application activity log.
- `createRoveRuntime({ rootDir, resumeSessionId })` opens one saved conversation. Without an ID, it creates a new one.
- Both app launchers accept `ROVE_SESSION_ID`. The CLI prints the active ID and `/sessions` lists stored session headers.

Resume checks the saved workspace and acquires the original writer lease before opening the display log. Missing, malformed, or already-owned IDs fail explicitly; they do not silently create a different conversation.

The original AgentLoop restores the canonical log and closes an interrupted final turn. A dispatched tool without a durable result receives Harness's `TOOL_OUTCOME_UNKNOWN` result. Resume itself does not call the model, replay the tool, or infer that an external effect completed.

Rove regenerates visible messages and tool outcomes from those canonical events. Original tool presenters consume the persisted content and presentation metadata, so file and diff cards can recover even if the display log is absent. Cached descriptors remain a fallback for removed dynamic presenters; the canonical outcome takes precedence over cached success. Missing presenters leave the raw tool result readable.

Existing preview messages and module activity are retained from valid display records. Damaged display records produce a visible recovery notice; they cannot replace the canonical model history. A torn display line is preserved and separated from future records. Display-log recovery does not relax the original canonical backend's validation. Pre-integration display-only sessions remain on disk but are not listed as resumable model sessions.

## Product boundaries

This milestone provides explicit restart recovery, not a session switcher. There is still one selected agent session per application lifetime. The desktop now restores its selected saved model through [Model profiles and credentials](18-model-profiles-and-credentials.md); environment and session-only configurations still follow their explicit launch/run scope. The CLI continues to use launch-environment model configuration.

Conversation recovery does not restore running background jobs or process-local temporary plugin definitions. Their recorded source and tool results remain in model history, but old run identities are not live capabilities. Saved modules follow the existing startup rules: unchanged enabled templates restore; custom source is available for explicit activation. Terminal processes are not revived after application exit. Live conversation switching retains the same terminal processes and loaded plugin interfaces.

## Verification

`packages/runtime/test/sessions.test.ts` verifies:

- Restart continuation preserves the prior model-visible user, assistant, and tool messages, without rereading a deleted input file.
- Tool cards reconstruct from canonical content with the display log removed.
- Concurrent resume is refused in both a second runtime and a separate Node process; the current display log remains unchanged.
- Invalid or missing session identifiers do not create replacement sessions.
- A torn display log preserves valid preview records and recovers the canonical conversation across subsequent restarts.
- A child killed immediately after a tool side effect recovers the original unknown-outcome result and interrupted-turn closure, without repeating the effect.

`tests/sessions-desktop.spec.ts` reopens a real Electron application through the original Node Host, checks recovered conversation and ReadBlock presentation, and continues against a local streamed model fixture. The screenshot is `.artifacts/rove-resumed-session.png`. These fixtures validate integration and recovery behavior; they do not establish live-model quality.

The initial recovery milestone passed `pnpm test` (70 runtime tests and 1,482 imported source/artifact hashes), `pnpm typecheck`, `pnpm build`, and all 9 real Electron scenarios. The restored-session screenshot was visually reviewed. Cross-platform release checks and live-model quality evaluation remain pending.
