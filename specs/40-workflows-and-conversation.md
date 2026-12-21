# Workflows and original Conversation views

## Workflow execution

The runtime composes Harness's original `workflow-worker-thread`, `tool-workflow` and `tool-ralph` packages. Workflow uses the existing `spawn` subagent provider. Its own prompt teaches the model to use it for explicit workflow or substantial orchestration requests. The original tool accepts a JavaScript script and phase metadata, runs delegated work, collects results, and disposes its run after settlement. The provider owns execution limits, child cancellation, worker termination and cleanup.

Workflow phases and member outcomes appear in the original conversation node. Users can expand a phase, inspect its children through the existing subagent catalog, cancel the parent task, and read completed or failed runs after restarting. The original `tool-workflow/*` session events carry this history. A failed script remains a tool error that the model can inspect and correct. Cancellation stops an outstanding child request; it also terminates a post-await CPU loop through the original worker grace period without blocking the Host.

Ralph uses the original fresh-child structured-output loop. It keeps the objective fixed, passes the previous round's bounded handoff to the next round, and ends on the original completion, blocker or round-limit conditions. The composed maximum is 64 rounds, matching the original Cordis preset. Ralph appears through its original generic tool result; Rove invents no additional durable Workflow events for it.

The Workflow worker is the original orchestration provider. It does not replace the cooperative `node:vm` Host plugin runner or introduce a per-plugin worker. Workflow results remain foreground results; the upstream tool explicitly defers background collection. This milestone adds no task scheduler or unattended recovery policy.

## Conversation assembly

Model-backed parent and child conversations use the original Conversation node registry, Chat definitions, Chat view, Tool dispatch and Trajectory view. Rove's former `ToolTimeline` and `ToolHistory` projection are removed. The original per-key node sources, location hooks, transcript preference, paging and scroll memory remain the presentation authorities. Display-only local preview messages remain explicitly labeled as local preview history.

The sidebar mounts the original `conversation.view` slot. Chat and Trajectory are actual slot contributions; extensions can contribute additional views. Original Tool owns `tool.call.toolview` and dispatches existing Cordis cards, custom presenters and business views. Inspect opens the corresponding tool in Trajectory. Original compact presentation remains the default; Settings → General → Conversation display can persist Normal instead. Rove's captured terminal evidence uses a specific context renderer and delegates other context nodes to the original renderer. The original Chat entry now loads through the Host-generated graph; see [Configurable Chat presentation](82-chat-composition.md) for replacement and qualification.

Native file opening supplies the original Chat file action. Harness's existing failure dialog displays the reason and retries the same path. Detached branch failures use the original session-addressed input notice channel, displayed by the sidebar even for a read-only child. History paging uses the original Session source and its existing page sizes. Branching invokes original Session fork and then selects the resulting conversation through the native app so the Host selection, composer and displayed history agree.

## Conversation fork correction

The pinned Session controller extended a selected completed-turn prefix through every event before the next `turn/start`. A subsequent `agent/inbox/spliced` admission can live in that interval. The copied admission was invisible in the branch's initial transcript but was restored into its inbox and executed before the user's next message.

The import transformation ends the fork seed immediately after the selected `turn/end`, matching Harness's existing subagent `completedTurnPrefix` rule. It changes the source, emitted module and Host bundle together, refuses an unmatched source anchor, and records all hashes. Original creation, lineage, inherited-prefix metadata, workspace attachment, model selection and persistence remain in use. The integration test branches from the first of 31 completed turns and verifies both displayed history and actual model requests exclude the following inter-turn admission. The parent remains unchanged and the branch survives restart.

## Verification and remaining scope

`packages/runtime/test/workflows.test.ts` exercises two simultaneous real children reading different files, durable member replay, script parse errors and correction, cancellation of a held child request, cancellation after a worker has entered an asynchronous CPU loop, and two fresh Ralph rounds with bounded handoff.

`tests/workflow-scenarios.ts` supplies the same Electron scenarios to source and independently installed runtimes: phase/member rendering, Markdown, Chat/Trajectory switching, canonical restart, cancellation, execution failure and a successful corrected run. Managed execution must run the packaged `worker.cjs` from the prepared installation. `tests/conversation-navigation-desktop.spec.ts` exercises real history paging, visible fork refusal, retry, native selection, model-history boundaries and durable branch recovery. Existing plugin-card scenarios cover custom rendering, file-open retry, business-view supersession and canonical replay; terminal-context, queue, compaction and child scenarios retain their original behavioral checks.

Image/file intake and canonical history are integrated in [Attachments](41-attachments.md); child intake remains pending. Full-text conversation search, session deletion, child Client-plugin activation and durable handoff, independent model routing, wider accessibility/layout polish, real-model qualification and release-platform validation remain in the [product completion plan](09-product-completion.md). Passing this milestone does not complete the product goal.
