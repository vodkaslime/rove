import test from 'node:test'
import assert from 'node:assert/strict'
import { access, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { createAppHost } from '../electron/app-host.js'

test('native Host reads its application home on cold startup and resumes a Session from another launch project', { timeout: 30000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-host-data-home-'))
  const a = join(root, 'a'), b = join(root, 'b'), dataHome = join(root, 'application')
  await mkdir(a); await mkdir(b)
  const names = ['ROVE_WORKSPACE', 'ROVE_DATA_HOME', 'ROVE_SETTINGS_PATH', 'ROVE_SESSION_ID'] as const
  const previous = Object.fromEntries(names.map(name => [name, process.env[name]]))
  let host: Awaited<ReturnType<typeof createAppHost>> | undefined
  const invoke = async (channel: string, ...args: unknown[]) => {
    const response = await host!.fetch(new Request('http://rove/invoke', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ channel, args }) }))
    const value = await response.json() as { result: any; error?: string }
    if (!response.ok) throw new Error(value.error)
    return value.result
  }
  try {
    Object.assign(process.env, { ROVE_WORKSPACE: a, ROVE_DATA_HOME: dataHome, ROVE_SETTINGS_PATH: join(root, 'native-settings.json') })
    delete process.env.ROVE_SESSION_ID
    host = await createAppHost()
    await invoke('rove:model:configure', null)
    const id = (await invoke('rove:state')).sessionId as string
    assert.deepEqual(await invoke('rove:sessions:location', id), { sessionId: id, workspace: a })
    await assert.rejects(invoke('rove:sessions:location', 'missing'), /Saved session not found/)
    assert.equal((await invoke('rove:state')).sessionId, id, 'Metadata lookup does not change the selected Agent')
    await invoke('rove:sessions:rename', id, 'Shared native history')
    const bytes = Buffer.from('Native uploaded file remains in the application home')
    const response = await host.fetch(new Request(`http://rove/api/session/uploadFileBinary?sessionId=${id}&name=shared.txt`, {
      method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: bytes,
    }))
    assert.equal((await response.json() as { ok: boolean }).ok, true)
    const hash = createHash('sha256').update(bytes).digest('hex')
    const attachment = join(dataHome, 'attachments/v1/files', hash.slice(0, 2), hash, 'shared.txt')
    assert.deepEqual(await readFile(attachment), bytes)
    await host.dispose(); host = undefined
    Object.assign(process.env, { ROVE_WORKSPACE: b, ROVE_SESSION_ID: id })
    host = await createAppHost()
    await invoke('rove:model:configure', null)
    const reopened = await invoke('rove:state')
    assert.equal(reopened.sessionId, id)
    assert.equal(reopened.workspace.rootDir, a, 'The restored Session retains its recorded project')
    assert.equal((await invoke('rove:sessions:list')).find((row: { id: string }) => row.id === id)?.title, 'Shared native history')
    assert.deepEqual(await readFile(attachment), bytes)
    for (const project of [a, b]) await assert.rejects(access(join(project, '.rove/history')), { code: 'ENOENT' })
  } finally {
    try { await host?.dispose() } finally {
      for (const [name, value] of Object.entries(previous)) { if (value === undefined) delete process.env[name]; else process.env[name] = value }
      await rm(root, { recursive: true, force: true })
    }
  }
})
