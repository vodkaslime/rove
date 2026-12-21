/** Persist actual Harness settings and credentials using the same installed runtime as the CLI. */
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export const secrets = { alpha: 'saved-alpha-fixture-secret', beta: 'saved-beta-fixture-secret' }
export const keyRef = route => `ROVE_SAVED_MODEL_FIXTURE_${route.toUpperCase()}_KEY`

export async function savedModels({ root, baseURL }, options = {}) {
  const entry = process.env.ROVE_INTERACTIVE_CLI ?? process.env.ROVE_AUTOMATION_CLI
    ?? fileURLToPath(new URL('../apps/cli/dist/main.js', import.meta.url))
  const require = createRequire(entry)
  const { createRoveRuntime } = await import(pathToFileURL(require.resolve('@rove/runtime')).href)
  const dataHome = join(root, 'application')
  const settingsPath = options.defaultPath ? undefined : join(root, 'configuration', 'settings.json')
  const runtime = await createRoveRuntime({ rootDir: root, dataHome, profile: null, deferSessionStart: true,
    composition: { installAnchor: join(dirname(dirname(entry)), 'package.json'),
      bundles: ['@rove/runtime', '@rove/cli'], settingsPath },
  })
  try {
    await runtime.ctx.model.configure(null)
    const providers = {}
    for (const route of ['alpha', 'beta']) {
      if (options.omitProvider !== route) providers[route] = {
        api: 'openai-completions', baseURL: `${baseURL}/${route}`, displayName: `Saved ${route}`,
        models: [{ id: 'fixture' }], apiKeyEnv: keyRef(route), retryPolicy: { mode: 'normal', maxRetries: 0 },
      }
      if (options.omitCredential === route) await runtime.ctx.credentials.unset(keyRef(route))
      else await runtime.ctx.credentials.set(keyRef(route), secrets[route])
    }
    await runtime.ctx.settings.replace('llm-pi-ai', { providers })
    if (options.defaultProvider) await runtime.ctx.agentDefaultModel.saveSelection({ provider: options.defaultProvider, model: 'fixture' })
  } finally { await runtime.dispose() }
  return { ROVE_DATA_HOME: dataHome, ROVE_SETTINGS_PATH: settingsPath, ROVE_MODEL: null, ROVE_PROVIDER: null,
    ROVE_BASE_URL: null, ROVE_API_KEY: null, ROVE_IMAGE_INPUT: null }
}
