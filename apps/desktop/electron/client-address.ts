import { isAbsolute, resolve } from 'node:path'

/** Snapshot of the calling window's navigation when a native operation is admitted. */
export interface NativeClientSelection {
  workspace: string
  sessionId?: string
}

/** Native document identity and selection attached by the trusted Electron carrier. */
export interface NativeClientAddress {
  windowId: string
  pageId: string
  /** Persistent desktop-profile owner for remote layouts and terminal history. */
  clientId?: string
  selection?: NativeClientSelection
}

/** Read a document owner at the native Host JSON boundary; older direct callers have no owner. */
export function readNativeClientAddress(value: unknown): NativeClientAddress | undefined {
  if (value === undefined) return
  if (value === null || typeof value !== 'object' || !('windowId' in value) || !('pageId' in value)
    || typeof value.windowId !== 'string' || typeof value.pageId !== 'string'
    || !/^[a-zA-Z0-9-]{1,100}$/.test(value.windowId) || !/^[a-zA-Z0-9-]{1,100}$/.test(value.pageId)) {
    throw new Error('Invalid native Client address')
  }
  let selection: NativeClientSelection | undefined
  const clientId = 'clientId' in value ? value.clientId : undefined
  if (clientId !== undefined && (typeof clientId !== 'string' || !/^[a-zA-Z0-9-]{1,100}$/.test(clientId))) throw new Error('Invalid native Client identity')
  if ('selection' in value && value.selection !== undefined) {
    const input = value.selection
    if (!input || typeof input !== 'object' || !('workspace' in input) || typeof input.workspace !== 'string'
      || !isAbsolute(input.workspace) || input.workspace.includes('\0')) throw new Error('Invalid native workspace selection')
    const sessionId = 'sessionId' in input ? input.sessionId : undefined
    if (sessionId !== undefined && (typeof sessionId !== 'string' || !sessionId || sessionId.length > 1024 || /[\u0000-\u001f]/.test(sessionId))) throw new Error('Invalid native conversation selection')
    selection = { workspace: resolve(input.workspace), ...(sessionId === undefined ? {} : { sessionId }) }
  }
  return { windowId: value.windowId, pageId: value.pageId, ...(clientId ? { clientId } : {}), ...(selection ? { selection } : {}) }
}
