/**
 * Framework-free boot page and failure report. It remains available when a
 * client plugin fails because React arrives only with the UI renderer.
 * @module @deepseek-ai/dsh-client-web/src/boot-page
 */
import type { LoaderEntryState } from './loader-status.ts'
import css from './boot-page.module.css'

/** Create a div with one module class and optional text. */
function div(className: string | undefined, text?: string): HTMLDivElement {
  const el = document.createElement('div')
  el.className = className ?? ''
  if (text !== undefined) el.textContent = text
  return el
}

/** Kernel-owned page mounted below the application's root element. */
export class BootPage {
  private readonly root: HTMLDivElement
  private readonly card: HTMLDivElement
  private readonly wordmark: HTMLDivElement
  private readonly spinner: HTMLDivElement
  private readonly hint: HTMLDivElement
  private readonly states = new Map<string, LoaderEntryState>()
  private readonly active = new Set<string>()
  private total = 0
  private failure: string | undefined

  /**
   * Build and attach the boot page.
   * @param container - Application mount point.
   */
  constructor(container: HTMLElement) {
    this.root = div(css.boot)
    this.root.dataset.dshBoot = ''
    this.root.setAttribute('role', 'main')
    this.root.setAttribute('aria-label', window.roveLanguage?.initial.messages['Workspace startup'] ?? 'Workspace startup')
    this.card = div(css.card)
    this.wordmark = div(css.wordmark)
    this.wordmark.classList.add('startup-brand')
    // Fixed application artwork; no user markup.
    this.wordmark.innerHTML = "<span class=\"rove-brand\" role=\"img\" aria-label=\"Rove\"><svg class=\"brand-symbol\" viewBox=\"0 0 64 64\" width=\"24\" height=\"24\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M8 56V8h26c12 0 18 6 18 17v3H40v-3c0-3-2-5-6-5H20v36H8Z\"/><path d=\"M24 34h15l17 22H41Z\"/></svg><svg class=\"brand-wordmark\" viewBox=\"-2 12 208 59\" width=\"50\" height=\"14\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M0 64V18h10v7c5-6 12-9 22-7v11c-14-3-22 2-22 14v21H0Z\"/><path fill-rule=\"evenodd\" d=\"M64 16c16 0 25 10 25 25S80 66 64 66 39 56 39 41s9-25 25-25Zm0 10c-10 0-14 6-14 15s4 15 14 15 14-6 14-15-4-15-14-15Z\"/><path d=\"M96 18h12l14 35 14-35h12l-20 46h-12L96 18Z\"/><path fill-rule=\"evenodd\" d=\"M204 44h-38c1 8 6 13 15 13 7 0 12-2 17-5l6 8c-6 4-14 7-23 7-16 0-27-10-27-26 0-15 10-25 25-25s25 10 25 25v3Zm-38-9h26c-2-7-6-10-13-10s-11 4-13 10Z\"/></svg></span>"
    this.spinner = div(css.spinner)
    this.spinner.dataset.dshBootSpinner = ''
    this.spinner.setAttribute('aria-hidden', 'true')
    this.hint = div(css.hint, window.roveLanguage?.initial.messages['Opening workspace…'] ?? 'Opening workspace…')
    this.hint.setAttribute('role', 'status')
    this.card.append(this.wordmark, this.spinner, this.hint)
    this.root.append(this.card)
    container.append(this.root)
    this.updateProgress()
  }

  /**
   * Set the number of loader entries represented by the progress arc.
   * @param total - Complete boot roster size.
   */
  setTotal(total: number): void {
    this.total = total
    this.updateProgress()
  }

  /**
   * Project one loader entry's fiber state.
   * @param id - Loader entry name.
   * @param state - Projected fiber state.
   */
  setState(id: string, state: LoaderEntryState): void {
    this.states.set(id, state)
    if (state === 'active') this.active.add(id)
    this.updateProgress()
    this.render()
  }

  /**
   * Display the boot failure report.
   * @param message - Failure report text.
   */
  fail(message: string): void {
    this.failure = message
    this.render()
  }

  /** Detach the page before or after the UI renderer takes the mount point. */
  dispose(): void {
    this.root.remove()
  }

  /** Redraw the state-dependent content below the wordmark. */
  private render(): void {
    const failed = [...this.states].filter(([, state]) => state === 'failed').map(([id]) => id)
    if (this.failure === undefined && failed.length === 0) {
      if (this.spinner.parentElement !== this.card) {
        this.card.replaceChildren(this.wordmark, this.spinner, this.hint)
      }
      return
    }
    const report = div(css.failed)
    report.append(div(css.failedTitle, window.roveLanguage?.initial.messages['Extension startup issues'] ?? 'Could not load extensions'))
    for (const id of failed) report.append(div(css.failedItem, id))
    if (this.failure !== undefined) report.append(div(css.failedItem, this.failure))
    this.card.replaceChildren(this.wordmark, report)
  }

  /** Grow the rotating arc monotonically as loader entries activate. */
  private updateProgress(): void {
    const ratio = this.total === 0 ? 0 : Math.min(this.active.size / this.total, 1)
    this.spinner.style.setProperty('--dsh-boot-arc', `${String(Math.round(72 + ratio * 216))}deg`)
  }
}
