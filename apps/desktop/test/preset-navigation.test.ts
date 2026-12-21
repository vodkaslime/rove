import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Context } from '@deepseek-ai/cordis'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { ISessions } from '@deepseek-ai/dsh-api-session-controller/client'
import type { IWorkspaces } from '@deepseek-ai/dsh-api-workspace-controller/client'
import { UiWorkspaceService } from '../../../vendor/harness-client-ui-workspace/lib/types/client/navigation.js'
import { LayoutController } from '../../../vendor/harness-client-ui-layout/lib/types/client/service.js'

test('a late preset-specific creation cannot override a newer Workspace navigation', async () => {
  const ctx = new Context()
  // Geometry is irrelevant here; cancellation uses the actual Layout controller.
  ctx.provide('layout', new LayoutController({ selectPanel() {} } as never, () => true))
  const sessions = createSnapshotStore({ phase: 'ready', current: 'original', ids: ['original', 'other'], byId: {
    original: { id: 'original', cwd: '/workspace', blank: true },
    other: { id: 'other', cwd: '/workspace', blank: false },
  } })
  const workspaces = createSnapshotStore({ phase: 'ready', archivedSessionIds: [], items: [
    { workspaceId: 'workspace', path: '/workspace', sessionIds: ['original', 'other'], createdAt: new Date(0).toISOString() },
  ] })
  let release!: (id: string) => void
  const requests: unknown[] = []
  const service = new UiWorkspaceService(ctx, {} as never,
    { list: workspaces } as unknown as IWorkspaces,
    { list: sessions,
      create(options: unknown) { requests.push(options); return new Promise<string>(resolve => { release = resolve }) },
      open(id: string) { sessions.set({ ...sessions.getSnapshot(), current: id }) },
    } as unknown as ISessions)
  try {
    const pending = service.startSession(undefined, 'cordis')
    assert.deepEqual(requests, [{ workspaceId: 'workspace', agentPreset: 'cordis' }])
    assert.equal(sessions.getSnapshot().current, 'original')
    const refused = assert.rejects(pending, /superseded/)
    service.openSession('other' as never)
    release('late-creator')
    await refused
    assert.equal(sessions.getSnapshot().current, 'other')
    await service.startSession()
    assert.equal(sessions.getSnapshot().current, 'original', 'ordinary navigation still reuses the existing blank Session')
    assert.equal(requests.length, 1)
  } finally { await ctx.fiber.dispose() }
})
