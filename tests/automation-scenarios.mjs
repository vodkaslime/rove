/** Real process fixtures using the original protocol clients and local model wire responses. */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { Readable, Writable } from 'node:stream'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import { JsonRpcLineTransport } from '../vendor/harness-sdk-protocol/lib/index.js'

const acpRequire = createRequire(new URL('../vendor/harness-acp/package.json', import.meta.url))
const acp = await import(pathToFileURL(acpRequire.resolve('@agentclientprotocol/sdk')).href)
const defaultCli = fileURLToPath(new URL('../apps/cli/dist/main.js', import.meta.url))
const hostSource = `return { inject: ['tools'], apply(ctx) {
  harness.registerTool(ctx, harness.defineTool({ name: 'protocol_value', description: 'Read the generated capability', parameters: {},
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
    async execute() { return 'generated capability worked' }
  }));
} }`

export async function until(read, message = 'Expected protocol activity') {
  const end = Date.now() + 15000
  for (;;) {
    const value = await read()
    if (value) return value
    if (Date.now() > end) throw new Error(message)
    await delay(20)
  }
}

function completion(response, message) {
  const chunk = (delta, finish_reason) => `data: ${JSON.stringify({ id: 'automation-fixture', object: 'chat.completion.chunk', created: 1, model: 'fixture', choices: [{ index: 0, delta, finish_reason }] })}\n\n`
  response.setHeader('content-type', 'text/event-stream')
  response.end(chunk({ role: 'assistant', ...message, ...(message.tool_calls ? { tool_calls: message.tool_calls.map((call, index) => ({ index, ...call })) } : {}) }, null)
    + chunk({}, message.tool_calls ? 'tool_calls' : 'stop') + 'data: [DONE]\n\n')
}

/** Start the built CLI, with a separate temp root proving launcher cleanup. */
export async function fixture(t, profile, options = {}) {
  const root = options.root ?? await mkdtemp(join(tmpdir(), 'rove-automation-'))
  const temporary = join(root, 'temporary')
  await mkdir(temporary, { recursive: true })
  const requests = [], connections = [], failures = []
  let hanging = false
  let hangClosed = false
  const model = createServer(async (req, res) => {
    try {
      let text = ''; for await (const chunk of req) text += chunk
      const body = JSON.parse(text); requests.push(body)
      connections.push({ path: req.url, authorization: req.headers.authorization })
      const marker = body.messages.findLastIndex(message => message.role === 'user' && JSON.stringify(message.content).includes('rove-automation:'))
      const command = JSON.stringify(body.messages[marker]?.content)
      const toolMessages = body.messages.slice(marker + 1).filter(message => message.role === 'tool')
      const result = id => toolMessages.find(message => message.tool_call_id === id)
      const tool = (id, name, args) => completion(res, { tool_calls: [{ id, type: 'function', function: { name, arguments: JSON.stringify(args) } }] })
      if (command.includes('hang')) {
        hanging = true
        res.once('close', () => { hangClosed = true })
        res.setHeader('content-type', 'text/event-stream'); res.flushHeaders()
        return
      }
      if (command.includes('build')) {
        assert.ok(body.tools.some(tool => tool.function.name === 'cordis_define'))
        assert.ok(body.tools.some(tool => tool.function.name === 'module_create'))
        if (!result('define')) return tool('define', 'cordis_define', { plugin: { kind: 'new', idPrefix: 'proto' }, name: 'Protocol capability', purpose: 'Exercise a real generated plugin over stdio', code: { host: hostSource } })
        const match = /Defined ([^/ ]+)\/([^ ]+)/.exec(result('define').content)
        assert.ok(match, result('define').content)
        const definition = { pluginId: match[1], packageId: match[2] }
        if (!result('run')) return tool('run', 'cordis_run', { pluginId: definition.pluginId, packageId: definition.packageId, mode: 'run' })
        if (!result('value')) return tool('value', 'protocol_value', {})
        assert.match(result('value').content, /generated capability worked/)
        if (!result('save')) return tool('save', 'module_create', { name: 'protocol-note', description: 'Saved from an external Agent', template: 'note' })
        assert.match(result('save').content, /active/)
        if (!result('draft')) return tool('draft', 'module_propose', { name: 'protocol-custom', description: 'Saved generated capability', summary: 'Register a tool through the original runner', source: hostSource, capabilities: ['tools'], baseDigest: null })
        assert.match(result('draft').content, /pending/)
      }
      if (command.includes('inspect')) {
        if (!result('inspect')) return tool('inspect', 'cordis_inspect_self', {})
        completion(res, { content: `inventory ${result('inspect').content}` }); return
      }
      if (command.includes('modules')) {
        if (!result('modules')) return tool('modules', 'module_list', {})
        completion(res, { content: `modules ${result('modules').content}` }); return
      }
      if (command.includes('permission')) {
        if (!result('bash')) return tool('bash', 'bash', { command: 'printf permitted', description: 'Exercise original ACP permission approval', sandbox_permissions: 'danger-full-access', justification: 'Verify the external permission client' })
        assert.match(result('bash').content, /permitted/)
      }
      if (command.includes('mcp')) {
        const name = body.tools.find(tool => /^mcp__.+__echo$/.test(tool.function.name))?.function.name
        assert.ok(name, 'ACP must mount the declared MCP server before Agent publication')
        if (!result('mcp')) return tool('mcp', name, { text: 'ACP_MCP_RESULT' })
        assert.match(result('mcp').content, /ACP_MCP_RESULT/)
      }
      completion(res, { content: 'automation completed' })
    } catch (error) { failures.push(error); completion(res, { content: `Fixture failed: ${String(error)}` }) }
  })
  await new Promise(resolve => model.listen(0, '127.0.0.1', resolve))
  const env = { ...process.env, ROVE_WORKSPACE: root, TMPDIR: temporary, ROVE_MODEL: 'fixture', ROVE_PROVIDER: 'fixture',
    ROVE_BASE_URL: `http://127.0.0.1:${model.address().port}/v1`, ROVE_API_KEY: 'automation-fixture-key', ROVE_IMAGE_INPUT: '1',
    ROVE_SESSION_ID: '', ROVE_DATA_HOME: '', ROVE_SETTINGS_PATH: '', ROVE_PLUGIN_PROFILE: '', ROVE_PLUGIN_CONFIG: '', ROVE_CONFIG_PATCH: '', ...options.env }
  try { Object.assign(env, await options.prepare?.({ root, baseURL: env.ROVE_BASE_URL })) }
  catch (error) {
    model.closeAllConnections(); await new Promise(resolve => model.close(resolve))
    if (!options.root) await rm(root, { recursive: true, force: true })
    throw error
  }
  for (const key of Object.keys(env)) if (env[key] == null || (key.startsWith('ROVE_') && !env[key])) delete env[key]
  const child = spawn(options.node ?? process.execPath, [options.cli ?? process.env.ROVE_AUTOMATION_CLI ?? defaultCli, '--profile', profile, ...options.args ?? []], { env, stdio: ['pipe', 'pipe', 'pipe'] })
  let stdout = '', stderr = ''
  child.stdout.on('data', data => { stdout += data }); child.stderr.on('data', data => { stderr += data })
  const ended = new Promise((resolve, reject) => { child.once('error', reject); child.once('close', (code, signal) => resolve({ code, signal })) })
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM')
    await ended
    model.closeAllConnections(); await new Promise(resolve => model.close(resolve))
    if (!options.root) await rm(root, { recursive: true, force: true })
  })
  return { root, temporary, child, ended, requests, connections, failures, get hanging() { return hanging }, get hangClosed() { return hangClosed }, get stdout() { return stdout }, get stderr() { return stderr },
    async cleanExit() {
      assert.deepEqual(await ended, { code: 0, signal: null }, stderr)
      assert.deepEqual((await readdir(temporary)).filter(name => name.startsWith('rove-composition-')), [], 'Root disposal must remove temporary composition')
      for (const line of stdout.trim().split('\n').filter(Boolean)) assert.equal(JSON.parse(line).jsonrpc, '2.0')
      assert.deepEqual(failures, [])
    } }
}

export function sdkClient(f) {
  const notifications = []
  const transport = new JsonRpcLineTransport(f.child.stdout, f.child.stdin)
  transport.onNotification((method, params) => { notifications.push({ method, params }) })
  transport.start()
  return { transport, notifications,
    async prompt(sessionId, text) {
      const start = notifications.length
      const result = await transport.request('session/prompt', { sessionId, contentBlocks: [{ type: 'text', text: `rove-automation:${text}` }] })
      assert.equal(typeof result.messageId, 'string')
      await until(() => notifications.slice(start).some(row => row.method === 'session.status' && row.params.sessionId === sessionId && row.params.status === 'idle'), `SDK turn never completed: ${f.stderr}`)
      return notifications.slice(start)
    },
    initialize: cwd => transport.request('initialize', { cwd: cwd ?? f.root, provider: 'rove', model: 'fixture' }),
  }
}

export function acpClient(f) {
  const updates = [], permissions = []
  const connection = acp.client({ name: 'rove-process-test' })
    .onNotification(acp.methods.client.session.update, async ({ params }) => { updates.push(params) })
    .onRequest(acp.methods.client.session.requestPermission, async ({ params }) => {
      permissions.push(params)
      return { outcome: { outcome: 'selected', optionId: 'allow-once' } }
    }).connect(acp.ndJsonStream(Writable.toWeb(f.child.stdin), Readable.toWeb(f.child.stdout)))
  const request = (method, params) => connection.agent.request(method, params).catch(error => {
    throw new Error(`${method}: ${error.message}\n${f.stderr}`, { cause: error })
  })
  return { updates, permissions, connection, request,
    initialize: () => request(acp.methods.agent.initialize, { protocolVersion: acp.PROTOCOL_VERSION, clientCapabilities: {} }),
    create: (cwd, mcpServers = []) => request(acp.methods.agent.session.new, { cwd: cwd ?? f.root, mcpServers }),
    close: sessionId => request(acp.methods.agent.session.close, { sessionId }),
    resume: sessionId => request(acp.methods.agent.session.resume, { sessionId, cwd: f.root, mcpServers: [] }),
    list: () => request(acp.methods.agent.session.list, { cwd: f.root }),
    cancel: sessionId => connection.agent.notify(acp.methods.agent.session.cancel, { sessionId }),
    prompt: (sessionId, text, extra = []) => request(acp.methods.agent.session.prompt, { sessionId, prompt: [{ type: 'text', text: `rove-automation:${text}` }, ...extra] }),
  }
}

export async function savedNote(f) {
  assert.match(await readFile(join(f.root, '.rove/modules/protocol-note/module.json'), 'utf8'), /Saved from an external Agent/)
  const drafts = await readdir(join(f.root, '.rove/module-drafts'))
  assert.equal(drafts.length, 1)
  assert.match(await readFile(join(f.root, '.rove/module-drafts', drafts[0]), 'utf8'), /Saved generated capability/)
  const display = await readdir(join(f.root, '.rove/sessions'))
  assert.equal(display.length, 1, 'No phantom native conversation is opened')
  return JSON.parse((await readFile(join(f.root, '.rove/sessions', display[0]), 'utf8')).split('\n')[0]).sessionId
}

export async function failStartupPlugin(root) {
  const plugin = join(root, 'broken.mjs'), config = join(root, 'plugins.yml')
  await writeFile(plugin, "export function apply() { throw new Error('automation startup fixture') }\n")
  await writeFile(config, JSON.stringify([{ name: plugin }]))
  return config
}
