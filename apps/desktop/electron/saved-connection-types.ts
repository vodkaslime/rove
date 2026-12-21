/** Public connection preferences. Authentication is held by the native credential service. */
export interface SavedRemoteConnection {
  id: string
  name: string
  origin: string
  hostname: string
  hostWorkspace: string
  workspace: string
  sessionId?: string
  instanceId: string
  partition: string
  rememberSignIn: boolean
  openOnStartup: boolean
  ssh?: import('./ssh-types.js').SshTunnelOptions
}

export interface SavedConnectionsSnapshot {
  revision: number
  connections: Array<SavedRemoteConnection & { hasSignIn: boolean; error?: string }>
  storage: { available: boolean; message?: string }
}

export interface SaveRemoteConnection {
  revision: number
  name: string
  rememberSignIn: boolean
  openOnStartup: boolean
}
