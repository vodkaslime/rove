# Harness Typert generator

Source: deepseek-ai/deepseek-harness, commit b2e3b2a0125854567a4a5fcba75782e42fe84901, packages/typert/generator.

The importer preserves package names and recognizes the protocol's installed declarations in the existing isTypeMetaSymbol lookup. External declarations reached through physical workspace paths use their nearest package manifest, so vendored packages have the same identity as installed packages without preserving duplicate dependency symlinks. Upstream recognizes registered workspace sources and ambient protocol declarations; independent plugin workspaces also consume the published protocol package. The original analyzer, emitter, strict codec rules and build hook remain in use. The same adaptation is recorded in source, the ESM analyzer and the package bundle. See ../harness-import.json for hashes and scripts/import-harness.mjs for the checked transformation.
