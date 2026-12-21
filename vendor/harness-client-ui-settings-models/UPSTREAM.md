# Harness Models presentation

Source: deepseek-ai/deepseek-harness, commit b2e3b2a0125854567a4a5fcba75782e42fe84901, packages/client/ui-settings-models.

Rove retains the original Models forms, catalog discovery, protocol selection, validation, credential operations, Settings mutations and lifecycle. Product-specific internal-testing and official-provider onboarding registrations are omitted. A data-rove-models attribute on the original section and its error view scopes the native workbench styling. scripts/import-harness-model-presentation.mjs applies the same checked attribute to source, emitted ESM and the Client bundle. No provider fields, operations or storage paths are replaced. See ../harness-import.json for hashes.
