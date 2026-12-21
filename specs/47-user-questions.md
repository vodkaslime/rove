# Structured user questions

## Workflow

Workspace and Shell Agent presets include Harness's original `ask_user_question` tool. The shared Host composes the original `user-questions` service, and the desktop mounts the original question composer and Session pending-interaction publisher. A question takes over the conversation input while retaining the original editor underneath. The user can choose an option, select multiple options, write a custom answer, skip an item, move between questions, or dismiss the complete request. Recommended labels retain their original values in model-facing answers.

Question drafts belong to the original Session-scoped Slot store. Switching conversations retains the current question and answers without exposing them to another conversation. An **Input needed in** control returns to the waiting conversation. The question card can collapse while its draft remains available. Its footer wraps in Rove's narrow sidebar so navigation and submission remain reachable independently of the window width.

Submission returns the original `{ answers: [{ id, selected, custom? }] }` tool result. Single-choice custom text replaces the selected option; multi-choice custom text supplements selected labels; skipping yields an empty selection. The original tool row shows the answered count and an expandable question/answer transcript. Model context and the canonical Session log retain completed answers across restart.

## Ownership and cancellation

For Agent-scoped requests, the original service admits only the exact live calling Agent and refuses runtime-owned child Agents with `DELEGATED_CALLER`. Children must include unresolved questions in their result for their parent. Historical lineage alone does not determine this policy. No parent answer routing or replacement interaction protocol is added.

**Dismiss all questions** returns the original `ASK_CANCELLED` tool failure and lets the Agent continue. The original result row labels this as cancelled rather than a generic error. **Cancel task** aborts the outstanding request with the Agent turn. Page replacement releases its Client answerer and unsent drafts. The original Gateway retains the Host-owned request and delivers it again to the next Client generation; the reconnected page shows the same question with an empty draft and can answer it without another model request. This is the upstream Gateway's pending-event replay behavior, covered by `packages/api/gateway/tests/gateway-stream.host.spec.ts` at the pinned revision. Submitted history survives page and application restart; pending requests remain Host-process state and drafts remain page state, not durable jobs.

The permission selector and both approval/question takeovers use Harness's `conversation.composer` chain with its original overlay fallback. This keeps the ordinary composer mounted while hiding it during an interaction. The Cancel task control remains outside the takeover. Existing operation approval behavior remains covered by its Electron regression.

## Provenance

The importer adds the complete original `user-questions`, `tool-ask-user` and `client-ui-user-questions` packages at the pinned Harness revision. Package namespaces follow the existing adaptation. Emitted UI modules and their CSS use the existing `./ui/*` export convention. React, clsx and already-imported declaration dependencies remain explicit installed dependencies. The service validation, Remote waterfall, pending-request settlement, draft store, question UI and tool implementation are unchanged.

The original question UI also contains its plan-review presentation. Plan and Goal are now separately composed in [Planning and goals](48-planning-and-goals.md), using this same question service and composer chain.

## Interactive CLI

The ordinary CLI presents questions while the Agent turn waits. `/questions` lists pending requests and answer drafts; `/questions REQUEST` displays one request again. Requests retain the original `question:N` identity, and question and option numbers are one-based. Use the identity printed by the current process:

```text
/question question:1 choose 1 2
/question question:1 choose 2 1,3
/question question:1 answer 2 Another signal
/question question:1 skip 3
/question question:1 submit
```

`choose` replaces the selected options. `answer` replaces a single-choice selection or supplements a multi-choice selection. Every question needs an answer or an explicit `skip` before `submit`; recommended choices are never accepted automatically. `/question REQUEST dismiss` dismisses the whole request. Invalid or stale controls do not answer another request, start model turns or discard drafts. Displayed question text omits terminal control sequences; submitted labels retain their exact original values.

The adapter listens to the original `user-questions/request` waterfall and uses the original `PendingQuestion` carrier. The already-exported carrier has no browser runtime imports. It owns answer settlement, cancellation, request identities and delegation; the CLI owns only text presentation and unsent answer drafts. The original service retains caller validation, answer validation and canonical history. Unhandled requests and disposed input delegate to the next original answerer.

Question controls bypass the ordinary command loop while it awaits the Agent. `/cancel` aborts the task; interactive Ctrl+C retains its existing Agent and module-stop behavior. `/quit`, `/exit` and stdin EOF cancel pending work and release the input. Shutdown also destroys the input stream, since closing readline during a running turn alone can leave an open pipe keeping Node alive. No unsubmitted draft is logged or restored. Submitted answers remain in canonical Session history after restart. SDK and ACP launches retain their original protocol-only stdio and do not install this interactive adapter.

## Verification and limits

`packages/runtime/test/user-questions.test.ts` exercises actual AgentLoop requests, preset ownership, single/multiple/custom/skipped answers, durable model context after restart, absent answerers, dismissal, task cancellation and child refusal. A local HTTP model fixture carries real streaming completion traffic.

`tests/user-questions-desktop.spec.ts` exercises the real Electron question UI, choice navigation, collapse/expand, per-conversation draft retention, custom-answer override, skip, exact model-facing answers, dismissal, cancellation, page replacement, subsequent questions and historical tool rows after restart. It also checks that the narrow-sidebar navigation button lies inside its card. `tests/user-questions-managed.spec.ts` runs the same workflow against independently installed packages. The fixture scripts model decisions; it does not qualify real-model question quality.

Linux validation passed application typechecking, the generated API gate, all 3,891 imported hashes and 174 application tests (162 runtime, two CLI and ten desktop Host). Four source Electron scenarios passed across the question, operation-approval and subagent regressions. A fresh 177-package seed proved offline frozen installation and passed both managed Electron scenarios: registry installation/update/incompatible-Host recovery/removal, and the complete structured-question workflow. Question and historical-answer screenshots were visually reviewed in source and installed apps; artifacts are recorded under `.artifacts/rove-user-questions*.png` and `.artifacts/rove-user-question-history*.png`.

`apps/cli/test/questions.test.mjs` launches real CLI processes against local streaming model fixtures. It covers choices, multiple selections, custom answers, skips, invalid and stale controls, exact canonical history across restart, dismissal, Plan refusal/discussion/approval, cancellation and shutdown while waiting. A real node-pty journey checks Ctrl+C, answering after cancellation and quitting during a plan review. The source CLI suite passes all 26 tests, including existing operation approvals, module export and SDK/ACP regressions. The same suite passes against an independently installed CLI using the candidate runtime’s bundled Node, with CLI/runtime paths asserted outside the checkout. The original protocol-only stdout remains covered. Non-Linux qualification, real-model question quality and the other product requirements remain open.


The final Linux candidate also passes the installed desktop Plan/Goal and package installation/update/rejection/removal journeys. The desktop-question journey initially failed an obsolete expectation that page replacement must end the Host question. The pinned original Gateway's replay test establishes the intended behavior; the corrected source and installed journey verifies an empty draft after reconnect, no new model request and one result for the original tool call. Its initial card-count assertion sampled a presentation that had not yet caught up, so the final assertion uses the canonical model-facing call identity. Neither the Gateway nor the desktop question implementation changed. The 224-package seed passes offline preparation, and all 5,350 packed files and 224 manifests match current source/build declarations. The qualified runtime is the prepared default, with its predecessor retained. Evidence, failures and hashes are in `.artifacts/cli-interactions/checkpoint.json`. Existing same-version installations retain the original installer's reuse behavior; this promotion is not a public update.
