/** Connect the original Skill registry invalidation to its original Client cache. */
export function adaptSkills(name, local, source) {
  let output = source
  const replace = (pattern, replacement) => {
    const matches = typeof pattern === 'string' ? output.split(pattern).length - 1 : [...output.matchAll(pattern)].length
    if (matches !== 1) throw new Error(`Missing original Skill integration point in ${name}/${local}: ${String(pattern)} (${matches})`)
    output = typeof pattern === 'string' ? output.replaceAll(pattern, replacement) : output.replace(pattern, replacement)
  }
  if (name === '@deepseek-ai/dsh-api-remotes') {
    if (['src/remote-events.ts', 'lib/types/remote-events.d.ts'].includes(local)) {
      // Type-only consumption of the owning registry's unchanged event signature.
      output = "import type {} from '@deepseek-ai/dsh-skill'\n" + output
    }
    if (['src/remote-events.ts', 'lib/types/remote-events.js', 'lib/index.js'].includes(local)) {
      replace(/\{\s*event: ['"]commands\/change['"],\s*mode: ['"]emit['"]\s*\},/g,
        "$&\n  { event: 'skills/change', mode: 'emit' },")
    }
    if (local === 'lib/types/remote-events.d.ts') {
      replace('    readonly event: "commands/change";\n    readonly mode: "emit";', '    readonly event: "commands/change";\n    readonly mode: "emit";\n}, {\n    readonly event: "skills/change";\n    readonly mode: "emit";')
    }
  }
  if (name === '@deepseek-ai/dsh-client-ui-skill' && ['src/client/index.ts', 'lib/types/client/index.js', 'lib/client.js'].includes(local)) {
    replace(/ctx\.remote\.\$on\(['"]agent-preset\/selected['"], invalidate\);?/g,
      "$&\n  ctx.remote.$on('skills/change', clearAll);")
    if (local === 'src/client/index.ts') {
      replace('connection/reset clears everything — the host', 'skills/change and connection/reset clear everything — the host')
    }
  }
  return output
}
