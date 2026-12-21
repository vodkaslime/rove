# Harness provider snapshot

Source: deepseek-ai/deepseek-harness, commit b2e3b2a0125854567a4a5fcba75782e42fe84901, packages/client/ui-settings-plugins.

Source, JavaScript build snapshots, and declarations are copied with package-name adaptations only. Runtime algorithms are unchanged. Import using `node scripts/import-harness.mjs /path/to/deepseek-harness`; review source and artifacts together. The application consumes the build snapshots. See ../harness-import.json for exact file hashes and ../README.md for integration notes.

Module navigation uses a read-only projection of the original runner component-ownership WeakMap, fenced to the live activation. Slot liveness and shadowing remain owned by the original registry. An optional sidebar.settings owner callback exposes the original Settings shell section navigation and withdraws with that shell; retired callbacks reject. Settings navigation rows project live winners to avoid duplicate shadowed IDs; the configurable plugin directory also uses current keyed winners so one namespace renders one card. No additional runtime, ownership registry, settings editor or navigation service is introduced. The checked adaptation in scripts/import-harness-module-navigation.mjs covers source, emitted ESM, declarations and Client bundles. See ../../specs/191-module-navigation.md.
