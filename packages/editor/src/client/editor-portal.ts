import { useCallback, useLayoutEffect, useMemo, useState, useSyncExternalStore } from 'react'
import './editor-portal.css'

/** Use BlockNote's registered, themed portal roots outside pane clipping.
 * A modal editor must keep its UI inside that dialog's focus/top-layer scope. */
export function useEditorPortal(editor: { readonly domElement: HTMLElement | undefined }) {
  const [target, setTarget] = useState<HTMLElement>()
  useLayoutEffect(() => {
    const node = editor.domElement
    setTarget(node?.closest('dialog') ?? node?.ownerDocument.body)
  }, [editor])
  return useMemo(() => ({ default: target }), [target])
}

/** Retained editors can unmount their ProseMirror view before React removes
 * its old controls. Floating UI must stop reading coordinates at that point. */
export function useEditorMounted(editor: {
  readonly domElement: HTMLElement | undefined;
  onMount(callback: () => void): () => void;
  onUnmount(callback: () => void): () => void;
}) {
  const subscribe = useCallback((changed: () => void) => {
    const mounted = editor.onMount(changed), unmounted = editor.onUnmount(changed)
    return () => { mounted(); unmounted() }
  }, [editor])
  const snapshot = useCallback(() => !!editor.domElement?.isConnected, [editor])
  return useSyncExternalStore(subscribe, snapshot)
}
