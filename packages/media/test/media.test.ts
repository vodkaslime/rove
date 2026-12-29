import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { createRoveRuntime } from '../../runtime/dist/index.js'
import { ToolCallId } from '@deepseek-ai/dsh-llm'
import { MediaService } from '../src/service.js'
import { byteRange } from '../src/stream.js'
import { parseSubtitles, activeCues } from '../src/subtitles.js'
import { idlePlayback, type MediaPoll, type MediaSnapshot } from '../src/types.js'

async function fixture(t: test.TestContext, installed = false) {
  const directory = await mkdtemp(join(tmpdir(), 'rove-media-')), rootDir = join(directory, 'workspace'), dataHome = join(directory, 'data')
  await mkdir(rootDir)
  const runtime = await createRoveRuntime({ rootDir, dataHome, profile: null })
  await runtime.ctx.plugin((await import('@deepseek-ai/dsh-settings-file')).default, { path: join(dataHome, 'settings.json'), watch: false })
  await runtime.ctx.plugin((await import('@deepseek-ai/dsh-attachment-local')).default, { dshHome: dataHome })
  await runtime.ctx.plugin(installed ? await import('../src/index.js') : MediaService)
  const service = runtime.ctx.roveMedia
  t.after(async () => { try { await runtime.dispose() } finally { await rm(directory, { recursive: true, force: true }) } })
  const call = (name: string, args: unknown = {}) => runtime.ctx.tools.execute({ agent: runtime.ctx.agent.native(), name, arguments: args, callId: ToolCallId(randomUUID()), signal: new AbortController().signal })
  const file = async (name: string, data: string | Uint8Array = 'test bytes') => { const path = join(rootDir, name); await writeFile(path, data); return path }
  return { runtime, rootDir, dataHome, service, call, file }
}

test('range parsing handles bounded, suffix, open-ended and unsatisfiable byte requests', () => {
  assert.deepEqual(byteRange(null, 100), { start: 0, end: 99, partial: false })
  assert.deepEqual(byteRange('bytes=20-', 100), { start: 20, end: 99, partial: true })
  assert.deepEqual(byteRange('bytes=-12', 100), { start: 88, end: 99, partial: true })
  assert.deepEqual(byteRange('bytes=3-999', 100), { start: 3, end: 99, partial: true })
  for (const value of ['bytes=100-', 'bytes=20-10', 'bytes=-0', 'bytes=0-1,4-9', 'items=0-1', 'bytes=-', 'bytes=9007199254740992-']) assert.equal(byteRange(value, 100), undefined)
  assert.equal(byteRange('bytes=0-', 0), undefined)
})

test('SRT and WebVTT retain timing, multiline Unicode and overlapping cues without executable markup', () => {
  const srt = parseSubtitles('\uFEFF1\r\n00:00:01,250 --> 00:00:03,000\r\n<b>Hello</b> &amp; 世界\r\nSecond line\r\n\r\n2\r\n00:00:02,000 --> 00:00:04,000\r\nOverlap')
  assert.equal(srt[0]!.start, 1.25); assert.equal(srt[0]!.text, 'Hello & 世界\nSecond line')
  assert.equal(activeCues(srt, 2.5).length, 2); assert.equal(activeCues(srt, 4).length, 0)
  const vtt = parseSubtitles('WEBVTT\n\nNOTE ignored\nsecret\n\nintro\n01:02.500 --> 01:04.000 align:start\nA cue')
  assert.deepEqual(vtt, [{ start: 62.5, end: 64, text: 'A cue' }])
  assert.throws(() => parseSubtitles('1\n00:00:03,000 --> 00:00:01,000\nBad'))
  assert.throws(() => parseSubtitles('not timed text'))
})

test('installed capability is inspectable without reading media or enabling tools', async t => {
  const f = await fixture(t, true)
  const contract = await f.runtime.ctx.cordisInspect.query('host', 'MediaPlayer', 'contract', {}, f.runtime.ctx.agent.native(), new AbortController().signal) as { service: string }
  assert.equal(contract.service, 'roveMedia')
  assert.equal(f.runtime.ctx.tools.schemas().some(tool => tool.name === 'media_state'), false)
  await assert.rejects(readFile(join(f.dataHome, 'storage', 'rove_media.json')), { code: 'ENOENT' })
})

test('queues, bookmarks and subtitles persist with stable identities; original files are never copied or modified', async t => {
  const f = await fixture(t), info = await f.service.open(f.rootDir), path = await f.file('recording.wav')
  let state = await f.service.add(info.lease, [{ source: { kind: 'file', path } }])
  const id = state.library.items[0]!.id
  state = await f.service.add(info.lease, [{ source: { kind: 'file', path } }])
  assert.equal(state.library.items.length, 1); assert.deepEqual(state.library.queue, [id])
  const bookmark = { id: randomUUID(), name: 'Important detail', start: 1, end: 3 }
  await f.service.bookmark(info.lease, { mediaId: id, bookmark })
  await f.service.subtitle(info.lease, { mediaId: id, name: 'English.srt', text: '1\n00:00:01,000 --> 00:00:03,000\nImportant detail' })
  state = await f.service.checkpoint(info.lease, { id, position: 2, duration: 10 })
  await assert.rejects(f.service.queue(info.lease, { ids: [], revision: state.library.revision - 1 }), /changed elsewhere/)
  state = await f.service.queue(info.lease, { ids: [], revision: state.library.revision })
  assert.equal(state.library.items[0]!.bookmarks[0]!.id, bookmark.id)
  assert.equal(await readFile(path, 'utf8'), 'test bytes')
  await f.service.close(info.lease)
  const reopened = await f.service.open(f.rootDir)
  assert.equal(reopened.snapshot.library.items[0]!.position, 2)
  assert.equal(reopened.snapshot.library.items[0]!.subtitles[0]!.cues[0]!.text, 'Important detail')
  await f.runtime.dispose()
  const restarted = await createRoveRuntime({ rootDir: f.rootDir, dataHome: f.dataHome, profile: null })
  try {
    await restarted.ctx.plugin((await import('@deepseek-ai/dsh-settings-file')).default, { path: join(f.dataHome, 'settings.json'), watch: false })
    await restarted.ctx.plugin((await import('@deepseek-ai/dsh-attachment-local')).default, { dshHome: f.dataHome }); await restarted.ctx.plugin(MediaService)
    const next = await restarted.ctx.roveMedia.open(f.rootDir)
    assert.equal(next.snapshot.library.items[0]!.id, id); assert.deepEqual(next.snapshot.players, []); assert.deepEqual(next.snapshot.library.queue, [])
  } finally { await restarted.dispose() }
})

test('streaming uses exact ranges and bounded chunks; changed files and revoked leases cannot continue', async t => {
  const f = await fixture(t), { lease } = await f.service.open(f.rootDir)
  const bytes = Uint8Array.from({ length: 1024 * 1024 }, (_, index) => index % 251), path = await f.file('large.webm', bytes)
  const state = await f.service.add(lease, [{ source: { kind: 'file', path } }]), id = state.library.items[0]!.id
  const url = 'http://rove/api/rove.media?' + new URLSearchParams({ lease, id })
  const head = await f.service.stream(new Request(url, { method: 'HEAD' }))
  assert.equal(head.status, 200); assert.equal(head.headers.get('content-length'), String(bytes.length)); assert.equal(head.body, null)
  const partial = await f.service.stream(new Request(url, { headers: { Range: 'bytes=123-499' } }))
  assert.equal(partial.status, 206); assert.equal(partial.headers.get('content-range'), `bytes 123-499/${bytes.length}`)
  assert.deepEqual(new Uint8Array(await partial.arrayBuffer()), bytes.slice(123, 500))
  const suffix = await f.service.stream(new Request(url, { headers: { Range: 'bytes=-11' } }))
  assert.deepEqual(new Uint8Array(await suffix.arrayBuffer()), bytes.slice(-11))
  assert.equal((await f.service.stream(new Request(url, { headers: { Range: 'bytes=9000000-' } }))).status, 416)
  const response = await f.service.stream(new Request(url)), reader = response.body!.getReader()
  assert.equal((await reader.read()).value?.length, 256 * 1024)
  await writeFile(path, new Uint8Array(bytes.length + 1))
  await assert.rejects(reader.read(), /changed/)
  const next = await f.service.stream(new Request(url)), nextReader = next.body!.getReader()
  await nextReader.read(); await f.service.close(lease)
  await assert.rejects(nextReader.read())
  assert.equal((await f.service.stream(new Request(url))).status, 404)
})

test('native Agent controls require a matching connected player and acknowledge actual state', async t => {
  const f = await fixture(t), info = await f.service.open(f.rootDir), other = await f.service.open('/another-workspace')
  const events: any[] = [], unsubscribe = f.runtime.ctx.proactive.subscribe(event => { events.push(event) })
  t.after(unsubscribe)
  const id = randomUUID(); f.service.attach(info.lease, { id, name: 'Player A' })
  assert.equal((await f.call('media_state')).isError, false)
  const running = f.call('media_control', { action: 'pause', playerId: id })
  const poll = await f.service.poll(info.lease, { id, generation: '', revision: 0 }) as MediaPoll
  // Tools dispatch asynchronously; poll until the observed request arrives.
  const pending = poll.commands[0] ?? (await f.service.poll(info.lease, { id, generation: poll.snapshot.generation, revision: poll.snapshot.revision })).commands[0]!
  assert.equal(pending.command.type, 'pause')
  const state = { ...idlePlayback(), status: 'paused' as const }
  f.service.report(info.lease, { id, state, ack: pending.id })
  assert.equal((await running).isError, false)
  f.service.report(info.lease, { id, state: { ...idlePlayback(), status: 'error' as const, error: 'Decoder unavailable' } })
  assert.equal(events.find(event => event.type === 'media.playback-failed')?.context?.playerId, id)
  assert.equal(events.find(event => event.type === 'media.playback-failed')?.context?.source, undefined)
  assert.throws(() => f.service.command(other.lease, { playerId: id, command: { type: 'pause' } }), /unavailable/)
  const second = randomUUID(); f.service.attach(info.lease, { id: second, name: 'Player B' })
  assert.throws(() => f.service.command(info.lease, { command: { type: 'play' } }), /multiple players/)
  const pendingClose = f.service.command(info.lease, { playerId: id, command: { type: 'play' } })
  const stopped = assert.rejects(pendingClose, /disconnected/)
  f.service.detach(info.lease, id); await stopped
  await f.service.close(info.lease)
  assert.equal((await f.call('media_state')).isError, true)
  await f.service.close(other.lease)
  assert.equal(f.runtime.ctx.tools.schemas().some(tool => tool.name.startsWith('media_')), false)
})

test('preferences retain original Settings revision checks and stay discoverable to composition', async t => {
  const f = await fixture(t), info = await f.service.open(f.rootDir)
  const initial = f.service.snapshot(info.lease)
  const changed = await f.service.configure(info.lease, { patch: { rate: 1.5 }, revision: initial.settingsRevision })
  assert.equal(changed.preferences.rate, 1.5); assert.equal(changed.preferences.volume, .8)
  await assert.rejects(f.service.configure(info.lease, { patch: { volume: .1 }, revision: initial.settingsRevision }))
  assert.equal(f.service.snapshot(info.lease).preferences.volume, .8)
  await assert.rejects(f.service.configure(info.lease, { patch: { rate: 9 }, revision: changed.settingsRevision }))
  assert.equal(f.runtime.ctx.settings.describe().some(section => section.ns === info.namespace), true)
  await f.service.close(info.lease)
  assert.equal(f.runtime.ctx.settings.describe().some(section => section.ns === info.namespace), false)
})
