"""Run editor acceptance in a private native Linux desktop and D-Bus session."""
import json
import os
from pathlib import Path
import shutil
import signal
import subprocess
import sys
import tempfile

if len(sys.argv) > 1 and sys.argv[1] == '--inside':
    directory = Path(sys.argv[2])
    result = subprocess.run(sys.argv[3:])
    (directory / 'result.json').write_text(json.dumps({'exitCode': result.returncode}) + '\n')
    raise SystemExit(result.returncode)

if len(sys.argv) < 2:
    raise SystemExit('Usage: python3 scripts/test-editor-desktop.py <command> [arguments...]')
for dependency in ['dbus-run-session', 'mutter']:
    if shutil.which(dependency) is None:
        raise SystemExit('Missing private desktop dependency: ' + dependency)
Path('.artifacts').mkdir(exist_ok=True)
directory = Path(tempfile.mkdtemp(prefix='editor-private-', dir='.artifacts')).resolve()
runtime = Path(tempfile.mkdtemp(prefix='rove-editor-', dir='/tmp'))
env = os.environ.copy()
for name in ['DISPLAY', 'WAYLAND_DISPLAY', 'DBUS_SESSION_BUS_ADDRESS', 'AT_SPI_BUS_ADDRESS']:
    env.pop(name, None)
env['XDG_RUNTIME_DIR'] = str(runtime)
for name, child in [('XDG_CONFIG_HOME', 'config'), ('XDG_CACHE_HOME', 'cache'), ('XDG_DATA_HOME', 'data'), ('XDG_STATE_HOME', 'state')]:
    path = directory / child
    path.mkdir(mode=0o700)
    env[name] = str(path)
env.update(GSETTINGS_BACKEND='keyfile', GDK_BACKEND='x11', LIBGL_ALWAYS_SOFTWARE='1')
command = ['dbus-run-session', '--', 'mutter', '--headless', '--wayland', '--virtual-monitor', '1440x1000',
           '--wayland-display', 'rove-editor-test', '--', sys.executable, str(Path(__file__).resolve()), '--inside', str(directory), *sys.argv[1:]]
print(f'Private desktop evidence: {directory}', flush=True)
process = subprocess.Popen(command, env=env, start_new_session=True)
try:
    process.wait(timeout=1800)
finally:
    try:
        os.killpg(process.pid, signal.SIGTERM)
    except ProcessLookupError:
        pass
    try:
        process.wait(timeout=8)
    except subprocess.TimeoutExpired:
        os.killpg(process.pid, signal.SIGKILL)
        process.wait()
    for name in ['gvfs', 'doc']:
        subprocess.run(['fusermount3', '-u', '-z', str(runtime / name)], capture_output=True)
    try:
        shutil.rmtree(runtime)
    except OSError as error:
        (directory / 'cleanup-error.txt').write_text(str(error) + '\n')
result_path = directory / 'result.json'
result = json.loads(result_path.read_text()) if result_path.exists() else {'exitCode': process.returncode or 1}
(directory / 'launcher.json').write_text(json.dumps({'command': command, 'processGroup': process.pid, 'exitCode': process.returncode, 'testExitCode': result['exitCode']}, indent=2) + '\n')
raise SystemExit(result['exitCode'])
