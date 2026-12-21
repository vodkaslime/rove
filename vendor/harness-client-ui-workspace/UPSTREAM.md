# Harness Workspace navigation

Source: deepseek-ai/deepseek-harness, commit b2e3b2a0125854567a4a5fcba75782e42fe84901, packages/client/ui-workspace.

The original UiWorkspace service retains navigation cancellation, workspace resolution, blank-session reuse and archive policy. An optional agentPreset on startSession/openWorkspace uses the original Session create command to prepare a separate preset-specific Session before selection. Explicit-preset failures and supersession reject to the original Settings Creator action; ordinary navigation retains its previous error reporting. The Host already accepts this field; its creation transaction and failure handling are unchanged. Checked transformations in import-harness-presets.mjs cover source, emitted ESM, declarations and the Client bundle. See ../harness-import.json and ../../specs/84-application-composition.md.
