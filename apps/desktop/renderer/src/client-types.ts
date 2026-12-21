import type * as Cordis from '@deepseek-ai/cordis'
import type * as SlotApi from '@deepseek-ai/dsh-client-ui-slots'
import type * as ClientStore from '@deepseek-ai/dsh-client-store'
import type { ThemeRuntime } from '@deepseek-ai/dsh-client-ui-theme/client'
import type { ClientRemote } from '@deepseek-ai/dsh-api-gateway/client'
import type { CordisRunnerFace } from '@deepseek-ai/dsh-cordis-client-runner/client'
import type { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import type { RoveFilesNavigation } from '../../../../packages/desktop-client/src/client/files-navigation.js'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-directory-picker-browse/client'

/** Optional feedback supplied by the enabled Quake module for the active workspace.
 * Use ctx.get('roveQuake') for optional access, or inject it for a hard dependency. */
export interface QuakeFeedback {
  shake(request: { workspaceRoot: string; source?: Element }): void
}

declare module '@deepseek-ai/cordis' {
  interface Context { roveClient: NativeClient; roveDesktop: NativeDesktop; roveQuake: QuakeFeedback; roveFiles: RoveFilesNavigation }
}

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface SlotMap {
    /** Add compact controls above the terminal panes. Use a unique id; no owner props are passed. Available while Rove's frame is mounted. */
    'rove.terminal.toolbar': { kind: 'list'; scope: 'root'; owner: Record<string, never> }
    /** Add controls to the workspace header beside the built-in Workspace, Files and Modules navigation. Use a unique id; no owner props are passed. Available while Rove's frame is mounted. */
    'rove.header.actions': { kind: 'list'; scope: 'root'; owner: Record<string, never> }
    /** Add controls to the Agent sidebar. Use a unique id; no owner props are passed. The slot exists with Rove's frame, and its contents render while the conversation sidebar is available. */
    'rove.sidebar.actions': { kind: 'list'; scope: 'root'; owner: Record<string, never> }
    /** Add compact status indicators in the bottom bar. The frame supplies the current project and direct workspace-view navigation. */
    'rove.status': { kind: 'list'; scope: 'root'; owner: { workspaceRoot?: string; onOpenView?(id: string): void } }
    /** Add ambient effects without a permanent view. The frame supplies its active workspace and cancellable visual motion; modules own event subscriptions and settings. */
    'rove.workspace.effects': { kind: 'list'; scope: 'root'; owner: import('./workspace-motion.js').WorkspaceEffectsOwnerProps }
    /** Add controls to the Plugin settings area of General Settings. Use a unique id; no owner props are passed. Exists while that Settings entry is registered; use ctx.slots.inject when contributing. */
    'rove.settings': { kind: 'list'; scope: 'root'; owner: Record<string, never> }
  }
}

export interface NativeDesktop {
  workspaceMemory: ReturnType<typeof import('../../../../packages/desktop-client/src/client/workspace-memory.js').createWorkspaceMemory>
  packageFailures: ReturnType<typeof ClientStore.createSnapshotStore<Record<string, string>>>
  agentPanel: ReturnType<typeof import('../../../../packages/desktop-client/src/client/agent-panel.js').createAgentPanelStore>
}

export interface NativeClient extends NativeDesktop {
  sessionList: ReturnType<typeof import('../../../../packages/desktop-client/src/client/session-list.js').createSessionList>
  sessionContext(id: string): Cordis.Context
}

export interface DesktopClient extends NativeDesktop {
  ctx: Cordis.Context
  slots: SlotRegistry
  theme: ThemeRuntime
}

export interface ClientRuntime extends DesktopClient, NativeClient {
  remote: ClientRemote
  runner: CordisRunnerFace
}

export type AppSlot = 'sidebar' | 'shell.overlay' | 'rove.workspace.layout' | 'rove.module.terminal.settings' | 'rove.terminal.toolbar' | 'rove.sidebar.actions' | 'rove.header.actions' | 'rove.status' | 'rove.workspace.effects' | 'sidebar.footer.action' | 'sidebar.settings' | 'main' | 'rove.workspace.directoryFlow'
export type FrameProps = Pick<SlotApi.PropsRenderSlots<AppSlot>, 'renderSlot'> & { frame: import('@deepseek-ai/dsh-client-ui-layout/client').LayoutFrameOwnerProps }
export type AppProps = FrameProps & { client: ClientRuntime }

