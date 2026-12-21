import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createDesktopRuntime } from './desktop-runtime.js'
import { editorHostFixture } from './editor-host-fixture.js'
import { DocumentRepository } from '../../editor/src/host/documents.js'
import { prepareRetainedRecovery } from '../../../tests/fixtures/retained-recovery.js'
import type { RetainedVersions, RetainedVersionPreview, RetainedVersionResult } from '../../editor/src/shared/retained-history.js'

test('original Host browses and restores both retained formats with guarded previews and no replacement runtime', async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-retained-recovery-host-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(root, { recursive: true, force: true }) })
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
  const data = await prepareRetainedRecovery(repo, root, runtime), call = await editorHostFixture(runtime.ctx, 'retained-recovery')
  for (const kind of ['native', 'markdown'] as const) {
    const namespace = kind === 'native' ? data.nativeNamespace : data.sourceNamespace, key = kind === 'native' ? data.nativeKey : data.sourceKey
    const versions = await call<RetainedVersions>('history.retainedVersions', { namespace }); assert.equal(versions.total, 2)
    const destination = 'Notes/Recovered/host' + (kind === 'native' ? '.rove.json' : '.md')
    const preview = await call<RetainedVersionPreview>('history.previewRetained', { namespace, key, destination })
    assert.equal(preview.kind, kind)
    await assert.rejects(call('history.restoreRetained', { namespace, key, destination, version: 'stale' }), /changed/)
    const result = await call<RetainedVersionResult>('history.restoreRetained', { namespace, key, destination, version: preview.version })
    assert.equal(result.path, destination); assert.equal(result.kind, kind)
    const content = await readFile(join(root, destination), 'utf8')
    if (preview.kind === 'markdown') assert.equal(content, preview.text)
    else assert.deepEqual(JSON.parse(content).properties, preview.document.properties)
    await assert.rejects(call('history.restoreRetained', { namespace, key, destination, version: preview.version }), /already exists/)
  }
  const configuration = await call<{ revision: number }>('settings')
  await call('configure', { revision: configuration.revision, value: { libraryFolders: ['Writing'] } })
  const request = { namespace: data.nativeNamespace, key: data.nativeKey, destination: 'Notes/previous-root.rove.json' }
  await assert.rejects(call('history.previewRetained', request), /configured document library/)
  const preview = await call<RetainedVersionPreview>('history.previewRetained', { ...request, destination: 'Writing/current-root.rove.json' })
  const restored = await call<RetainedVersionResult>('history.restoreRetained', { ...request, destination: preview.destination, version: preview.version })
  assert.equal(restored.path, preview.destination)
  assert.equal(runtime.ctx.session.events.some(event => event.type === 'model/request'), false)
})
