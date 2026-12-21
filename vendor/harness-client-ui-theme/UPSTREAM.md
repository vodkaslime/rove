# Harness Theme integration

Source: deepseek-ai/deepseek-harness, commit b2e3b2a0125854567a4a5fcba75782e42fe84901, packages/client/ui-theme.

Rove keeps the upstream theme runtime and font-size service for compatibility
with the Client composition. The original Light/Dark/System settings row is
removed from the product surface: Rove's own `rove-appearance` palette row is
the single user-facing theme control. Palette changes register one complete
Rove theme and derive the internal native control brightness from that palette.
Legacy `ui-theme.preference` values remain readable for older settings files,
but they no longer drive Rove appearance.
