import type { DesktopUpdateCoordinator } from './update-coordinator.js';
import { type DesktopMessages } from './locale.js';
export declare function createDesktopUpdatePrompt(updates: Pick<DesktopUpdateCoordinator, 'check' | 'install'>, messages: DesktopMessages): (manual: boolean) => Promise<void>;
