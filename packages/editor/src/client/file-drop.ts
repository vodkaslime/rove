import type { DragEvent } from 'react'

/** Local editors own file drops before the window's conversation attachment
 * listener. Keep the maintained editor's insertion and upload handlers; only
 * isolate their accepted drag from unrelated document-level receivers.
 */
function fileDrag(event: DragEvent<HTMLElement>) {
  if (!event.dataTransfer.types.includes('Files')) return
  const accepted = event.defaultPrevented
  event.preventDefault()
  event.stopPropagation()
  if (event.type === 'dragenter' || event.type === 'dragover') event.dataTransfer.dropEffect = accepted ? 'copy' : 'none'
}

export const editorFileDrop = {
  onDragEnter: fileDrag,
  onDragOver: fileDrag,
  onDragLeave: fileDrag,
  onDrop: fileDrag,
}
