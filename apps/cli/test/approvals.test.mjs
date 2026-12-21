import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'

// Real stdin must answer while the ordinary readline loop awaits an Agent turn.
test('CLI permission command and approval controls remain responsive during a running turn', { timeout: 20000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-cli-approval-'))
  let step = 0
  const server = createServer(async (request, response) => {
    let body = ''; for await (const chunk of request) body += chunk
    const message = ++step === 1 ? { tool_calls: [{ id: 'write-denied', type: 'function', function: { name: 'write', arguments: JSON.stringify({ file_path: 'result.txt', content: 'approved through stdin' }) } }] }
      : step === 2 ? { tool_calls: [{ id: 'write-escalated', type: 'function', function: { name: 'write', arguments: JSON.stringify({ file_path: 'result.txt', content: 'approved through stdin', sandbox_permissions: 'workspace-write', justification: 'Create result.txt after the read-only denial.' }) } }] }
      : { content: 'CLI approval completed.' }
    response.writeHead(200, { 'content-type': 'text/event-stream' })
    response.end(`data: ${JSON.stringify({ id: 'completion', object: 'chat.completion.chunk', created: 0, model: 'fixture', choices: [{ index: 0, delta: message, finish_reason: null }] })}\n\ndata: ${JSON.stringify({ id: 'completion', object: 'chat.completion.chunk', created: 0, model: 'fixture', choices: [{ index: 0, delta: {}, finish_reason: message.tool_calls ? 'tool_calls' : 'stop' }] })}\n\ndata: [DONE]\n\n`)
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const child = spawn(process.execPath, [process.env.ROVE_INTERACTIVE_CLI ?? new URL('../dist/main.js', import.meta.url).pathname], { cwd: root, env: { ...process.env, ROVE_WORKSPACE: root, ROVE_MODEL: 'fixture', ROVE_BASE_URL: `http://127.0.0.1:${server.address().port}` }, stdio: ['pipe', 'pipe', 'pipe'] })
  let output = ''
  child.stdout.on('data', data => { output += data })
  child.stderr.on('data', data => { output += data })
  const ended = new Promise(resolve => child.once('close', resolve))
  const until = async text => {
    const deadline = Date.now() + 8000
    while (!output.includes(text)) {
      if (child.exitCode !== null || Date.now() > deadline) throw new Error(`Missing ${text}: ${output}`)
      await delay(20)
    }
  }
  try {
    await until('Type /help')
    child.stdin.write('/permission read-only\n')
    await until('preset read-only')
    child.stdin.write('Create result.txt\n')
    await until('/allow approval-1')
    child.stdin.write('/allow approval-1\n')
    await until('CLI approval completed.')
    assert.equal(await readFile(join(root, 'result.txt'), 'utf8'), 'approved through stdin')
    assert.match(output, /approval-1: allowed-once/)
    child.stdin.write('/quit\n')
    assert.equal(await ended, 0)
  } finally {
    if (child.exitCode === null) child.kill('SIGTERM')
    await ended
    server.closeAllConnections(); await new Promise(resolve => server.close(resolve))
    await rm(root, { recursive: true, force: true })
  }
})
