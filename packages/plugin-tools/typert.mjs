import { typertPlugin as originalTypertPlugin } from '@deepseek-ai/dsh-typert-generator/tsdown'

/** Keep original generation for builds; the compiler owns it during `rove-plugin dev`. */
export function typertPlugin(options) {
  const plugin = originalTypertPlugin(options)
  // Preserve decorator lowering, but do not let a long-lived bundler hook write
  // its cached declarations over the compiler watcher's freshly generated ones.
  if (process.env.ROVE_PLUGIN_API_WATCH === '1') plugin.writeBundle = () => {}
  return plugin
}
