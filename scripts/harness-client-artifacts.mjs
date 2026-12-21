/** Reuse immutable per-plugin responses during the original registry's incremental composition. */
export function adaptClientArtifacts(packageName, local, input) {
  if (packageName !== '@deepseek-ai/dsh-client-modules' || !['src/index.ts', 'lib/types/index.js', 'lib/index.js'].includes(local)) return input
  let output = input
  const typed = local === 'src/index.ts'
  const replace = (pattern, replacement, label) => {
    let count = 0
    output = output.replace(pattern, (...args) => { count++; return typeof replacement === 'function' ? replacement(...args) : replacement })
    if (count !== 1) throw new Error(`Client artifact adaptation expected one ${label} in ${local}, found ${count}`)
  }
  replace(/function newlineCount\(value(?:: string)?\)(?:: number)? \{[\s\S]*?\n\}/g, `function newlineCount(value${typed ? ': string' : ''})${typed ? ': number' : ''} {
  let count = 0
  for (let offset = value.indexOf('\\n'); offset !== -1; offset = value.indexOf('\\n', offset + 1)) count++
  return count
}`, 'line counter')
  replace(/const mappings = Array\.from\(\{ length: newlineCount\(source\) \}, \(_, index\) => index === 0 \? ['"]AAAA['"] : ['"]AACA['"]\)\s*\.join\(['"];['"]\);?/g,
    "const lines = newlineCount(source);\n  const mappings = lines === 0 ? '' : 'AAAA' + ';AACA'.repeat(lines - 1);", 'identity map')
  replace(/function buildCombo\(records(?:: readonly WebPluginRecord\[\])?, revision(?:\?: string)?\)(?:: ComboArtifact)? \{/g,
    signature => `// A record owns immutable bytes until rebuilt() replaces its revision.
// Weak keys release artifacts when their Loader source or registry is disposed.
const singleArtifacts = new WeakMap${typed ? '<WebPluginRecord, ComboArtifact>' : ''}()
${signature}
  const single = revision !== undefined && records.length === 1 ? records[0] : undefined
  const cached = single === undefined ? undefined : singleArtifacts.get(single)
  if (cached !== undefined && cached.rev === revision) return cached`, 'combo entry')
  replace(/(const sourceMapUrl = comboUrl\(entries, rev, true\);?\s*)return (\{[\s\S]*?\});?\s*\n\}/g,
    (_all, prefix, artifact) => `${prefix}const artifact = ${artifact};\n  if (single !== undefined) singleArtifacts.set(single, artifact)\n  return artifact\n}`, 'combo result')
  return output
}
