import z from '@deepseek-ai/schemastery';
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store';
import { resolveSlotLabel } from '@deepseek-ai/dsh-client-ui-slots';
import { UiConversation } from "./conversation/assembly.js";
import { createConversationStore, readConversationViewPreference } from "./stores.js";
import { ConversationController, UnsupportedImageMediaTypeError, isImageMediaType } from "./service.js";
import { ComposerBlockRegistry } from "./input/blocks.js";
import { InputHub } from "./input/hub.js";
import { ComposerSubmissionPolicy } from "./input/submission-policy.js";
import { queueDockEntry } from "./queue/QueueDock.js";
import { EnterBehaviorRow } from "./settings/EnterBehaviorRow.js";
import { ConversationRoot } from "./skeleton/ConversationRoot.js";
import { ConversationPanel } from "./skeleton/ConversationPanel.js";
import { ConversationSession, ConversationSessionHeader } from "./skeleton/ConversationSession.js";
import { InputBar } from "./skeleton/InputBar.js";
import { todoDockEntry } from "./skeleton/TodoPanel.js";
import { resolveActiveView } from "./view-selection.js";
import { en, NS, zh } from "./locales.js";
import { CONVERSATION_SETTINGS_NAMESPACE } from "../submission-settings.js";
/** Services required by the Conversation plugin. */
export const inject = [
    'slots', 'sessions', 'fileUpload', 'uiSession', 'uiWorkspace', 'locale', 'settingsScope',
];
/** Validated Conversation runtime configuration. */
export const Config = z.object({
    maxConcurrentFileUploads: z.natural().min(1).default(2),
});
// Stable no-session sources keep the renderer's observable-hook cache and
// hook order unchanged across current-Session transitions.
const ABSENT_NOTICES = {
    getSnapshot: () => null,
    subscribe: () => () => { },
};
const ABSENT_BLOCK = {
    getSnapshot: () => undefined,
    subscribe: () => () => { },
};
const EMPTY_LEXICON = new Map();
const ABSENT_LEXICON = {
    getSnapshot: () => EMPTY_LEXICON,
    subscribe: () => () => { },
};
const ABSENT_MENU_LAUNCHER = {
    getSnapshot: () => null,
    subscribe: () => () => { },
};
const EMPTY_FILE_UPLOADS = {};
const ABSENT_FILE_UPLOADS = {
    getSnapshot: () => EMPTY_FILE_UPLOADS,
    subscribe: () => () => { },
};
/** Resolve the session-scoped Conversation action face, failing loud. */
function scopedConversation(sessions, id) {
    const scoped = sessions.scope(id);
    if (scoped === undefined)
        throw new Error(`ui-conversation: session "${id}" resolved no scope`);
    const conversation = scoped.get('conversation');
    if (conversation === undefined) {
        throw new Error('ui-conversation: conversation service unavailable through the session scope');
    }
    return conversation;
}
/** Resolve package-internal attachment operations from the public service. */
function concreteConversation(ctx) {
    const conversation = ctx.get('conversation');
    if (conversation === undefined)
        throw new Error('ui-conversation: conversation service unavailable');
    return conversation;
}
/**
 * Mount the Conversation core and target-neutral presentation.
 * @param ctx - Client root context.
 */
export async function apply(ctx, config = Config({})) {
    const sessions = ctx.sessions;
    const slots = ctx.slots;
    // Schemastery's field default is materialized before Cordis calls apply.
    const maxConcurrentFileUploads = config.maxConcurrentFileUploads;
    const workspaceNavigation = ctx.get('uiWorkspace');
    await ctx.effect(async function* () {
  let uiConversation;
  const assembly = ctx.plugin({ name: 'conversation-assembly', apply(scope) {
    uiConversation = new UiConversation(scope, sessions);
  } });
  yield assembly.dispose;
  await assembly;
    ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'ui-conversation: dictionaries');
    const t = ctx.locale.bind(NS);
    const conversationStore = createConversationStore();
    const submissionPolicy = new ComposerSubmissionPolicy(ctx.settingsScope.bind({ namespace: CONVERSATION_SETTINGS_NAMESPACE }));
    ctx.slots.inject('settings.general.item', () => ctx.slots.register({
        name: 'settings.general.item',
        id: 'composer-enter',
        order: 20,
        locale: NS,
        inject: () => ({
            hooks: { busyEnter: submissionPolicy.busyEnter },
            setBusyEnter: (behavior) => { submissionPolicy.setBusyEnter(behavior); },
        }),
    }, EnterBehaviorRow));
    const viewTabs = () => {
        const tabs = [];
        for (const entry of slots.entries('conversation.view')) {
            /* v8 ignore next -- list registration validates id at load. */
            if (entry.options.id === undefined)
                continue;
            tabs.push({
                id: entry.options.id,
                label: resolveSlotLabel(entry.options.label) ?? entry.options.id,
            });
        }
        return tabs;
    };
    const activateView = (sessionId, preferred) => {
        const active = resolveActiveView(viewTabs(), preferred);
        if (active !== undefined)
            uiConversation.binding(sessionId).activate(active.id);
    };
    const restoreView = (sessionId) => {
        activateView(sessionId, readConversationViewPreference(sessionId));
    };
    const restoreCurrentView = () => {
        const sessionId = sessions.list.getSnapshot().current;
        if (sessionId !== undefined && sessions.binding(sessionId) !== undefined) {
            restoreView(sessionId);
        }
    };
    const conversationViews = createSnapshotStore(viewTabs());
    const refreshViews = () => {
        const current = conversationViews.getSnapshot();
        const next = viewTabs();
        const unchanged = current.length === next.length
            && current.every((tab, index) => {
                const candidate = next.at(index);
                return candidate !== undefined && tab.id === candidate.id && tab.label === candidate.label;
            });
        if (!unchanged)
            conversationViews.set(next);
        restoreCurrentView();
    };
    const disposeViewSelection = ctx.effect(() => {
    let currentSessionId = sessions.list.getSnapshot().current;
        const disposeViews = slots.subscribe('conversation.view', refreshViews);
        const disposeLocale = ctx.locale.subscribe(refreshViews);
        const disposeCurrent = sessions.list.subscribe(() => {
            const nextSessionId = sessions.list.getSnapshot().current;
            if (nextSessionId === currentSessionId)
                return;
            currentSessionId = nextSessionId;
            restoreCurrentView();
        });
        return () => {
            disposeCurrent();
            disposeLocale();
            disposeViews();
        };
    }, 'ui-conversation: View selection');
    const inputHub = new InputHub(assembly.ctx, t);
    const composerBlocks = new ComposerBlockRegistry();
    // Conversation assembly and input share the Session binding lifecycle. The
    // source roster is installed before any consuming Slot entry.
    const sources = ctx.plugin({ name: 'conversation-sources', inject: ['uiSession'], apply(sourceScope) {
    sourceScope.uiSession.provide({
        hooks: ['conversation', 'input'],
        props: ['inputActions'],
        resolve: (binding) => {
            const shell = inputHub.shellFor(binding);
            const conversation = uiConversation.binding(binding);
            restoreView(binding.sessionId);
            return {
                hooks: {
                    conversation: conversation.snapshot,
                    input: shell.state,
                },
                props: { inputActions: shell.actions },
            };
        },
    });
  } });
  yield sources.dispose;
  await sources;
  const controller = ctx.plugin(ConversationController, { input: inputHub, blocks: composerBlocks, maxConcurrentFileUploads });
  yield controller.dispose;
  await controller;
  const presentation = ctx.inject(['conversation'], (scope) => {
  const slots = scope.slots;
  const conversation = concreteConversation(scope);
  const registerConversationRoot = () => slots.register({
        name: 'main.conversation',
        locale: NS,
        children: {
            'conversation.session': { kind: 'single', scope: 'session' },
            'conversation.session.header': { kind: 'single', scope: 'session' },
            'conversation.composer': { kind: 'chain', scope: 'session' },
            'conversation.composer.bar': { kind: 'single', scope: 'session-maybe' },
            'conversation.input.dock': { kind: 'list', scope: 'session' },
            'conversation.hero.brand.mark': { kind: 'single', scope: 'root' },
            'conversation.hero.workspace': { kind: 'single', scope: 'root' },
            'conversation.hero.agentPreset': { kind: 'single', scope: 'root' },
        },
        inject: (sessionId) => ({
            hooks: {
                composerBlock: sessionId === undefined ? ABSENT_BLOCK : composerBlocks.storeFor(sessionId),
            },
            selectWorkspace: workspaceId => workspaceNavigation.openWorkspace(workspaceId, (nextId) => {
                if (sessionId !== undefined && nextId !== sessionId) {
                    const from = inputHub.shell(sessionId);
                    const draft = from.snapshot.draft;
                    const attachmentIds = from.snapshot.attachmentIds;
                    const next = inputHub.shell(nextId);
                    if (attachmentIds.length === 0 || next.addAttachments(attachmentIds)) {
                        if (sessions.binding(nextId) === undefined) {
                            throw new Error(`ui-conversation: session "${nextId}" resolved no binding`);
                        }
                        conversation.rebindDraftFiles(nextId, attachmentIds);
                        if (draft !== '') {
                            next.setDraft(draft);
                            from.setDraft('');
                        }
                        if (attachmentIds.length > 0) {
                            for (const id of attachmentIds)
                                from.removeAttachment(id);
                        }
                    }
                }
            }),
        }),
    }, ConversationRoot);
    const registerConversationSession = () => slots.register({
        name: 'conversation.session',
        children: {
            'conversation.view': { kind: 'list', scope: 'session' },
        },
        store: conversationStore,
        inject: (sessionId, actions) => ({
            hooks: { conversationViews },
            bindDraftMirror: write => inputHub.shell(sessionId).bindMirror(write),
            openView: (view, focus) => {
                activateView(sessionId, view);
                actions.openView(view, focus);
            },
        }),
    }, ConversationSession);
    const registerConversationHeader = () => slots.register({
        name: 'conversation.session.header',
        locale: NS,
        children: {
            'conversation.session.header.lineage': { kind: 'single', scope: 'session' },
            'conversation.session.header.actions': { kind: 'list', scope: 'session' },
            'conversation.session.header.utilities': { kind: 'list', scope: 'session' },
            'conversation.session.header.corner': { kind: 'single', scope: 'session' },
        },
        store: conversationStore,
        inject: (sessionId, actions) => ({
            hooks: { conversationViews },
            open: (id) => { workspaceNavigation.openSession(id); },
            selectView: (view) => {
                activateView(sessionId, view);
                actions.setView(view);
            },
        }),
    }, ConversationSessionHeader);
    const childFileCapability = createSnapshotStore(false);
  scope.inject(['roveConversation'], carrier => {
    childFileCapability.set(carrier.roveConversation?.fileUploadSession !== undefined);
    const selected = sessions.list.getSnapshot().current;
    if (selected) void conversation.restoreDrafts(selected).catch(() => {});
    carrier.effect(() => () => { childFileCapability.set(false); });
  });
  const registerComposerBar = () => slots.register({
        name: 'conversation.composer.bar',
        locale: NS,
        children: {
            'conversation.input.attachments': { kind: 'single', scope: 'session-maybe' },
            'conversation.input.overlay': { kind: 'list', scope: 'session' },
            'conversation.input.left': { kind: 'list', scope: 'session' },
            'conversation.input.plan': { kind: 'single', scope: 'session' },
            'conversation.input.right': { kind: 'list', scope: 'session' },
            'conversation.input.model': { kind: 'single', scope: 'session' },
            'conversation.composer.dock': { kind: 'list', scope: 'session' },
        },
        inject: (sessionId) => {
            if (sessionId === undefined) {
                return {
                    keyboard: undefined,
                    addFiles: undefined,
                    removeAttachment: undefined,
                    resolveDraftAttachments: undefined,
          isNativeAttachment: undefined,
                    retryFileUpload: undefined,
                    toggleCommandMenu: undefined,
                    stop: undefined,
                    command: undefined,
                    hooks: {
                        busyEnter: submissionPolicy.busyEnter,
                        fileUploads: ABSENT_FILE_UPLOADS,
            childFiles: childFileCapability,
                        notices: ABSENT_NOTICES,
                        lexicon: ABSENT_LEXICON,
                        menuLauncher: ABSENT_MENU_LAUNCHER,
                    },
                };
            }
            
            const shell = inputHub.shell(sessionId);
            void conversation.restoreDrafts(sessionId).catch(() => {});
      const inputTriggers = inputHub.inputTriggers(sessionId);
            return {
                keyboard: shell,
                addFiles: (files) => {
                    const binding = sessions.binding(sessionId);
          if (binding === undefined) return t('file.sessionUnavailable');
          if (binding.session.getSnapshot().subagent !== null && ctx.get('roveConversation')?.fileUploadSession === undefined && files.some(file => !isImageMediaType(file.type))) return t('file.childImagesOnly');
                    try {
                        const drafts = conversation.createDrafts(sessionId, files);
                        if (!shell.addAttachments(drafts.map(draft => draft.id))) {
                            conversation.releaseDraftAttachments(drafts);
                        }
                        return null;
                    }
                    catch (error) {
                        if (error instanceof UnsupportedImageMediaTypeError)
                            return t('image.unsupportedType');
                        return error instanceof Error ? error.message : String(error);
                    }
                },
                removeAttachment: (id) => {
                    if (shell.removeAttachment(id))
                        conversation.releaseDraftAttachment(id);
                },
                resolveDraftAttachments: ids => conversation.resolveDraftAttachments(ids),
        isNativeAttachment: id => ctx.get('roveConversation')?.hasAttachment(id) === true,
                retryFileUpload: (id) => {
                    if (sessions.binding(sessionId) !== undefined)
                        conversation.retryFileUpload(sessionId, id);
                },
                toggleCommandMenu: inputTriggers === undefined
                    ? undefined
                    : (selection) => {
                        shell.dismissPopup();
                        const snapshot = shell.snapshot;
                        inputTriggers.toggleSource('command', {
                            trigger: '/',
                            query: '',
                            quoted: false,
                            position: snapshot.draft.slice(0, selection.start).trim() === '' ? 'leading' : 'inline',
                            span: { ...selection, draftRev: snapshot.draftRev },
                        });
                    },
                stop: () => {
                    scopedConversation(sessions, sessionId).cancel().catch(() => {
                        // Stop failure is published through Session promptError.
                    });
                },
                command: async (line) => {
                    const session = sessions.binding(sessionId)?.session;
                    if (session === undefined)
                        return false;
                    const result = await session.command(line);
                    return result.ok && result.value.matched;
                },
                hooks: {
                    busyEnter: submissionPolicy.busyEnter,
                    fileUploads: conversation.fileUploads,
            childFiles: childFileCapability,
                    notices: shell.notices,
                    lexicon: shell.lexicon,
                    menuLauncher: inputTriggers?.launcher ?? ABSENT_MENU_LAUNCHER,
                },
            };
        },
    }, InputBar);
    slots.inject('main', function* () {
        yield slots.register({
            name: 'main',
            key: 'conversation',
            children: { 'main.conversation': { kind: 'single', scope: 'session-maybe' } },
        }, ConversationPanel);
        yield registerConversationRoot();
        yield registerConversationSession();
        yield registerConversationHeader();
        yield registerComposerBar();
    });
    });
  yield presentation.dispose;
  await presentation;
    yield ctx.plugin(todoDockEntry).dispose;
    yield ctx.plugin(queueDockEntry).dispose;
  yield disposeViewSelection;
  }, "ui-conversation: input and presentation");
}
//# sourceMappingURL=apply.js.map