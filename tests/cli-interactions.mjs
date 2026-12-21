/** Real interactive CLI and model transport; the same journeys accept an installed entry. */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readdir, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import { stripVTControlCharacters } from 'node:util'

export const questions = [
  { id: 'target', question: 'Where should the module run?', options: [{ label: 'Workspace (Recommended)', description: 'Keep the module in the project.' }, { label: 'Temporary' }] },
  { id: 'signals', question: 'Which signals?', multi_select: true, options: [{ label: 'CPU' }, { label: 'Memory' }] },
  { id: 'name', question: 'What should it be called?' },
  { id: 'optional', question: 'Any optional constraints?' },
]
export const plan = '# CLI workspace monitor\n\nInspect terminal output, create the monitoring module, then verify updates and disposal.'

export async function cliInteractions(t, options = {}) {
  const root = options.root ?? await mkdtemp(join(tmpdir(), 'rove-cli-interactions-'))
  const temporary = join(root, 'temporary'); await mkdir(temporary, { recursive: true })
  const requests = [], connections = [], pending = []
  let callId = 0
  const server = createServer(async (request, response) => {
    let text = ''; for await (const chunk of request) text += chunk
    const body = JSON.parse(text); requests.push(body)
    connections.push({ path: request.url, authorization: request.headers.authorization })
    const calls = body.tools?.length ? pending.shift() : undefined
    const message = calls ? { tool_calls: calls.map(({ name, args }, index) => ({ index, id: `interaction-${++callId}`, type: 'function', function: { name, arguments: JSON.stringify(args) } })) }
      : { content: 'INTERACTION_DONE' }
    const chunk = (delta, finish_reason) => `data: ${JSON.stringify({ id: 'cli-fixture', object: 'chat.completion.chunk', created: 1, model: 'fixture', choices: [{ index: 0, delta, finish_reason }] })}\n\n`
    response.writeHead(200, { 'content-type': 'text/event-stream' })
    response.end(chunk({ role: 'assistant', ...message }, null) + chunk({}, calls ? 'tool_calls' : 'stop') + 'data: [DONE]\n\n')
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  let child, ended, exitState
  t.after(async () => {
    if (child && !exitState) child.kill('SIGTERM')
    await ended
    server.closeAllConnections(); await new Promise(resolve => server.close(resolve))
    if (!options.root) await rm(root, { recursive: true, force: true })
  })
  const baseURL = `http://127.0.0.1:${server.address().port}/v1`
  const env = { ...process.env, ROVE_WORKSPACE: root, TMPDIR: temporary, ROVE_MODEL: 'fixture', ROVE_PROVIDER: 'fixture',
    ROVE_API_KEY: 'interactive-fixture-key', ROVE_BASE_URL: baseURL }
  for (const key of ['ROVE_SESSION_ID', 'ROVE_DATA_HOME', 'ROVE_SETTINGS_PATH', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_CONFIG', 'ROVE_CONFIG_PATCH']) delete env[key]
  Object.assign(env, await options.prepare?.({ root, baseURL }), options.env)
  for (const key of Object.keys(env)) if (env[key] == null) delete env[key]
  if (options.sessionId) env.ROVE_SESSION_ID = options.sessionId
  const entry = options.cli ?? process.env.ROVE_INTERACTIVE_CLI ?? fileURLToPath(new URL('../apps/cli/dist/main.js', import.meta.url))
  let rawOutput = ''
  const output = () => stripVTControlCharacters(rawOutput).replaceAll('\r', '')
  child = options.pty
    ? createRequire(entry)('node-pty').spawn(options.node ?? process.execPath, [entry], { cwd: root, env, name: 'xterm-256color', cols: 100, rows: 30 })
    : spawn(options.node ?? process.execPath, [entry], { cwd: root, env, stdio: ['pipe', 'pipe', 'pipe'] })
  ended = new Promise((resolve, reject) => {
    const finish = (code, signal) => { exitState = { code, signal }; resolve(exitState) }
    if (options.pty) {
      child.onData(data => { rawOutput += data })
      child.onExit(({ exitCode, signal }) => finish(exitCode, signal || null))
    } else {
      child.stdout.on('data', data => { rawOutput += data }); child.stderr.on('data', data => { rawOutput += data })
      child.once('error', reject); child.once('close', finish)
    }
  })
  const write = text => options.pty ? child.write(text) : child.stdin.write(text)
  const until = async (text, after = 0) => {
    const deadline = Date.now() + 15000
    while (!output().slice(after).includes(text)) {
      if (exitState || Date.now() > deadline) throw new Error(`Missing ${text}: ${output()}`)
      await delay(20)
    }
  }
  if (!options.startupFailure) await until('Type /help')
  return {
    root, requests, connections, until, ended, sessionId: /Session: (.+)/.exec(output())?.[1],
    get output() { return output() },
    send(line) { const cursor = output().length; write(`${line}\n`); return cursor },
    interrupt() { write('\x03') },
    endInput() { if (options.pty) write('\x04'); else child.stdin.end() },
    call(name, args) { pending.push([{ name, args }]) },
    ask(items = questions) { pending.push([{ name: 'ask_user_question', args: { questions: items } }]) },
    async exit() {
      write('/quit\n')
      assert.deepEqual(await ended, { code: 0, signal: null }, output())
      assert.deepEqual((await readdir(temporary)).filter(name => name.startsWith('rove-composition-')), [])
    },
  }
}

export const lastTool = fixture => fixture.requests.at(-1).messages.findLast(row => row.role === 'tool')
export const planning = fixture => /You are in plan mode\./.test(JSON.stringify(fixture.requests.at(-1).messages.filter(row => row.role === 'system')))
