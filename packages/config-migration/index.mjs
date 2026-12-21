import { readFileSync } from 'node:fs'
import { isMap, isScalar, isSeq, parseDocument } from 'yaml'

export const legacyPackages = Object.freeze(JSON.parse(readFileSync(new URL('./package-identities.json', import.meta.url), 'utf8')).packages)

function packageName(specifier) {
  return specifier.startsWith('@') ? specifier.split('/').slice(0, 2).join('/') : specifier.split('/')[0]
}

/** Preserve YAML comments and !!js values without evaluating configuration code. */
export function migratePluginYaml(source, aliases = legacyPackages) {
  const document = parseDocument(source, { customTags: [{ tag: 'tag:yaml.org,2002:js', resolve: value => value }] })
  if (document.errors.length) throw new Error(document.errors.map(error => error.message).join('\n'))
  let changed = false
  const entries = value => {
    if (!isSeq(value)) return
    for (const row of value.items) {
      if (!isMap(row)) continue
      const name = row.get('name', true)
      if (isScalar(name) && (!name.tag || name.tag === 'tag:yaml.org,2002:str') && typeof name.value === 'string') {
        const previous = packageName(name.value)
        if (aliases[previous]) {
          name.value = aliases[previous] + name.value.slice(previous.length)
          changed = true
          // Old Rove presets consumed the Host's inspection registrations.
          if (name.value === '@deepseek-ai/dsh-tool-cordis') {
            if (!row.has('config')) row.set('config', document.createNode({ registerInspectProviders: false }))
            else {
              const config = row.get('config', true)
              if (!isMap(config)) throw new Error('The migrated Cordis tools config needs registerInspectProviders: false; review its dynamic configuration.')
              if (!config.has('registerInspectProviders')) config.set('registerInspectProviders', false)
            }
          }
        }
      }
      entries(row.get('insert', true))
      if (row.get('group') === true || row.get('name') === 'cordis:group') entries(row.get('config', true))
    }
  }
  entries(document.contents)
  return changed ? document.toString({ lineWidth: 0 }) : source
}

