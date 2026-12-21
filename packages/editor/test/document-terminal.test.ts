import test from 'node:test'
import assert from 'node:assert/strict'
import { DocumentTerminalSource } from '../src/client/document-terminal-source.js'
import { terminalBinding, terminalOutputData, terminalOutputSummary, terminalSnapshot, validateTerminalOutput, sameTerminalOutput, type TerminalOutputCapture } from '../src/shared/document-terminal.js'
import type { Request } from '../src/client/controller.js'
import { DocumentBlockArchive } from '../src/shared/block-operations.js'
import { fromEditorBlocks } from '../src/client/document-block-conversion.js'

const scope = { workspaceId: 'workspace', root: '/workspace', name: 'output', type: 'example.output' }
function capture(text = 'First output'): TerminalOutputCapture {
  return { text, truncated: false, capture: { captureId: crypto.randomUUID(), capturedAt: '2026-12-11T00:00:00Z', kind: 'command', text, truncated: false,
    buffer: 'normal', cols: 80, rows: 24, terminal: { id: 'terminal', name: 'Shell', initialCwd: scope.root, workspaceRoot: scope.root, phase: 'ready', revision: 0 },
    command: { id: 'command', command: 'printf output', status: 'running', startedAt: '2026-12-11T00:00:00Z' } } }
}
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
async function until(ready: () => boolean) { for (let n = 0; n < 200 && !ready(); n++) await delay(5); assert.ok(ready(), 'The expected read did not complete.') }

test('terminal output keeps literal capture provenance, fallback and independent editable text without inferring success', () => {
  const input = capture('<script>literal</script>\n'), copy = validateTerminalOutput(input, scope.root)
  input.text = 'Mutated caller'; assert.equal(copy.text, '<script>literal</script>\n')
  const block = terminalSnapshot(copy), archive = new DocumentBlockArchive([block])
  assert.equal(block.type, 'codeBlock'); assert.equal(block.props!.language, 'text')
  assert.equal((block.content as { text: string }[])[0]!.text, terminalOutputSummary(copy))
  const roundtrip = fromEditorBlocks([{ id: block.id, type: 'codeBlock', props: { language: 'text' }, content: [{ type: 'text', text: 'User edited output', styles: {} }] }], archive.values())
  assert.deepEqual(roundtrip[0]!.props!.terminalCapture, copy)
  assert.equal((roundtrip[0]!.content as { text: string }[])[0]!.text, 'User edited output')
  const data = terminalOutputData({ version: 1, ...scope, following: true, binding: terminalBinding(copy), saved: copy })
  assert.equal(data.saved!.capture.command.exitCode, undefined)
  assert.equal(data.saved!.capture.command.succeeded, undefined)
  const next = capture(copy.text); next.capture.capturedAt = '2026-12-11T00:01:00Z'
  assert.equal(sameTerminalOutput(copy, next), true, 'read timestamps alone do not mean new content')
  next.capture.command.status = 'completed'; next.capture.command.succeeded = false
  assert.equal(sameTerminalOutput(copy, next), false)
})

test('captures reject wrong workspaces, wrong command identities, changed filter instances and malformed saved connections', () => {
  const input = capture(), binding = terminalBinding(input)
  assert.throws(() => validateTerminalOutput(input, '/other'), /different source/)
  assert.throws(() => validateTerminalOutput(input, scope.root, { ...binding, commandId: 'another' }), /different source/)
  assert.throws(() => validateTerminalOutput(input, scope.root, { ...binding, terminalId: 'another' }), /different source/)
  const filtered = { ...input, filter: { key: 'filter', name: 'Filter', instanceId: 'original' } }
  const pinned = terminalBinding(filtered)
  assert.throws(() => validateTerminalOutput({ ...filtered, filter: { ...filtered.filter, instanceId: 'replacement' } }, scope.root, pinned), /filter changed/)
  assert.throws(() => validateTerminalOutput(input, scope.root, pinned), /filter changed/)
  assert.throws(() => validateTerminalOutput({ ...input, text: 'x'.repeat(65537) }, scope.root), /Invalid/)
  for (const patch of [{ following: 'true' }, { binding, saved: undefined }, { saved: input }, { root: '/other', binding, saved: input }])
    assert.throws(() => terminalOutputData({ version: 1, ...scope, following: false, ...patch }))
})

test('same-source views share one bounded read stream; the last subscriber and module disposal release polling', async t => {
  let reads = 0
  const source = new DocumentTerminalSource(scope, (async method => { assert.equal(method, 'read'); reads++; return capture('Output ' + reads) }) as Request, 25)
  t.after(() => source.dispose())
  const first = source.observe(terminalBinding(capture())), second = source.observe(terminalBinding(capture()))
  const stopFirst = first.subscribe(() => {}), stopSecond = second.subscribe(() => {})
  await until(() => !!first.getSnapshot().value)
  assert.equal(reads, 1); assert.equal(first.getSnapshot(), second.getSnapshot())
  stopFirst(); await until(() => reads >= 2)
  stopSecond(); const stoppedAt = reads; await delay(70); assert.equal(reads, stoppedAt)
  const next = source.observe(terminalBinding(capture())), stopNext = next.subscribe(() => {})
  await until(() => reads > stoppedAt); source.dispose(); const disposedAt = reads
  await delay(70); assert.equal(reads, disposedAt); stopNext()
  assert.throws(() => source.observe(terminalBinding(capture())), /stopped/)
})

test('late responses from detached views are ignored, remount gets a fresh capture and provider loss keeps the last value', async t => {
  let release!: (value: TerminalOutputCapture) => void, reads = 0, fail = false
  const source = new DocumentTerminalSource(scope, (async () => { reads++; if (fail) throw new Error('Terminal unavailable'); return new Promise<TerminalOutputCapture>(resolve => { release = resolve }) }) as Request, 10000)
  t.after(() => source.dispose())
  const view = source.observe(terminalBinding(capture())), stop = view.subscribe(() => {})
  await until(() => reads === 1); stop(); release(capture('Detached response')); await delay(10)
  assert.equal(view.getSnapshot().value, undefined)
  const resumed = view.subscribe(() => {}); await until(() => reads === 2)
  release(capture('Visible capture')); await until(() => view.getSnapshot().value?.text === 'Visible capture')
  fail = true; await view.refresh(); assert.equal(view.getSnapshot().value?.text, 'Visible capture'); assert.equal(view.getSnapshot().error, 'Terminal unavailable')
  fail = false; const pending = view.refresh(); await until(() => reads === 4)
  source.dispose(); release(capture('Stopped module')); await pending
  assert.equal(view.getSnapshot().value?.text, 'Visible capture'); assert.equal(view.getSnapshot().error, 'The output module stopped.')
  resumed()
})

test('scope discovery refuses another workspace and source methods remain read-only', async t => {
  const calls: string[] = []
  const source = new DocumentTerminalSource(scope, (async method => { calls.push(method); if (method === 'list') return { ...scope, workspaceId: 'another', terminals: [], filters: [] }; if (method === 'commands') return []; return capture() }) as Request)
  t.after(() => source.dispose())
  await assert.rejects(source.list(), /different source/)
  assert.deepEqual(await source.commands('terminal'), [])
  assert.equal((await source.read(terminalBinding(capture()))).text, 'First output')
  assert.deepEqual(calls, ['list', 'commands', 'read'])
})

test('a remounted old view joins the current same-source observation instead of retaining a second polling owner', async t => {
  let reads = 0
  const source = new DocumentTerminalSource(scope, (async () => { reads++; return capture('Read ' + reads) }) as Request, 10000)
  t.after(() => source.dispose())
  const old = source.observe(terminalBinding(capture())), detach = old.subscribe(() => {})
  await until(() => !!old.getSnapshot().value); detach()
  const current = source.observe(terminalBinding(capture())), stopCurrent = current.subscribe(() => {})
  await until(() => reads === 2)
  const stopOld = old.subscribe(() => {})
  await until(() => !!current.getSnapshot().value)
  assert.equal(old.getSnapshot(), current.getSnapshot()); assert.equal(reads, 2)
  stopCurrent(); await old.refresh(); assert.equal(reads, 3)
  stopOld(); await old.refresh(); assert.equal(reads, 3)
})

test('discarded renders reserve no connection slots; mounted streams enforce and release their capacity', async t => {
  const source = new DocumentTerminalSource(scope, (async () => capture()) as Request, 10000)
  t.after(() => source.dispose())
  const binding = terminalBinding(capture())
  for (let n = 0; n < 256; n++) source.observe({ ...binding, commandId: 'discarded-' + n })
  const stops = Array.from({ length: 128 }, (_, n) => source.observe({ ...binding, commandId: 'mounted-' + n }).subscribe(() => {}))
  const overflow = source.observe({ ...binding, commandId: 'overflow' })
  assert.throws(() => overflow.subscribe(() => {}), /Too many/)
  stops[0]!(); stops[0]!()
  const stop = overflow.subscribe(() => {})
  stop(); for (const detach of stops) detach()
  assert.doesNotThrow(() => source.observe(binding).subscribe(() => {})())
})
