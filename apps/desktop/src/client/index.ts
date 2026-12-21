import { withLocale } from '../../renderer/src/i18n.js'
import type { Context } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { createElement } from 'react'
import type { PropsRenderSlots } from '@deepseek-ai/dsh-client-ui-slots'
import { WorkspaceLayout, type WorkspaceOwner } from '../../renderer/src/Workspace.js'
import { App } from '../../renderer/src/App.js'
import { TerminalFrame } from '../../renderer/src/DesktopFrame.js'
import { WorkspaceFilesModule } from '../../renderer/src/WorkspaceFilesModule.js'
import type { ClientRuntime, DesktopClient, FrameProps } from '../../renderer/src/client-types.js'

/** Original Layout state and the application frame's child-slot renderer. */
export interface FrameContentOwner {
  /** Original Layout navigation, geometry and standard render hooks. */
  frame: FrameProps['frame']
  /** Render the Rove child slots declared by the active layout.frame entry. */
  nativeSlots: FrameProps['renderSlot']
}
declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface SlotMap {
    /** Replace the generic workspace layout, independently of Terminal and Agent. */
    'rove.workspace.layout': { kind: 'single'; scope: 'root'; owner: WorkspaceOwner }
    /** Add a dockable module view with a stable id and label. Owned by the application workspace, independently of Terminal. Use ctx.slots.inject for restoration. */
    'rove.workspace': { kind: 'list'; scope: 'root'; owner: { workspaceRoot?: string; sessionId?: SessionId } }
    /**
     * Replace the complete application frame content, including the Agent sidebar.
     * Receives original Layout props and a renderer for the frame's child slots.
     * The shipped occupant supplies the workspace and module library, with the Agent
     * when its services are available. Exists while Rove's layout.frame is mounted.
     */
    'rove.frame.content': { kind: 'single'; scope: 'root'; owner: FrameContentOwner }
  }
}

export const inject = ['slots', 'layout', 'roveDesktop', 'theme', 'locale']

/** Terminal-first frame on the original Layout's store and navigation. */
export function apply(ctx: Context) {
  const publishAppearance = () => {
    const snapshot = ctx.theme.getTheme()
    window.roveAppearance.publish({ palette: snapshot.active.id, appearance: snapshot.active.colorScheme, colorScheme: snapshot.active.colorScheme, fontSize: snapshot.fontSize, tokens: snapshot.active.tokens })
  }
  ctx.on('theme/change', publishAppearance)
  publishAppearance()
  const client: DesktopClient = {
    ...ctx.roveDesktop, ctx,
    get slots() { return ctx.slots },
    get theme() { return ctx.theme },
  }
  const translate = ctx.locale.bind('rove')
  ctx.slots.inject('layout.frame', () => ctx.slots.register({
    name: 'layout.frame', priority: -10,
    children: {
      'rove.frame.content': { kind: 'single', scope: 'root' },
      'rove.workspace.layout': { kind: 'single', scope: 'root' },
      'rove.module.terminal.settings': { kind: 'single', scope: 'root' },
      'rove.terminal.toolbar': { kind: 'list', scope: 'root' },
      'rove.sidebar.actions': { kind: 'list', scope: 'root' },
      'rove.header.actions': { kind: 'list', scope: 'root' },
      'rove.workspace.directoryFlow': { kind: 'single', scope: 'root' },
      'rove.status': { kind: 'list', scope: 'root' },
      'rove.workspace.effects': { kind: 'list', scope: 'root' },
      'sidebar.settings': { kind: 'single', scope: 'root' },
      'sidebar.footer.action': { kind: 'list', scope: 'root' },
    },
  }, (props: Pick<FrameProps, 'frame'> & PropsRenderSlots<'rove.frame.content'>) => props.renderSlot('rove.frame.content', {
    frame: props.frame, nativeSlots: props.renderSlot as FrameProps['renderSlot'],
  })))
  ctx.slots.inject('rove.workspace.layout', () => ctx.slots.register({
    name: 'rove.workspace.layout',
    children: { 'rove.workspace': { kind: 'list', scope: 'root' }, 'rove.workspace.terminal': { kind: 'single', scope: 'root' } },
    inject: () => ({ client }),
  }, withLocale(ctx, WorkspaceLayout)))
  // The generated Remote is split into a carrier and namespaces.  Injecting
  // only `remote` leaves `remote.workspaceFiles` unavailable at render time;
  // the slot boundary then isolates the module as a blank pane.  Keep the
  // namespace in the dependency list just like the first-party DSH clients.
  ctx.inject(['remote', 'remote.workspaceFiles', 'roveFiles'], scope => {
    scope.slots.inject('rove.workspace', () => scope.slots.register({
      name: 'rove.workspace', id: 'rove-files', label: () => translate('Files'), locale: 'rove', registrant: 'files',
    }, props => createElement(WorkspaceFilesModule, { ...props, remote: scope.remote, roveFiles: scope.roveFiles })))
  })
  ctx.slots.inject('rove.frame.content', () => ctx.slots.register({ name: 'rove.frame.content' },
    withLocale(ctx, (props: FrameContentOwner) => createElement(TerminalFrame, { client, frame: props.frame, renderSlot: props.nativeSlots }))))
  ctx.inject(['roveClient', 'sessions', 'uiSession', 'workspaces', 'uiWorkspace', 'dynamicCordisRunner', 'remote', 'conversation'], scope => {
    const conversations: ClientRuntime = { ...client, ...scope.roveClient, ctx: scope,
      get remote() { return scope.remote },
      get runner() { return scope.dynamicCordisRunner },
    }
    scope.slots.inject('rove.frame.content', () => scope.slots.register({ name: 'rove.frame.content', priority: -10 },
      withLocale(scope, (props: FrameContentOwner) => createElement(App, { client: conversations, frame: props.frame, renderSlot: props.nativeSlots }))))
  })
}
