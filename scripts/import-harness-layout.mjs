/** Original Layout owns state and root declarations; deployments contribute a frame. */
export function adaptLayout(name, local, source) {
  if (name !== '@deepseek-ai/dsh-client-ui-layout') return source
  let output = source
  const replace = (pattern, replacement, count = 1) => {
    const matches = typeof pattern === 'string' ? output.split(pattern).length - 1 : [...output.matchAll(pattern)].length
    if (matches !== count) throw new Error(`Missing original Layout integration point in ${local}: ${String(pattern)} (${matches})`)
    output = typeof pattern === 'string' ? output.replaceAll(pattern, replacement) : output.replace(pattern, replacement)
  }
  if (['src/client/index.ts', 'lib/types/client/index.d.ts'].includes(local)) {
    output += `
/** Frame share owned by the original Layout root and its one store. */
export type LayoutFrameOwnerProps = import('./AppFrame.js').AppFrameProps
declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface SlotMap {
    /** Replace the visual frame while retaining original Layout navigation, geometry and theme ownership. */
    'layout.frame': { kind: 'single'; scope: 'root'; owner: { frame: LayoutFrameOwnerProps } }
  }
}
`
  }
  if (['src/client/index.ts', 'lib/types/client/index.js', 'lib/client.js'].includes(local)) {
    const typed = local.endsWith('.ts')
    if (local !== 'lib/client.js') output = `import { createElement } from 'react'\n` + output
    const element = local === 'lib/client.js' ? 'react.createElement' : 'createElement'
    replace(/(['"]sidebar['"]: \{\s*kind: ['"]single['"],\s*scope: ['"]root['"],?\s*\},)/g,
      `'layout.frame': { kind: 'single', scope: 'root' },\n        $1`)
    replace(/\}, AppFrame\);?/g,
      `}, (props${typed ? ": import('./AppFrame.tsx').AppFrameProps & import('@deepseek-ai/dsh-client-ui-slots').PropsRenderSlots<'layout.frame'>" : ''}) => props.renderSlot('layout.frame', { frame: props }));
    const disposeFrame = ctx.inject(['uiSession'], scope => scope.slots.inject('layout.frame', () => scope.slots.register({ name: 'layout.frame' },
      (props${typed ? ': { frame: LayoutFrameOwnerProps }' : ''}) => ${element}(AppFrame, props.frame)))).dispose;`)
    replace(/disposeRegistration\(\);?/g, 'disposeFrame();\n      disposeRegistration();')
  }
  return output
}
