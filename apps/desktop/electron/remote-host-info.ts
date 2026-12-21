import { createRequire } from 'node:module'

/** Application compatibility and process identity advertised by an authenticated Host. */
export interface RemoteHostInfo {
  instanceId: string
  applicationVersion: string
  hostname: string
  platform: string
  workspace: string
  stopSupported?: boolean
}

/** Read the installed desktop package, including when this module runs from its build output. */
export const desktopApplicationVersion = createRequire(import.meta.url)('@rove/desktop/package.json').version as string

/** Validate the remote description before its paths or identity reach native window state. */
export function readRemoteHostInfo(input: unknown): RemoteHostInfo {
  if (!input || typeof input !== 'object') throw new Error('The remote Host returned an invalid description.')
  const keys = ['instanceId', 'applicationVersion', 'hostname', 'platform', 'workspace'] as const
  for (const key of keys) {
    const value = Reflect.get(input, key)
    if (typeof value !== 'string' || !value || /[\u0000-\u001f]/.test(value)) throw new Error('The remote Host returned an invalid description.')
  }
  const stopSupported = Reflect.get(input, 'stopSupported')
  if (stopSupported !== undefined && typeof stopSupported !== 'boolean') throw new Error('The remote Host returned an invalid shutdown capability.')
  return { ...Object.fromEntries(keys.map(key => [key, Reflect.get(input, key)])), ...(stopSupported === undefined ? {} : { stopSupported }) } as unknown as RemoteHostInfo
}
