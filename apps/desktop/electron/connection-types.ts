/** Public connection status excludes the Host token and session Cookie. */
export type NativeConnectionStatus = { kind: 'local'; restoring?: boolean; pendingCleanup?: import('./remote-window-cleanup.js').PendingRemoteWindow[] } | {
  kind: 'remote'
  phase: 'connecting' | 'connected' | 'disconnected'
  hostname: string
  origin: string
  workspace: string
  savedId?: string
  error?: string
  notice?: string
  noticeKey?: 'The remote Host restarted. Restored terminals start new shells.' | 'Repair the installed plugins in Remote Plugins, then reconnect this project.'
  stopSupported?: boolean
  conversationDeletionSupported?: boolean
  ssh?: import('./ssh-types.js').SshTunnelOptions
}
