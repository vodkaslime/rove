/** Harness desktop packaging layout, adapted for Rove (see THIRD_PARTY_NOTICES.md). */
import { resolveMacOSNotarizationEnvironment, resolveMacOSSigningEnvironment } from '../../vendor/harness-desktop-release/desktop-release-environment.mjs'
import { verifyMacOSSignatureAfterSign } from '../../vendor/harness-desktop-release/verify-macos-signature.mjs'
import { notarizeMacOSDiskImageArtifact } from '../../vendor/harness-desktop-release/notarize-macos-disk-images.mjs'
import { createWindowsTokenSigner, installWindowsNsisBootstrapSigner } from '../../vendor/harness-desktop-release/windows-sign.mjs'

export function linuxDesktopConfig({ app, runtime, output, electronDist, electronVersion, notices, harnessLicense, icon, updateFeed, remoteHostDirectory, remoteHostFile }) {
  return {
    appId: 'org.rove.desktop',
    productName: 'Rove',
    icon,
    executableName: 'rove',
    artifactName: 'rove-${version}-${os}-${arch}.${ext}',
    directories: { app, output },
    electronDist,
    electronVersion,
    asar: true,
    npmRebuild: false,
    files: ['dist/**/*', 'package.json', 'LICENSE', 'THIRD_PARTY_NOTICES.md'],
    extraResources: [
      { from: runtime, to: 'runtime' },
      { from: notices, to: 'THIRD_PARTY_NOTICES.md' },
      { from: harnessLicense, to: 'LICENSE.deepseek-harness' },
      ...(remoteHostDirectory ? [{ from: remoteHostDirectory, to: 'remote-host', filter: ['remote-host.json', remoteHostFile] }] : []),
    ],
    linux: { icon, syncDesktopName: true, category: 'Development', maintainer: 'Rove contributors <noreply@rove.app>', target: ['AppImage', 'tar.gz', 'deb', 'rpm'], synopsis: 'A terminal-first agentic workspace' },
    publish: updateFeed ? [updateFeed] : null,
  }
}

/** Platform installers retain the original mandatory signing and notarization hooks. */
export function desktopConfig(options, platform = process.platform, env = process.env) {
  const config = linuxDesktopConfig(options)
  if (platform === 'linux') return config
  if (platform === 'darwin') {
    const signing = resolveMacOSSigningEnvironment(env)
    resolveMacOSNotarizationEnvironment(env)
    config.mac = { category: 'public.app-category.developer-tools', identity: signing.signingIdentity,
      forceCodeSigning: true, hardenedRuntime: true, notarize: true, target: ['dmg', 'zip'] }
    config.dmg = { sign: true, writeUpdateInfo: false }
    config.afterSign = context => {
      if (context.electronPlatformName === 'darwin') verifyMacOSSignatureAfterSign(context, signing)
    }
    config.artifactBuildCompleted = artifact => notarizeMacOSDiskImageArtifact(artifact, env, signing)
    return config
  }
  if (platform === 'win32') {
    const sign = createWindowsTokenSigner({ certificateFile: env.ROVE_DESKTOP_WINDOWS_CER_FILE,
      signTool: env.ROVE_DESKTOP_WINDOWS_SIGNTOOL, tokenPin: env.ROVE_DESKTOP_WINDOWS_TOKEN_PIN,
      keyContainer: env.ROVE_DESKTOP_WINDOWS_KEY_CONTAINER })
    installWindowsNsisBootstrapSigner({ sign })
    config.win = { forceCodeSigning: true, signtoolOptions: { sign, signingHashAlgorithms: ['sha256'] }, target: ['nsis'] }
    config.nsis = { oneClick: false, allowToChangeInstallationDirectory: true, differentialPackage: true }
    return config
  }
  throw new Error(`Unsupported desktop packaging platform: ${platform}`)
}
