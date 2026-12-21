import { IconFolderClose16 } from '@deepseek-ai/dsh-client-ui-primitives';
/** The tab kind this package owns. */
export const FILES_KIND = 'files';
/** This implementation's identity in the tab system, and the key its body registers under. */
export const FILES_ID = '@deepseek-ai/dsh-client-ui-sidebar-files';
/**
 * The files type's registry definition.
 * @param t - namespace-bound translate, read fresh on every label call.
 * @returns the definition to register.
 */
export function filesDefinition(t) {
    return {
        id: FILES_ID,
        kind: FILES_KIND,
        priority: 'builtin',
        title: () => t('type.label'),
        guide: [{
                order: 10,
                title: () => t('guide.title'),
                icon: IconFolderClose16,
            }],
    };
}
//# sourceMappingURL=definition.js.map