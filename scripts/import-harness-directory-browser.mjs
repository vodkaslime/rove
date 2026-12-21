/** Let the original browser picker occupy the terminal frame's optional directory-flow slot. */
export function adaptDirectoryBrowser(name, local, source) {
  if (name !== '@deepseek-ai/dsh-client-ui-directory-picker-browse') return source
  const declaration = `
declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface SlotMap {
    /** Replace the remote workspace directory chooser. Receives open/busy state and the original DirectoryFlowOwnerProps callbacks; exists while Rove's terminal frame is mounted. The shipped browser performs Host directory browsing. */
    'rove.workspace.directoryFlow': { kind: 'single'; scope: 'root'; owner: import('@deepseek-ai/dsh-client-ui-workspace/client').DirectoryFlowOwnerProps }
  }
}
`
  if (local === 'lib/types/client/index.d.ts') return source + declaration
  if (!['src/client/index.ts', 'lib/types/client/index.js', 'lib/client.js'].includes(local)) return source
  const marker = /ctx\.slots\.inject\((['"])conversation\.hero\.workspace\.directoryFlow\1,/
  if (!marker.test(source)) throw new Error(`Missing directory-flow registration in ${local}`)
  const output = source.replace(marker, match => `ctx.slots.inject('rove.workspace.directoryFlow', () => ctx.slots.register({
    name: 'rove.workspace.directoryFlow', inject: injected,
  }, BrowseDirectoryFlow));
  ${match}`)
  return local.endsWith('.ts') ? output + declaration : output
}
