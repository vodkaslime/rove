import { basename, dirname } from 'node:path'
import { readModuleSource } from '@rove/runtime/module-source'

/** Native picker result becomes a bounded, inert source snapshot for review. */
export async function selectedModuleSource(path: string) {
  if (basename(path) !== 'module.json') throw new Error('Choose the module.json file inside a saved Rove module folder.')
  const { manifest, source, clientSource } = await readModuleSource(dirname(path))
  return { manifest, source, clientSource }
}
