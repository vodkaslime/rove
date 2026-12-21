# Cloud model qualification

## Requirement

Subsequent real-model Agent development and qualification on this workstation
uses the user's selected Codex cloud configuration. Its non-secret local record
is `.artifacts/agent-testing-provider.json`: the selected endpoint and model,
Responses protocol, explicit reasoning effort and credential environment
variable. The selected model is `gpt-6-astra` with reasoning effort `xhigh`. Local model inference, weight downloads and silent provider fallback
are prohibited. Prior model attempts remain unchanged historical evidence.

## Application and test integration

The application already composes the original Harness `llm-pi-ai` provider,
Settings, Credentials and Agent Default Model services. The cloud test mode
uses these services through their ordinary persisted settings. It does not
change application code, native Saved profiles, the Agent loop, plugin runners
or authorization. The native environment shortcut remains Chat Completions;
the cloud test must not enter that shortcut.

`ROVE_QUALITY_CLOUD_CONFIG` selects the local record explicitly. Each temporary
profile receives a Responses provider and default model selection. The model
declares the selected reasoning level and its wire spelling through the original
`reasoningEfforts` field; provider and Agent defaults select that same level.
The key remains in the process environment and settings contain only its name.
The existing provider `compat.supportsStrictMode` option makes the original
Responses adapter emit `strict: false`, preserving optional Tool arguments.
Conflicting legacy model and capacity overrides fail before application launch.
The driver checks retained provider/default settings and the displayed model
on initial launch and cold restart.

The two original randomized tasks, four-minute generation/repair/save phases,
three default repetitions, zero retries, stop-on-first-failure policy, original
Client approvals, file preservation, live refresh, same-plugin repair and exact
saved-source/restart assertions remain unchanged. Workspace, Creator and PTC
remain explicit choices of existing presets. A cloud result must identify its
actual application version and configuration; it does not rewrite prior local
model outcomes or establish arbitrary-model quality.

## Verification and remaining work

Nine configuration and credential-redaction checks pass. One additional
deterministic protocol test boots the original desktop Host composition, reads
an unpredictable file through an actual tool, and restarts the same conversation.
All three observed requests use `/v1/responses`, the selected fixture model,
the environment credential and `reasoning.effort = xhigh`. The canonical request
header retains the same provider, model and effort after restart; neither
settings nor canonical Session events contains the fixture key. This fixture
runs no local model and makes no cloud request.

The first protocol-test attempt omitted the desktop's normal
`model.configure(null)` initialization and found no registered provider. The
corrected test performs that existing initialization on both boots, as the
native application does. No product/runtime change was needed. Both desktop
scenario and Node-test TypeScript checks pass.

## Native cloud execution

The selected endpoint has authenticated actual Agent requests in the qualified
frozen dev.40 source desktop. The first attempt stopped before its first request:
the driver omitted the original model selector's `Xhigh` accessibility label.
The second completed creation, live refresh, same-plugin repair and exact-source
saving, then failed a cold-restart assertion that treated the original read-only
Workspace label as a button. Its seven screenshots, canonical requests, sources
and input fixtures are reviewed in `.artifacts/cloud-model-evaluation/attempt-02/review.json`.
It remains a failed complete journey; the later restart and disable assertions
were not executed.

That attempt also exposed repeated Inspect calls with an unwanted optional
`offset`. The installed Responses adapter omitted `strict` by default. A wire
regression through the original Host reproduces the missing field; the existing
compatibility setting above makes it emit `strict: false` and the same test
passes. Subsequent actual requests correctly omit unused arguments. No Harness
runtime, Tool schema or authorization behavior was replaced.

The driver now checks the actual reasoning label and read-only preset label,
and preserves redacted canonical Session and provider-setting evidence before
cleaning temporary profiles. Nine configuration/redaction checks, the original
Host protocol/tool/restart test and both type checks pass. Attempt-03 uses the
same frozen application, model, tasks, deadlines, repetitions and zero-retry
policy. All six journeys pass in 25.5 minutes: both randomized tasks repeated
three times. The review at `.artifacts/cloud-model-evaluation/attempt-03/review.json`
checks 220 actual model requests, their selected route and reasoning headers,
randomized data counts, stable plugin identity, changed package versions and
exact generated-source hashes. Each journey verifies direct refresh without a
model call, visible read failure, same-plugin repair, reviewed installation,
pre-restart shell retention, cold restart with new data and no new model request,
exact saved Host/Client source, and disable/removal of the generated view.

All eighteen model phases finish within the unchanged four-minute limit.
Creation takes 111–159 seconds, repair 58–67 seconds and saving 19–32 seconds in
this run. The six failed read calls correspond to intentionally moved inputs;
no unwanted-offset discovery errors remain. All 54 screenshots are retained;
twelve restoration/disable images received direct visual review, while the
remaining snapshots retain their executed assertions without a claimed
individual visual review. The selected credential is absent from the retained
files. Cleanup verifies no surviving test-owned processes or profiles and exact
hashes for all 6,740 frozen source inputs and 7,068 built files.

This source run qualifies the selected cloud route, Workspace preset, frozen
dev.40 Linux source desktop and these two tasks. The AppImage result below adds
separate packaged-application evidence.

## Actual AppImage execution

The checksum-verified manual-release dev.40 AppImage passes the same six journeys
in 26.7 minutes. It runs with the Chromium sandbox enabled, the original Harness
settings and approvals, and unchanged tasks, four-minute phases and zero retries.
Every case records the actual packaged application version and archive entry.
`.artifacts/cloud-model-evaluation/appimage-01/review.json` verifies all 208 model
requests and their selected Responses/xhigh headers, randomized file contents,
stable plugin identity, repaired package version and exact saved Host/Client source.

Creation takes 118–150 seconds, repair 57–68 seconds and saving 14–23 seconds.
All six journeys pass direct refresh without a model request, visible missing-file
failure, same-plugin repair, source review and installation, terminal retention
before restart, cold restart with changed data and no model request, and disabling
the restored module. The only six failed tools are expected reads of moved inputs.
All 54 screenshots are retained; twelve restoration/disable images received direct
visual review. No individual visual review is claimed for the other snapshots.

The retained evidence contains no selected credential. `cleanup.json` confirms
all six temporary profiles and owned processes are absent, no local inference
process is running and the prepared dev.20 default remains unchanged at cleanup.
Together, the source and AppImage runs cover twelve successful journeys and
428 actual model requests. Arbitrary task/model quality, other presets and carriers,
public delivery, other platforms and broader product requirements remain open in
[Product completion](09-product-completion.md).
