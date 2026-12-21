# Programmatic tool calling

This historical checkpoint is superseded for default-runtime and release status by [PTC and accessibility release](113-ptc-accessibility-release.md). Its artifacts and evidence remain retained.

**Status:** Qualified locally on Linux x64 in runtime, source desktop, independently installed and actual AppImage workflows. The full [product completion plan](09-product-completion.md) remains active. The qualified `alpha.5` prepared default and the separate terminal-accessibility candidate are retained.

## User behavior

Choose **PTC mode** before starting a conversation to let the Agent combine workspace tools in TypeScript programs. The model receives Harness's original `run_code` tool and generated SDK. Programs can use loops, conditions and asynchronous calls, and return a concise result. Individual subcalls remain in the canonical session history. Ordinary Workspace sessions continue to use native tool calls in the same Host.

The preset includes Rove's workspace, terminal and plugin tools, Skills, planning, goals, subagents and Ralph. Following the upstream PTC preset, it omits the general `workflow` tool; the existing Workflow provider remains available for Ralph. Preset selection, copying, defaults and cold restoration use the original Agent preset service. Saved modules still require their ordinary review and installation flow.

## Original owners

The Host composes `@deepseek-ai/dsh-code-runtime-worker-thread`. The preset composes `@deepseek-ai/dsh-agent-tool-presentation` with `mode: ptc`. Existing `dsh-tools` owns the generated SDK, subcall scheduling, logging, schema validation and dispatch. Inner calls use the existing tool policies, approvals and cancellation. The original `lib/worker.cjs` is retained in imports and packaged dependency closure. No new evaluator, execution protocol or plugin lifecycle is introduced.

The preset explicitly declares `codeRuntime` through the original Loader's `inject` metadata. An unavailable backend therefore refuses preset activation before any model request. Integration testing found that relying only on the presentation plugin's nested injection allowed selection to succeed with native tools when the backend was absent. The explicit composition dependency resolves that case without changing the original package.

Execution retains the upstream cooperative trust model. A program can reach Node APIs and has bash-equivalent authority; this worker is not an OS sandbox for hostile code. Original tool policies apply to calls through `tools`, not arbitrary direct Node operations. Each invocation starts a fresh worker with the original empty environment and configurable compute, wall-time, heap and output limits. Default limits remain upstream values: 60 seconds of compute, 10 minutes of wall time, 512 MiB of old-generation heap and 64 MiB of output. Directly spawned OS processes have the upstream cleanup limitation; tool-owned subprocesses retain their provider's lifecycle.

## Verification

Fourteen distinct runtime tests pass across focused runs: six PTC cases and eight original preset/permission regressions. They exercise actual Agent model requests, generated SDK calls, native/PTC coexistence, file effects, dispatch history, cold replay, direct-call refusal, one-shot approvals, cancellation, syntax repair, busy-loop termination, plugin create/update/save/stop/remove and missing-backend recovery. They also verify that newly registered plugin tools enter the next SDK, disappear on disposal, and that a copied preset can select `both` and retain it on restart. They use a deterministic HTTP model fixture and the real original execution stack.

Desktop scenarios exercise the original preset chooser, Client service discovery, generated Host/Client plugins, page approval, interactive Host calls, version replacement, source saving, terminal retention, reload and cold continuation. Two source and two independently installed scenarios pass, including original preset management. The PTC journey also passes in the actual AppImage with the Chromium sandbox enabled. Current results and initial failures live in `.artifacts/ptc/checkpoint.json`.

Two retained independent upstream builds produce the same 5,021 imported files. The integration adds 26 files for the two original packages. Of the prior 4,995 records, 4,992 remain unchanged; two existing package manifests add a dependency on the newly imported worker, and the generated plugin-build manifest adopts the current application version. All three manifest changes were reviewed separately. No new upstream compilation is claimed.

## Release and remaining scope

The candidate is a development snapshot at `0.1.0-alpha.5`. It requires a genuine version advance and versioned upgrade qualification before promotion to existing installations; the original installer may reuse same-version packages. Public distribution, live-model quality, other platforms, broader plugin compatibility and the remaining product requirements are open. Passing scripted workflows does not establish real-model planning or program-authoring quality.

The production build, desktop typecheck, changed-test compilation and API/import/shell gates pass. All 232 normalized manifests, 5,460 other packed files and 255 seed files match the current source and packaged runtime. Both new packages retain their original licenses and provenance. Source, installed and packaged screenshots were reviewed. The current prepared candidate is `.desktop-build/runtime-ptc`, with packaged artifacts under `.desktop-build/packaging-ptc`.

All 802 portable-archive files and modes match the unpacked application, and both archive checksums pass. The tested AppImage, native executable and application archive hashes are unchanged after portable compression. The seed inventory SHA-256 is `d7ffc533910c35886a25c863f30a57272a52d95b449e9998c01f3b1ecfc8d316`.
