export declare function resolveDesktopAutoUpdateTarget(platform: string, arch: string): string;
/** Resolve an explicitly configured release origin; unconfigured builds have no updater feed. */
export declare function desktopUpdateFeed(origin: string | undefined, platform: string, arch: string): {
    provider: "generic";
    url: string;
} | undefined;
