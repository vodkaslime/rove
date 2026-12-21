"""Run real Orca/AT-SPI application checks in a private Linux desktop session.

Requires the system tools listed in README.md. The application selects Xwayland
for native XTest input. Speech is synthesized to ALSA null; audible usability
and native Wayland are separate qualification work.
"""
import json
import ast
import os
from pathlib import Path
import signal
import subprocess
import sys
import tempfile
import time


def inner(directory, command):
    # Orca and Electron must observe the same Xwayland keyboard device. Otherwise
    # AT-SPI selects Mutter's Wayland input manager, which cannot see XTest keys.
    os.environ.pop('WAYLAND_DISPLAY', None)
    os.environ.pop('ATSPI_USE_A11Y_MANAGER_DEVICE', None)
    # The registry device also delivers Orca command grabs correctly with the
    # tested AT-SPI 2.62 / Orca 51 pairing. Direct X11 key watching alone does not.
    os.environ['ATSPI_USE_LEGACY_DEVICE'] = '1'
    os.environ['XDG_SESSION_TYPE'] = 'x11'
    children = []
    logs = []
    def start(name, command):
        stream = (directory / f'{name}.log').open('w')
        logs.append(stream)
        process = subprocess.Popen(command, stdout=stream, stderr=subprocess.STDOUT)
        children.append(process)
        return process

    try:
        # Own the services directly within this private bus; do not ask the
        # user's systemd session to activate desktop-wide accessibility services.
        bus = start('at-spi-bus', ['/usr/libexec/at-spi-bus-launcher', '--launch-immediately'])
        deadline = time.monotonic() + 10
        while True:
            names = subprocess.check_output(['gdbus', 'call', '--session', '--dest', 'org.freedesktop.DBus',
                '--object-path', '/org/freedesktop/DBus', '--method', 'org.freedesktop.DBus.ListNames'], text=True)
            if 'org.a11y.Bus' in names:
                break
            if bus.poll() is not None or time.monotonic() > deadline:
                raise RuntimeError('Private AT-SPI bus did not become ready')
            time.sleep(.1)
        address = subprocess.check_output(['gdbus', 'call', '--session', '--dest', 'org.a11y.Bus',
            '--object-path', '/org/a11y/bus', '--method', 'org.a11y.Bus.GetAddress'], text=True)
        os.environ['AT_SPI_BUS_ADDRESS'] = ast.literal_eval(address)[0]
        start('at-spi-registry', ['/usr/libexec/at-spi2-registryd'])
        config = directory / 'speech-config'
        config.mkdir()
        (config / 'speechd.conf').write_text(
            'LogLevel 4\nAudioOutputMethod "alsa"\nAudioALSADevice "null"\n'
            'AddModule "espeak-ng" "/usr/lib64/speech-dispatcher-modules/sd_espeak-ng" "/etc/speech-dispatcher/modules/espeak-ng.conf"\n'
            'DefaultModule espeak-ng\nDefaultLanguage en\n')
        socket = Path(os.environ['XDG_RUNTIME_DIR']) / 'speech.sock'
        os.environ['SPEECHD_ADDRESS'] = f'unix_socket:{socket}'
        speech_logs = directory / 'speech-logs'
        speech_logs.mkdir()
        speech = start('dispatcher', ['speech-dispatcher', '-s', '-C', str(config),
            '-S', str(socket), '-L', str(speech_logs), '-P', str(directory / 'speech.pid'), '-t', '0'])
        deadline = time.monotonic() + 10
        while not socket.exists():
            if speech.poll() is not None or time.monotonic() > deadline:
                raise RuntimeError('Private Speech Dispatcher did not become ready')
            time.sleep(.1)

        # Confirm the transport/module before asking Orca to use it.
        import speechd
        client = speechd.SSIPClient('rove-environment-probe')
        deadline = time.monotonic() + 10
        modules = client.list_output_modules()
        while 'espeak-ng' not in modules and time.monotonic() < deadline and speech.poll() is None:
            time.sleep(.1)
            modules = client.list_output_modules()
        assert 'espeak-ng' in modules, modules
        client.close()
        reader = start('orca-launch', ['orca', '--debug-file', str(directory / 'orca-debug.log')])
        deadline = time.monotonic() + 15
        debug_path = directory / 'orca-debug.log'
        while not debug_path.exists() or "Speaking 'Screen reader on.'" not in debug_path.read_text():
            if reader.poll() is not None or time.monotonic() > deadline:
                raise RuntimeError('Orca did not announce that it was ready')
            time.sleep(.1)
        os.environ['ROVE_TEST_SCREEN_READER_LOG'] = str(debug_path)
        os.environ['ROVE_TEST_SCREEN_READER_ARTIFACTS'] = str(directory)
        with (directory / 'application-test.log').open('w') as stream:
            result = subprocess.run(command, stdout=stream, stderr=subprocess.STDOUT, timeout=300)
        (directory / 'application-command.json').write_text(json.dumps({
            'command': command, 'exitCode': result.returncode, 'readerStillRunning': reader.poll() is None,
            'speechModule': 'espeak-ng', 'audioDevice': 'ALSA null',
            'audibleOutputQualified': False}, indent=2) + '\n')
        assert reader.poll() is None, 'Orca exited during the application test'
        raise SystemExit(result.returncode)
    finally:
        for process in reversed(children):
            if process.poll() is None:
                process.terminate()
                try:
                    process.wait(timeout=8)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait()
        for stream in logs:
            stream.close()


def outer(command):
    parent = Path(os.environ.get('ROVE_TEST_SCREEN_READER_ROOT', '.artifacts/terminal-screen-reader')).resolve()
    parent.mkdir(parents=True, exist_ok=True)
    directory = Path(tempfile.mkdtemp(prefix='run-', dir=parent))
    env = os.environ.copy()
    for name in ['DISPLAY', 'WAYLAND_DISPLAY', 'DBUS_SESSION_BUS_ADDRESS', 'AT_SPI_BUS_ADDRESS', 'NO_AT_BRIDGE']:
        env.pop(name, None)
    # Unix-domain socket paths must fit within sockaddr_un's 108-byte limit.
    runtime = Path(tempfile.mkdtemp(prefix='sr-', dir='/tmp'))
    env['XDG_RUNTIME_DIR'] = str(runtime)
    (directory / 'runtime-directory.txt').write_text(str(runtime) + '\n')
    for name, child in [('XDG_CONFIG_HOME', 'config'),
                        ('XDG_CACHE_HOME', 'cache'), ('XDG_DATA_HOME', 'data'), ('XDG_STATE_HOME', 'state')]:
        path = directory / child
        path.mkdir(mode=0o700)
        env[name] = str(path)
    env.update(GSETTINGS_BACKEND='keyfile', GTK_A11Y='always', GDK_BACKEND='x11', LIBGL_ALWAYS_SOFTWARE='1')
    launch = ['dbus-run-session', '--', 'mutter', '--headless', '--wayland', '--virtual-monitor',
        '1440x900', '--wayland-display', 'rove-reader-probe', '--', sys.executable,
        str(Path(__file__).resolve()), '--inside', str(directory), *command]
    print(f'Screen-reader evidence: {directory}', flush=True)
    with (directory / 'session.log').open('w') as stream:
        process = subprocess.Popen(launch, env=env, stdout=stream, stderr=subprocess.STDOUT, start_new_session=True)
        try:
            process.wait(timeout=350)
        finally:
            # All descendants belong to this newly created session. Retire only
            # that group, including services started by its private D-Bus daemon.
            try:
                os.killpg(process.pid, signal.SIGTERM)
            except ProcessLookupError:
                pass
            try:
                process.wait(timeout=8)
            except subprocess.TimeoutExpired:
                os.killpg(process.pid, signal.SIGKILL)
                process.wait()
    (directory / 'launcher.json').write_text(json.dumps({'command': launch, 'processGroup': process.pid, 'exitCode': process.returncode}, indent=2) + '\n')
    print(f'Screen-reader exit: {process.returncode}', flush=True)
    raise SystemExit(process.returncode)


if __name__ == '__main__':
    if len(sys.argv) > 1 and sys.argv[1] == '--inside':
        inner(Path(sys.argv[2]), sys.argv[3:])
    else:
        if sys.platform != 'linux':
            raise SystemExit('The private Orca session requires Linux.')
        outer(['pnpm', 'exec', 'playwright', 'test', '--config', 'tests/screen-reader.config.ts', *sys.argv[1:]])
