/**
 * Browser half of the browse directory-picker backend: fills ui-workspace's
 * two directory-flow holes with the in-app Select Workspace Directory dialog
 * (figma `Harness` 813-23126 family), driving the node half's
 * `directoryPicker/list`/`directoryPicker/createDirectory` primitives.
 * Mounting this package therefore composes both sides of the browse
 * interaction with one cordis.yml row; no client code branches on a
 * capability kind. The dialog's copy is locale-registered here — the flow
 * package owns its own strings.
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis';
/** Required services (cordis fiber inject): the slot registry, workspace UI service, and locale. */
export declare const inject: string[];
/**
 * Client plugin body: register the dialog's dictionaries and the browse flow
 * into both directory-flow holes through `slots.inject()` because the
 * ui-workspace entries may activate later or replace their declarations.
 * @param ctx - client root context.
 */
export declare function apply(ctx: ClientContext): void;
//# sourceMappingURL=index.d.ts.map
declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface SlotMap {
    /** Replace the remote workspace directory chooser. Receives open/busy state and the original DirectoryFlowOwnerProps callbacks; exists while Rove's terminal frame is mounted. The shipped browser performs Host directory browsing. */
    'rove.workspace.directoryFlow': { kind: 'single'; scope: 'root'; owner: import('@deepseek-ai/dsh-client-ui-workspace/client').DirectoryFlowOwnerProps }
  }
}
