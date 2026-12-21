"""Run the real IBus/libpinyin editor journey in the existing private desktop."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time


def inner(directory, arguments):
    runtime = Path(os.environ['XDG_RUNTIME_DIR'])
    assert runtime.name.startswith('rove-editor-'), 'Requires the private editor desktop'
    assert os.environ.get('GSETTINGS_BACKEND') == 'keyfile'
    os.environ.update(GTK_IM_MODULE='ibus', QT_IM_MODULE='ibus', XMODIFIERS='@im=ibus')
    os.environ['ROVE_TEST_INPUT_METHOD_ARTIFACTS'] = str(directory)
    os.environ['IBUS_ADDRESS'] = 'unix:path=' + str(runtime / 'ibus.sock')
    for key, value in [('preload-engines', "['libpinyin']"), ('use-global-engine', 'true')]:
        subprocess.run(['gsettings', 'set', 'org.freedesktop.ibus.general', key, value], check=True)
    daemon_environment = os.environ.copy()
    if os.environ.get('ROVE_TEST_IBUS_LIBRARY_PATH'):
        daemon_environment['LD_LIBRARY_PATH'] = os.environ['ROVE_TEST_IBUS_LIBRARY_PATH'] + ':' + daemon_environment.get('LD_LIBRARY_PATH', '')
    with (directory / 'ibus.log').open('w') as log:
        daemon = subprocess.Popen(['ibus-daemon', '--xim', '--panel=disable', '--emoji-extension=disable',
                                   '--desktop=rove-test', '--address=' + os.environ['IBUS_ADDRESS']],
                                  stdout=log, stderr=subprocess.STDOUT, env=daemon_environment)
        panel = None
        panel_log = (directory / 'panel.log').open('w')
        try:
            deadline = time.monotonic() + 20
            while True:
                ready = subprocess.run(['ibus', 'engine', 'libpinyin'], capture_output=True, text=True)
                current = subprocess.run(['ibus', 'engine'], capture_output=True, text=True)
                if current.returncode == 0 and current.stdout.strip() == 'libpinyin':
                    break
                if daemon.poll() is not None or time.monotonic() >= deadline:
                    diagnostics = {}
                    for name, command in [('address', ['ibus', 'address']), ('engines', ['ibus', 'list-engine']), ('current', ['ibus', 'engine'])]:
                        result = subprocess.run(command, capture_output=True, text=True, timeout=5)
                        diagnostics[name] = {'exitCode': result.returncode, 'stdout': result.stdout, 'stderr': result.stderr}
                    diagnostics['selection'] = {'exitCode': ready.returncode, 'stdout': ready.stdout, 'stderr': ready.stderr}
                    (directory / 'startup-failure.json').write_text(json.dumps(diagnostics, indent=2) + '\n')
                    raise RuntimeError('Private libpinyin engine failed: ' + ready.stdout + ready.stderr)
                time.sleep(.2)
            engine = subprocess.check_output(['ibus', 'engine'], text=True).strip()
            assert engine == 'libpinyin', engine
            (directory / 'engine.json').write_text(json.dumps({'engine': engine, 'daemonPid': daemon.pid,
                'selectionExitCode': ready.returncode, 'selectionOutput': ready.stdout + ready.stderr}) + '\n')
            panel = subprocess.Popen([os.environ.get('ROVE_TEST_IBUS_PANEL', '/usr/libexec/ibus-ui-gtk3')],
                                     stdout=panel_log, stderr=subprocess.STDOUT, env=daemon_environment)
            result = subprocess.run(['pnpm', 'exec', 'playwright', 'test', '--config', 'tests/input-method.config.ts', *arguments])
            (directory / 'result.json').write_text(json.dumps({'exitCode': result.returncode}) + '\n')
            return result.returncode
        finally:
            if panel:
                panel.terminate()
                try:
                    panel.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    panel.kill(); panel.wait()
            panel_log.close()
            daemon.terminate()
            try:
                daemon.wait(timeout=5)
            except subprocess.TimeoutExpired:
                daemon.kill()
                daemon.wait()


if len(sys.argv) > 1 and sys.argv[1] == '--inside':
    raise SystemExit(inner(Path(sys.argv[2]), sys.argv[3:]))
for executable in ['ibus', 'ibus-daemon', 'gsettings', 'dbus-run-session', 'mutter', 'import']:
    if shutil.which(executable) is None:
        raise SystemExit('Missing native input dependency: ' + executable)
if not Path('/usr/share/ibus/component/libpinyin.xml').exists():
    raise SystemExit('Missing the installed libpinyin engine')
if not Path(os.environ.get('ROVE_TEST_IBUS_PANEL', '/usr/libexec/ibus-ui-gtk3')).is_file():
    raise SystemExit('Missing the native IBus panel; install ibus-panel or set ROVE_TEST_IBUS_PANEL to its extracted executable')
parent = Path('.artifacts/editor-input-method')
parent.mkdir(exist_ok=True, parents=True)
directory = Path(tempfile.mkdtemp(prefix='run-', dir=parent)).resolve()
print('Native input evidence: ' + str(directory), flush=True)
environment = os.environ.copy()
environment.pop('IBUS_ADDRESS', None)
raise SystemExit(subprocess.call([sys.executable, 'scripts/test-editor-desktop.py', sys.executable,
                                 str(Path(__file__).resolve()), '--inside', str(directory), *sys.argv[1:]], env=environment))
