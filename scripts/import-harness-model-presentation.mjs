/** A styling boundary on the original Models section, including its error state. */
export function adaptModelPresentation(name, local, source) {
  if (name !== '@deepseek-ai/dsh-client-ui-settings-models') return source
  const replace = (pattern, replacement, expected = 1) => {
    const count = [...source.matchAll(pattern)].length
    if (count !== expected) throw new Error(`Missing Models presentation hook in ${local}: ${count}/${expected}`)
    source = source.replace(pattern, replacement)
  }
  if (local === 'src/client/ModelsSection.tsx') {
    replace(/<div className=\{styles\['section'\]\}>/g, '<div className={styles[\'section\']} data-rove-models="">', 2)
  } else if (local === 'lib/types/client/ModelsSection.js' || local === 'lib/client.js') {
    replace(/className: (?:styles|ModelsSection_module_css_default)\[['"]section['"]\]/g, '$&, "data-rove-models": ""', 2)
  }
  return source
}
