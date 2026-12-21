import type { Page } from '@playwright/test'

/** Passive evidence for original source-view scroll restoration. This observes
 * DOM geometry and saved anchors; it never scrolls, dispatches or edits a view. */
export async function observeSourceViewports(page: Page) {
  await page.evaluate(() => {
    const events: unknown[] = [], observed = new WeakSet<Element>()
    let frame = 0
    const saved = () => {
      for (const key of Object.keys(localStorage)) if (key.startsWith('rove.editor.draft.v1.')) {
        try {
          const value = JSON.parse(localStorage.getItem(key)!)
          return { active: value.activeSourcePane, panes: value.sourcePanes?.map((pane: { slot: number; readingPosition: unknown }) => ({ slot: pane.slot, position: pane.readingPosition })) }
        } catch { /* An incomplete fixture record is simply unavailable. */ }
      }
    }
    // Read-only diagnostics of the original owner. These private fields are
    // evidence only and must never become part of application behavior.
    const navigation = (scroller: Element) => {
      const view = Reflect.get(scroller.querySelector('.cm-content') ?? {}, 'cmTile')?.view
      const owner = view?.plugins?.map((plugin: { value: unknown }) => plugin.value).find((value: object) => value && 'scrolled' in value && 'retain' in value)
      const target = owner?.target?.value
      return { viewport: view?.viewport, measured: owner && { top: owner.top, height: owner.height, contentHeight: owner.contentHeight },
        target: target && { position: target.range?.head, yMargin: target.yMargin, isSnapshot: target.isSnapshot },
        headings: [...scroller.querySelectorAll('.cm-line[class*="rove-md-heading"]')].map(line => ({ text: line.textContent, height: line.getBoundingClientRect().height })) }
    }
    const geometry = (reason: string) => {
      frame = 0
      const panes = [...document.querySelectorAll<HTMLElement>('[data-source-pane]')].map(pane => {
        const scroller = pane.querySelector<HTMLElement>('.cm-scroller')
        if (!scroller) return { slot: pane.dataset.documentPane }
        const bounds = scroller.getBoundingClientRect()
        return { slot: pane.dataset.documentPane, top: scroller.scrollTop, height: scroller.clientHeight, contentHeight: scroller.scrollHeight, navigation: navigation(scroller),
          lines: [...scroller.querySelectorAll('.cm-line')].flatMap(line => {
            const rect = line.getBoundingClientRect()
            return line.textContent?.trim() && rect.bottom > bounds.top - 60 && rect.top < bounds.top + 110
              ? [{ text: line.textContent, offset: rect.top - bounds.top, height: rect.height }] : []
          }), images: [...scroller.querySelectorAll<HTMLImageElement>('.rove-markdown-image img')].map(image => ({ ready: image.complete, natural: image.naturalHeight, height: image.getBoundingClientRect().height })) }
      })
      if (events.length < 3000) events.push({ reason, time: performance.now(), panes, saved: saved() })
    }
    const schedule = (reason: string) => { if (!frame) frame = requestAnimationFrame(() => geometry(reason)) }
    const resize = new ResizeObserver(() => schedule('resize'))
    const discover = () => {
      for (const element of document.querySelectorAll<HTMLElement>('[data-source-pane] .cm-scroller')) {
        if (observed.has(element)) continue
        observed.add(element); resize.observe(element)
        const content = element.querySelector('.cm-content'); if (content) resize.observe(content)
        element.addEventListener('scroll', () => {
          if (events.length < 3000) events.push({ reason: 'scroll', time: performance.now(), slot: element.closest<HTMLElement>('[data-source-pane]')?.dataset.documentPane, top: element.scrollTop, height: element.clientHeight, contentHeight: element.scrollHeight, navigation: navigation(element) })
          schedule('scroll frame')
        }, { passive: true, capture: true })
        for (const name of ['wheel', 'pointerdown', 'keydown']) element.addEventListener(name, event => {
          if (events.length < 3000) events.push({ reason: name, time: performance.now(), top: element.scrollTop,
            delta: event instanceof WheelEvent ? event.deltaY : undefined, key: event instanceof KeyboardEvent ? event.key : undefined })
        }, { passive: true, capture: true })
        schedule('mount')
      }
    }
    const mutations = new MutationObserver(discover); mutations.observe(document.body, { subtree: true, childList: true }); discover()
    document.addEventListener('load', event => { if (event.target instanceof HTMLImageElement && event.target.closest('.rove-markdown-media')) schedule('image load') }, true)
    Reflect.set(window, 'sourceViewportObservations', { events, snapshot: geometry })
  })
}
export async function sourceViewportObservations(page: Page, stage: string) {
  return page.evaluate(stage => {
    const observation = Reflect.get(window, 'sourceViewportObservations') as { events: unknown[]; snapshot(reason: string): void } | undefined
    observation?.snapshot(stage)
    return observation?.events ?? []
  }, stage)
}
