# Native model timeout policy

## Observed failure

The first Qwen3.5-9B Q4_K_M attempt against dev.27 passes a real tool-call and
unpredictable tool-result round trip through Rove's native model adapter. The
first module task then fails before receiving a model response. The provider
processes approximately 18,298 input tokens and is cancelled after about one
minute; the application reports `pi-ai stream idle timeout after 60000ms`.
Only one model request runs, with no tool call, plugin or saved draft. The
second task does not run under the original stop-on-first-failure policy.

The native Agent and model adapter supply a default 60,000 ms override for both
the original provider's request timeout and stream-idle watchdog. Harness's
imported pi-ai provider has its own 300,000 ms stream-idle default. The native
override therefore prevents this local model from finishing its first prompt.
This result does not establish whether it can create or repair a module after
responding. The failed run, screenshot, unchanged application inputs and owned
process cleanup remain in `.artifacts/qwen35-model-evaluation/attempt-01/`.

## Correction

Development source `0.1.0-alpha.10-dev.28` omits native timeout overrides when
`agent.requestTimeoutMs` is absent. The original pi-ai provider resolves its
own request and stream-idle defaults. An explicitly supplied native timeout
still configures both values. Native connection tests retain their explicit
short timeout and caller cancellation.

The original provider, watchdog, Agent loop, cancellation and plugin runners
are unchanged. No additional timeout setting or evaluator is introduced.
The real-model task's four-minute creation, repair and saving deadlines remain
unchanged; a longer provider wait does not establish task completion.

## Verification and delivery

A regression through the actual native desktop Host composition reproduces
the original 60,000 ms idle failure. It holds an HTTP model response and advances
the timer clock past one minute before returning the response. The corrected
path must accept that response and still reject a subsequent response held
past the original five-minute idle deadline. Existing explicit-timeout,
cancellation and connection-test cases retain their requirements.

Production build, twelve focused runtime cases, separate test types and the
API/import/shell gates pass. The regression now accepts the delayed first
response and retains the original five-minute idle failure. Two retained
independent upstream builds reproduce all 5,058 import records; only the
versioned build-package manifest changes. The second real Qwen3.5-9B attempt reaches eight model requests without the
former sixty-second abort. It still fails the original four-minute creation
deadline: two anonymous function declarations are rejected as invalid bodies,
then the model reads `module_api`; no plugin or draft is created. Every request
contains the body and React guidance, and later requests retain the syntax
errors. Both rejected definitions and the reviewed screenshot remain in
`.artifacts/qwen35-model-evaluation/attempt-02/`.

Matching dev.28 runtime and SDK preparation pass, including independent SDK
creation, relocation and the actual dev.27-to-dev.28 author-workspace upgrade.
Three source desktop model workflows pass: saved profiles, independent
conversation/Subagent routes, and failed/cancelled connection checks with
in-memory credentials. The native OS-encryption case skips because this
headless session has no secure storage backend; this run does not qualify
encrypted-key persistence. Both screenshots and the empty application
diagnostics are reviewed. Evidence is in
`.artifacts/model-timeout/native-model-review.json` and
`delivery-preparation-review.json` in the same directory.

A third Qwen3.5-9B attempt uses the official precise-coding recommendation:
thinking enabled, temperature 0.6, top-p 0.95 and presence penalty 0, retaining
the verified weights, runtime, frozen tasks and deadlines. The adapter probe
passes, but creation still exceeds four minutes. Ten model requests and ten
tool calls include six repeated root Slot queries without `input`; no plugin
or draft is defined. The actual tool schema exposes `input`, every recorded
request contains the workspace registration guidance, and one compaction
finishes before timeout. Refresh, repair, saving/restart and the second task do
not run. The reviewed screenshot, unchanged application/driver inputs and
owned process cleanup remain in
`.artifacts/qwen35-model-evaluation/attempt-03/review.json`. This failure does
not establish a plugin-runner defect or qualify other models.

Matching installed/package delivery, complete release qualification and
successful real-model creation/repair remain pending. Dev.27 retains its completed focused source, independently
installed, portable and AppImage evidence, but fails the real-model attempt
above. The prepared default remains dev.20. All remaining requirements in
[Product completion](09-product-completion.md) remain active.
