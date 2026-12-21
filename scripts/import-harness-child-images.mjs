/** Connect child image intake to the original Subagent prompt and submission retirement. */
export function adaptChildImages(name, local, source) {
  if (!['@deepseek-ai/dsh-api-session-controller', '@deepseek-ai/dsh-client-ui-conversation'].includes(name)) return source
  let output = source
  const replace = (pattern, replacement, count = 1) => {
    const matches = typeof pattern === 'string' ? output.split(pattern).length - 1 : [...output.matchAll(pattern)].length
    if (matches !== count) throw new Error(`Missing original child image integration point in ${name}/${local}: ${String(pattern)} (${matches})`)
    output = typeof pattern === 'string' ? output.replaceAll(pattern, replacement) : output.replace(pattern, replacement)
  }
  if (name === '@deepseek-ai/dsh-api-session-controller') {
    if (['src/client/sessions/session.ts', 'lib/types/client/sessions/session.js', 'lib/client.js'].includes(local)) {
      replace(/(this\.remote\.subagents\.prompt\(\{\s*requestId: )randomUUID\(\)/g, '$1requestId ?? randomUUID()')
    }
    return output
  }
  const bundle = local === 'lib/client.js'
  if (['src/client/service.ts', 'lib/types/client/service.js'].includes(local) || bundle) {
    replace(/(?:const snapshot = session\.getSnapshot\(\);?\s*)?if \((?:snapshot|session\.getSnapshot\(\))\.subagent !== null\) \{[\s\S]*?\n\s*\}\s*(?=let finishRetirement)/g, '')
    if (!bundle) replace('function isImageMediaType(', 'export function isImageMediaType(')
  }
  if (local === 'lib/types/client/service.d.ts') {
    output += '\n/** Whether a browser MIME selects the original image draft path. */\nexport declare function isImageMediaType(value: string): boolean;\n'
  }
  if (['src/client/apply.ts', 'lib/types/client/apply.js'].includes(local) || bundle) {
    if (!bundle) replace('ConversationController, UnsupportedImageMediaTypeError }', 'ConversationController, UnsupportedImageMediaTypeError, isImageMediaType }')
    replace(/if \(sessions\.binding\(sessionId\) === (?:undefined|void 0)\)\s*return t\(['"]file.sessionUnavailable['"]\);?/g, `const binding = sessions.binding(sessionId);
          if (binding === undefined) return t('file.sessionUnavailable');
          if (binding.session.getSnapshot().subagent !== null && files.some(file => !isImageMediaType(file.type))) return t('file.childImagesOnly');`)
  }
  if (['src/client/skeleton/InputBar.tsx', 'lib/types/client/skeleton/InputBar.js'].includes(local) || bundle) {
    replace(/if \(subagent !== null \|\| addFiles === (?:undefined|void 0) \|\| files.length === 0\)\s*return;?/g,
      'if (locked || machineBusy || (subagent !== null && !continuable) || addFiles === undefined || files.length === 0) return;')
    replace(/\[\s*subagent,\s*addFiles,\s*attachments,\s*imageLimits,\s*showToast,\s*t\s*\]/g,
      '[subagent, continuable, locked, machineBusy, addFiles, attachments, imageLimits, showToast, t]')
    replace('const canAcceptDrop = subagent === null &&', 'const canAcceptDrop = (subagent === null || continuable) &&')
    replace(/subagent !== null \|\| locked \|\| machineBusy \|\| addFiles === (?:undefined|void 0)/g,
      '(subagent !== null && !continuable) || locked || machineBusy || addFiles === undefined')
    replace(/t\(['"]file.attach['"]\)/g, "t(subagent === null ? 'file.attach' : 'image.attach')", 2)
    replace(/t\(['"]file.pick['"]\)/g, "t(subagent === null ? 'file.pick' : 'image.pick')")
    if (local.endsWith('.tsx')) {
      replace('disabled={subagent !== null}', "disabled={!canAcceptDrop}\n              accept={subagent === null ? undefined : imageLimits?.mediaTypes.join(',')}")
    } else {
      replace('disabled: subagent !== null,', "disabled: !canAcceptDrop,\n              accept: subagent === null ? undefined : imageLimits?.mediaTypes.join(','),")
    }
  }
  if (['src/client/locales.ts', 'lib/types/client/locales.js'].includes(local) || bundle) {
    replace(/(['"]image.pending['"]: ['"]Pending images['"],)/g, `$1
      'image.attach': 'Attach images',
      'image.pick': 'Choose images',
      'file.childImagesOnly': 'Subagent conversations currently accept images only.',`)
    replace(/(['"]image.pending['"]: ['"]待发送图片['"],)/g, `$1
      'image.attach': '添加图片',
      'image.pick': '选择图片',
      'file.childImagesOnly': '子智能体对话目前仅支持图片附件。',`)
  }
  if (local === 'lib/types/client/locales.d.ts') {
    replace("'image.pending': string;", "'image.pending': string;\n    'image.attach': string;\n    'image.pick': string;\n    'file.childImagesOnly': string;", 2)
  }
  return output
}
