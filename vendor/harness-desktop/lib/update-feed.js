/** Original Harness HTTPS origin validation and target mapping for Rove update feeds. */
function httpsOrigin(value, name) {
    let parsed;
    try {
        parsed = new URL(value);
    }
    catch {
        throw new Error(`desktop auto-update: ${name} must be an absolute HTTPS origin`);
    }
    if (parsed.protocol !== 'https:'
        || parsed.username !== ''
        || parsed.password !== ''
        || parsed.pathname !== '/'
        || parsed.search !== ''
        || parsed.hash !== '') {
        throw new Error(`desktop auto-update: ${name} must be an absolute HTTPS origin without a path, credentials, query, or fragment`);
    }
    return parsed.origin;
}
const UPDATE_TARGETS = new Set(['mac-arm64', 'mac-x64', 'win-x64', 'linux-x64', 'linux-arm64']);
export function resolveDesktopAutoUpdateTarget(platform, arch) {
    const os = platform === 'darwin' ? 'mac' : platform === 'win32' ? 'win' : platform;
    const target = `${os}-${arch}`;
    if (!UPDATE_TARGETS.has(target)) {
        throw new Error(`desktop auto-update: unsupported target ${target}`);
    }
    return target;
}
/** Resolve an explicitly configured release origin; unconfigured builds have no updater feed. */
export function desktopUpdateFeed(origin, platform, arch) {
    if (origin === undefined)
        return undefined;
    const target = resolveDesktopAutoUpdateTarget(platform, arch);
    return { provider: 'generic', url: httpsOrigin(origin.trim(), 'ROVE_DESKTOP_UPDATE_ORIGIN') + '/rove/desktop/' + target + '/' };
}
