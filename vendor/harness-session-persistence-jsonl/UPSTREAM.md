# Harness history scheduling

Source: deepseek-ai/deepseek-harness, commit b2e3b2a0125854567a4a5fcba75782e42fe84901, packages/session/session-persistence-jsonl.

The original Zstandard reader yields between complete frames every 16 ms instead of 500 ms so large cold-history reads keep the desktop Host responsive. Frame decoding, JSONL validation, cancellation, ownership, recovery and cache algorithms remain original; an individual frame remains synchronous. scripts/harness-history-scheduling.mjs checks and reproduces the source, emitted ESM and package bundle adaptation. See ../harness-import.json for hashes and ../../specs/151-history-read-responsiveness.md for measurements and delivery status.
