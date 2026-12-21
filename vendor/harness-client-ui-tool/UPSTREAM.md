# Harness Tool presentation service

Source: deepseek-ai/deepseek-harness, commit b2e3b2a0125854567a4a5fcba75782e42fe84901, packages/client/ui-tool.

The original ToolRow, toolRowModel and parsedToolCall helpers are provided through toolPresentation for this plugin lifetime, with a public Client service interface. Source, emitted ESM, declarations and the Client factory are adapted together by scripts/import-harness-presentation.mjs. Implementations and registries remain unchanged. Ordinary Rove contributions use original Cordis service injection, including dependency withdrawal and recovery; the original bundle purity gate remains in force. See ../harness-import.json and ../../specs/84-application-composition.md.
