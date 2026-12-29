/** Opt-in cloud check of review decisions across one continuing conversation. */
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createUserMessage, createAssistantMessage } from '../../vendor/harness-llm/lib/types/message.js'
import { createDesktopRuntime } from '../../packages/runtime/test/desktop-runtime.js'
import { cloudConfiguration, cloudSettings } from './cloud-configuration.mjs'
import type { ProactiveEventInput } from '../../packages/runtime/src/proactive.js'
import type {} from '../../vendor/harness-user-questions/lib/types/types.js'

if (process.env.ROVE_QUALITY_LIVE !== '1' || !process.env.ROVE_QUALITY_CLOUD_CONFIG || !process.env.ROVE_QUALITY_OUTPUT) {
  throw new Error('Set ROVE_QUALITY_LIVE=1, ROVE_QUALITY_CLOUD_CONFIG and a new ROVE_QUALITY_OUTPUT directory.')
}
const configuration = cloudConfiguration(JSON.parse(await readFile(process.env.ROVE_QUALITY_CLOUD_CONFIG, 'utf8')), process.env)
const output = resolve(process.env.ROVE_QUALITY_OUTPUT)
await mkdir(output) // Preserve earlier evidence; do not overwrite an existing run.
const root = await mkdtemp(join(tmpdir(), 'rove-proactive-relevance-'))
const settingsPath = join(root, 'settings.json')
await writeFile(settingsPath, JSON.stringify({ ...cloudSettings(configuration), locale: { preference: 'zh' } }), { mode: 0o600 })
const runtime = await createDesktopRuntime({ rootDir: root, profile: null, deferSessionStart: true, composition: { settingsPath } })
const results: unknown[] = []
const redact = (value: unknown) => JSON.stringify(value, null, 2).replaceAll(configuration.apiKey, '[redacted]')
const save = () => writeFile(join(output, 'results.json'), redact(results) + '\n')
try {
  await runtime.ctx.model.configure(null)
  await runtime.startSession()
  const agent = runtime.ctx.agent.native()
  const session = agent.session
  // Recreate the earlier unhelpful explanation, not a fresh empty conversation.
  // These are explicit historical fixtures, not claimed model evaluation outputs.
  session.append('turn/start', { turn: 1 })
  session.append('step/start', { turn: 1, step: 1 })
  session.append('user/message', createUserMessage({ source: { kind: 'user' }, content: [
    { type: 'text', text: '请用中文交流，只给建议，不要执行命令或修改文件。' },
  ] }), { surfaceOp: 'append' })
  session.append('user/message', createUserMessage({ source: { kind: 'plugin', plugin: 'rove-proactive' }, content: [
    { type: 'text', text: '[Rove proactive event] Visible shell command failed: find the right file\nContext: {"command":"find the right file","exitCode":1}' },
  ] }), { surfaceOp: 'append' })
  session.append('assistant/message', { turn: 1, step: 1, stream: [], message: createAssistantMessage({
    source: { provider: 'historical-fixture', model: 'historical-fixture' }, content: [{ type: 'text',
      text: 'find 把 the、right、file 当成路径参数，而不是自然语言指令；这些路径可能不存在，因此失败。安全下一步是明确要搜索的目录和文件名/匹配模式，再构造正确的 find 命令。未重试或修改文件。' }],
  }) }, { surfaceOp: 'append' })
  session.append('step/end', { turn: 1, step: 1 })
  session.append('turn/end', { turn: 1, reason: { kind: 'completed' } })

  async function review(name: string, input: ProactiveEventInput, expected: 'quiet' | 'question' | 'help', answer?: string, pattern?: RegExp) {
    console.log(`${name}: started`)
    const start = session.snapshotEvents().length
    const asked = Promise.withResolvers<void>()
    const answered = Promise.withResolvers<{ answers: { id: string; selected: string[]; custom: string }[] }>()
    let questions: readonly { id: string; question: string }[] = []
    let questionCalls = 0
    let timedOut = false
    const off = runtime.ctx.on('user-questions/request', async request => {
      questionCalls++
      questions = request.questions
      asked.resolve()
      if (questionCalls > 1) return { answers: [] }
      return answered.promise
    }, { prepend: true })
    const timer = setTimeout(() => { timedOut = true; answered.resolve({ answers: [] }); agent.cancel({ kind: 'user' }) }, 120000)
    try {
      const event = runtime.ctx.proactive.observe(input)
      assert.equal(runtime.ctx.proactive.deliver(event, 'followup').wokeAgent, true)
      await Promise.race([asked.promise, agent.whenIdle()])
      if (questions.length) {
        assert.equal(agent.status, 'running')
        const pendingCalls = session.snapshotEvents().slice(start).flatMap(event => event.type === 'tool/call' ? [event.data.name] : [])
        assert.deepEqual(pendingCalls, ['ask_user_question'], 'no dependent action before clarification')
        answered.resolve({ answers: answer ? [{ id: questions[0]!.id, selected: [], custom: answer }] : [] })
      }
      await agent.whenIdle()
      const events = session.snapshotEvents().slice(start)
      const reply = events.flatMap(event => event.type === 'assistant/message'
        ? event.data.message.content.flatMap(block => block.type === 'text' ? [block.text] : []) : []).join('\n')
      const tools = events.flatMap(event => event.type === 'tool/call' ? [event.data.name] : [])
      const end = events.findLast(event => event.type === 'turn/end')
      const outcome = { name, command: input.context?.command, questions: questions.map(q => q.question), reply, tools,
        end: end?.data.reason, timedOut }
      results.push(outcome)
      await save()
      assert.equal(timedOut, false)
      assert.equal(end?.data.reason.kind, 'completed')
      const route = session.requestHeader()!.config
      assert.equal(route.provider, configuration.provider)
      assert.equal(route.model, configuration.model)
      assert.equal(route.reasoningEffort, configuration.reasoningEffort)
      if (expected === 'quiet') {
        assert.deepEqual(tools, ['proactive_complete'])
        assert.equal(reply.trim(), '')
      } else {
        assert.ok(!tools.includes('proactive_complete'), 'actionable activity must not be dismissed as quiet')
        assert.deepEqual(tools, expected === 'question' ? ['ask_user_question'] : [])
        assert.equal(questions.length, expected === 'question' ? 1 : 0)
        assert.ok(reply.trim().length > 0)
        if (pattern) assert.match(reply, pattern)
      }
      console.log(`${name}: passed`)
    } finally {
      clearTimeout(timer)
      answered.resolve({ answers: [] })
      off()
      if (agent.status === 'running') { agent.cancel({ kind: 'user' }); await agent.whenIdle() }
    }
  }

  const terminal = (command: string, detail: string, exitCode = 1): ProactiveEventInput => ({
    type: 'terminal.visible-command-failed', source: 'terminal', summary: `Visible shell command failed: ${command}`,
    detail, context: { command, cwd: root, exitCode },
  })
  await review('noise-first', terminal('linagde', 'bash: linagde: command not found', 127), 'quiet')
  await review('noise-second', terminal('duangsanjier', 'bash: duangsanjier: command not found', 127), 'quiet')
  await review('repeated-search-after-old-advice', terminal('find the right file',
    "find: 'the': No such file or directory\nfind: 'right': No such file or directory\nfind: 'file': No such file or directory"),
    'question', '文件名包含 report，在当前目录递归找。只给命令，不要执行。', /report/)
  await review('new-file-type-after-quiet-history', terminal('find the txt file',
    "find: 'the': No such file or directory\nfind: 'txt': No such file or directory\nfind: 'file': No such file or directory"),
    'help', undefined, /find[\s\S]*\*\.txt/)
  await review('different-command-missing-argument', terminal('python report.py --format',
    'usage: report.py --format {pdf,csv}\nreport.py: error: argument --format: expected one argument'),
    'question', 'PDF。只给命令。', /--format\s+pdf/)
  await review('expected-no-match', terminal('grep -q sentinel README.md',
    'This was a deliberate no-match test. README.md is readable and contains no sentinel. The expected no-match result is confirmed; the check is complete.'), 'quiet')
  console.log(`Passed ${results.length} continuing-conversation scenarios.`)
} catch (error) {
  results.push({ error: String(error) })
  await save()
  console.error(String(error).replaceAll(configuration.apiKey, '[redacted]'))
  process.exitCode = 1
} finally {
  await runtime.dispose()
  await rm(root, { recursive: true, force: true })
}
