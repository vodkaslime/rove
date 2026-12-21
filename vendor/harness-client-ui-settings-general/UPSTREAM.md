# Harness Settings shell integration

Source: deepseek-ai/deepseek-harness, commit b2e3b2a0125854567a4a5fcba75782e42fe84901, packages/client/ui-settings-general.

The original Settings shell, sections, persistence and connection controls remain in use. Conversation onboarding is rendered by a child component only when the real useSessions source is composed. Without that source, the original shell remains available and no conversation onboarding runs. This supplies no fabricated Session source and preserves React hook order when providers change. The checked source, ESM, declaration and Client-bundle adaptation is in import-harness-client-lifecycle.mjs; hashes are recorded in ../harness-import.json.

Module navigation uses a read-only projection of the original runner component-ownership WeakMap, fenced to the live activation. Slot liveness and shadowing remain owned by the original registry. An optional sidebar.settings owner callback exposes the original Settings shell section navigation and withdraws with that shell; retired callbacks reject. Settings navigation rows project live winners to avoid duplicate shadowed IDs; the configurable plugin directory also uses current keyed winners so one namespace renders one card. No additional runtime, ownership registry, settings editor or navigation service is introduced. The checked adaptation in scripts/import-harness-module-navigation.mjs covers source, emitted ESM, declarations and Client bundles. See ../../specs/191-module-navigation.md.

## Rove appearance adaptation

The checked dialog adapter keeps the original Settings panel and sections, adds scoped keyboard focus containment and dismisses only the current layer. IME composition does not dismiss the dialog; original trigger focus return remains intact.
