# Harness Client artifact reuse

Source: deepseek-ai/deepseek-harness, commit b2e3b2a0125854567a4a5fcba75782e42fe84901, packages/client/modules.

The original registry, activation audits, graph composition, source-map format, revision rules and HMR lifecycle are retained. A measured startup optimization reuses each plugin's immutable combo response while its record and revision stay unchanged. Weak keys release removed records; rebuild revisions invalidate reuse. Line counting uses string search, and identity-map encoding avoids an intermediate array. The checked source, emitted ESM and Host bundle transformation is in scripts/harness-client-artifacts.mjs. See ../harness-import.json for original and adapted hashes and ../../specs/182-startup-cost.md for evidence.
