import type { BrowserWindow } from 'electron'

/** Let the native loading page paint before the original installer performs synchronous seed work. */
export async function waitForStartupPaint(window: BrowserWindow): Promise<void> {
  if (window.isDestroyed() || !window.isVisible() || window.isMinimized()) return
  const contents = window.webContents
  await new Promise<void>((resolve, reject) => {
    const finish = (error?: unknown) => {
      clearTimeout(timer)
      contents.removeListener('destroyed', destroyed)
      contents.removeListener('render-process-gone', crashed)
      window.removeListener('hide', hidden)
      window.removeListener('minimize', hidden)
      if (error === undefined) resolve()
      else reject(error)
    }
    const destroyed = () => finish(new Error('The startup window closed before it could render'))
    const crashed = () => finish(new Error('The startup renderer stopped before it could render'))
    const hidden = () => finish()
    const timer = setTimeout(() => finish(new Error('The startup page did not paint within 10 seconds')), 10_000)
    contents.once('destroyed', destroyed)
    contents.once('render-process-gone', crashed)
    window.once('hide', hidden)
    window.once('minimize', hidden)
    void Promise.resolve().then(() => contents.executeJavaScript(`new Promise(resolve => {
      if (performance.getEntriesByName('first-contentful-paint').length) { resolve(); return; }
      const observer = new PerformanceObserver(list => {
        if (list.getEntries().some(entry => entry.name === 'first-contentful-paint')) {
          observer.disconnect();
          resolve();
        }
      });
      observer.observe({ type: 'paint', buffered: true });
    })`)).then(() => finish(), finish)
  })
}
