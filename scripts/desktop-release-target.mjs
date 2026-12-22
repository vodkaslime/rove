/** Preserve Harness's native-host requirements for platform-specific release seeds. */
import { resolveDesktopPackageTarget } from '../vendor/harness-desktop-release/package-target.mjs'

export function desktopReleaseTarget(platform = process.platform, arch = process.arch, hostPlatform = process.platform, hostArch = process.arch) {
  if (platform === 'linux' && ['x64', 'arm64'].includes(arch)) {
    if (hostPlatform !== platform || hostArch !== arch) throw new Error('Desktop Linux packaging requires a matching native build host')
    return { name: `linux-${arch}`, platform, arch, builderPlatform: '--linux', builderArch: `--${arch}` }
  }
  return resolveDesktopPackageTarget(`${platform === 'darwin' ? 'mac' : platform === 'win32' ? 'win' : platform}-${arch}`, hostPlatform, hostArch)
}

/** The original official Node distributions use win, while Node itself reports win32. */
export function desktopNodeArchive(version, target) {
  const folder = `node-v${version}-${target.platform === 'win32' ? 'win' : target.platform}-${target.arch}`
  return { folder, name: `${folder}.${target.platform === 'win32' ? 'zip' : 'tar.gz'}`,
    executable: target.platform === 'win32' ? 'node.exe' : 'node', sourceExecutable: target.platform === 'win32' ? 'node.exe' : 'bin/node' }
}

/** Original installer names and updater sidecars for an already validated release version. */
export function desktopArtifactNames(version, platform, architecture) {
  const sdk = `rove-create-plugin-${version}.tgz`
  if (platform === 'linux' && ['x64', 'arm64'].includes(architecture)) {
    const updater = `rove-${version}-linux-${architecture === 'x64' ? 'x86_64' : architecture}.AppImage`
    const deb = `rove-${version}-linux-${architecture === 'x64' ? 'amd64' : architecture}.deb`
    const rpm = `rove-${version}-linux-${architecture === 'x64' ? 'x86_64' : 'aarch64'}.rpm`
    return { application: [updater, `rove-${version}-linux-${architecture}.tar.gz`, deb, rpm], sidecars: [], updater, sdk,
      metadataSuffix: architecture === 'x64' ? '-linux' : '-linux-arm64' }
  }
  if (platform === 'darwin' && ['x64', 'arm64'].includes(architecture)) {
    const base = `rove-${version}-mac-${architecture}`
    return { application: [`${base}.dmg`, `${base}.zip`], sidecars: [`${base}.zip.blockmap`], updater: `${base}.zip`, sdk, metadataSuffix: '-mac' }
  }
  if (platform === 'win32' && architecture === 'x64') {
    const updater = `rove-${version}-win-x64.exe`
    return { application: [updater], sidecars: [], updater, sdk, metadataSuffix: '' }
  }
  throw new Error(`Unsupported desktop release target: ${platform}-${architecture}`)
}
