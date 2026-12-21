"""Native compositor input, restricted to the disposable editor desktop."""
import ctypes
from ctypes.util import find_library
import json
import os
from pathlib import Path
import sys
import time
from gi.repository import Gio, GLib

assert Path(os.environ['XDG_RUNTIME_DIR']).name.startswith('rove-editor-'), 'A private editor desktop is required'
x11 = ctypes.CDLL(find_library('X11'))
x11.XOpenDisplay.argtypes = [ctypes.c_char_p]
x11.XOpenDisplay.restype = ctypes.c_void_p
x11.XCloseDisplay.argtypes = [ctypes.c_void_p]
x11.XDefaultRootWindow.argtypes = [ctypes.c_void_p]
x11.XDefaultRootWindow.restype = ctypes.c_ulong
x11.XQueryPointer.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.POINTER(ctypes.c_ulong), ctypes.POINTER(ctypes.c_ulong), ctypes.POINTER(ctypes.c_int), ctypes.POINTER(ctypes.c_int), ctypes.POINTER(ctypes.c_int), ctypes.POINTER(ctypes.c_int), ctypes.POINTER(ctypes.c_uint)]
display = x11.XOpenDisplay(None)
assert display, 'Private X11 display unavailable'
bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
name = 'org.gnome.Mutter.RemoteDesktop'
session = bus.call_sync(name, '/org/gnome/Mutter/RemoteDesktop', name, 'CreateSession', None, None, Gio.DBusCallFlags.NONE, 5000, None).unpack()[0]


def call(method, signature=None, values=()):
    return bus.call_sync(name, session, name + '.Session', method, GLib.Variant(signature, values) if signature else None, None, Gio.DBusCallFlags.NONE, 5000, None)


def pointer_state():
    root = ctypes.c_ulong(); child = ctypes.c_ulong(); x = ctypes.c_int(); y = ctypes.c_int(); wx = ctypes.c_int(); wy = ctypes.c_int(); mask = ctypes.c_uint()
    assert x11.XQueryPointer(display, x11.XDefaultRootWindow(display), ctypes.byref(root), ctypes.byref(child), ctypes.byref(x), ctypes.byref(y), ctypes.byref(wx), ctypes.byref(wy), ctypes.byref(mask))
    return x.value, y.value, mask.value


def point():
    return pointer_state()[:2]


pressed = False
control = False
try:
    call('Start')
    # The headless seat registers a newly created virtual keyboard asynchronously.
    # Initialize it before any modifier-bearing drag; verify the real X11 mask.
    call('NotifyKeyboardKeysym', '(ub)', (0xffe3, True)); time.sleep(.4)
    call('NotifyKeyboardKeysym', '(ub)', (0xffe3, False)); time.sleep(.3)
    print(json.dumps({'ready': True}), flush=True)
    for line in sys.stdin:
        packet = json.loads(line)
        if packet.get('close'):
            break
        try:
            args = iter(packet['args'])
            for command in args:
                if command == 'mousemove':
                    value = next(args)
                    x = int(next(args) if value == '--sync' else value)
                    y = int(next(args))
                    for attempt in range(8):
                        before = point()
                        if before == (x, y):
                            break
                        call('NotifyPointerMotionRelative', '(dd)', (x - before[0], y - before[1]))
                        time.sleep(.2)
                    assert point() == (x, y), 'Compositor pointer did not reach its observed target'
                elif command in ['mousedown', 'mouseup']:
                    assert next(args) == '1'
                    wanted = command == 'mousedown'
                    if pressed != wanted:
                        call('NotifyPointerButton', '(ib)', (272, wanted)); pressed = wanted
                elif command in ['keydown', 'keyup']:
                    assert next(args) == 'ctrl'
                    wanted = command == 'keydown'
                    if control != wanted:
                        call('NotifyKeyboardKeysym', '(ub)', (0xffe3, wanted)); control = wanted
                        for attempt in range(10):
                            time.sleep(.1)
                            if bool(pointer_state()[2] & 4) == wanted: break
                        assert bool(pointer_state()[2] & 4) == wanted, 'Compositor Control modifier was not applied'
                else:
                    raise ValueError('Unsupported pointer command')
                time.sleep(.08)
            print(json.dumps({'id': packet['id'], 'point': point()}), flush=True)
        except Exception as error:
            print(json.dumps({'id': packet['id'], 'error': str(error)}), flush=True)
finally:
    if pressed: call('NotifyPointerButton', '(ib)', (272, False))
    if control: call('NotifyKeyboardKeysym', '(ub)', (0xffe3, False))
    call('Stop')
    x11.XCloseDisplay(display)
