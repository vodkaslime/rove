# Agent history retrieval

## User workflow

The Workspace preset composes Harness's original `tool-session-query` plugin over the existing canonical Session query provider. An Agent can find relevant prior work with `session_search`, search earlier events with `session_event_search`, inspect session and event relationships with `session_trace` and `session_event_trace`, and read complete recorded data with `session_event_read`. Original tool guidance, argument schemas and call presentation remain unchanged.

History search in the conversation picker remains available to the user independently. Model-facing tools belong to the Workspace preset; the Shell preset does not acquire them. Copied user presets retain their authored composition and can opt in by adding `@deepseek-ai/dsh-tool-session-query` to their existing `agent.cordis.yml`. The package is included in the application runtime for that purpose.

## Original ownership and limits

The original tools require an Agent-bound caller. Cross-session access requires exact workspace `cwd` equality; foreign and unknown targets are refused without exposing their content. Prior-session search excludes the caller, and current-session event search excludes the step performing the query. Searches return cursor-free results and ask for a narrower query when the configured cap is reached. Defaults remain 100 hits and a 30-second cooperative search timeout; copied presets can configure the original fields.

Search uses the existing SQLite projection of canonical logs and does not activate historical Agents. Tool results are logged through the original Tool and Session path and reopen without repeating searches. The original spill policy handles oversized tool output. This integration introduces no second index, model memory store, access policy or tool executor.

## Verification

Three runtime cases pass actual AgentLoop retrieval of cold history, exact event reads, event search, lineage and event traces, durable context after restart, exclusion of the caller, known foreign-workspace refusal, provider cancellation and preset scope. Source and independently installed Electron scenarios exercise native submission, original tool cards, terminal retention and canonical reopening without model calls.

Typechecking, production builds and all 287 repository tests passed. Source Electron verification passed the complete history-tool workflow, original user-facing conversation search and workspace instruction loading. The history workflow also expands the original generic result card after restart and verifies the exact event text without another model request. Its screenshot was reviewed and Diagnostics were empty. The original Client classifies these tool names through its generic fallback; the test uses that actual presentation rather than assuming the Host presenter's title appears in the browser.

All 4,359 imported files matched that checkpoint's importer applied to both retained independently built upstream trees; no new upstream compilation is claimed. Evidence is retained in `.artifacts/history-tools-checkpoint.json`. The later [Creator checkpoint](73-creator-mode.md) prepared a fresh 204-package runtime including these tools and passed the independently installed history-search/read/reopen scenario. Real-model retrieval quality and the complete product scope remain in [Product completion](09-product-completion.md).
