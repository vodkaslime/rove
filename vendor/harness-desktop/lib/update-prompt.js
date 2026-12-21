/** Original Harness native update confirmation and failure presentation. */
import { dialog } from 'electron';
import { formatDesktopMessage } from './locale.js';
export function createDesktopUpdatePrompt(updates, messages) {
    const checkAndPrompt = async (manual) => {
        const state = await updates.check();
        if (state.phase === 'error') {
            if (manual) {
                await dialog.showMessageBox({
                    type: 'error',
                    title: messages.updateCheckFailedTitle,
                    message: state.message ?? messages.unknownError,
                });
            }
            return;
        }
        if (state.phase !== 'available') {
            if (manual) {
                await dialog.showMessageBox({
                    type: 'info',
                    title: messages.updateCheckTitle,
                    message: state.message ?? messages.updateCurrent,
                });
            }
            return;
        }
        const result = await dialog.showMessageBox({
            type: 'info',
            title: messages.updateTitle,
            message: messages.updateAvailable,
            detail: formatDesktopMessage(messages.updateDetail, { version: state.version ?? '' }),
            buttons: [messages.installAndRestart, messages.later],
            defaultId: 0,
            cancelId: 1,
        });
        if (result.response !== 0)
            return;
        const installed = await updates.install();
        if (installed.phase === 'error') {
            await dialog.showMessageBox({
                type: 'error',
                title: messages.updateFailedTitle,
                message: installed.message ?? messages.unknownError,
            });
        }
    };
    return checkAndPrompt;
}
