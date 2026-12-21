/**
 * Model-facing Cordis runtime/package inspection, define, run, stop, and remove tools.
 * @module @deepseek-ai/dsh-tool-cordis
 */
import type { Context } from '@deepseek-ai/cordis';
export declare const name = "tool-cordis";
export declare const inject: string[];
/** Register the Cordis tools and explicit `@pluginId` context injection. */
export declare function apply(ctx: Context, config?: Config): void;
//# sourceMappingURL=index.d.ts.map
/** Reuse process-owned providers when the app composes multiple presets. */
export interface Config { registerInspectProviders?: boolean }
export declare const Config: import('@deepseek-ai/schemastery').default<Config>;
