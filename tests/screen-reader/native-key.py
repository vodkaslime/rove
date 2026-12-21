"""Send one native key chord to the focused window on the private X11 display."""
import ctypes
from ctypes.util import find_library
import os
import sys

assert os.environ.get('ROVE_TEST_SCREEN_READER_ARTIFACTS') or os.environ.get('ROVE_TEST_INPUT_METHOD_ARTIFACTS'), 'Only run inside a private native input session'
x11 = ctypes.CDLL(find_library('X11'))
xtest = ctypes.CDLL(find_library('Xtst'))
x11.XOpenDisplay.argtypes = [ctypes.c_char_p]
x11.XOpenDisplay.restype = ctypes.c_void_p
x11.XStringToKeysym.argtypes = [ctypes.c_char_p]
x11.XStringToKeysym.restype = ctypes.c_ulong
x11.XKeysymToKeycode.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
x11.XKeysymToKeycode.restype = ctypes.c_uint
x11.XFlush.argtypes = [ctypes.c_void_p]
x11.XCloseDisplay.argtypes = [ctypes.c_void_p]
xtest.XTestFakeKeyEvent.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_int, ctypes.c_ulong]
display = x11.XOpenDisplay(None)
assert display, 'Private X11 display unavailable'
pressed = []
try:
    for name in sys.argv[1:]:
        symbol = x11.XStringToKeysym(name.encode())
        assert symbol, f'Unknown key: {name}'
        code = x11.XKeysymToKeycode(display, symbol)
        assert code, f'Key unavailable: {name}'
        assert xtest.XTestFakeKeyEvent(display, code, True, 0), f'Key press failed: {name}'
        pressed.append(code)
finally:
    for code in reversed(pressed):
        xtest.XTestFakeKeyEvent(display, code, False, 0)
    x11.XFlush(display)
    x11.XCloseDisplay(display)
