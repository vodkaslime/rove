import { isAbsolute } from 'node:path'
import { z } from 'zod'
import type { DesktopProjectMutation, DesktopPluginRecord } from '@rove/harness-desktop/project-manager'
import type { RemoteHostInfo } from './remote-host-info.js'
import { coreProfileSourceLimit, readCoreProfileEdit, type CoreProfileSnapshot } from './core-profile.js'

export type RemotePluginMutation = Exclude<DesktopProjectMutation, { type: 'profile-refresh' }>
  | { type: 'profile-refresh'; revision: string; source: string }

/** One 1 MiB source can expand sixfold in the private JSON channel. */
export const remoteProfileMessageLimit = 8 * coreProfileSourceLimit

/** The native review and the SSH transaction must name the same Host and canonical history. */
export const remoteConversationDeletionRequest = z.object({
  expectedInstanceId: z.string().min(1).max(1024).regex(/^[^\u0000-\u001f\u007f]+$/),
  review: z.object({
    sessionId: z.string().min(1).max(1024).regex(/^[^\u0000-\u001f\u007f]+$/),
    revision: z.string().regex(/^[a-f0-9]{64}$/),
  }),
})
export type RemoteConversationDeletionRequest = z.infer<typeof remoteConversationDeletionRequest>

export interface RemoteConversationDeletionResult {
  deleted: boolean
  warning?: string
  host: RemotePluginResult
}

export function readCoreProfileSnapshot(input: unknown): CoreProfileSnapshot {
  if (!input || typeof input !== 'object') throw new Error('The remote configuration result is invalid.')
  const path: unknown = Reflect.get(input, 'path'), revision: unknown = Reflect.get(input, 'revision'), source: unknown = Reflect.get(input, 'source')
  const edit = readCoreProfileEdit(revision, source)
  if (typeof path !== 'string' || !path.startsWith('/') || !/^[a-f0-9]{64}$/.test(edit.revision)) throw new Error('The remote configuration identity is invalid.')
  return { path, ...edit }
}

/** Validate the original package manager's dependency and profile operations at the private SSH entry. */
export function readRemotePluginMutation(input: unknown): RemotePluginMutation {
  if (!input || typeof input !== 'object') throw new Error('Choose a plugin package operation.')
  const text = (key: string) => {
    const value = Reflect.get(input, key)
    if (typeof value !== 'string' || !value || /[\u0000-\u001f\u007f]/.test(value)) throw new Error(`Invalid plugin ${key}.`)
    return value
  }
  switch (Reflect.get(input, 'type')) {
    case 'profile-refresh': return { type: 'profile-refresh', ...readCoreProfileEdit(Reflect.get(input, 'revision'), Reflect.get(input, 'source')) }
    case 'plugin-add': return { type: 'plugin-add', spec: text('spec') }
    case 'plugin-remove': return { type: 'plugin-remove', name: text('name') }
    case 'plugin-update': return { type: 'plugin-update', name: text('name'), version: text('version') }
    case 'plugin-archive': {
      const path = text('path')
      if (!isAbsolute(path)) throw new Error('Choose an absolute archive path on the remote Host.')
      return { type: 'plugin-archive', path, ...(Reflect.get(input, 'expectedName') === undefined ? {} : { expectedName: text('expectedName') }) }
    }
    default: throw new Error('Unsupported remote plugin package operation.')
  }
}

/** Private controller result; the sign-in URL must never enter user-visible progress. */
export interface RemotePluginResult {
  plugins: readonly DesktopPluginRecord[]
  running: boolean
  info?: RemoteHostInfo
  loginUrl?: string
  profile?: CoreProfileSnapshot
}
