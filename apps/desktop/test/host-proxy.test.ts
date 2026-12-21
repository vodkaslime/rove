import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAppHost } from '../electron/app-host.js'
import { proxyRouteFor } from '@deepseek-ai/dsh-http-proxy'
import { webImageServer } from '../../../tests/fixtures/web-image-server.js'

test('Host startup installs original proxy routing and releases it after normal and failed startup', { timeout: 30000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-host-proxy-')), server = await webImageServer()
  const values: Record<string, string | undefined> = { ROVE_WORKSPACE: root, ROVE_DATA_HOME: join(root, 'data'), ROVE_SETTINGS_PATH: join(root, 'settings.json'), ROVE_MODEL: '',
    ROVE_PLUGIN_CONFIG: undefined, ROVE_CONFIG_PATCH: undefined, ROVE_SESSION_ID: undefined, ROVE_PLUGIN_DEV: undefined, ROVE_PLUGIN_PROFILE: undefined,
    HTTP_PROXY: server.proxy, HTTPS_PROXY: server.proxy, NO_PROXY: 'localhost,127.0.0.1', http_proxy: undefined, https_proxy: undefined, no_proxy: undefined, ALL_PROXY: undefined, all_proxy: undefined }
  const previous = Object.fromEntries(Object.keys(values).map(key => [key, process.env[key]])), url = new URL('http://images.example/picture.png')
  let host: Awaited<ReturnType<typeof createAppHost>> | undefined
  const before = proxyRouteFor(url)
  try {
    for (const [key, value] of Object.entries(values)) { if (value === undefined) delete process.env[key]; else process.env[key] = value }
    host = await createAppHost()
    assert.equal(proxyRouteFor(url).proxied, true)
    const response = await fetch(url, { signal: AbortSignal.timeout(5000) })
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), server.bytes)
    await host.dispose(); host = undefined
    assert.deepEqual(proxyRouteFor(url), before)
    process.env.ROVE_PLUGIN_CONFIG = join(root, 'missing-config.yml')
    await assert.rejects(createAppHost())
    assert.deepEqual(proxyRouteFor(url), before)
  } finally {
    await host?.dispose(); await server.close()
    for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete process.env[key]; else process.env[key] = value }
    await rm(root, { recursive: true, force: true })
  }
})
