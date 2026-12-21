import { parseTerminalContexts, type TerminalContext } from '@rove/runtime/terminal-capture'
import { documentJson } from './document-edits.js'
import type { DocumentBlock, Json } from './document.js'

export interface TerminalOutputCapture {
  capture: TerminalContext & { command: NonNullable<TerminalContext['command']> }; text: string; truncated: boolean;
  filter?: { key: string; name: string; instanceId: string };
}
export interface TerminalOutputBinding { terminalId: string; commandId: string; filterKey: string; filterInstanceId?: string }
export interface TerminalOutputData {
  version: 1; workspaceId: string; root: string; following: boolean;
  binding?: TerminalOutputBinding; saved?: TerminalOutputCapture;
}
const string = (value: unknown, max: number) => typeof value === 'string' && value.length > 0 && value.length <= max
export function validateTerminalOutput(value: unknown, root: string, binding?: TerminalOutputBinding): TerminalOutputCapture {
  const result = value as TerminalOutputCapture
  documentJson(value)
  if (!result || typeof result.text !== 'string' || result.text.length > 65536 || typeof result.truncated !== 'boolean') throw new Error('Invalid terminal output capture.')
  const capture = parseTerminalContexts([result.capture])[0]!
  if (capture.kind !== 'command' || !capture.command || capture.terminal.workspaceRoot !== root
    || binding && (capture.terminal.id !== binding.terminalId || capture.command.id !== binding.commandId)) throw new Error('The terminal output belongs to a different source.')
  const filter = result.filter
  if (filter && (!string(filter.key, 512) || !string(filter.name, 120) || !string(filter.instanceId, 128))) throw new Error('Invalid terminal output filter.')
  if (binding && ((filter?.key ?? '') !== binding.filterKey || binding.filterInstanceId !== undefined && filter?.instanceId !== binding.filterInstanceId)) throw new Error('The output filter changed. Preview again.')
  return { capture: capture as TerminalOutputCapture['capture'], text: result.text, truncated: result.truncated, ...(filter ? { filter: { ...filter } } : {}) }
}
export function terminalBinding(value: TerminalOutputCapture): TerminalOutputBinding {
  return { terminalId: value.capture.terminal.id, commandId: value.capture.command.id, filterKey: value.filter?.key ?? '', ...(value.filter ? { filterInstanceId: value.filter.instanceId } : {}) }
}
export function terminalOutputData(value: unknown): TerminalOutputData {
  const data = value as TerminalOutputData
  documentJson(value)
  if (!data || data.version !== 1 || !string(data.workspaceId, 512) || !string(data.root, 8192) || typeof data.following !== 'boolean'
    || !!data.binding !== !!data.saved) throw new Error('The saved terminal connection is invalid.')
  if (data.binding) {
    const binding = data.binding
    if (!string(binding.terminalId, 100) || !string(binding.commandId, 100) || typeof binding.filterKey !== 'string' || binding.filterKey.length > 512
      || binding.filterInstanceId !== undefined && !string(binding.filterInstanceId, 128)) throw new Error('The saved terminal connection is invalid.')
    const saved = validateTerminalOutput(data.saved, data.root, binding)
    return { version: 1, workspaceId: data.workspaceId, root: data.root, following: data.following, binding: terminalBinding(saved), saved }
  }
  return { version: 1, workspaceId: data.workspaceId, root: data.root, following: data.following }
}
export function terminalOutputSummary(value: TerminalOutputCapture) {
  const { capture } = value
  return [capture.terminal.name + ' · ' + capture.command.command, capture.capturedAt, value.text].filter(Boolean).join('\n')
}
export function terminalSnapshot(value: TerminalOutputCapture, id = crypto.randomUUID()): DocumentBlock {
  return { id, type: 'codeBlock', props: { language: 'text', terminalCapture: structuredClone(value) as unknown as Json },
    content: [{ type: 'text', text: terminalOutputSummary(value), styles: {} }] }
}
export function sameTerminalOutput(a: TerminalOutputCapture | undefined, b: TerminalOutputCapture | undefined) {
  if (!a || !b) return a === b
  return a.text === b.text && a.truncated === b.truncated && JSON.stringify(a.capture.command) === JSON.stringify(b.capture.command)
    && JSON.stringify(a.filter) === JSON.stringify(b.filter)
}
