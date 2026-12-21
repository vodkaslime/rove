import type { Terminal, IBuffer, IMarker } from '@xterm/xterm'
import { searchMatches, searchYield, snapshotSearch, waitForSearchTarget, type ApplicationSearch, type SearchItem } from '@rove/runtime/search'
import type { Translate } from '@rove/runtime/i18n'

/** UTF-16 offsets map to terminal cells, including wide and combined characters. */
export function terminalLine(buffer: IBuffer, start: number, cols: number) {
  let text = '', row = start
  const cells: { row: number; column: number; width: number }[] = []
  do {
    const line = buffer.getLine(row)
    if (!line) break
    const wrapped = buffer.getLine(row + 1)?.isWrapped
    const length = wrapped ? cols : line.translateToString(true).length
    let rendered = 0
    for (let column = 0; column < cols; column++) {
      const cell = line.getCell(column)
      if (!cell || cell.getWidth() === 0) continue
      if (wrapped && column === cols - 1 && !cell.getChars() && buffer.getLine(row + 1)?.getCell(0)?.getWidth() === 2) continue
      const chars = cell.getChars() || ' '
      if (!wrapped && rendered >= length) break
      for (let index = 0; index < chars.length; index++) cells.push({ row, column, width: cell.getWidth() })
      text += chars; rendered += chars.length
    }
    row++
  } while (buffer.getLine(row)?.isWrapped)
  return { text, cells, next: row }
}

export function registerTerminalSearch(search: ApplicationSearch, terminal: Terminal, workspaceRoot: string, tabId: string, label: () => string, t: () => Translate) {
  const id = 'terminal:' + tabId
  return search.register({ id, moduleId: 'terminal', workspaceRoot, viewIds: [id], label, search: snapshotSearch(async request => {
    const items: SearchItem[] = [], markers: IMarker[] = [], buffer = terminal.buffer.active, cols = terminal.cols
    request.signal.addEventListener('abort', () => { for (const marker of markers) marker.dispose() }, { once: true })
    let truncated = false
    for (let row = 0; row < buffer.length;) {
      if (row % 128 === 0) await searchYield(request.signal)
      const start = row, line = terminalLine(buffer, row, cols); row = line.next
      for (const match of searchMatches(line.text, request.query, 1001)) {
        if (items.length >= 2000) { truncated = true; break }
        const marker = buffer.type === 'normal' ? terminal.registerMarker(start - buffer.baseY - buffer.cursorY) : undefined
        if (marker) markers.push(marker)
        items.push({ id: start + ':' + match.from, title: label(), location: t()('Line {line}', { line: start + 1 }), excerpt: match.excerpt,
          reveal: async signal => {
            await search.navigate({ kind: 'tab', id: tabId }, signal)
            await waitForSearchTarget(() => terminal.element?.isConnected && terminal.element.clientWidth, signal)
            // Resizes or rewritten output cannot silently redirect a result.
            const currentRow = marker?.line ?? start
            if (marker?.isDisposed || terminal.buffer.active !== buffer || terminal.cols !== cols || terminalLine(buffer, currentRow, cols).text !== line.text)
              throw new Error('This content changed. Refresh the search and try again.')
            const first = line.cells[match.from]!, last = line.cells[match.to - 1]!, shift = currentRow - start
            terminal.select(first.column, first.row + shift, (last.row - first.row) * cols + last.column + last.width - first.column)
            terminal.scrollToLine(Math.max(0, first.row + shift - Math.floor(terminal.rows / 3))); terminal.focus()
          },
        })
      }
      if (truncated) break
    }
    return { items, coverage: t()('Retained terminal output, including wrapped lines. Cleared or discarded output is unavailable.'), warnings: truncated ? [t()('Showing the first 2000 matches. Refine the query to see fewer results.')] : [] }
  }) })
}
