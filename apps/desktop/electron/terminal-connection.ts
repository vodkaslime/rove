import type { TerminalInfo, TerminalConnectionOutput } from '@rove/runtime'

/** Native tab identity belongs to a project while its Host retains the process. */
export type NativeTerminalInfo = TerminalInfo & { tabId: string }

/** Parsed presentation and process status used when a browser reconnects. */
export interface NativeTerminalConnection {
  output: TerminalConnectionOutput
  info: NativeTerminalInfo
  exit?: { code: number; signal?: string | number }
  directoryWarning?: string
  historyError?: string
}
