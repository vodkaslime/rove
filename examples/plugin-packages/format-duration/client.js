/** Prebuilt Harness factory artifact; imported by the focus-timer package. */
window.__ModuleLoader__.load({
  id: '@rove-example/format-duration',
  factory() {
    return {
      apply() {},
      formatDuration(seconds) {
        return `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`
      },
    }
  },
})
