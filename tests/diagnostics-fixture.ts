import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'

/** A real Loader plugin emits a live error when a project module changes. */
export async function diagnosticsFixture(root: string) {
  const plugin = join(root, 'diagnostics-plugin.mjs')
  const config = join(root, 'diagnostics-plugins.yml')
  await writeFile(plugin, `
export const name = 'diagnostics-fixture'
export function apply(ctx) {
  ctx.on('rove/session-event', event => {
    if (event.type === 'module/mount') ctx.logger.error('A project module changed: %s', event.data.action)
  })
}
`)
  await writeFile(config, JSON.stringify([{ id: 'diagnostics-fixture', name: plugin }]))
  return config
}
