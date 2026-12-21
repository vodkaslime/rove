/** Browser Tool plugin: whole-call composition and keyed atomic Tool views. */
export { apply, inject } from './apply.ts';
export type { ToolCallOwnerProps, ToolCallViewProps, ToolHostInfoInjected, ToolTreeProps, } from './contract/slots.ts';
//# sourceMappingURL=index.d.ts.map
/** Original presentation functions; availability follows the owning plugin. */
export interface ToolPresentation {
  ToolRow: typeof import('./tool/components/ToolRow.js').ToolRow
  toolRowModel: typeof import('./tool/models/tool-call-model.js').toolRowModel
  parsedToolCall: typeof import('./tool/models/raw-tool-call.js').parsedToolCall
}
declare module '@deepseek-ai/cordis' {
  interface Context { toolPresentation: ToolPresentation }
}
