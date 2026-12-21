/** Import Harness's build-only platform signing and target selection without its deployment identities. */
import { createHash } from 'node:crypto'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import ts from 'typescript'

export async function importDesktopRelease(upstream, destination, hashes) {
  const target = join(destination, 'harness-desktop-release')
  await mkdir(target, { recursive: true })
  const files = [
    'desktop-release-environment.mjs', 'desktop-release-environment.d.mts',
    'verify-macos-signature.mjs', 'verify-macos-signature.d.mts',
    'notarize-macos-disk-images.mjs', 'notarize-macos-disk-images.d.mts',
    'windows-sign.mjs', 'windows-sign.d.mts', 'windows-sign.cmd',
    'macos-seed-store.ts', 'package-target.ts',
  ]
  for (const name of files) {
    const original = await readFile(join(upstream, 'apps/desktop/scripts', name), 'utf8')
    let content = original.replaceAll('DSH_DESKTOP_', 'ROVE_DESKTOP_')
    if (name === 'package-target.ts') {
      const tree = ts.createSourceFile(name, content, ts.ScriptTarget.Latest, true)
      const names = ['DesktopPackageTargetName', 'DesktopPackageTarget', 'TARGETS', 'isTargetName', 'resolveDesktopPackageTarget']
      content = names.map(name => {
        const statement = tree.statements.find(node => node.name?.text === name
          || (ts.isVariableStatement(node) && node.declarationList.declarations.some(item => item.name.getText(tree) === name)))
        if (!statement) throw new Error(`Missing original desktop target declaration: ${name}`)
        return statement.getText(tree)
      }).join('\n\n') + '\n'
    }
    const importedName = name.endsWith('.ts') ? name.replace(/\.ts$/, '.mjs') : name
    if (name.endsWith('.ts')) {
      await writeFile(join(target, name), content)
      hashes[`harness-desktop-release/${name}`] = { source: digest(original), imported: digest(content) }
      content = ts.transpileModule(content, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText
    }
    await writeFile(join(target, importedName), content)
    hashes[`harness-desktop-release/${importedName}`] = { source: digest(original), imported: digest(content) }
  }
  await copyFile(join(upstream, 'LICENSE'), join(target, 'LICENSE'))
  const manifest = JSON.stringify({
    name: '@rove/harness-desktop-release', version: '0.0.0', private: true, type: 'module', license: 'MIT',
    description: 'Original Harness desktop release helpers used only by Rove build tooling.',
    exports: { './*': './*' },
    dependencies: { '@electron/notarize': '2.5.0', 'app-builder-lib': '26.15.3', 'extract-zip': '^2.0.1', msgpackr: '2.0.4' },
  }, null, 2) + '\n'
  await writeFile(join(target, 'package.json'), manifest)
  hashes['harness-desktop-release/package.json'] = {
    source: digest(await readFile(join(upstream, 'apps/desktop/package.json'), 'utf8')), imported: digest(manifest),
  }
  await writeFile(join(target, 'UPSTREAM.md'), '# Harness desktop release helpers\n\nSource: apps/desktop/scripts at the revision in ../harness-import.json. The macOS code-signing, signature verification, notarization, pnpm CAS rewrite and Windows SafeNet/NSIS signing implementations are copied unchanged apart from replacing the DSH_DESKTOP_ environment prefix with ROVE_DESKTOP_. The package-target resolver is extracted with its original supported macOS/Windows targets and native-host requirements. TypeScript helpers retain their source and are emitted as ESM by the importer. This build-only package does not enter the application or SDK dependency closure. No DeepSeek release identity, credentials, update destination or publishing command is included.\n')
}

function digest(value) { return createHash('sha256').update(value).digest('hex') }
