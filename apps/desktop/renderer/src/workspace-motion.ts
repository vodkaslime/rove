import { useLayoutEffect, useMemo, type RefObject } from 'react'

export interface WorkspaceMotion {
  /** Move a visual surface briefly. The returned disposer cancels only this playback. */
  play(request: { scope: 'app' | 'pane'; source?: Element; frames: { x: number; y: number }[]; duration: number }): () => void
}

export interface WorkspaceEffectsOwnerProps {
  workspaceRoot?: string
  motion: WorkspaceMotion
}

/** The frame owns visual targets; modules own triggers and animation recipes.
 * A source element identifies any module pane, including the Agent sidebar. */
export function useWorkspaceMotion(frame: RefObject<HTMLElement | null>, workspaceRoot: string | undefined, enabled: boolean): WorkspaceMotion {
  const owner = useMemo(() => {
    let active = false, current: Animation[] = []
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    const cancel = () => { current.forEach(animation => animation.cancel()); current = [] }
    const motion: WorkspaceMotion = { play(request) {
      if (!active || !workspaceRoot || reduced.matches || document.hidden || !document.hasFocus()) return () => {}
      const root = frame.current
      if (!root || !request.frames.length) return () => {}
      const source = request.source ?? document.activeElement
      const surface = source instanceof Element && root.contains(source)
        ? source.closest<HTMLElement>('.terminal-tabset, .agent-panel-content') : null
      if (!enabled && !surface?.classList.contains('agent-panel-content')) return () => {}
      // Explicit sources must belong to a visible module. Background notifications
      // may omit a source for app motion; pane motion always needs a visible pane.
      if (request.source && !surface || request.scope === 'pane' && !surface) return () => {}
      if (surface && (!source?.checkVisibility() || source.closest('[inert]'))) return () => {}
      const dialog = source?.closest<HTMLDialogElement>('dialog[open]')
      if (document.querySelector('dialog:modal') && !dialog) return () => {}
      const target = request.scope === 'app' ? root.querySelector<HTMLElement>('.desktop-panels') : dialog ?? surface
      if (!target) return () => {}
      // Native top-layer dialogs do not move with their DOM ancestors. Move a
      // module's active dialog alongside the app, or by itself in pane mode.
      const targets = request.scope === 'app' && dialog ? [target, dialog] : [target]
      cancel()
      const animations = targets.map(target => {
        const animation = target.animate(request.frames.map(({ x, y }) => ({ translate: `${x}px ${y}px` })), { duration: request.duration, easing: 'linear', fill: 'none' })
        animation.id = 'rove-workspace-motion'
        animation.onfinish = () => { animation.cancel(); current = current.filter(item => item !== animation) }
        return animation
      })
      current = animations
      return () => { animations.forEach(animation => animation.cancel()); current = current.filter(item => !animations.includes(item)) }
    } }
    return { motion, mount() {
      active = true
      const pause = () => { if (reduced.matches || document.hidden || !document.hasFocus()) cancel() }
      reduced.addEventListener('change', pause); document.addEventListener('visibilitychange', pause); window.addEventListener('blur', pause)
      return () => {
        active = false; cancel()
        reduced.removeEventListener('change', pause); document.removeEventListener('visibilitychange', pause); window.removeEventListener('blur', pause)
      }
    } }
  }, [frame, workspaceRoot, enabled])
  useLayoutEffect(() => owner.mount(), [owner])
  return owner.motion
}
