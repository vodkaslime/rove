# Agent cancellation

**Status:** Implemented for the desktop and CLI. Module execution follows [Harness dynamic module runtime](08-harness-runtime.md).

Harness's AgentLoop owns model-backed turn cancellation. Rove calls the original `agent.cancel`, waits for `whenIdle()` when draining completion-oriented work, and projects canonical turn events into `running`, `cancelling`, `completed`, `cancelled`, or `failed` status. Cancel aborts the model HTTP request, including response-body reads, and prevents subsequent tool calls or model rounds in that turn. The standalone CLI deterministic preview has its own controller. Queued module mutations check the signal before starting. An atomic mutation already in progress may finish; cancellation does not undo committed files or stop previously installed modules.

The turn guard stays held until the in-flight action settles. Trusted tools receive the signal and cooperate with cancellation. Model requests retain the original provider timeout policy; the imported pi-ai provider defaults to a 300-second stream-idle timeout. An explicit `agent.requestTimeoutMs` overrides both the request and stream-idle timeout. Native connection tests retain their separate short deadline. See [Native model timeout policy](163-native-model-timeouts.md).

The desktop exposes **Cancel task** with the original `keepInbox: true` option. Unclaimed queue and steering input remains parked until another waking message; see [Queued messages](35-queued-input.md). CLI cancellation and shutdown retain their existing inbox-clearing behavior. The CLI accepts `/cancel` while awaiting a model response. Interactive Ctrl-C requests agent cancellation and stops saved modules and temporary plugins. `/module stop NAME` and `/modules stop` await Cordis cleanup; they do not kill module processes. The user's terminal sessions remain available when stopping modules.

Application shutdown cancels and drains the agent, disposes module effects while services remain available, records session shutdown, and disposes the Cordis root and terminal sessions. Disposal is idempotent. Late terminal IPC from an unauthorized or closing renderer is ignored; request/reply IPC rejects unauthorized calls.

Runtime tests cover cancellation during model requests and response bodies, cancellation between tools, queued mutation cancellation, and shutdown. Electron tests cover cancellation followed by a successful new task.

Manual context compaction uses the original Agent maintenance operation. Its canonical lifecycle supplies application busy state and **Cancel compaction**; cancellation keeps the uncommitted history unchanged, and queued waking work retains the original inbox semantics. See [Context compaction](36-context-compaction.md).

[Web search](45-web-search.md) records a checked Node fetch cancellation correction: the AgentLoop copies the plain cancellation fields before writing `turn/end`, excluding the non-enumerable stack accessor fetch can attach to the shared abort reason. Original strict Session validation and cancellation scheduling remain unchanged. Actual HTTP tests verify cancellation records and successful continuation after restart for all three search providers.
