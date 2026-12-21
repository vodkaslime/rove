import { createServer } from 'node:http'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startResponsesFixture } from '../vendor/harness-subagent-codex/tests/responses-fixture.js'
import { startMessagesFixture } from '../vendor/harness-subagent-claude-code/tests/messages-fixture.js'
import { respondCompletion } from './model-fixture.js'

export const externalProviders = ['acp', 'codex', 'claude-code', 'dsh-sdk'] as const
export type ExternalProvider = typeof externalProviders[number]

/** Original preset-local consumer: external children own their recursion policy. */
export function externalTool(provider: ExternalProvider) {
  return { id: `delegate-${provider}`, name: '@deepseek-ai/dsh-tool-subagent', config: {
    provider, toolName: `delegate_${provider.replaceAll('-', '_')}`, maxDepth: 'provider-managed', backgroundMode: 'one-shot',
  } }
}

/** Real external products use private test configuration and loopback model APIs. */
export async function externalFixture(root: string, provider: ExternalProvider, behavior: 'complete' | 'hold' | 'fail' | 'plugins' = 'complete') {
  const dir = join(root, provider)
  await mkdir(dir, { recursive: true })
  const answer = `EXTERNAL_RESULT ${provider}`
  const key = `fixture-${provider}-key`
  // Scope native account/config lookup to the child fixture, as in the
  // original product tests. The test runner's own environment is untouched.
  const env: Record<string, string> = { HOME: dir, XDG_CONFIG_HOME: join(dir, 'xdg'),
    HTTP_PROXY: '', HTTPS_PROXY: '', ALL_PROXY: '', NO_PROXY: '127.0.0.1,localhost' }
  let config: Record<string, unknown>
  let ready: () => Promise<boolean>
  let close: () => Promise<void> = async () => {}
  let requests: Array<{ body: Record<string, unknown>; headers: object }> = []
  const childPids = join(dir, 'processes.jsonl')
  const childStderr = join(dir, 'stderr.log')
  if (provider === 'codex') {
    const api = await startResponsesFixture(behavior === 'hold' ? [{ kind: 'hold' }] : behavior === 'fail'
      ? [{ kind: 'error', status: 401, message: 'Fixture account unavailable' }] : [{ kind: 'complete', text: answer }])
    close = () => api.close(); requests = api.requests
    const productConfig = join(dir, 'codex')
    await mkdir(productConfig)
    await writeFile(join(productConfig, 'config.toml'), [
      'model = "fixture-model"', 'model_provider = "fixture"', 'disable_response_storage = true',
      'check_for_update_on_startup = false', '[model_providers.fixture]', 'name = "Local test model"',
      `base_url = "${api.baseUrl}"`, 'env_key = "OPENAI_API_KEY"', 'wire_api = "responses"',
      'requires_openai_auth = false', '[analytics]', 'enabled = false', '',
    ].join('\n'))
    Object.assign(env, { CODEX_HOME: productConfig, OPENAI_API_KEY: key })
    config = { env, permissionMode: 'never', disposeGraceMs: 1000 }
    ready = async () => api.requests.length > 0
  } else if (provider === 'claude-code') {
    const api = await startMessagesFixture(behavior === 'hold' ? { kind: 'hold' } : { kind: 'complete', text: answer })
    close = () => api.close(); requests = api.requests
    const productConfig = join(dir, 'claude')
    await mkdir(productConfig)
    await writeFile(join(productConfig, 'settings.json'), JSON.stringify({ model: 'fixture-model' }))
    Object.assign(env, { CLAUDE_CONFIG_DIR: productConfig, ANTHROPIC_API_KEY: key, ANTHROPIC_BASE_URL: api.baseUrl,
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', CLAUDE_CODE_DISABLE_OFFICIAL_MARKETPLACE_AUTOINSTALL: '1',
      DISABLE_TELEMETRY: '1', DISABLE_ERROR_REPORTING: '1', CLAUDE_CODE_MAX_RETRIES: '0' })
    config = { model: 'fixture-model', env, permissionMode: 'dontAsk', disposeGraceMs: 1000 }
    ready = async () => api.requests.length > 0
  } else if (provider === 'acp') {
    const started = join(dir, 'ready')
    Object.assign(env, { MOCK_TEXT: answer, MOCK_READY_FILE: started, ...(behavior === 'hold' ? { MOCK_HANG: '1', MOCK_IGNORE_CANCEL: '1' } : {}),
      ...(behavior === 'fail' ? { MOCK_CRASH_ON_INITIALIZE: '1' } : {}) })
    config = { command: process.execPath,
      args: ['--import', fileURLToPath(import.meta.resolve('tsx/esm')), fileURLToPath(new URL('../vendor/harness-subagent-acp/tests/mock-acp-server.ts', import.meta.url))],
      env, permission: 'reject', disposeEofGraceMs: 100, disposeGraceMs: 1000 }
    ready = async () => { try { await readFile(started); return true } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false; throw error } }
  } else {
    // Observe the SDK-owned Node process without replacing its transport or
    // subprocess exception. This preload is confined to this test child's env.
    const observer = join(dir, 'observe.cjs')
    await writeFile(observer, [
      `const fs = require('node:fs'); fs.appendFileSync(${JSON.stringify(childPids)}, JSON.stringify({ pid: process.pid, argv: process.argv, cwd: process.cwd() }) + '\\n');`,
      `const write = process.stderr.write.bind(process.stderr); process.stderr.write = function(chunk, ...args) { fs.appendFileSync(${JSON.stringify(childStderr)}, chunk); return write(chunk, ...args); };`,
      `const out = process.stdout.write.bind(process.stdout); process.stdout.write = function(chunk, ...args) { fs.appendFileSync(${JSON.stringify(childStderr)}, chunk); return out(chunk, ...args); };`,
      `process.on('exit', code => fs.appendFileSync(${JSON.stringify(childStderr)}, 'EXIT ' + code + '\\n'));`,
    ].join('\n'))
    const api = createServer(async (request, response) => {
      let body = ''; for await (const part of request) body += part
      requests.push({ body: JSON.parse(body), headers: request.headers })
      if (behavior === 'plugins') {
        const inspected = (requests.at(-1)!.body.messages as Array<{ role: string }>).some(message => message.role === 'tool')
        respondCompletion(response, { choices: [{ message: inspected ? { content: answer } : {
          tool_calls: [{ id: 'sdk-inspection', type: 'function', function: { name: 'cordis_inspect_list', arguments: '{}' } }],
        } }] })
      }
      if (behavior === 'complete') respondCompletion(response, { choices: [{ message: { content: answer } }] })
      if (behavior === 'fail') { response.writeHead(401, { 'content-type': 'application/json' }); response.end(JSON.stringify({ error: { type: 'authentication_error', message: 'Fixture account unavailable' } })) }
    })
    await new Promise<void>(done => api.listen(0, '127.0.0.1', done))
    close = async () => { api.closeAllConnections(); await new Promise<void>(done => api.close(() => done())) }
    const patch = join(dir, 'model.patch.yml')
    await writeFile(patch, JSON.stringify([{ id: 'llm-deepseek', config: {
      baseURL: `http://127.0.0.1:${(api.address() as { port: number }).port}`, apiKeyEnv: 'DEEPSEEK_API_KEY',
    } }, ...(behavior === 'plugins' ? [{ insert: [
      { id: 'sdk-cordis-runtime', name: '@deepseek-ai/dsh-cordis-host-runner' },
      { id: 'sdk-cordis-tools', name: '@deepseek-ai/dsh-tool-cordis' },
    ] }] : [])]))
    config = { profile: 'sdk', dshHome: join(dir, 'harness'), patches: [patch],
      env: { ...env, DEEPSEEK_API_KEY: key, DSH_TELEMETRY_DISABLED: '1', NODE_OPTIONS: `--require=${JSON.stringify(observer)}` }, disposeEofGraceMs: 1000, disposeGraceMs: 1000 }
    ready = async () => requests.length > 0
  }
  if (provider === 'claude-code' && behavior === 'fail') {
    await close()
    const api = createServer(async (request, response) => {
      let body = ''; for await (const part of request) body += part
      if (!request.url?.startsWith('/v1/messages') || !body) { response.writeHead(404); response.end(); return }
      requests.push({ body: JSON.parse(body), headers: request.headers })
      response.writeHead(401, { 'content-type': 'application/json' })
      response.end(JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'Fixture account unavailable' } }))
    })
    await new Promise<void>(done => api.listen(0, '127.0.0.1', done))
    env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${(api.address() as { port: number }).port}`
    close = async () => { api.closeAllConnections(); await new Promise<void>(done => api.close(() => done())) }
  }
  const entry = { id: `external-${provider}`, name: `@deepseek-ai/dsh-subagent-${provider}`, config }
  const patch = join(dir, 'provider.patch.yml')
  await writeFile(patch, JSON.stringify([{ insert: [entry] }]))
  const stopped = async () => {
    if (provider !== 'dsh-sdk') return true
    const pids = (await readFile(childPids, 'utf8')).trim().split('\n').map(line => JSON.parse(line).pid as number)
    return pids.length > 0 && pids.every(pid => {
      try { process.kill(pid, 0); return false } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ESRCH') return true; throw error }
    })
  }
  const diagnostics = async () => { try { return (await readFile(childPids, 'utf8')) + (await readFile(childStderr, 'utf8')).slice(-12000) } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return ''; throw error } }
  return { provider, patch, entry, answer, key, requests, ready, close, stopped, diagnostics }
}
