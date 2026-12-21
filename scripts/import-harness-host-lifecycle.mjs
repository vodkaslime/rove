/** Preserve original registration ownership through Cordis service tracing. */
export function adaptHostLifecycle(name, local, source) {
  if (name === '@deepseek-ai/dsh-workspace'
    && ['src/entity.ts', 'lib/types/entity.js', 'lib/index.js'].includes(local)) {
    const declaration = /^const unchangedSentinel = .*new Error\(['"]workspace record unchanged \(internal sentinel\)['"]\);?$/gm
    if ([...source.matchAll(declaration)].length !== 1) throw new Error(`Missing Workspace sentinel in ${local}`)
    return source.replace(declaration, '$&\n// This private control-flow sentinel never reports a stack; release its importing Host.\nunchangedSentinel.stack = undefined;')
  }
  if (name !== '@deepseek-ai/dsh-client-file-upload'
    || !['src/index.ts', 'lib/types/index.js', 'lib/index.js'].includes(local)) return source
  let output = source
  const replace = (before, after) => {
    if (output.split(before).length !== 2) throw new Error(`Missing file-upload resolver ownership in ${local}: ${before}`)
    output = output.replace(before, after)
  }
  // Cordis traces callable fields when a service is read through another
  // Context. Compare the registration object, whose identity stays stable,
  // rather than a callback that the service proxy may have rebound.
  if (local.endsWith('.ts')) replace('private agentResolver: AgentResolver | undefined', 'private agentResolver: { resolve: AgentResolver } | undefined')
  replace('this.agentResolver = resolve', 'const registration = { resolve };\n    this.agentResolver = registration')
  replace('this.agentResolver === resolve', 'this.agentResolver === registration')
  replace('const resolver = this.agentResolver', 'const resolver = this.agentResolver?.resolve')
  return output
}
