import type { SelectionPart } from './document-agent.js'

/** Live text selection. Native positions are model coordinates, not file offsets. */
export type EditorSelection = {
  editorId: string; workspaceId: string; instanceId: string; documentId: string;
  revision: number; path: string; from: number; to: number; parts: SelectionPart[];
} & (
  | { surface: 'document'; epoch: number; slot: number }
  | { surface: 'markdown' }
)
