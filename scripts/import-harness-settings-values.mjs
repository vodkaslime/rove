/** Use the original realm-aware value predicate at the Settings data boundary. */
export function adaptSettingsValues(name, local, source) {
  const artifacts = ['src/index.ts', 'lib/types/index.js', 'lib/index.js']
  if (name === '@deepseek-ai/dsh-util-values') {
    if (local === 'lib/types/index.d.ts') return source + '\n/** Whether an object has an intrinsic Object prototype from any realm, or a null prototype. */\nexport declare function hasPlainObjectPrototype(value: object): boolean;\n'
    if (!artifacts.includes(local)) return source
    const declaration = /(?<!export )function hasPlainObjectPrototype\(/g
    if ([...source.matchAll(declaration)].length !== 1) throw new Error(`Missing original value prototype predicate: ${local}`)
    return source.replace(declaration, 'export function hasPlainObjectPrototype(')
  }
  if (name !== '@deepseek-ai/dsh-settings' || !artifacts.includes(local)) return source
  const imports = /import \{ deepEqualJson, deepFreeze \} from (['"])@deepseek-ai\/dsh-util-values\1;?/g
  const predicate = /const proto(?:: unknown)? = Object\.getPrototypeOf\(value\);?\s+return proto === Object\.prototype \|\| proto === null;?/g
  if ([...source.matchAll(imports)].length !== 1 || [...source.matchAll(predicate)].length !== 1) throw new Error(`Missing original Settings value boundary: ${local}`)
  return source.replace(imports, "import { deepEqualJson, deepFreeze, hasPlainObjectPrototype } from '@deepseek-ai/dsh-util-values';")
    .replace(predicate, 'return hasPlainObjectPrototype(value);')
}
