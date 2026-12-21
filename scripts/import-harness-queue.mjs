/** Extend the original queue text edit without replacing its admission or ownership. */
export function adaptQueue(name, local, source) {
  if (!['@deepseek-ai/dsh-api-session-controller', '@deepseek-ai/dsh-client-ui-conversation'].includes(name)) return source
  let output = source
  const replace = (pattern, replacement) => {
    const matches = typeof pattern === 'string' ? output.split(pattern).length - 1 : [...output.matchAll(pattern)].length
    if (matches !== 1) throw new Error(`Missing original queue integration point in ${name}/${local}: ${String(pattern)} (${matches})`)
    output = typeof pattern === 'string' ? output.replaceAll(pattern, replacement) : output.replace(pattern, replacement)
  }
  const editingStyles = classes => `
${classes.row}:has(${classes.editor}) { display: grid; grid-template-columns: minmax(0, 1fr) auto; height: auto; padding-block: 8px; row-gap: 6px; }
${classes.row}:has(${classes.editor}) > ${classes.lead} { display: none; }
${classes.row}:has(${classes.editor}) > ${classes.attachments} { grid-column: 1 / -1; max-width: 100%; }
`
  if (name === '@deepseek-ai/dsh-client-ui-conversation') {
    if (['src/client/queue/QueueDock.module.css', 'lib/types/client/queue/QueueDock.module.css'].includes(local)) {
      output += editingStyles({ row: '.row', editor: '.editor', lead: '.lead', attachments: '.attachments' })
    }
    if (local === 'lib/client.js') {
      const classes = output.match(/var QueueDock_module_css_default = (\{[\s\S]*?\});/)
      if (!classes) throw new Error('Missing original queue CSS module identities')
      const selectors = Object.fromEntries(Object.entries(JSON.parse(classes[1])).map(([key, value]) => [key, `.${value}`]))
      replace(/(const css\$\d+ = )("(?:\\.|[^"\\])*")(;\s+const tagId\$\d+ = "@deepseek-ai\/dsh-client-ui-conversation\/QueueDock.module.css";)/g,
        (_match, prefix, css, suffix) => prefix + JSON.stringify(JSON.parse(css) + editingStyles(selectors)) + suffix)
    }
  }
  if (name === '@deepseek-ai/dsh-api-session-controller') {
    if (['src/types.ts', 'lib/types/types.d.ts'].includes(local)) {
      replace('Non-empty text-only replacement content.', 'Replacement text blocks; existing non-text blocks are retained. The resulting message must be nonempty.')
    }
    if (['src/commands.ts', 'lib/types/commands.js', 'lib/index.js'].includes(local)) {
      if (local === 'lib/index.js') {
        replace(/if \(!hasPromptContent\(request\.action\.content\)\) throw new RemoteError\("gateway\/bad-request", "queue edit content must include non-whitespace text", \{\}\);/g, '')
      } else {
        replace(/if \(!hasPromptContent\(request\.action\.content\)\) \{\s*throw new RemoteError\([\s\S]*?\)\s*;?\s*\}/g, '')
      }
      const typed = local.endsWith('.ts')
      replace(/case ['"]edit['"]:\s*agent\.inbox\.replace\(request\.itemId, freezeMessage(?:<UserMessage>)?\(\{\s*\.\.\.message,\s*content: \[\.\.\.request\.action\.content\],?\s*\}\)\)\s*;?\s*break;?/g, `case 'edit': {
        const content${typed ? ": UserMessage['content'][number][]" : ''} = [];
        let replaced = false;
        for (const block of message.content) {
          if (block.type !== 'text') content.push(block);
          else if (!replaced) {
            content.push(...request.action.content);
            replaced = true;
          }
        }
        if (!replaced) content.push(...request.action.content);
        if (!hasPromptContent(content)) {
          throw new RemoteError('gateway/bad-request', 'queue edit content must include non-whitespace text or retain an attachment', {});
        }
        agent.inbox.replace(request.itemId, freezeMessage${typed ? '<UserMessage>' : ''}({ ...message, content }));
        break;
      }`)
    }
    if (['src/client/sessions/queue-mirror.ts', 'lib/types/client/sessions/queue-mirror.js', 'lib/client.js'].includes(local)) {
      replace(/if \(!content\.every\(\(?block\)? => block\.type === ['"]text['"]\)\)\s+return null;?/g,
        "if (!content.every(block => block.type === 'text' || block.type === 'image' || block.type === 'file')) return null;")
      replace(/return content\.map\(\(?block\)? => block\.text\)\.join\(['"]['"]\);?/g,
        "return content.filter(block => block.type === 'text').map(block => block.text).join('');")
    }
  }
  if (name === '@deepseek-ai/dsh-client-ui-conversation' && ['src/client/queue/QueueDock.tsx', 'lib/types/client/queue/QueueDock.js', 'lib/client.js'].includes(local)) {
    replace(/if \(editing === null \|\| editing\.text\.trim\(\) === ['"]['"]\)\s+return;?/g,
      `if (editing === null) return;
    const row = queue.find(row => row.id === editing.id);
    if (row === undefined || (editing.text.trim() === '' && !row.content.some(block => block.type !== 'text'))) return;`)
    replace(/disabled(?:=\{|:)\s*busy !== null \|\| editing\.text\.trim\(\) === ['"]['"]/g,
      match => match.replace(/editing\.text\.trim\(\) === ['"]['"]/, "(editing.text.trim() === '' && attachments.length === 0)"))
    // Keep the existing image and file components mounted while editing text.
    if (local.endsWith('.tsx')) {
      replace(/(\{editing\?\.id === row\.id\s*\? \([\s\S]*?\n\s+\))\s*:\s*\(\s*<>\s*(\{attachments\.length > 0 && \([\s\S]*?\n\s+\)\})\s*(<span className=\{css\.preview\}>[\s\S]*?<\/span>)\s*<\/>\s*\)\}/g,
        '$2\n                $1 : ($3)}')
    } else if (local === 'lib/types/client/queue/QueueDock.js') {
      replace(/(editing\?\.id === row\.id\s*\? \([\s\S]*?\))\s*:\s*\(_jsxs\(_Fragment, \{ children: \[(attachments\.length > 0 && [\s\S]*?), (_jsx\("span", \{ className: css\.preview,[\s\S]*?\}\))\] \}\)\)/g,
        '$2, $1 : ($3)')
    } else {
      replace(/(editing\?\.id === row\.id \? [\s\S]*?) : \(0, react_jsx_runtime\.jsxs\)\(react_jsx_runtime\.Fragment, \{ children: \[(attachments\.length > 0 && [\s\S]*?), (\(0, react_jsx_runtime\.jsx\)\("span", \{\s+className: QueueDock_module_css_default\.preview,[\s\S]*?\}\))\] \}\)/g,
        '$2, $1 : $3')
    }
  }
  return output
}
