/** Keep live Slot discovery navigable within the original tool-result budget. */
export function adaptSlotInspection(name, local, source) {
  if (name !== '@deepseek-ai/dsh-cordis-client-runner'
    || !['src/client/providers.ts', 'lib/types/client/providers.js', 'lib/client.js'].includes(local)) return source
  const replace = (pattern, replacement) => {
    const count = typeof pattern === 'string' ? source.split(pattern).length - 1 : [...source.matchAll(pattern)].length
    if (count !== 1) throw new Error(`Missing Slot inspection integration in ${local}: ${pattern} (${count})`)
    source = source.replace(pattern, replacement)
  }
  replace('Compact purpose/topology trees.',
    'One level of live Slot topology. Query root with a returned name to descend; childCount counts unexpanded direct children.')
  replace('Progressive live Slot inspection: compact purpose/topology trees plus one exact Slot contract.',
    'Progressive live Slot inspection: one topology level per query plus one exact Slot contract.')
  replace('Return compact live Slot trees for navigation.',
    'Return live roots and their immediate children. Query root with a returned child name to descend.')
  const typed = local.endsWith('.ts')
  replace(/function compactSlotTree\(node(?:: LiveSlotNode)?\)(?:: JsonValue)? \{[\s\S]*?\n[ \t]*\}(?=\s*function inspectLiveSlot)/g,
    `function compactSlotTree(node${typed ? ': LiveSlotNode' : ''})${typed ? ': JsonValue' : ''} {
  return {
    name: node.name,
    kind: node.kind,
    scope: node.scope,
    children: node.children.map(child => ({
      name: child.name,
      kind: child.kind,
      scope: child.scope,
      childCount: child.children.length,
    })),
  }
}`)
  return source
}
