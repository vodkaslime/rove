export interface FileDownloadState {
  id: string
  source: string
  sessionId: string
  phase: 'choosing' | 'downloading' | 'saved' | 'cancelled' | 'failed'
  received: number
  total?: number
  destination?: string
  error?: string
  opened?: boolean
}
