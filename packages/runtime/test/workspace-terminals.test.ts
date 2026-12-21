import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { parseTerminalContexts } from '../dist/index.js'
import { createDesktopRuntime } from './desktop-runtime.js'

test('original Workspace Sessions discover their own shells while exact terminal IDs retain their process and capture ownership', { skip: process.platform === 'win32', timeout: 30000 }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-workspace-terminals-'))
  const a = join(root, 'a'), b = join(root, 'b')
  await mkdir(a); await mkdir(b)
  const runtime = await createDesktopRuntime({ rootDir: a, profile: null })
  t.after(async () => { try { await runtime.dispose() } finally { await rm(root, { recursive: true, force: true }) } })
  const { ctx } = runtime, terminal = ctx.terminal
  const first = ctx.agent.native()
  const workspace = await ctx.workspaceRegistry.create(b)
  const created = await ctx.sessionController.create({ workspaceId: workspace.id })
  await ctx.agent.select(created.sessionId)
  const second = ctx.agent.native()
  const inA = <T>(work: () => T) => ctx.agents.withInitiator(first, work)
  const inB = <T>(work: () => T) => ctx.agents.withInitiator(second, work)
  const until = async (check: () => Promise<boolean>) => {
    const end = Date.now() + 8000
    while (!await check()) { assert.ok(Date.now() < end, 'Workspace shell observation timed out'); await delay(20) }
  }
  await inA(() => terminal.openSession({ id: 'shell-a' }))
  // A restored working directory is independent of the project that owns the tab.
  await inB(() => terminal.openSession({ id: 'shell-b', restoreDirectory: a }))
  assert.deepEqual(inA(() => terminal.listSessions()).map(row => row.id), ['shell-a'])
  assert.deepEqual(inB(() => terminal.listSessions()).map(row => row.id), ['shell-b'])
  assert.deepEqual(terminal.listSessions().map(row => row.id), ['shell-a'], 'Agentless lookup retains the launch project')
  assert.equal(terminal.sessionInfo('shell-b').workspaceRoot, b)
  assert.equal(terminal.sessionInfo('shell-b').initialCwd, a)
  await terminal.writeSession('shell-a', 'export ROVE_WORKSPACE_PROCESS=A; printf "ready-%s\\n" "$ROVE_WORKSPACE_PROCESS"\n')
  await until(async () => (await terminal.readSession('shell-a')).text.includes('ready-A'))
  await ctx.agent.select(first.id)
  // A delayed desktop allocation carries the directory captured before selection changed.
  await inA(() => terminal.openSession({ id: 'delayed-b', workspaceRoot: b }))
  await terminal.writeSession('delayed-b', 'pwd > actual-directory\n')
  await until(async () => (await readFile(join(b, 'actual-directory'), 'utf8').catch(() => '')).trim() === b)
  assert.deepEqual(inB(() => terminal.listSessions()).map(row => row.id), ['shell-b', 'delayed-b'])
  await ctx.agent.select(second.id)
  await inB(() => terminal.writeSession('shell-a', 'printf "retained-%s\\n" "$ROVE_WORKSPACE_PROCESS"\n'))
  await until(async () => (await terminal.readSession('shell-a')).text.includes('retained-A'))
  const capture = await inB(() => terminal.readSession('shell-a'))
  assert.equal(capture.terminal.workspaceRoot, a)
  assert.deepEqual(parseTerminalContexts([capture]), [capture])
  const { workspaceRoot: _, ...historical } = capture.terminal
  assert.equal(parseTerminalContexts([{ ...capture, terminal: historical }])[0]?.terminal.workspaceRoot, undefined)
  await inB(() => terminal.closeSession('shell-a'))
  assert.deepEqual(inA(() => terminal.listSessions()), [])
  assert.equal(inB(() => terminal.listSessions()).length, 2)
  assert.throws(() => terminal.sessionInfo('shell-a'), /closed/)
  assert.equal(parseTerminalContexts([capture])[0]?.terminal.workspaceRoot, a)
})
