import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { ISessions, SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { createSessionList, nativeConversation } from '../../../packages/desktop-client/src/client/session-list.js'

const id = (value: string) => value as SessionId

function fixture() {
  const root = id('root'), child = id('child'), leaf = id('leaf')
  const base = { displayTitle: 'Conversation', running: false, blank: false, updatedAt: 1 }
  const store = createSnapshotStore<SessionListState>({ phase: 'ready', ids: [root, child, leaf],
    byId: { [root]: { ...base, id: root }, [child]: { ...base, id: child, origin: 'subagent', parentId: root },
      [leaf]: { ...base, id: leaf, origin: 'subagent', parentId: child } },
    current: root, currentAddress: undefined, subagentsByParent: {}, jobsBySession: {} })
  const calls: string[] = [], opened: Parameters<ISessions['openSubagent']>[0][] = []
  const sessions = {
    list: store,
    async refresh() { calls.push('refresh') },
    open(selected: SessionId) {
      calls.push(`open:${selected}`)
      store.set({ ...store.getSnapshot(), current: selected, currentAddress: undefined })
    },
    async refreshSubagents(parent: SessionId) {
      calls.push(parent)
      const entry = { id: parent === root ? child : leaf, kind: 'child', mode: parent === root ? 'continuable' : 'one-shot' }
      store.set({ ...store.getSnapshot(), subagentsByParent: { ...store.getSnapshot().subagentsByParent,
        [parent]: { state: 'ready', entries: [entry] } } } as SessionListState)
    },
    openSubagent(address: Parameters<ISessions['openSubagent']>[0]) {
      opened.push(address)
      store.set({ ...store.getSnapshot(), current: address.childSessionId, currentAddress: address })
    },
  } as unknown as ISessions
  return { root, child, leaf, store, sessions, calls, opened,
    navigation: createSessionList(sessions, root, () => calls.push('reveal')) }
}

test('opening a nested search result validates each original catalog before selecting the one-shot child', async () => {
  const f = fixture()
  await f.navigation.openConversation(f.leaf, f.child)
  assert.deepEqual(f.calls, ['refresh', 'root', 'child'])
  assert.deepEqual(f.opened, [{ parentSessionId: f.child, childSessionId: f.leaf, mode: 'one-shot' }])
  assert.equal(nativeConversation(f.store.getSnapshot()), f.root)
})

test('a broken child catalog preserves the previous selection and can be retried', async () => {
  const f = fixture()
  const refresh = f.sessions.refreshSubagents.bind(f.sessions)
  f.sessions.refreshSubagents = async parent => {
    if (parent === f.child) throw new Error('The original catalog is unavailable')
    await refresh(parent)
  }
  await assert.rejects(f.navigation.openConversation(f.leaf, f.child), /catalog is unavailable/)
  assert.deepEqual(f.opened, [])
  assert.equal(f.store.getSnapshot().current, f.root)
  f.sessions.refreshSubagents = refresh
  await f.navigation.openConversation(f.leaf, f.child)
  assert.equal(f.opened.length, 1)
})

test('a diagnostic child entry does not become a continuable session', async () => {
  const f = fixture()
  f.sessions.refreshSubagents = async parent => {
    f.store.set({ ...f.store.getSnapshot(), subagentsByParent: {
      [parent]: { state: 'ready', entries: [{ id: f.child, kind: 'diagnostic', reason: 'corrupt' }] },
    } } as SessionListState)
  }
  await assert.rejects(f.navigation.openConversation(f.child, f.root), /subagent conversation is unavailable/)
  assert.deepEqual(f.opened, [])
})

test('missing or cyclic ancestry cannot be used as an ordinary native conversation', async () => {
  const f = fixture()
  const previous = f.store.getSnapshot()
  f.store.set({ ...previous, current: f.leaf, currentAddress: { parentSessionId: f.child, childSessionId: f.leaf, mode: 'one-shot' },
    byId: { ...previous.byId, [f.child]: { ...previous.byId[f.child]!, parentId: f.leaf } } })
  assert.equal(nativeConversation(f.store.getSnapshot()), undefined)
  await assert.rejects(f.navigation.openConversation(f.leaf, f.child), /invalid parent relationship/)
  f.store.set({ ...previous, current: f.leaf, byId: { [f.leaf]: previous.byId[f.leaf]! } })
  assert.equal(nativeConversation(f.store.getSnapshot()), undefined)
  await assert.rejects(f.navigation.openConversation(f.leaf, f.child), /parent conversation is unavailable/)
  assert.deepEqual(f.opened, [])
})

test('author navigation reveals the Agent panel only after the same catalog validation succeeds', async () => {
  const f = fixture()
  await f.navigation.openAuthor(f.leaf, f.child)
  assert.equal(f.calls.at(-1), 'reveal')
  assert.equal(nativeConversation(f.store.getSnapshot()), f.root)
})

test('returning from a cold nested child restores the parent address before opening it', async () => {
  const f = fixture()
  f.store.set({ ...f.store.getSnapshot(), current: f.leaf,
    currentAddress: { parentSessionId: f.child, childSessionId: f.leaf, mode: 'one-shot' } })
  await f.navigation.initialize()
  assert.equal(f.store.getSnapshot().current, f.leaf)
  assert.deepEqual(f.opened, [])
  await f.navigation.showParent()
  assert.deepEqual(f.opened, [{ parentSessionId: f.root, childSessionId: f.child, mode: 'continuable' }])
  assert.equal(nativeConversation(f.store.getSnapshot()), f.root)
  await f.navigation.showParent()
  assert.equal(f.store.getSnapshot().current, f.root)
  assert.equal(f.store.getSnapshot().currentAddress, undefined)
})

test('a cold parent catalog failure preserves the child and permits Back to parent retry', async () => {
  const f = fixture()
  f.store.set({ ...f.store.getSnapshot(), current: f.leaf,
    currentAddress: { parentSessionId: f.child, childSessionId: f.leaf, mode: 'one-shot' } })
  const refresh = f.sessions.refreshSubagents.bind(f.sessions)
  f.sessions.refreshSubagents = async () => { throw new Error('Parent catalog is unavailable') }
  await assert.rejects(f.navigation.showParent(), /Parent catalog is unavailable/)
  assert.equal(f.store.getSnapshot().current, f.leaf)
  assert.deepEqual(f.opened, [])
  f.sessions.refreshSubagents = refresh
  await f.navigation.showParent()
  assert.equal(f.store.getSnapshot().current, f.child)
})
