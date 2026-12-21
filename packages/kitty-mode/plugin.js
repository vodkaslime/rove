import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const inject = ['modules']

/** The normal module owner supplies review, activation, export and disposal. */
export async function apply(ctx) {
  const { name, version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))
  await ctx.modules.registerPackage({ name, version, startup: 'automatic', directory: fileURLToPath(new URL('./module/', import.meta.url)) })
}
