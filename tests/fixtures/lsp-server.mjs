/** Controlled language server using the real JSON-RPC framing and cancellation library. */
import { appendFileSync, existsSync, writeFileSync } from 'node:fs'
import { createMessageConnection, StreamMessageReader, StreamMessageWriter, ResponseError } from 'vscode-jsonrpc/node.js'

const log = entry => appendFileSync(process.env.ROVE_LSP_LOG, JSON.stringify({ ...entry, pid: process.pid }) + '\n')
log({ event: 'started', cwd: process.cwd() })
process.on('exit', code => log({ event: 'exit', code }))
const connection = createMessageConnection(new StreamMessageReader(process.stdin), new StreamMessageWriter(process.stdout))
const documents = new Map()
const range = line => ({ start: { line, character: 0 }, end: { line, character: 6 } })
connection.onRequest('initialize', params => {
  log({ event: 'initialize', params })
  return { capabilities: { positionEncoding: 'utf-16', textDocumentSync: 1, definitionProvider: true,
    referencesProvider: true, implementationProvider: true, hoverProvider: true } }
})
connection.onNotification('textDocument/didOpen', params => {
  documents.set(params.textDocument.uri, params.textDocument.text)
  log({ event: 'open', text: params.textDocument.text, uri: params.textDocument.uri })
})
connection.onNotification('textDocument/didClose', params => {
  documents.delete(params.textDocument.uri)
  log({ event: 'close', uri: params.textDocument.uri })
})
for (const method of ['definition', 'references', 'implementation', 'hover']) {
  connection.onRequest(`textDocument/${method}`, async (params, token) => {
    const text = documents.get(params.textDocument.uri) ?? ''
    log({ event: 'query', method, params })
    if (text.includes('LSP_WAIT') || text.includes('LSP_IGNORE_CANCEL')) {
      await new Promise((resolve, reject) => token.onCancellationRequested(() => {
        log({ event: 'cancelled', method })
        if (!text.includes('LSP_IGNORE_CANCEL')) reject(new ResponseError(-32800, 'Fixture request cancelled'))
      }))
    }
    if (text.includes('LSP_FAIL')) throw new ResponseError(-32000, 'Fixture language server refused the query')
    if (text.includes('LSP_CRASH_ONCE') && !existsSync(process.env.ROVE_LSP_CRASH_MARKER)) {
      writeFileSync(process.env.ROVE_LSP_CRASH_MARKER, 'crashed')
      process.exit(7)
    }
    if (text.includes('LSP_MALFORMED')) return { invalid: true }
    if (text.includes('LSP_EMPTY')) return method === 'hover' ? null : []
    if (text.includes('LSP_APPLY_EDIT')) {
      try {
        const result = await connection.sendRequest('workspace/applyEdit', { edit: { changes: {
          [params.textDocument.uri]: [{ range: range(0), newText: 'unexpected mutation' }],
        } } })
        log({ event: 'edit-response', result })
      } catch (error) {
        log({ event: 'edit-rejected', error: error.message })
      }
    }
    if (method === 'hover') return { contents: { kind: 'markdown', value: `Current source: ${text.trim()}` }, range: range(0) }
    return (method === 'references' ? [0, 1] : [0]).map(line => ({ uri: params.textDocument.uri, range: range(line) }))
  })
}
connection.onRequest('shutdown', async () => {
  log({ event: 'shutdown' })
  if (process.env.ROVE_LSP_IGNORE_SHUTDOWN === '1') await new Promise(() => {})
  return null
})
connection.onNotification('exit', () => process.exit(0))
connection.onClose(() => process.exit(0))
connection.listen()
