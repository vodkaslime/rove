import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const inject = ['modules']

/** Register the optional Active mode module in the normal installed catalog. */
export async function apply(ctx) {
  const { name, version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))
  // Active mode is opt-in. The module catalog exposes Enable, which persists
  // the user's choice through the normal module startup controls.
  await ctx.modules.registerPackage({ name, version, startup: 'review', directory: fileURLToPath(new URL('./module/', import.meta.url)) })
}
