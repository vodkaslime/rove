# Harness Locale integration

Source: deepseek-ai/deepseek-harness, commit b2e3b2a0125854567a4a5fcba75782e42fe84901, packages/client/locale.

The original runtime, dictionaries, settings and Language UI implementations are unchanged. The importer exposes the existing common English dictionary beside LocaleRuntime in the Client entry, declaration, ESM and factory, as well as through the existing ./locales ESM export. Rove's ordinary desktop-client package consumes the original preloaded factory for its English-only composition, without bundling another plugin implementation or changing the Client purity gate. See ../harness-import.json, scripts/import-harness-browser-boot.mjs and ../../specs/84-application-composition.md.
