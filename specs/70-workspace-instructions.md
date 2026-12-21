# Workspace instructions

## User workflow

Rove loads the original Harness `agent-instructions` plugin in its base Host composition. The first model request receives applicable guidance from `~/.rove/AGENTS.md` and the project instruction chain. The original root discovery uses `.git`; project candidates are `AGENTS.md`, `CLAUDE.md`, `AGENTS.local.md` and `CLAUDE.local.md`. Matching content in the same directory is deduplicated. Preset prompts and Skills remain separate contributions.

Successful original `read`, `write` and `edit` operations discover newly relevant nested instructions and reconcile changes or removals. Resuming a conversation reconciles the existing instruction context. Instructions are durable sourced Session messages, so their model-visible content remains reconstructable from canonical history. File edits alone do not cause continuous watcher-driven injection. The original filesystem provider, cancellation and failure behavior remain in use.

The default rendered instruction budget is 65,536 UTF-8 bytes, matching Harness's base profile. An explicit Host patch can replace the `agent-instructions` configuration or disable the row. The original plugin owns file candidates, global-home selection, byte limits, root discovery, context rendering and reconciliation; Rove supplies its application home through the same launch configuration already used by Skills. It introduces no additional instruction scanner or Session event format.

## Verification

Three runtime integration tests pass with the shipped composition and actual AgentLoop. They cover global/project/local guidance, same-directory deduplication, unchanged-turn retention, nested discovery through real filesystem tools, changed and removed instructions, canonical restart, original Subagent execution, bounded context and explicit opt-out. The source and independently installed desktop scenario additionally checks native composer submission, retained terminal identity, remembered conversation restart and empty Diagnostics.

Typechecking, production builds, all 284 repository tests and three source Electron scenarios passed. The final source run includes the instruction workflow, original preset management and child-authored module delivery. Its screenshot was reviewed and instruction Diagnostics were empty. All 4,339 imported files match the current importer applied to both retained independently built upstream trees; this comparison does not repeat upstream compilation. Evidence is retained in `.artifacts/instructions-checkpoint.json`.

The later [Creator checkpoint](73-creator-mode.md) prepared a fresh 204-package runtime including this integration and passed the independently installed instruction scenario and original preset-management regression. These tests use streamed model fixtures and do not establish real-model instruction compliance. The full product scope remains active in [Product completion](09-product-completion.md).
