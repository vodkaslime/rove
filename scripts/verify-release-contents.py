"""Compare built source, prepared seed and completed portable release contents."""
import argparse
import hashlib
import json
import stat
import tarfile
from pathlib import Path, PurePosixPath


def digest_file(path):
    with path.open('rb') as stream:
        return digest_stream(stream)


def digest_stream(stream):
    digest = hashlib.sha256()
    while chunk := stream.read(4 * 1024 * 1024):
        digest.update(chunk)
    return digest.hexdigest()


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('runtime', type=Path)
parser.add_argument('packaging', type=Path)
parser.add_argument('report', type=Path)
args = parser.parse_args()
repository = Path(__file__).resolve().parent.parent
source = args.packaging / 'linux-unpacked'
packaged = source / 'resources/runtime'
release = json.loads((args.packaging / 'release.json').read_text())
catalog = {}
for group in ['apps', 'packages', 'vendor']:
    for path in (repository / group).glob('*/package.json'):
        manifest = json.loads(path.read_text())
        catalog[manifest['name']] = (path.parent, manifest)


def normalized(value):
    if isinstance(value, dict):
        result = {}
        for key, item in value.items():
            if item == 'workspace:*':
                result[key] = catalog[key][1]['version']
            elif isinstance(item, str) and item in ['workspace:^', 'workspace:~']:
                result[key] = item.removeprefix('workspace:') + catalog[key][1]['version']
            else:
                result[key] = normalized(item)
        return result
    if isinstance(value, list):
        return [normalized(item) for item in value]
    return value


errors, licenses = [], []
files = manifests = 0
records = json.loads((args.runtime / 'seed/desktop-packages.json').read_text())['packages']
for record in records:
    directory, manifest = catalog[record['name']]
    seen = set()
    with tarfile.open(args.runtime / 'seed/desktop-packages' / record['file']) as archive:
        for member in archive:
            if member.isdir():
                continue
            parts = PurePosixPath(member.name).parts
            if not member.isfile() or len(parts) < 2 or parts[0] != 'package' or '..' in parts:
                errors.append({'package': record['name'], 'unsupported': member.name})
                continue
            name = str(PurePosixPath(*parts[1:]))
            if name in seen:
                errors.append({'package': record['name'], 'duplicate': name})
            seen.add(name)
            content = archive.extractfile(member).read()
            if name == 'package.json':
                # pnpm strips development-only metadata when packing.
                omitted = {'scripts', 'devDependencies', 'packageManager'}
                packed = {k: v for k, v in json.loads(content).items() if k not in omitted}
                expected = {k: v for k, v in normalized(manifest).items() if k not in omitted}
                if packed != expected:
                    errors.append({'package': record['name'], 'path': name})
                manifests += 1
            else:
                path = directory / name
                if name == 'LICENSE' and not path.exists():
                    path = repository / 'LICENSE'
                    licenses.append(record['name'])
                if not path.is_file() or path.read_bytes() != content:
                    errors.append({'package': record['name'], 'path': name})
                files += 1
    if 'package.json' not in seen:
        errors.append({'package': record['name'], 'missing': 'package.json'})

inventory_path = args.runtime / 'seed/integrity.json'
inventory = json.loads(inventory_path.read_text())
for record in inventory['files']:
    for label, directory in [('prepared', args.runtime), ('packaged', packaged)]:
        path = directory / 'seed' / record['path']
        if not path.is_file() or path.stat().st_size != record['bytes'] or digest_file(path) != record['sha256']:
            errors.append({'seed': label, 'path': record['path']})
if inventory_path.read_bytes() != (packaged / 'seed/integrity.json').read_bytes():
    errors.append({'seed': 'packaged', 'path': 'integrity.json'})
seed_digest = digest_file(inventory_path)
if seed_digest != release['seedInventorySha256']:
    errors.append({'seed': 'release', 'path': 'integrity.json'})

remote_directory = source / 'resources/remote-host'
remote = json.loads((remote_directory / 'remote-host.json').read_text())
remote_name = f"rove-host-{release['version']}-{release['platform']}-{release['architecture']}.tar.gz"
if remote != release.get('remoteHost') or remote.get('schemaVersion') != 1 or remote.get('file') != remote_name or remote.get('applicationVersion') != release['version'] or remote.get('platform') != release['platform'] or remote.get('architecture') != release['architecture']:
    errors.append({'remoteHost': 'descriptor'})
if {path.name for path in remote_directory.iterdir()} != {'remote-host.json', remote_name}:
    errors.append({'remoteHost': 'unexpected bundled files'})
remote_archive = remote_directory / remote_name
if remote_archive.stat().st_size != remote.get('bytes') or digest_file(remote_archive) != remote.get('sha256'):
    errors.append({'remoteHost': 'archive integrity'})
remote_seen = set()
with tarfile.open(remote_archive, mode='r|gz') as archive:
    for member in archive:
        if member.isdir():
            continue
        parts = PurePosixPath(member.name).parts
        if member.name in remote_seen or '..' in parts or PurePosixPath(member.name).is_absolute():
            errors.append({'remoteHost': 'unexpected', 'path': member.name})
            continue
        remote_seen.add(member.name)
        if parts[0] == 'runtime' and len(parts) > 1:
            # Electron Builder normalizes resource modes and omits .gitkeep.
            # The SSH archive preserves the complete original offline input;
            # compare it there, and compare its official Node to the packaged Node.
            base = packaged if parts[1] == 'node' else args.runtime
            path = base / PurePosixPath(*parts[1:])
            if member.issym():
                matches = path.is_symlink() and str(path.readlink()) == member.linkname
            elif member.isfile():
                matches = path.is_file() and not path.is_symlink() and stat.S_IMODE(path.stat().st_mode) == member.mode and digest_stream(archive.extractfile(member)) == digest_file(path)
            else:
                matches = False
            if not matches:
                errors.append({'remoteHost': 'runtime content', 'path': member.name})
        elif member.isfile() and member.name == 'package.json':
            identity = json.load(archive.extractfile(member))
            if identity.get('name') != '@rove/desktop' or identity.get('version') != release['version']:
                errors.append({'remoteHost': 'bootstrap identity'})
        elif member.isfile() and member.name == 'package-identities.json':
            if digest_stream(archive.extractfile(member)) != digest_file(repository / 'packages/config-migration/package-identities.json'):
                errors.append({'remoteHost': 'migration data'})
        elif member.isfile() and member.name == 'install.mjs' and member.size > 0:
            pass  # Its behavior is exercised by actual packaged SSH installation.
        else:
            errors.append({'remoteHost': 'unexpected', 'path': member.name})
remote_expected = {'package.json', 'package-identities.json', 'install.mjs'}
for directory in [args.runtime / 'seed', args.runtime / 'pnpm', packaged / 'node']:
    remote_expected.update('runtime/' + str(path.relative_to(directory.parent)) for path in directory.rglob('*') if path.is_file() or path.is_symlink())
errors.extend({'remoteHost': 'missing', 'path': path} for path in sorted(remote_expected - remote_seen))
errors.extend({'remoteHost': 'unexpected', 'path': path} for path in sorted(remote_seen - remote_expected))

prefix = f"rove-{release['version']}-linux-x64"
seen = set()
with tarfile.open(args.packaging / (prefix + '.tar.gz'), mode='r|gz') as archive:
    for member in archive:
        if member.isdir():
            continue
        parts = PurePosixPath(member.name).parts
        if len(parts) < 2 or parts[0] != prefix or '..' in parts:
            errors.append({'portable': 'unexpected', 'path': member.name})
            continue
        relative = str(PurePosixPath(*parts[1:]))
        path = source / relative
        if relative in seen:
            errors.append({'portable': 'duplicate', 'path': relative})
        seen.add(relative)
        if not path.exists() and not path.is_symlink():
            errors.append({'portable': 'unexpected', 'path': relative})
            continue
        if stat.S_IMODE(path.lstat().st_mode) != member.mode:
            errors.append({'portable': 'mode', 'path': relative})
        if member.issym():
            if not path.is_symlink() or str(path.readlink()) != member.linkname:
                errors.append({'portable': 'symlink', 'path': relative})
        elif member.isfile():
            if path.is_symlink() or not path.is_file() or digest_stream(archive.extractfile(member)) != digest_file(path):
                errors.append({'portable': 'content', 'path': relative})
        else:
            errors.append({'portable': 'unsupported', 'path': relative})
expected = {str(path.relative_to(source)) for path in source.rglob('*') if path.is_file() or path.is_symlink()}
errors.extend({'portable': 'missing', 'path': path} for path in sorted(expected - seen))
report = {
    'status': 'failed' if errors else 'verified',
    'packages': manifests, 'nonManifestFiles': files,
    'seedFiles': len(inventory['files']), 'portableFiles': len(seen),
    'remoteHostFiles': len(remote_seen), 'remoteHostArchiveSha256': remote.get('sha256'),
    'seedInventorySha256': seed_digest, 'inheritedRootLicenses': licenses, 'errors': errors,
}
args.report.parent.mkdir(parents=True, exist_ok=True)
args.report.write_text(json.dumps(report, indent=2) + '\n')
print(json.dumps(report))
raise SystemExit(bool(errors))
