import { isAbsolute } from 'node:path'
import { readFileSync } from 'node:fs'
import { cloudConfiguration } from './cloud-configuration.mjs'

/** Require an explicit live run and application; ordinary test commands never call a provider. */
export function liveConfiguration(env) {
  if (env.ROVE_QUALITY_LIVE !== '1') throw new Error('Set ROVE_QUALITY_LIVE=1 to run paid or local model qualification explicitly.')
  let cloud
  if (env.ROVE_QUALITY_CLOUD_CONFIG !== undefined) {
    if (!isAbsolute(env.ROVE_QUALITY_CLOUD_CONFIG)) throw new Error('ROVE_QUALITY_CLOUD_CONFIG must be an absolute configuration path.')
    for (const name of ['ROVE_QUALITY_MODEL', 'ROVE_QUALITY_BASE_URL', 'ROVE_QUALITY_API_KEY', 'ROVE_QUALITY_KEYLESS',
      'ROVE_QUALITY_CONTEXT_WINDOW', 'ROVE_QUALITY_MAX_TOKENS']) {
      if (env[name] !== undefined) throw new Error(`${name} must be unset when ROVE_QUALITY_CLOUD_CONFIG selects the complete cloud route.`)
    }
    let selected
    try { selected = JSON.parse(readFileSync(env.ROVE_QUALITY_CLOUD_CONFIG, 'utf8')) }
    catch { throw new Error('ROVE_QUALITY_CLOUD_CONFIG could not be read as JSON.') }
    cloud = cloudConfiguration(selected, env)
  }
  const model = cloud?.model ?? env.ROVE_QUALITY_MODEL?.trim()
  if (!model) throw new Error('ROVE_QUALITY_MODEL must identify the model being qualified.')
  let endpoint
  try { endpoint = new URL(cloud?.endpoint ?? env.ROVE_QUALITY_BASE_URL) } catch { throw new Error('ROVE_QUALITY_BASE_URL must be an explicit HTTP(S) API root.') }
  if (!['http:', 'https:'].includes(endpoint.protocol) || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
    throw new Error('Use an HTTP(S) API root without credentials, query parameters or fragments.')
  }
  const application = env.ROVE_QUALITY_APPLICATION, executable = env.ROVE_QUALITY_EXECUTABLE
  if (Boolean(application) === Boolean(executable) || !isAbsolute(application || executable)) {
    throw new Error('Select exactly one absolute ROVE_QUALITY_APPLICATION or ROVE_QUALITY_EXECUTABLE path.')
  }
  const apiKey = cloud?.apiKey ?? (env.ROVE_QUALITY_API_KEY?.trim() || '')
  const keyless = cloud ? false : env.ROVE_QUALITY_KEYLESS === '1'
  if ((!apiKey && !keyless) || (apiKey && keyless)) throw new Error('Supply ROVE_QUALITY_API_KEY or explicitly choose ROVE_QUALITY_KEYLESS=1, but not both.')
  const repetitions = Number(env.ROVE_QUALITY_REPETITIONS ?? 3)
  if (!Number.isInteger(repetitions) || repetitions < 1 || repetitions > 10) throw new Error('ROVE_QUALITY_REPETITIONS must be an integer from 1 to 10.')
  const capacity = name => {
    if (env[name] === undefined) return undefined
    const value = Number(env[name])
    if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`${name} must be a positive whole number.`)
    return value
  }
  const contextWindow = capacity('ROVE_QUALITY_CONTEXT_WINDOW'), maxTokens = capacity('ROVE_QUALITY_MAX_TOKENS')
  const preset = env.ROVE_QUALITY_PRESET ?? 'workspace'
  const presetLabel = new Map([['workspace', 'Workspace'], ['creator', 'Creator mode'], ['ptc', 'PTC mode']]).get(preset)
  if (!presetLabel) throw new Error('ROVE_QUALITY_PRESET must be workspace, creator or ptc.')
  return { model, endpoint: endpoint.href, application, executable, apiKey, keyless, repetitions, contextWindow, maxTokens, preset, presetLabel,
    cloud, api: cloud?.api ?? 'openai-completions' }
}

/** Remove the selected credential from retained text evidence. */
export function redactEvidence(text, apiKey) {
  if (!apiKey) return text
  return text.replaceAll(JSON.stringify(apiKey).slice(1, -1), '[REDACTED]').replaceAll(apiKey, '[REDACTED]')
}
