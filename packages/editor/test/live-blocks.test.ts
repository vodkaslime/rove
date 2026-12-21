import test from 'node:test'
import assert from 'node:assert/strict'
import { Schema } from 'prosemirror-model'
import { replayDocumentTransactions } from '../src/client/document-transactions.js'
import { EditorState } from 'prosemirror-state'
import { closeHistory, history, redo, undo } from 'prosemirror-history'
import { LiveBlockAuthority, type LiveBlockStorage } from '../src/host/live-blocks.js'
import { LiveBlockClient } from '../src/client/live-blocks.js'
import { LiveBlockSession } from '../src/client/live-block-session.js'
import { setImmediate } from 'node:timers/promises'
import { nativeDocumentSchema, NativeDocumentCodec } from '../src/host/native-document.js'
import { documentText, type NoteDocument, type NoteRecord } from '../src/shared/document.js'
import { liveBlockMetadata, type LiveBlockMetadataUpdate } from '../src/shared/live-blocks.js'
import { CellSelection, mergeCells } from 'prosemirror-tables'
import { nativeCorpus } from '../../../tests/native-document-fixture.js'

function fixture(initial?: NoteDocument) {
  const document: NoteDocument = initial ?? { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Native', createdAt: '2026-12-15T00:00:00Z', updatedAt: '2026-12-15T00:00:00Z',
    tags: [], properties: { priority: 0 }, blocks: [{ id: 'body', type: 'paragraph', content: [{ type: 'text', text: 'abcdef', styles: {} }] }] }
  let record: NoteRecord = { path: 'Notes/live.rove.json', version: '1', document }, tail: Promise<unknown> = Promise.resolve(), fail = false, deny = false, saves = 0
  const storage: LiveBlockStorage = {
    run: work => { const result = tail.then(work); tail = result.catch(() => {}); return result },
    read: async () => structuredClone(record), version: async () => record.version,
    writable: async () => { if (deny) throw new Error('Read-only filesystem policy') },
    save: async (path, document, version) => {
      if (fail) throw new Error('Disk unavailable')
      assert.equal(version, record.version); saves++
      record = { path, document: structuredClone(document), version: String(Number(version) + 1) }; return structuredClone(record)
    },
  }
  const authority = new LiveBlockAuthority(storage)
  const connect = async (role: 'read' | 'write' = 'write') => {
    const access = authority.scope(), joined = await access.join(record.path, record.version, role)
    let state = EditorState.create({ doc: nativeDocumentSchema().nodeFromJSON(joined.node), plugins: [history()] })
    const client = new LiveBlockClient(joined, state)
    const dispatch = (transaction: ReturnType<EditorState['tr']['insertText']>) => { client.local([transaction]); state = state.apply(transaction) }
    return { client, access, dispatch, pane: (transaction: ReturnType<EditorState['tr']['insertText']>) => { client.local([transaction]); state = state.apply(replayDocumentTransactions(state, [transaction])!) }, get state() { return state }, edit: (text: string, from: number, to = from) => dispatch(state.tr.insertText(text, from, to)),
      undo: () => undo(state, dispatch), redo: () => redo(state, dispatch),
      receive: (response: Awaited<ReturnType<typeof access.exchange>>) => { state = state.apply(client.receive(response, state)) },
      sync: async (metadata?: LiveBlockMetadataUpdate) => {
        let response, remaining = 100
        do {
          response = await access.exchange(client.request(metadata)); state = state.apply(client.receive(response, state))
          if (!--remaining) throw new Error('Fixture did not converge')
        } while (client.pending || !client.caughtUp)
        return response
      },
    }
  }
  return { authority, storage, connect, get record() { return record }, get text() { return documentText(record.document.blocks) }, get saves() { return saves },
    fail: (value = true) => { fail = value }, deny: (value = true) => { deny = value }, outside: () => { record = { ...record, version: String(Number(record.version) + 1) } } }
}

test('reviewed native recovery retains metadata and opaque blocks, rebases peer edits and retries a lost receipt once', async () => {
  const original = nativeCorpus(), f = fixture(original), peer = await f.connect(), access = f.authority.scope()
  const joined = await access.join(f.record.path, f.record.version, 'write'), codec = new NativeDocumentCodec(original)
  let state = EditorState.create({ doc: codec.node, plugins: [history()] }), document = original, lost = true
  const positions: number[] = []; state.doc.descendants((node, position) => { if (node.isText) positions.push(position) })
  state = state.apply(state.tr.insertText('Recovered ', positions[0]!)); document = { ...codec.document(state.doc, document), title: 'Reviewed title' }
  const session = new LiveBlockSession(joined, {
    state: () => state, document: () => document, changed: () => {}, leave: () => access.leave(joined),
    exchange: async request => { const value = await access.exchange(request); if (lost && f.saves > 1) { lost = false; throw new Error('Reply lost') } return value },
    apply: (transaction, next) => { state = state.apply(transaction); document = next },
  }, true)
  try {
    assert.equal(f.saves, 0); assert.ok(session.pending > 0)
    peer.edit('Peer ', positions[1]!); await peer.sync()
    await session.flush(); assert.equal(session.error, 'Reply lost')
    const saves = f.saves; await session.flush(true); await peer.sync()
    assert.equal(session.error, ''); assert.equal(session.pending, 0); assert.equal(f.saves, saves)
    assert.equal(document.title, 'Reviewed title'); assert.match(f.text, /Recovered /); assert.match(f.text, /Peer /)
    assert.equal(state.doc.eq(peer.state.doc), true)
    const opaque = original.blocks.find(block => block.id === 'opaque')!
    assert.deepEqual(f.record.document.blocks.find(row => row.id === 'opaque'), opaque)
    const read = await f.authority.scope().join(f.record.path, f.record.version, 'read')
    assert.throws(() => new LiveBlockSession(read, { state: () => state, document: () => document, exchange: request => access.exchange(request), apply: () => {}, changed: () => {}, leave: async () => {} }, true), /read-only/)
  } finally { await session.stop(); await access.dispose() }
})

for (const [direction, first, last] of [['horizontal', 'C', 'D'], ['vertical', 'A', 'C'], ['rectangle', 'A', 'D']]) {
  test(`a reopened canonical ${direction} table joins its active room and retains independent history`, async () => {
    const original = nativeCorpus(), f = fixture(original), a = await f.connect()
    const position = (state: EditorState, text: string) => {
      let at = -1
      state.doc.descendants((node, pos) => { if (node.isText && node.text === text) at = pos })
      assert.ok(at >= 0); return at
    }
    a.dispatch(a.state.tr.setSelection(CellSelection.create(a.state.doc, position(a.state, first!) - 2, position(a.state, last!) - 2)))
    assert.equal(mergeCells(a.state, a.dispatch), true); await a.sync()
    const access = f.authority.scope(), joined = await access.join(f.record.path, f.record.version, 'write')
    const codec = new NativeDocumentCodec(f.record.document)
    let state = EditorState.create({ doc: codec.node, plugins: [history()] }), document = f.record.document
    const savedPosition = position(state, last!)
    state = state.apply(state.tr.insertText('Earlier ', savedPosition).setMeta('addToHistory', false))
    state = state.apply(state.tr.delete(savedPosition, savedPosition + 'Earlier '.length))
    const savedVersion = f.record.version
    const session = new LiveBlockSession(joined, {
      state: () => state, document: () => document, exchange: request => access.exchange(request),
      apply: (transaction, next) => { state = state.apply(transaction); document = next },
      changed: () => {}, leave: () => access.leave(joined),
    })
    const dispatch = (transaction: EditorState['tr']) => {
      session.local([transaction]); state = state.apply(transaction); document = codec.document(state.doc, document)
    }
    try {
      assert.equal(f.record.version, savedVersion); assert.equal(session.pending, 0)
      assert.equal(undo(state, dispatch), true); await session.flush(); await a.sync()
      assert.ok(a.state.doc.textContent.includes('Earlier ' + last))
      assert.equal(redo(state, dispatch), true); await session.flush(); await a.sync()
      assert.equal(a.state.doc.textContent.includes('Earlier '), false)
      dispatch(closeHistory(state.tr))
      const insertion = position(state, last!)
      dispatch(state.tr.setStoredMarks(state.doc.nodeAt(insertion)!.marks).insertText('Rejoined ', insertion))
      await session.flush(); await a.sync(); assert.equal(session.error, '')
      assert.equal(a.undo(), true); await a.sync(); await session.flush()
      const expected = structuredClone(original)
      const rows = (expected.blocks.find(block => block.id === 'table')!.content as { rows: { cells: { text: string }[][] }[] }).rows
      const index = ['A', 'B', 'C', 'D'].indexOf(last!)
      rows[Math.floor(index / 2)]!.cells[index % 2]![0]!.text = 'Rejoined ' + last
      assert.equal(new NativeDocumentCodec(f.record.document).node.eq(new NativeDocumentCodec(expected).node), true)
      assert.deepEqual(f.record.document.blocks.filter(block => block.id !== 'table'), original.blocks.filter(block => block.id !== 'table'))
      assert.equal(a.state.doc.eq(state.doc), true)
      assert.equal(a.redo(), true); await a.sync(); await session.flush()
      assert.equal(undo(state, dispatch), true); await session.flush(); await a.sync()
      assert.equal(a.undo(), true); await a.sync(); await session.flush()
      assert.deepEqual(f.record.document.blocks, original.blocks)
      assert.equal(a.state.doc.eq(state.doc), true); assert.equal(session.error, '')
    } finally { await session.stop() }
  })
}

for (const [direction, first, last] of [['horizontal', 'C', 'D'], ['vertical', 'A', 'C'], ['rectangle', 'A', 'D']]) for (const timing of ['after', 'peer-first', 'join-first']) {
  test(`an offline ${direction} merge joins with original undo and ${timing} peer input`, async () => {
    const original = nativeCorpus(), codec = new NativeDocumentCodec(original)
    let state = EditorState.create({ doc: codec.node, plugins: [history()] })
    const position = (value: EditorState, text: string) => {
      let at = -1; value.doc.descendants((node, pos) => { if (node.isText && node.text === text) at = pos })
      assert.ok(at >= 0); return at
    }
    state = state.apply(state.tr.setSelection(CellSelection.create(state.doc, position(state, first!) - 2, position(state, last!) - 2)))
    assert.equal(mergeCells(state, transaction => { state = state.apply(transaction) }), true)
    let document = codec.document(state.doc, original)
    const f = fixture(document), peer = await f.connect(), access = f.authority.scope()
    const joined = await access.join(f.record.path, f.record.version, 'write')
    const session = new LiveBlockSession(joined, {
      state: () => state, document: () => document, exchange: request => access.exchange(request),
      apply: (transaction, next) => { state = state.apply(transaction); document = next },
      changed: () => {}, leave: () => access.leave(joined),
    })
    const dispatch = (transaction: EditorState['tr']) => { session.local([transaction]); state = state.apply(transaction); document = codec.document(state.doc, document) }
    try {
      if (timing === 'after') { await session.flush(); await peer.sync() }
      const at = position(peer.state, last!)
      peer.dispatch(peer.state.tr.setStoredMarks(peer.state.doc.nodeAt(at)!.marks).insertText('Peer ', at))
      if (timing === 'join-first') await session.flush()
      await peer.sync(); await session.flush(); await peer.sync()
      assert.equal(session.error, ''); assert.equal(state.doc.eq(peer.state.doc), true)
      assert.equal(undo(state, dispatch), true); await session.flush(); await peer.sync()
      const expected = structuredClone(original), index = ['A', 'B', 'C', 'D'].indexOf(last!)
      const rows = (expected.blocks.find(block => block.id === 'table')!.content as { rows: { cells: { text: string }[][] }[] }).rows
      rows[Math.floor(index / 2)]!.cells[index % 2]![0]!.text = 'Peer ' + last
      assert.deepEqual(state.doc.toJSON(), new NativeDocumentCodec(expected).node.toJSON())
      assert.equal(redo(state, dispatch), true); await session.flush(); await peer.sync()
      assert.equal(peer.undo(), true); await peer.sync(); await session.flush()
      assert.equal(undo(state, dispatch), true); await session.flush(); await peer.sync()
      assert.equal(state.doc.eq(codec.node), true); assert.equal(state.doc.eq(peer.state.doc), true)
      assert.deepEqual(document.blocks.filter(block => block.id !== 'table'), original.blocks.filter(block => block.id !== 'table'))
      assert.equal(new NativeDocumentCodec(f.record.document).node.eq(codec.node), true); assert.equal(session.error, '')
    } finally { await session.stop() }
  })
}

test('canonical table joins refuse changed local text and metadata without applying anything', async () => {
  const f = fixture(nativeCorpus()), a = await f.connect(), cells: number[] = []
  a.state.doc.descendants((node, position) => { if (['cell', 'header_cell'].includes(node.type.spec.tableRole)) cells.push(position) })
  a.dispatch(a.state.tr.setSelection(CellSelection.create(a.state.doc, cells[0]!, cells[2]!)))
  assert.equal(mergeCells(a.state, a.dispatch), true); await a.sync()
  for (const changed of ['text', 'metadata']) {
    const access = f.authority.scope(), joined = await access.join(f.record.path, f.record.version, 'write')
    const codec = new NativeDocumentCodec(f.record.document)
    let state = EditorState.create({ doc: codec.node }), document = f.record.document, applied = false
    if (changed === 'text') state = state.apply(state.tr.insertText('Unsaved ', 3))
    else document = { ...document, title: 'Unsaved title' }
    const before = state.doc, version = f.record.version
    assert.throws(() => new LiveBlockSession(joined, {
      state: () => state, document: () => document, exchange: request => access.exchange(request),
      apply: () => { applied = true }, changed: () => {}, leave: () => access.leave(joined),
    }), /draft is retained/)
    assert.equal(applied, false); assert.equal(state.doc, before); assert.equal(f.record.version, version)
    await access.dispose()
  }
})

for (const [direction, first, last] of [['horizontal', 'C', 'D'], ['vertical', 'A', 'C'], ['rectangle', 'A', 'D']]) for (const target of ['A', 'B', 'C', 'D']) for (const timing of ['after', 'peer-first', 'merge-first']) {
  test(`${direction} native merge undo retains ${timing} styled peer typing in original cell ${target}`, async () => {
    const original = nativeCorpus(), f = fixture(original), a = await f.connect(), b = await f.connect()
    const position = (state: EditorState, text: string) => {
      let at = -1
      state.doc.descendants((node, pos) => { if (node.isText && node.text === text) at = pos })
      assert.ok(at >= 0); return at
    }
    const merge = () => {
      a.dispatch(a.state.tr.setSelection(CellSelection.create(a.state.doc, position(a.state, first!) - 2, position(a.state, last!) - 2)))
      assert.equal(mergeCells(a.state, a.dispatch), true)
    }
    const cursor = position(b.state, target)
    const typePeer = () => {
      const at = position(b.state, target)
      b.dispatch(b.state.tr.setStoredMarks(b.state.doc.nodeAt(at)!.marks).insertText('Peer ', at))
    }
    b.receive(await b.access.exchange(b.client.request(undefined, { name: 'Peer', selection: { anchor: cursor, head: cursor + 1 } })))
    if (timing !== 'after') {
      typePeer(); merge()
    } else {
      merge(); await a.sync(); await b.sync(); typePeer()
    }
    if (timing === 'merge-first') await a.sync()
    await b.sync(); await a.sync(); await b.sync()
    assert.equal(a.state.doc.eq(b.state.doc), true)
    const peerAt = position(a.state, 'Peer ' + target) + 5
    assert.deepEqual(a.client.peers.find(peer => peer.clientID === b.client.joined.clientID)?.selection, { anchor: peerAt, head: peerAt + 1 })
    assert.equal(a.undo(), true); await a.sync(); await b.sync()
    const expected = structuredClone(original)
    const table = expected.blocks.find(block => block.id === 'table')!
    const content = table.content as { rows: { cells: { text: string }[][] }[] }
    const index = ['A', 'B', 'C', 'D'].indexOf(target)
    content.rows[Math.floor(index / 2)]!.cells[index % 2]![0]!.text = 'Peer ' + target
    assert.equal(new NativeDocumentCodec(f.record.document).node.eq(new NativeDocumentCodec(expected).node), true)
    assert.deepEqual(f.record.document.blocks.filter(block => block.id !== 'table'), original.blocks.filter(block => block.id !== 'table'))
    assert.equal(a.state.doc.eq(b.state.doc), true)
    assert.equal(a.redo(), true); await a.sync(); await b.sync()
    assert.ok(a.state.doc.textContent.includes('Peer '))
    assert.equal(b.undo(), true); await b.sync(); await a.sync()
    assert.equal(a.state.doc.textContent.includes('Peer '), false)
    assert.equal(a.undo(), true); await a.sync(); await b.sync()
    assert.deepEqual(f.record.document.blocks, original.blocks)
    assert.equal(a.state.doc.eq(b.state.doc), true)
  })
}

for (const [direction, first, last] of [['horizontal', 'C', 'D'], ['vertical', 'A', 'C'], ['rectangle', 'A', 'D']]) {
  test(`${direction} canonical cell breaks retain default peer input and original text marks through both histories`, async () => {
    const original = nativeCorpus(), f = fixture(original), a = await f.connect(), b = await f.connect()
    const position = (state: EditorState, text: string) => {
      let at = -1; state.doc.descendants((node, pos) => { if (node.isText && node.text === text) at = pos })
      assert.ok(at >= 0); return at
    }
    a.dispatch(a.state.tr.setSelection(CellSelection.create(a.state.doc, position(a.state, first!) - 2, position(a.state, last!) - 2)))
    assert.equal(mergeCells(a.state, a.dispatch), true); await a.sync(); await b.sync()
    b.edit('Peer ', position(b.state, last!)); await b.sync(); await a.sync()
    assert.equal(a.undo(), true); await a.sync(); await b.sync()
    const expected = structuredClone(original), index = ['A', 'B', 'C', 'D'].indexOf(last!)
    const rows = (expected.blocks.find(block => block.id === 'table')!.content as { rows: { cells: { type: string; text: string; styles: Record<string, boolean> }[][] }[] }).rows
    rows[Math.floor(index / 2)]!.cells[index % 2]!.unshift({ type: 'text', text: 'Peer ', styles: {} })
    assert.deepEqual(a.state.doc.toJSON(), new NativeDocumentCodec(expected).node.toJSON())
    assert.equal(a.redo(), true); await a.sync(); await b.sync()
    assert.equal(b.undo(), true); await b.sync(); await a.sync()
    assert.equal(a.undo(), true); await a.sync(); await b.sync()
    assert.deepEqual(f.record.document.blocks, original.blocks); assert.equal(a.state.doc.eq(b.state.doc), true)
  })
}

test('native presence maps through confirmed and pending edits without saving labels or changing undo', async () => {
  const f = fixture(), a = await f.connect(), b = await f.connect('read')
  a.receive(await a.access.exchange(a.client.request(undefined, { name: 'Ada', selection: { anchor: 4, head: 7 } })))
  b.receive(await b.access.exchange(b.client.request(undefined, { name: 'Lin', selection: null })))
  assert.equal(f.saves, 0)
  assert.equal(b.client.peers.find(peer => peer.name === 'Ada')?.selection?.head, 7)
  assert.deepEqual(b.client.peers.map(peer => peer.number), [1, 2])
  assert.ok(b.client.peers.every(peer => !('token' in peer) && !('scope' in peer)))
  a.edit('XX', 3)
  assert.deepEqual(a.client.peers.find(peer => peer.name === 'Ada')?.selection, { anchor: 6, head: 9 })
  const lost = await a.access.exchange(a.client.request(undefined, { name: 'Ada', selection: { anchor: 6, head: 9 } }))
  await b.sync()
  assert.deepEqual(b.client.peers.find(peer => peer.name === 'Ada')?.selection, { anchor: 6, head: 9 })
  a.receive(await a.access.exchange(a.client.request(undefined, { name: 'Ada', selection: { anchor: 6, head: 9 } })))
  assert.equal(f.saves, 1); assert.equal(a.client.pending, 0)
  assert.throws(() => a.receive(lost), /stale/)
  assert.ok(!JSON.stringify(f.record.document).includes('Ada'))
  assert.equal(a.undo(), true); await a.sync(); await b.sync()
  assert.equal(f.text, 'abcdef')
  assert.deepEqual(b.client.peers.find(peer => peer.name === 'Ada')?.selection, { anchor: 4, head: 7 })
})

test('native presence rejects malformed coordinates before writing, hides disconnected peers and removes departed members', async context => {
  let now = Date.now(); context.mock.method(Date, 'now', () => now)
  const f = fixture(), a = await f.connect(), b = await f.connect()
  for (const presence of [{ name: 'x'.repeat(81), selection: null }, { name: 'A\nB', selection: null }, { name: 'A', selection: { anchor: -1, head: 3 } }, { name: 'A', selection: { anchor: 3, head: 1000 } }])
    await assert.rejects(a.access.exchange({ ...a.client.request(), presence }), /Invalid/)
  assert.equal(f.saves, 0)
  await a.sync(); await b.sync(); assert.equal(b.client.peers.length, 2)
  now += 15001; await b.sync(); assert.equal(b.client.peers.length, 1)
  await a.sync(); await b.sync(); assert.equal(b.client.peers.length, 2)
  await a.access.leave(a.client.joined); await b.sync(); assert.equal(b.client.peers.length, 1)
  const c = await f.connect(); await b.sync(); assert.equal(b.client.peers.at(-1)?.number, 3)
  await c.access.dispose(); await b.sync(); assert.equal(b.client.peers.length, 1)
})

test('native peers stay mapped through more pending steps than one publication batch', async () => {
  const f = fixture(), a = await f.connect(), b = await f.connect()
  a.receive(await a.access.exchange(a.client.request(undefined, { name: 'Ada', selection: { anchor: 4, head: 6 } })))
  await b.sync()
  for (let i = 0; i < 100; i++) b.edit('X', 3)
  b.receive(await b.access.exchange(b.client.request()))
  assert.equal(b.client.pending, 36)
  assert.deepEqual(b.client.peers.find(peer => peer.name === 'Ada')?.selection, { anchor: 104, head: 106 })
  await b.sync(); await a.sync()
  assert.deepEqual(a.client.peers.find(peer => peer.name === 'Ada')?.selection, { anchor: 104, head: 106 })
})

test('continuous native activity does not postpone the existing exchange deadline forever', async context => {
  const f = fixture(), a = await f.connect(); let exchanges = 0
  context.mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  const session = new LiveBlockSession(a.client.joined, {
    state: () => a.state, document: () => f.record.document,
    exchange: async request => { exchanges++; return a.access.exchange(request) },
    apply: () => {}, changed: () => {}, leave: () => a.access.leave(a.client.joined),
  })
  session.start()
  for (let i = 0; i < 10; i++) { session.local([]); context.mock.timers.tick(50); await setImmediate() }
  assert.ok(exchanges >= 3, String(exchanges)); assert.equal(f.saves, 0)
  await session.stop()
})

test('stock ProseMirror collaboration converges and each original history undoes only its writer', async () => {
  const f = fixture(), a = await f.connect(), b = await f.connect()
  a.edit('A', 4); b.edit('B', 6); await a.sync(); await b.sync(); await a.sync()
  assert.equal(f.text, 'aAbcBdef'); assert.equal(a.state.doc.textContent, f.text); assert.equal(b.state.doc.textContent, f.text)
  assert.equal(a.undo(), true); await a.sync(); await b.sync(); assert.equal(f.text, 'abcBdef')
  assert.equal(a.redo(), true); await a.sync(); await b.sync(); assert.equal(f.text, 'aAbcBdef')
  assert.equal(b.undo(), true); await b.sync(); await a.sync(); assert.equal(f.text, 'aAbcdef')
})

test('lost acknowledgment and new local edits preserve original steps without duplicate publication', async () => {
  const f = fixture(), a = await f.connect(), b = await f.connect()
  a.edit('A', 4); const lost = await a.access.exchange(a.client.request())
  b.edit('B', 6); await b.sync(); a.edit('C', 5); await a.sync(); await b.sync()
  assert.equal(f.text, 'aACbcBdef'); assert.equal(f.saves, 3)
  assert.throws(() => a.receive(lost), /stale/); assert.equal(a.state.doc.textContent, f.text)
  await a.sync(); assert.equal(f.saves, 3)
})

test('rebased overlapping deletes can drop unconfirmed steps while original undo still preserves peer writing', async () => {
  const f = fixture(), a = await f.connect(), b = await f.connect()
  a.edit('', 4, 7); b.edit('', 4, 7); await a.sync(); await b.sync(); await a.sync()
  assert.equal(f.text, 'aef'); assert.equal(a.client.pending, 0); assert.equal(b.client.pending, 0)
  b.edit('peer ', 3); await b.sync(); await a.sync(); a.undo(); await a.sync(); await b.sync()
  assert.equal(f.text, 'peer abcdef')
})

test('metadata uses original non-conflicting document merge and deduplicates a lost metadata receipt', async () => {
  const f = fixture(), a = await f.connect(), b = await f.connect(), base = liveBlockMetadata(f.record.document)
  const title = { id: crypto.randomUUID(), base, value: { ...base, title: 'Renamed' } }
  const properties = { id: crypto.randomUUID(), base, value: { ...base, properties: { ...base.properties, environment: 'local' } } }
  const first = await a.sync(title); assert.equal(first.metadataAccepted, true)
  b.edit('B', 4); const second = await b.sync(properties); assert.equal(second.metadataAccepted, true)
  assert.equal(f.record.document.title, 'Renamed'); assert.equal(f.record.document.properties.environment, 'local'); assert.equal(f.text, 'aBbcdef')
  const count = f.saves; assert.equal((await a.sync(title)).metadataAccepted, true); assert.equal(f.saves, count)
})

test('a metadata conflict rejects its accompanying text steps before any file save', async () => {
  const f = fixture(), a = await f.connect(), b = await f.connect(), base = liveBlockMetadata(f.record.document)
  await a.sync({ id: crypto.randomUUID(), base, value: { ...base, properties: { priority: 1 } } })
  b.edit('draft ', 3)
  await assert.rejects(b.sync({ id: crypto.randomUUID(), base, value: { ...base, properties: { priority: 2 } } }), /concurrently/)
  assert.equal(f.text, 'abcdef'); assert.equal(f.record.document.properties.priority, 1); assert.equal(b.client.pending, 1); assert.equal(b.state.doc.textContent, 'draft abcdef')
})

test('failed saving, filesystem policy and read-only membership leave the durable native document intact', async () => {
  const f = fixture(), a = await f.connect(), reader = await f.connect('read')
  a.edit('draft ', 3); f.fail(); await assert.rejects(a.sync(), /Disk/)
  assert.equal(f.saves, 0); assert.equal(a.client.version, 0); f.fail(false); f.deny(); await assert.rejects(a.sync(), /policy/)
  assert.throws(() => reader.edit('x', 3), /read-only/)
  await assert.rejects(reader.access.exchange({ ...reader.client.request(), steps: a.client.request().steps }), /read-only/)
  await assert.rejects(reader.access.exchange({ ...reader.client.request(), metadata: { id: crypto.randomUUID(), base: reader.client.metadata, value: reader.client.metadata } }), /read-only/)
  f.deny(false); await a.sync(); await reader.sync(); assert.equal(f.text, 'draft abcdef'); assert.equal(f.saves, 1)
})

test('invalid steps, unposted comment marks and replaced identities never enter the native authority', async () => {
  const f = fixture(), a = await f.connect(), request = a.client.request()
  await assert.rejects(a.access.exchange({ ...request, steps: [{ stepType: 'replace', from: 9999, to: 10000 }] }))
  const mark = a.state.schema.marks.comment!.create({ threadId: crypto.randomUUID() })
  await assert.rejects(a.access.exchange({ ...request, steps: a.state.tr.addMark(3, 5, mark).steps.map(step => step.toJSON()) }), /unposted/)
  const base = liveBlockMetadata(f.record.document)
  await assert.rejects(a.sync({ id: crypto.randomUUID(), base, value: { ...base, id: crypto.randomUUID() } }), /identity/)
  assert.equal(f.saves, 0); assert.equal(f.text, 'abcdef'); assert.equal(a.client.version, 0)
})

test('native scopes bind credentials, drain admitted writes and retire outside-file epochs', async () => {
  const f = fixture(), a = await f.connect(), b = await f.connect()
  await assert.rejects(b.access.exchange(a.client.request()), /ended/)
  let entered!: () => void, release!: () => void
  const started = new Promise<void>(resolve => { entered = resolve }), gate = new Promise<void>(resolve => { release = resolve }), save = f.storage.save
  f.storage.save = async (...args) => { entered(); await gate; return save(...args) }
  a.edit('A', 4); const accepted = a.access.exchange(a.client.request()); await started
  const queued = assert.rejects(a.access.exchange(a.client.request()), /ended/), disposed = a.access.dispose()
  release(); await accepted; await queued; await disposed; await b.sync(); assert.equal(f.text, 'aAbcdef')
  f.outside(); await assert.rejects(b.sync(), /outside/); const fresh = await f.connect()
  assert.notEqual(fresh.client.joined.room, b.client.joined.room); assert.equal(fresh.state.doc.textContent, f.text)
})


test('a second original pane with an independently constructed schema publishes into the same wire replica', async () => {
  const f = fixture(), a = await f.connect(), b = await f.connect(), schema = new Schema({ nodes: a.state.schema.spec.nodes, marks: a.state.schema.spec.marks })
  const pane = EditorState.create({ doc: schema.nodeFromJSON(a.state.doc.toJSON()), plugins: [history()] })
  assert.notEqual(pane.schema, a.state.schema)
  const transaction = pane.tr.insertText('second pane ', 3)
  a.pane(transaction); await a.sync(); await b.sync()
  assert.equal(f.text, 'second pane abcdef'); assert.equal(b.state.doc.textContent, f.text)
  assert.equal(a.client.pending, 0)
})
