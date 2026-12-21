/** Desktop terminal preferences shared by the Host schema and the renderer. */
export const TERMINAL_COLOR_KEYS = ['background', 'foreground', 'cursor', 'cursorAccent', 'selectionBackground', 'selectionForeground',
  'black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white',
  'brightBlack', 'brightRed', 'brightGreen', 'brightYellow', 'brightBlue', 'brightMagenta', 'brightCyan', 'brightWhite'] as const
export type TerminalColor = typeof TERMINAL_COLOR_KEYS[number]
export type TerminalColors = Partial<Record<TerminalColor, string>>

export interface TerminalPreferences {
  fontFamily: string
  fontSize: number
  minimumContrastRatio: number
  /** Opaque #RGB or #RRGGBB xterm color overrides; absent entries follow the app theme or xterm palette. */
  colors: TerminalColors
  cursorStyle: 'block' | 'bar' | 'underline'
  cursorBlink: boolean
  screenReaderMode: boolean
  scrollback: number
  nativeShortcuts: boolean
  restoreOutput: boolean
  restoreDirectory: boolean
}

export const TERMINAL_SETTINGS_NAMESPACE = 'rove-terminal'
export const DEFAULT_TERMINAL_PREFERENCES: TerminalPreferences = {
  fontFamily: 'JetBrains Mono, SFMono-Regular, Consolas, monospace',
  fontSize: 13,
  minimumContrastRatio: 4.5,
  colors: {},
  cursorStyle: 'block',
  cursorBlink: true,
  screenReaderMode: false,
  scrollback: 10000,
  nativeShortcuts: false,
  restoreOutput: true,
  restoreDirectory: true,
}
