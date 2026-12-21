/** Maximum UTF-8 size of one persisted terminal snapshot. */
export const TERMINAL_OUTPUT_MAX_BYTES = 1024 * 1024

/** Serialized normal-buffer output; restoring it starts a fresh shell. */
export interface TerminalOutput { data: string; cols: number; rows: number; capturedAt: string; truncated: boolean }

/** Live xterm presentation, including alternate buffer/modes, at an exact parsed output position. */
export interface TerminalConnectionOutput extends TerminalOutput { sequence: number }
