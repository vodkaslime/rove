# Proactive Agent events

Rove uses the existing DeepSeek Harness Agent as its only Agent runtime. The
`proactive` Host service adds a small, bounded event bus for signals produced by
the terminal or an installed module. It does not create a second loop, model
route, permission system or persistence format.

## Delivery contract

Every event has a type, source, summary, workspace root, optional session id,
severity and a bounded context. The service retains a small in-memory history
for diagnostics and emits `rove/proactive-event` for Host observers. A producer
should publish from the Agent-owned scope that observed the event, or provide
the exact session id explicitly. The service verifies the workspace before it
delivers anything to an Agent.

The default `suggest` policy calls the original Agent's `inject()` method. This
adds model-facing context at the next step without waking an idle session. The
explicit `followup` policy starts one ordinary Harness turn only when the exact
Agent is idle. If the Agent is busy, the event is injected without steering or
interrupting the current turn. `off` records the event and emits it to
observers, but does not deliver it to a model.

Producers call `observe()`, which returns the normalized retained event and
never spends model tokens. The optional policy module calls `deliver(event,
policy)` and receives one of `delivered`, `deduplicated`, `disabled`,
`rate-limited` or `no-agent`. A producer must not call `deliver()` or retry a
delivery itself. Events with a stable `dedupKey` are collapsed inside the
configured deduplication window. A global per-minute budget, bounded history
and bounded message/context size prevent a noisy module from consuming the
conversation or the model budget. The old `publish()` name is retained only as
an observation-only alias during the pre-release API period.

## Terminal integration

`TerminalService.run()` observes `terminal.command-failed` after a non-zero
exit, signal termination, timeout or spawn failure. It includes a bounded
command line, working directory, exit/timeout metadata and a short output
excerpt. A user abort is marked as cancellation and deliberately stays quiet.
The event asks the Agent to diagnose and suggest a safe next step; it never
authorizes a repair or an external side effect.

## Module guidance

Modules call `ctx.proactive.observe(...)`, inspect `ctx.proactive.list()` without
activating a cold conversation, and subscribe to
`ctx.on('rove/proactive-event', ...)` for local UI or telemetry. A module should
observe facts rather than commands, avoid secrets, use a stable
deduplication key for repeated state, keep context small, and leave any
destructive action behind the existing Harness approval flow.

This first slice intentionally does not wake a cold session, run a repair
automatically, or accept unauthenticated webhooks. Schedule, jobs and other
external triggers continue to use their original Harness providers; future
adapters can publish through this same service after validating their event
identity and permission policy.
