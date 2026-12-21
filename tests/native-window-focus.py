"""Request window-manager activation on the test's private X11 display."""
import ctypes
from ctypes.util import find_library
import sys


class ClientMessage(ctypes.Structure):
    _fields_ = [
        ('type', ctypes.c_int), ('serial', ctypes.c_ulong), ('send_event', ctypes.c_int),
        ('display', ctypes.c_void_p), ('window', ctypes.c_ulong),
        ('message_type', ctypes.c_ulong), ('format', ctypes.c_int),
        ('data', ctypes.c_long * 5),
    ]


class Event(ctypes.Union):
    _fields_ = [('message', ClientMessage), ('pad', ctypes.c_long * 24)]


x11 = ctypes.CDLL(find_library('X11'))
x11.XOpenDisplay.argtypes = [ctypes.c_char_p]
x11.XOpenDisplay.restype = ctypes.c_void_p
x11.XDefaultRootWindow.argtypes = [ctypes.c_void_p]
x11.XDefaultRootWindow.restype = ctypes.c_ulong
x11.XInternAtom.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_int]
x11.XInternAtom.restype = ctypes.c_ulong
x11.XSendEvent.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int, ctypes.c_long, ctypes.POINTER(Event)]
x11.XFlush.argtypes = [ctypes.c_void_p]
x11.XCloseDisplay.argtypes = [ctypes.c_void_p]
display = x11.XOpenDisplay(None)
assert display, 'The native multi-application test requires a private X11 display'
try:
    event = Event()
    event.message.type = 33  # ClientMessage
    event.message.display = display
    event.message.window = int(sys.argv[1])
    event.message.message_type = x11.XInternAtom(display, b'_NET_ACTIVE_WINDOW', False)
    event.message.format = 32
    event.message.data[0] = 2  # Explicit selection, as from a desktop window switcher.
    assert x11.XSendEvent(display, x11.XDefaultRootWindow(display), False,
                         (1 << 20) | (1 << 19), ctypes.byref(event)), 'Window activation request failed'
    x11.XFlush(display)
finally:
    x11.XCloseDisplay(display)
