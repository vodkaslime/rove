# Harness SDK child client

Source: deepseek-ai/deepseek-harness, commit b2e3b2a0125854567a4a5fcba75782e42fe84901, packages/sdk/client.

Client implementation, protocol algorithms and package identities are unchanged. The independent child retains @deepseek-ai/dsh@0.1.5-alpha.2 and its same-version launcher check. The manifest explicitly supplies that registry CLI graph's required original-namespace peers because the desktop installer disables automatic peer installation. These dependencies belong to the external child, not Rove's Host. Source and prepared lockfiles pin the tested registry graph. See ../harness-import.json and ../../specs/46-external-subagents.md.
