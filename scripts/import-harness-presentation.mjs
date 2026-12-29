/** Share original presentation helpers with the lifetime of their owning plugins. */
export function adaptPresentation(name, local, source) {
  if (name === '@deepseek-ai/dsh-client-ui-sidebar-documentpreview') return adaptPdfPresentation(local, source)
  const definition = {
    '@deepseek-ai/dsh-client-ui-chat': {
      service: 'chatPresentation', type: 'ChatPresentation',
      helpers: { ContextMessageNodeView: './chat/MessageItem', AssistantNodeView: './chat/AssistantNodeView', commandOf: './chat/ApprovalCommand' },
    },
    '@deepseek-ai/dsh-client-ui-tool': {
      service: 'toolPresentation', type: 'ToolPresentation',
      helpers: { ToolRow: './tool/components/ToolRow', toolRowModel: './tool/models/tool-call-model', parsedToolCall: './tool/models/raw-tool-call' },
    },
  }[name]
  if (!definition) return source
  const { service, type, helpers } = definition
  if (['src/client/index.ts', 'lib/types/client/index.d.ts'].includes(local)) {
    return source + `
/** Original presentation functions; availability follows the owning plugin. */
export interface ${type} {
${Object.entries(helpers).map(([symbol, path]) => `  ${symbol}: typeof import('${path}.js').${symbol}`).join('\n')}
}
declare module '@deepseek-ai/cordis' {
  interface Context { ${service}: ${type} }
}
`
  }
  if (!['src/client/apply.ts', 'lib/types/client/apply.js', 'lib/client.js'].includes(local)) return source
  let output = source
  if (local === 'lib/client.js') {
    for (const symbol of Object.keys(helpers)) {
      if (!new RegExp(`(?:function ${symbol}\\(|const ${symbol} =)`).test(source)) {
        throw new Error(`Missing original presentation helper ${name}: ${symbol}`)
      }
    }
  } else {
    output = Object.entries(helpers).map(([symbol, path]) => `import { ${symbol} } from '${path}.js'\n`).join('') + output
  }
  const marker = /function apply\(ctx(?:: (?:ClientContext|Context))?\)(?:: void)? \{/g
  if ([...output.matchAll(marker)].length !== 1) throw new Error(`Missing original presentation owner: ${name}/${local}`)
  return output.replace(marker, match => `${match}\n  ctx.provide('${service}', { ${Object.keys(helpers).join(', ')} });`)
}

/** Share the already bundled PDF engine without another parser, Worker payload or loader. */
function adaptPdfPresentation(local, source) {
  const files = ['src/client/index.ts', 'lib/types/client/index.js', 'lib/types/client/index.d.ts', 'lib/client.js']
  if (!files.includes(local)) return source
  let output = source
  if (local.endsWith('.ts')) output += `
/** Original PDF rendering functions. Callers own their bytes, abort signal and disposal. */
export interface PdfPresentation {
  openPdf: typeof import('./pdf/runtime.js').openPdf
  renderPdfPage: typeof import('./pdf/document.js').renderPdfPage
}
export type { PdfDocument, PdfSession } from './pdf/document.js'
declare module '@deepseek-ai/cordis' {
  interface Context { pdfPresentation: PdfPresentation }
}
`
  if (local.endsWith('.d.ts')) return output
  if (local === 'lib/client.js') {
    for (const symbol of ['openPdf', 'renderPdfPage']) {
      if (!new RegExp(`function ${symbol}\\(`).test(source)) throw new Error(`Missing original PDF helper: ${symbol}`)
    }
  } else output = "import { openPdf } from './pdf/runtime.js'\nimport { renderPdfPage } from './pdf/document.js'\n" + output
  const marker = /function apply\(ctx(?:: (?:ClientContext|Context))?\)(?:: void)? \{/g
  if ([...output.matchAll(marker)].length !== 1) throw new Error(`Missing original PDF presentation owner: ${local}`)
  return output.replace(marker, match => `${match}\n  ctx.provide('pdfPresentation', { openPdf, renderPdfPage });`)
}
