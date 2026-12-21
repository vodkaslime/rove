# Harness AgentLoop

Source: deepseek-ai/deepseek-harness, commit b2e3b2a0125854567a4a5fcba75782e42fe84901, packages/core/agent-loop.

Upstream package identities are preserved. A checked correction copies the enumerable AgentCancelCause fields when recording an aborted turn. Node fetch can attach a non-enumerable stack accessor to its shared abort reason; passing that object directly to Session.append violates the original lossless-JSON rule and leaves the turn without its end event. Source, emitted ESM and bundle carry the same one-line correction. Cancellation causes, scheduling, dispatch and Session validation remain original. See ../harness-import.json and specs/45-web-search.md.
