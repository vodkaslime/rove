"""Drive real Nautilus and native pointer drags only inside a private test desktop."""
import ctypes
from ctypes.util import find_library
import json
import os
from pathlib import Path
import subprocess
import sys
import time

assert Path(os.environ['XDG_RUNTIME_DIR']).name.startswith('rove-editor-'), 'A private editor desktop is required'
directory = Path(sys.argv[1]).resolve()
assert directory.is_dir() and directory.parent.name.startswith('rove-drop-'), 'Only disposable source directories are accepted'
children = []


def start(command):
    child = subprocess.Popen(command, stdout=sys.stderr, stderr=sys.stderr)
    children.append(child)
    return child


def wait_for(read, description, seconds=15):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        value = read()
        if value is not None:
            return value
        time.sleep(.1)
    raise RuntimeError('Timed out waiting for ' + description)


x11 = ctypes.CDLL(find_library('X11'))
xtest = ctypes.CDLL(find_library('Xtst'))
x11.XOpenDisplay.argtypes = [ctypes.c_char_p]
x11.XOpenDisplay.restype = ctypes.c_void_p
x11.XDefaultRootWindow.argtypes = [ctypes.c_void_p]
x11.XDefaultRootWindow.restype = ctypes.c_ulong
x11.XInternAtom.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_int]
x11.XInternAtom.restype = ctypes.c_ulong
x11.XGetWindowProperty.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.c_ulong, ctypes.c_long, ctypes.c_long,
    ctypes.c_int, ctypes.c_ulong, ctypes.POINTER(ctypes.c_ulong), ctypes.POINTER(ctypes.c_int),
    ctypes.POINTER(ctypes.c_ulong), ctypes.POINTER(ctypes.c_ulong), ctypes.POINTER(ctypes.c_void_p)]
x11.XFree.argtypes = [ctypes.c_void_p]
x11.XMoveResizeWindow.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int, ctypes.c_int, ctypes.c_uint, ctypes.c_uint]
x11.XFlush.argtypes = [ctypes.c_void_p]
x11.XCloseDisplay.argtypes = [ctypes.c_void_p]
x11.XSetInputFocus.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int, ctypes.c_ulong]
x11.XKeysymToKeycode.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
x11.XKeysymToKeycode.restype = ctypes.c_uint
x11.XTranslateCoordinates.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.c_ulong, ctypes.c_int, ctypes.c_int, ctypes.POINTER(ctypes.c_int), ctypes.POINTER(ctypes.c_int), ctypes.POINTER(ctypes.c_ulong)]
xtest.XTestFakeMotionEvent.argtypes = [ctypes.c_void_p, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_ulong]
xtest.XTestFakeButtonEvent.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_int, ctypes.c_ulong]
xtest.XTestFakeKeyEvent.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_int, ctypes.c_ulong]
display = x11.XOpenDisplay(None)
assert display, 'Private X11 display unavailable'


def property_numbers(window, name):
    actual = ctypes.c_ulong(); form = ctypes.c_int(); count = ctypes.c_ulong(); after = ctypes.c_ulong(); data = ctypes.c_void_p()
    atom = x11.XInternAtom(display, name.encode(), False)
    status = x11.XGetWindowProperty(display, window, atom, 0, 1024, False, 0,
        ctypes.byref(actual), ctypes.byref(form), ctypes.byref(count), ctypes.byref(after), ctypes.byref(data))
    try:
        return list(ctypes.cast(data, ctypes.POINTER(ctypes.c_ulong))[:count.value]) if status == 0 and form.value == 32 and data else []
    finally:
        if data:
            x11.XFree(data)


def window_origin():
    x = ctypes.c_int(); y = ctypes.c_int(); child = ctypes.c_ulong()
    assert x11.XTranslateCoordinates(display, window, x11.XDefaultRootWindow(display), 0, 0, ctypes.byref(x), ctypes.byref(y), ctypes.byref(child))
    return {'x': x.value, 'y': y.value, 'window': window, 'pid': manager.pid}


def motion(x, y):
    assert xtest.XTestFakeMotionEvent(display, -1, round(x), round(y), 0)
    x11.XFlush(display)


try:
    # These settings use the private XDG keyfile backend. The file-manager
    # fixture must not start a separate index of the user's home directories.
    for key in ['index-recursive-directories', 'index-single-directories']:
        subprocess.run(['gsettings', 'set', 'org.freedesktop.Tracker3.Miner.Files', key, '[]'], check=True)
    manager = start(['nautilus', '--new-window', directory.as_uri()])
    window = wait_for(lambda: next((window for window in property_numbers(x11.XDefaultRootWindow(display), '_NET_CLIENT_LIST')
        if property_numbers(window, '_NET_WM_PID') == [manager.pid]), None), 'the owned Nautilus X11 window')
    x11.XMoveResizeWindow(display, window, 920, 30, 510, 880); x11.XFlush(display)
    time.sleep(.6)
    print(json.dumps({'ready': True, 'pid': manager.pid, 'window': window}), flush=True)
    for line in sys.stdin:
        request = json.loads(line)
        try:
            if request['command'] == 'close':
                break
            if request['command'] == 'geometry':
                result = window_origin()
            elif request['command'] == 'screenshot':
                # Xwayland's rootless desktop has no root-window backing image.
                # Capture the real mapped file-manager window instead.
                subprocess.run(['import', '-window', str(window), request['path']], check=True, timeout=10)
                result = {'path': request['path']}
            elif request['command'] == 'drag':
                name = request['name']
                assert Path(name).name == name and (directory / name).exists()
                # Pointer locations come from the qualified real file-manager
                # screenshot. The renderer's trusted File names verify selection.
                source = request['source']
                origin = window_origin()
                x, y = origin['x'] + source['x'], origin['y'] + source['y']
                assert 0 <= x < 1440 and 0 <= y < 1000, 'The source must be visible'
                target_x, target_y = request['x'], request['y']
                assert 0 <= target_x < 1440 and 0 <= target_y < 1000
                motion(x, y); time.sleep(.1)
                if request.get('all'):
                    # Select the actual visible files through Nautilus itself.
                    xtest.XTestFakeButtonEvent(display, 1, True, 0)
                    xtest.XTestFakeButtonEvent(display, 1, False, 0)
                    # Xwayland can leave keyboard focus on the previous app
                    # after a pointer drag. Focus only the owned source window.
                    x11.XSetInputFocus(display, window, 2, 0)
                    x11.XFlush(display); time.sleep(.2)
                    control = x11.XKeysymToKeycode(display, 0xffe3)
                    letter = x11.XKeysymToKeycode(display, ord('a'))
                    for key, pressed in [(control, True), (letter, True), (letter, False), (control, False)]:
                        assert xtest.XTestFakeKeyEvent(display, key, pressed, 0)
                        x11.XFlush(display); time.sleep(.04)
                    x11.XFlush(display); time.sleep(.65)
                    subprocess.run(['import', '-window', str(window), request['selectionScreenshot']], check=True, timeout=10)
                assert xtest.XTestFakeButtonEvent(display, 1, True, 0); x11.XFlush(display)
                try:
                    time.sleep(.15)
                    for step in range(1, 41):
                        motion(x + (target_x - x) * step / 40, y + (target_y - y) * step / 40)
                        time.sleep(.025)
                    time.sleep(.3)
                finally:
                    xtest.XTestFakeButtonEvent(display, 1, False, 0); x11.XFlush(display)
                time.sleep(.2)
                result = {'source': {'x': x, 'y': y}, 'target': {'x': target_x, 'y': target_y}, 'name': name, 'all': request.get('all', False)}
            else:
                raise ValueError('Unknown native drag command')
            print(json.dumps({'id': request['id'], 'result': result}), flush=True)
        except Exception as error:
            print(json.dumps({'id': request['id'], 'error': str(error)}), flush=True)
finally:
    x11.XCloseDisplay(display)
    for child in reversed(children):
        if child.poll() is None:
            child.terminate()
            try:
                child.wait(timeout=5)
            except subprocess.TimeoutExpired:
                child.kill(); child.wait()
