# Working in this checkout

Keep code identifiers, comments and project documentation in English.
User-facing product copy belongs in the shared locale dictionaries. Maintain
complete English and Simplified Chinese resources; additional language packs
use the original Harness locale registry. Do not hardcode translated labels as
DOM selectors or change protocol identifiers when localizing the interface.

## Agent development and model testing

The user requires all future real-model agent development and testing in this
checkout to use the selected cloud provider. Its non-secret settings are recorded
in `.artifacts/agent-testing-provider.json`. Read the key from the named environment
variable at runtime; never print it or write it to source, configuration or evidence.
Do not silently substitute another endpoint, model, protocol or reasoning effort.
The local record is excluded from Git. In a fresh clone, follow
`tests/real-model/README.md` to supply an explicit approved selection; its missing
record is not permission to invent a route or run local inference.

Do not download model weights, start local inference servers, or run local models
on this computer. Historical local-model evaluation scripts and instructions are
retained evidence, not the current testing procedure. Lightweight deterministic
test fixtures remain appropriate for integration tests; they run no model inference.

The selected cloud route uses Responses. Set `ROVE_QUALITY_CLOUD_CONFIG` to the
absolute path of the local record when using `tests/real-model/config.ts`. That
path seeds the original Harness provider settings, model and reasoning selection
and references the inherited credential; the legacy native environment route
still uses Chat Completions and must not substitute for this cloud configuration.
Reuse Harness providers, execution, authorization and lifecycle; do not introduce
a replacement runtime or silently fall back to Chat Completions or a local model.

Changing the testing preference alone does not change a product goal's status or
authorize a new evaluation. Follow the current goal status and the user's existing
authorization; keep frozen release inputs and previous evaluation evidence unchanged.
