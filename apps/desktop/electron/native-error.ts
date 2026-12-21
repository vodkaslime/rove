/** Preserve native failure details without Electron's IPC method wrapper. */
export const errorText = (error: unknown) => error instanceof Error
  ? error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '')
  : String(error)
