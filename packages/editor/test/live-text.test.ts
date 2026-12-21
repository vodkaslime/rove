import test from 'node:test'
import assert from 'node:assert/strict'
import { ChangeSet, EditorState, Text } from '@codemirror/state'
import { history, undo, redo } from '@codemirror/commands'
import { LiveTextAuthority, type LiveTextStorage } from '../src/host/live-text.js'
import { LiveTextClient, liveViewChanges } from '../src/client/live-text.js'
import { LiveTextSession } from '../src/client/live-text-session.js'
import { setImmediate } from 'node:timers/promises'
import { fileText, normalizedSource, sourceText } from '../src/client/source-text.js'

function fixture(initial = 'Hello\n') {
  let text = initial, version = '1', tail: Promise<unknown> = Promise.resolve(), saves = 0, deny = false, fail = false
  const storage: LiveTextStorage = {
    run: work => { const result = tail.then(work); tail = result.catch(() => {}); return result },
    read: async path => ({ path, text, version }), version: async () => version,
    writable: async () => { if (deny) throw new Error('Read-only filesystem policy') },
    save: async (_path, next, expected) => {
      if (fail) throw new Error('Disk unavailable')
      assert.equal(expected, version); text = next; saves++; version = String(Number(version) + 1); return { version }
    },
  }
  const authority = new LiveTextAuthority(storage)
  const connect = async (role: 'write' | 'read' = 'write') => {
    const access = authority.scope(), joined = await access.join('note.md', version, role), client = new LiveTextClient(joined)
    let state = EditorState.create({ doc: Text.of(normalizedSource(joined.text).split('\n')), extensions: [history(), sourceText(joined.text)] })
    const dispatch = (transaction: ReturnType<EditorState['update']>) => { client.local(transaction); state = transaction.state }
    return { access, client, get state() { return state },
      edit: (from: number, to: number, insert: string) => dispatch(state.update({ changes: { from, to, insert: Text.of(insert.split('\n')) }, userEvent: 'input.type' })),
      sync: async () => { state = client.receive(await access.exchange(client.request()), state).state },
      undo: () => undo({ state, dispatch }), redo: () => redo({ state, dispatch }),
      receive: (response: Awaited<ReturnType<typeof access.exchange>>) => { state = client.receive(response, state).state },
    }
  }
  return { authority, storage, connect, get text() { return text }, get version() { return version }, get saves() { return saves },
    deny: (value = true) => { deny = value }, fail: (value = true) => { fail = value }, outside: (value: string) => { text = value; version = String(Number(version) + 1) } }
}

test('a reviewed Markdown draft keeps exact newlines and uses the original retry queue after a lost reply', async () => {
  const original = '\ufeffOriginal\r\nSecond\n', draft = '\ufeffReviewed\r\nSecond\n', f = fixture(original)
  const access = f.authority.scope(), joined = await access.join('note.md', f.version, 'write')
  let state = EditorState.create({ doc: Text.of(normalizedSource(draft).split('\n')), extensions: [history(), sourceText(draft)] }), lost = true
  const session = new LiveTextSession(joined, {
    state: () => state, changed: () => {}, leave: () => access.leave(joined),
    exchange: async request => { const value = await access.exchange(request); if (lost) { lost = false; throw new Error('Reply lost') } return value },
    apply: transaction => { state = transaction.state },
  }, draft)
  try {
    assert.equal(f.text, original); assert.equal(session.client.pending, 1)
    await session.flush(); assert.equal(session.error, 'Reply lost'); assert.equal(f.text, draft)
    await session.flush(true); assert.equal(session.error, ''); assert.equal(session.client.pending, 0)
    assert.equal(f.saves, 1); assert.equal(fileText(state), draft)
    const read = await f.authority.scope().join('note.md', f.version, 'read')
    assert.throws(() => new LiveTextClient(read, draft + 'forbidden'), /read-only/)
  } finally { await session.stop(); await access.dispose() }
})

test('Markdown presence preserves raw CRLF coordinates, survives lost replies and never changes saved bytes by itself', async () => {
  const original = '\ufeff中文\r\nsecond\n', f = fixture(original), a = await f.connect(), b = await f.connect('read')
  a.receive(await a.access.exchange(a.client.request({ name: 'Ada', selection: { anchor: 5, head: 11 } })))
  b.receive(await b.access.exchange(b.client.request({ name: 'Lin', selection: null })))
  assert.equal(f.saves, 0); assert.equal(f.text, original)
  assert.deepEqual(b.client.peers.find(peer => peer.name === 'Ada')?.selection, { anchor: 5, head: 11 })
  a.edit(1, 1, 'XX')
  assert.deepEqual(a.client.peers.find(peer => peer.name === 'Ada')?.selection, { anchor: 7, head: 13 })
  const lost = await a.access.exchange(a.client.request({ name: 'Ada', selection: { anchor: 7, head: 13 } }))
  await b.sync()
  assert.deepEqual(b.client.peers.find(peer => peer.name === 'Ada')?.selection, { anchor: 7, head: 13 })
  a.receive(await a.access.exchange(a.client.request({ name: 'Ada', selection: { anchor: 7, head: 13 } })))
  assert.equal(f.saves, 1); assert.throws(() => a.receive(lost), /stale/)
  assert.equal(a.undo(), true); await a.sync(); await b.sync(); assert.equal(f.text, original)
  assert.deepEqual(b.client.peers.find(peer => peer.name === 'Ada')?.selection, { anchor: 5, head: 11 })
  assert.ok(b.client.peers.every(peer => !('token' in peer) && !('scope' in peer)))
})

test('Markdown presence maps a stale peer range over concurrent edits and expires independently of membership', async context => {
  let now = Date.now(); context.mock.method(Date, 'now', () => now)
  const f = fixture('abcdef'), a = await f.connect(), b = await f.connect()
  a.receive(await a.access.exchange(a.client.request({ name: '同名', selection: { anchor: 5, head: 2 } })))
  b.edit(0, 0, 'X'); await b.sync()
  a.receive(await a.access.exchange(a.client.request({ name: '同名', selection: { anchor: 5, head: 2 } })))
  assert.deepEqual(a.client.peers[0]?.selection, { anchor: 6, head: 3 })
  const saves = f.saves
  for (const presence of [{ name: 'x'.repeat(81), selection: null }, { name: 'x', selection: { anchor: 0, head: 99 } }, { name: '\u0000', selection: null }])
    await assert.rejects(a.access.exchange({ ...a.client.request(), presence }), /Invalid/)
  assert.equal(f.saves, saves)
  now += 15001; await b.sync(); assert.equal(b.client.peers.length, 1)
  await a.sync(); await b.sync(); assert.equal(b.client.peers.length, 2)
  await a.access.leave(a.client.joined); await b.sync(); assert.equal(b.client.peers.length, 1)
  assert.equal(f.text, 'Xabcdef')
})

test('Markdown peer selections remain stable across a partial outgoing batch', async () => {
  const f = fixture('abcdef'), a = await f.connect(), b = await f.connect()
  a.receive(await a.access.exchange(a.client.request({ name: 'Ada', selection: { anchor: 1, head: 3 } })))
  await b.sync()
  for (let i = 0; i < 100; i++) b.edit(0, 0, 'X')
  b.receive(await b.access.exchange(b.client.request()))
  assert.equal(b.client.pending, 36)
  assert.deepEqual(b.client.peers.find(peer => peer.name === 'Ada')?.selection, { anchor: 101, head: 103 })
  await b.sync(); await a.sync()
  assert.deepEqual(a.client.peers.find(peer => peer.name === 'Ada')?.selection, { anchor: 101, head: 103 })
})

test('continuous Markdown activity cannot starve the original save and presence exchange', async context => {
  const f = fixture('abcdef'), a = await f.connect(); let exchanges = 0
  context.mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  const session = new LiveTextSession(a.client.joined, {
    state: () => a.state, exchange: async request => { exchanges++; return a.access.exchange(request) },
    apply: () => {}, changed: () => {}, leave: () => a.access.leave(a.client.joined),
  })
  session.start()
  for (let i = 0; i < 10; i++) { session.local([]); context.mock.timers.tick(50); await setImmediate() }
  assert.ok(exchanges >= 3, String(exchanges)); assert.equal(f.saves, 0)
  await session.stop()
})

test('independent clients rebase concurrent edits and undo only their own changes', async () => {
  const f = fixture('abc\n'), a = await f.connect(), b = await f.connect()
  a.edit(1, 1, 'A'); b.edit(2, 2, 'B')
  await a.sync(); await b.sync(); await a.sync()
  assert.equal(f.text, 'aAbBc\n'); assert.equal(fileText(a.state), f.text); assert.equal(fileText(b.state), f.text)
  assert.equal(a.undo(), true); await a.sync(); await b.sync()
  assert.equal(f.text, 'abBc\n'); assert.equal(fileText(b.state), f.text)
  assert.equal(a.redo(), true); await a.sync(); await b.sync(); assert.equal(f.text, 'aAbBc\n')
  assert.equal(b.undo(), true); await b.sync(); await a.sync(); assert.equal(f.text, 'aAbc\n')
})

test('lost acknowledgments retry the same sequence without repeating edits', async () => {
  const f = fixture('abc'), a = await f.connect(), b = await f.connect()
  a.edit(1, 1, 'X'); const lost = await a.access.exchange(a.client.request())
  b.edit(2, 2, 'Y'); await b.sync(); a.edit(2, 2, 'Z'); await a.sync(); await b.sync()
  assert.equal(f.text, 'aXZbYc'); assert.equal(fileText(a.state), f.text); assert.equal(fileText(b.state), f.text)
  assert.equal(f.saves, 3); const before = fileText(a.state)
  assert.throws(() => a.receive(lost), /stale/); assert.equal(fileText(a.state), before)
  await a.sync(); assert.equal(f.saves, 3)
})

test('BOM, Unicode and mixed line endings retain exact unchanged bytes through edits and undo', async () => {
  const original = '\ufeff# 中文\r\nalpha\nbeta\r\n', f = fixture(original), a = await f.connect(), b = await f.connect()
  a.edit(2, 2, '🚀'); b.edit(b.state.doc.length, b.state.doc.length, 'tail\n')
  await a.sync(); await b.sync(); await a.sync()
  assert.equal(f.text, original.slice(0, 2) + '🚀' + original.slice(2) + 'tail\r\n')
  assert.equal(a.undo(), true); await a.sync(); await b.sync(); assert.equal(f.text, original + 'tail\r\n')
  assert.equal(b.undo(), true); await b.sync(); await a.sync(); assert.equal(f.text, original)
})

test('CRLF projection preserves normalized content for every short boundary replacement', () => {
  for (const before of ['', '\r\n', 'a\r\nb\nc\r\n', '\r\n\r\n', '😀\r\n汉'])
    for (const insert of ['', '\r', '\n', '\r\n', 'x', '😀\n'])
      for (let from = 0; from <= before.length; from++) for (let to = from; to <= before.length; to++) {
        const changes = ChangeSet.of({ from, to, insert: Text.of(insert.split('\n')) }, before.length)
        const after = changes.apply(Text.of(before.split('\n'))).toString()
        assert.equal(liveViewChanges(before, changes).apply(Text.of(normalizedSource(before).split('\n'))).toString(), normalizedSource(after), JSON.stringify({ before, insert, from, to }))
      }
})

test('undo restores a deleted LF exactly after an unrelated peer edit in a CRLF document', async () => {
  const original = 'a\nb\r\nc\r\n', f = fixture(original), a = await f.connect(), b = await f.connect()
  a.edit(1, 2, ''); b.edit(5, 5, 'peer')
  await a.sync(); await b.sync(); await a.sync()
  a.undo(); await a.sync(); await b.sync()
  assert.equal(f.text, 'a\nb\r\ncpeer\r\n')
})

test('mixed-ending range undo preserves concurrent prefix/suffix writing and exact restored bytes', async () => {
  for (const original of ['a\nb\r\nc\nd\r\n', 'same\nsame\r\nsame\n']) {
    const length = normalizedSource(original).length
    for (let from = 0; from < length; from++) for (const to of [from + 1, length]) {
      const f = fixture(original), a = await f.connect(), b = await f.connect()
      a.edit(from, to, ''); b.edit(0, 0, 'prefix '); b.edit(b.state.doc.length, b.state.doc.length, ' suffix')
      await a.sync(); await b.sync(); await a.sync(); a.undo(); await a.sync(); await b.sync()
      // When the whole document was deleted, stock history chooses where to
      // restore it relative to concurrent boundary inserts. Preserve both peer
      // passages and every original byte without inventing a different order.
      assert.equal(f.text.split('prefix ').length, 2); assert.equal(f.text.split(' suffix').length, 2)
      assert.equal(f.text.replace('prefix ', '').replace(' suffix', ''), original, JSON.stringify({ original, from, to }))
    }
  }
})

test('random concurrent insert/delete batches converge with duplicate delivery', async () => {
  const f = fixture('aaaa\n中中\r\n'), peers = await Promise.all([f.connect(), f.connect(), f.connect()])
  let seed = 42
  const random = (n: number) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed % n }
  for (let round = 0; round < 100; round++) {
    for (const peer of peers) {
      const from = random(peer.state.doc.length + 1), to = Math.min(peer.state.doc.length, from + random(3))
      peer.edit(from, to, ['x', '', '\n', '中'][random(4)]!)
    }
    const order = round % 2 ? peers : [...peers].reverse()
    for (const peer of order) {
      if (round % 7 === 0) await peer.access.exchange(peer.client.request())
      await peer.sync()
    }
    for (const peer of peers) await peer.sync()
    for (const peer of peers) assert.equal(fileText(peer.state), f.text)
  }
})

test('failed writes and outside mutations never acknowledge a local draft', async () => {
  const f = fixture('original'), a = await f.connect(); a.edit(0, 0, 'local ')
  f.fail(); await assert.rejects(a.sync(), /Disk unavailable/)
  assert.equal(a.client.version, 0); assert.equal(f.text, 'original'); assert.equal(a.client.pending, 1)
  f.fail(false); await a.sync(); assert.equal(f.text, 'local original')
  a.edit(0, 0, 'unsent '); f.outside('outside')
  await assert.rejects(a.sync(), /outside/); assert.equal(fileText(a.state), 'unsent local original'); assert.equal(f.text, 'outside')
})

test('reader, filesystem policy and participant scope cannot be bypassed', async () => {
  const f = fixture(), writer = await f.connect(), reader = await f.connect('read')
  assert.throws(() => reader.edit(0, 0, 'X'), /read-only/)
  const forged = { ...reader.client.request(), updates: [{ sequence: 1, changes: ChangeSet.of({ from: 0, insert: 'X' }, f.text.length).toJSON() }] }
  await assert.rejects(reader.access.exchange(forged), /read-only/)
  await assert.rejects(writer.access.exchange(reader.client.request()), /ended/)
  f.deny(); writer.edit(0, 0, 'X'); await assert.rejects(writer.sync(), /policy/)
  await assert.rejects(f.connect(), /policy/); await reader.sync(); assert.equal(f.text, 'Hello\n')
})

test('invalid versions, lengths and sequences leave the authority unchanged', async () => {
  const f = fixture(), a = await f.connect(); const request = a.client.request()
  for (const version of [-1, 1, NaN, 0.5]) await assert.rejects(a.access.exchange({ ...request, version }), /Invalid/)
  await assert.rejects(a.access.exchange({ ...request, updates: [{ sequence: 2, changes: [6] }] }), /Invalid/)
  await assert.rejects(a.access.exchange({ ...request, updates: [{ sequence: 1, changes: [99, [0, 'x']] }] }))
  assert.equal(f.text, 'Hello\n'); await a.sync(); assert.equal(a.client.version, 0)
})

test('leaving the last participant retires the epoch; disposed scopes cannot rejoin', async () => {
  const f = fixture(), a = await f.connect(), old = a.client.request()
  await a.access.leave(a.client.joined); const b = await f.connect()
  assert.notEqual(a.client.joined.room, b.client.joined.room)
  await assert.rejects(a.access.exchange(old), /ended/)
  await b.access.dispose(); await assert.rejects(b.access.join('note.md', f.version, 'write'), /ended/)
})

test('disposal drains a started publication and refuses already queued edits', async () => {
  const f = fixture('abc'), a = await f.connect(), b = await f.connect()
  let entered!: () => void, release!: () => void
  const started = new Promise<void>(resolve => { entered = resolve }), gate = new Promise<void>(resolve => { release = resolve }), save = f.storage.save
  f.storage.save = async (...args) => { entered(); await gate; return save(...args) }
  a.edit(0, 0, 'A'); const accepted = a.access.exchange(a.client.request()); await started
  const rejected = assert.rejects(a.access.exchange(a.client.request()), /ended/), disposed = a.access.dispose()
  release(); await accepted; await disposed; await rejected; await b.sync()
  assert.equal(f.text, 'Aabc'); assert.equal(fileText(b.state), f.text); assert.equal(f.saves, 1)
})

test('bounded replay expires an old participant without losing its local draft', async () => {
  const f = fixture(''), writer = await f.connect(), reader = await f.connect()
  reader.edit(0, 0, 'retained')
  let version = 0, sequence = 0
  for (let batch = 0; batch < 65; batch++) {
    const updates = Array.from({ length: 64 }, (_, index) => ({ sequence: ++sequence,
      changes: ChangeSet.of(index % 2 ? { from: 0, to: 1 } : { from: 0, insert: 'x' }, index % 2 ? 1 : 0).toJSON() }))
    const result = await writer.access.exchange({ ...writer.client.joined, version, updates }); version = result.version
  }
  await assert.rejects(reader.sync(), /history expired/)
  assert.equal(fileText(reader.state), 'retained'); assert.equal(f.text, '')
})

test('reviewed outside edits start a fresh epoch without waiting for other old participants', async () => {
  const f = fixture('original'), a = await f.connect(), b = await f.connect()
  a.edit(0, 0, 'draft '); f.outside('reviewed outside')
  const fresh = await f.connect(); assert.notEqual(fresh.client.joined.room, a.client.joined.room)
  await assert.rejects(a.sync(), /ended/); await assert.rejects(b.sync(), /ended/)
  fresh.edit(0, 0, 'new '); await fresh.sync(); assert.equal(f.text, 'new reviewed outside'); assert.equal(fileText(a.state), 'draft original')
})

test('participant and UTF-8 document bounds refuse admission without changing the file', async () => {
  const f = fixture('abc')
  for (let index = 0; index < 32; index++) await f.connect()
  await assert.rejects(f.connect(), /32 participants/)
  const large = fixture('汉'.repeat(350000)); await assert.rejects(large.connect(), /1 MiB/)
  assert.equal(large.saves, 0); assert.equal(f.text, 'abc')
})
