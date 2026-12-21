# Session reminders and time context

## User workflow

Ask the Agent to remind you after a delay, at an explicit time, or on a recurring interval. Each ordinary Workspace or Shell conversation owns its reminders. The original `schedule_create`, `schedule_list` and `schedule_delete` tools create, inspect and cancel them. Recurring intervals must be at least five minutes. Absolute times accept a strict RFC 3339 timestamp with an offset, or a local date/time with an explicit IANA time zone; relative delays avoid ambiguity.

The conversation header shows the original reminder count and catalog. Open it to inspect active prompts and times; Escape closes it and returns focus to the trigger. The catalog is read-only. Ask the Agent to cancel a reminder by its ID or description. Tool outcomes and reminder messages remain in the original conversation history.

A due reminder waits for its Agent to become idle. It does not interrupt a running task. A live conversation continues to own its reminders when another conversation is selected; the existing **Running in … · Open** control brings an active delivery into view. Branching a conversation copies its transcript without inheriting the parent's active reminders. Delegated children do not receive Schedule management tools.

## Persistence and delivery

Harness's original versioned `schedule/change` events are the only durable authority. The runtime flushes Session persistence before reads and after changes. It reconstructs disposable timers when the same root Agent is created or resumed, and releases them with that owner. Closing Rove stops delivery; the app is not an operating-system notification service. A cold conversation stays inactive until it is reopened. Reopening an overdue one-shot delivers it once. Recurring rules retain their fixed-rate schedule, skip missed occurrences and batch the latest due occurrences rather than replaying every missed interval.

Reminder delivery enters the original public Agent maintenance lane and enqueues an attributed follow-up. The original framing labels the escaped reminder prompt as untrusted content to present to the user. A successful enqueue is followed by its durable dispatch record. A later model failure does not undo dispatch or automatically repeat a one-shot; the failed turn and reminder content remain available in history. A usable model configuration is required for delivery, just as for other Agent turns.

## Native startup ordering

The desktop first boots and audits its Host services, then receives the native model selection over the existing framed-pipe `rove:model:configure` route. It configures the adapter and original default-model selection before opening the remembered conversation and restoring saved modules from the global catalog. This prevents an overdue reminder from reaching the Agent while the saved profile is still in transit. The configure route uses the original human initiation context because no initial Agent exists yet.

`createRoveRuntime` normally opens its initial conversation automatically, preserving CLI and runtime callers. Desktop passes `deferSessionStart: true` and calls its idempotent `startSession()` after configuration. Later model changes do not reopen that initial conversation or reload its saved modules. Shutdown joins any initial opening before draining Agent and module owners; an unopened Host does not append session status records.

The original installer health check boots the candidate Host and exits without configuring a model. It therefore validates Host composition without resuming user conversations, executing saved modules or consuming overdue reminders. The actual activated Host receives configuration and resumes through the ordinary path. Model profiles and secrets continue to travel through the existing native interface, with no new environment or disk credential channel. Explicitly configuring no model retains the existing preview behavior; it does not promise successful model-driven reminders.

## Original composition

The importer includes the pinned `schedule`, `time-context` and `client-ui-schedule` packages with the existing namespace and UI-artifact adaptations. Host Schedule and time context load before any root Agent is published. The desktop mounts the original catalog in the existing `conversation.session.header.actions` slot with its real Session and projection. No scheduler, reminder store, notification transport or clock service is added.

Time context records source-attributed `user/message` snapshots before eligible model steps. The original default refresh policy remains unchanged. These are durable plugin inputs, not human messages, and can follow a tool result in the model request. Model fixtures and consumers must identify tool results by their role and call ID rather than assuming the final message is a tool result. Compaction may summarize a balanced tool exchange when a following time snapshot supplies the retained suffix; the canonical raw events remain available.

## Verification

Four runtime scenarios cover root-scoped tools, validation, independent presets/conversations, deletion, durable time context, busy-turn deferral, canonical restart, skipped recurring occurrences, duplicate prevention and delegated-child refusal. The native Host startup scenario covers invalid initial configuration, disposal without an opened session, a health-check-shaped cold probe, overdue delivery after model configuration and repeated configuration without another initial session.

The shared source/managed Electron scenario exercises actual Agent tool calls, the original catalog and keyboard focus, branch isolation, off-selected delivery, retained terminal ownership, cold restart and cancellation. The final source scenario and the independently installed scenario both passed with a model saved through the desktop editor, without a launch-environment model override. Source and installed catalog screenshots were reviewed. The final checkpoint passed all 196 application tests, typechecking, production builds, the generated API gate, 4,078 imported Harness file hashes and both shell source/license hashes. The 22 focused reminder, compaction and session regressions passed. Eight distinct source Electron scenarios passed across reminders, model management and workspace switching. A fresh 187-package offline seed passed both managed Electron scenarios for package transactions and reminders. All test-owned processes exited. These tests use scripted model responses on Linux; real-model quality, other platforms, hook bridges, inbound SDK/ACP and distribution remain in [Product completion](09-product-completion.md).
