import { isAbsolute } from 'node:path'

/** OpenSSH owns configuration files, keys, agents and server identity verification. */
export interface SshTarget {
  destination: string
  configFile?: string
  identityFile?: string
}
export interface SshTunnelOptions extends SshTarget {
  remotePort: number
  localPort: number
  /** Canonical remote project when Rove prepares and starts its Host. */
  project?: string
}
export type SshOpenOptions = SshTarget & { localPort?: number } &
  ({ project: string; remotePort?: number } | { project?: undefined; remotePort: number })
export interface SshPrompt {
  id: string
  message: string
  kind: 'confirm' | 'secret' | 'notice'
}
export interface SshConnectionProgress {
  destination: string
  prompt?: SshPrompt
  preparation?: import('./ssh-provision.js').RemoteHostPreparation
}

/** Validate native IPC and saved preferences without parsing OpenSSH's configuration. */
export function readSshTarget(input: unknown): SshTarget {
  if (!input || typeof input !== 'object') throw new Error('Enter an SSH destination.')
  const destination = Reflect.get(input, 'destination')
  if (typeof destination !== 'string' || !destination || destination.startsWith('-') || /[\s\u0000-\u001f\u007f]/.test(destination) || destination.length > 1024) throw new Error('Use an SSH host alias or user@hostname.')
  const result: SshTarget = { destination }
  for (const key of ['configFile', 'identityFile'] as const) {
    const value = Reflect.get(input, key)
    if (value === undefined || value === '') continue
    if (typeof value !== 'string' || !isAbsolute(value) || /[\u0000-\u001f\u007f]/.test(value)) throw new Error('SSH configuration and identity files need absolute local paths.')
    result[key] = value
  }
  return result
}

export function readSshTunnelOptions(input: unknown): SshTunnelOptions {
  const target = readSshTarget(input)
  const remotePort = Reflect.get(input as object, 'remotePort'), localPort = Reflect.get(input as object, 'localPort')
  if (![remotePort, localPort].every(port => Number.isInteger(port) && port >= 1 && port <= 65535)) throw new Error('SSH forwarding requires valid local and remote ports.')
  const project = Reflect.get(input as object, 'project')
  return { ...target, remotePort, localPort, ...(project === undefined ? {} : { project: readSshProject(project) }) }
}

/** Project requests may use a remote home-relative path; installed metadata uses its canonical path. */
export function readSshProject(input: unknown): string {
  if (typeof input !== 'string' || !(input.startsWith('/') || input.startsWith('~/')) || /[\u0000-\u001f\u007f]/.test(input)) {
    throw new Error('Use an absolute remote project path or a path starting with ~/.')
  }
  return input
}

export function readSshOpenOptions(input: unknown): SshOpenOptions {
  const target = readSshTarget(input)
  const localPort = Reflect.get(input as object, 'localPort'), remotePort = Reflect.get(input as object, 'remotePort')
  if (localPort !== undefined && (!Number.isInteger(localPort) || localPort < 1 || localPort > 65535)) throw new Error('Invalid SSH forwarding port.')
  const project = Reflect.get(input as object, 'project')
  if (project !== undefined) return { ...target, project: readSshProject(project), ...(localPort === undefined ? {} : { localPort }) }
  if (!Number.isInteger(remotePort) || remotePort < 1 || remotePort > 65535) throw new Error('Invalid SSH forwarding port.')
  return { ...target, remotePort, ...(localPort === undefined ? {} : { localPort }) }
}

/** Only the loopback HTTP listener is reached through the SSH channel. The URL stays transient. */
export function sshHostUrl(input: string): URL {
  let url: URL
  try { url = new URL(input) } catch { throw new Error('Enter the sign-in URL printed by the remote Rove Host.') }
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || url.username || url.password || url.hash || url.pathname !== '/') {
    throw new Error('SSH requires the remote Host’s http://127.0.0.1 sign-in URL.')
  }
  return url
}
