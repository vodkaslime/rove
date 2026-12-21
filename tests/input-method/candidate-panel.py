"""Capture mapped native IBus windows on the owned Xwayland display."""
import ctypes as c
from ctypes.util import find_library
import json
import os
from pathlib import Path
import subprocess
import sys

assert os.environ.get('ROVE_TEST_INPUT_METHOD_ARTIFACTS'), 'Requires the private input-method session'
assert Path(os.environ['XDG_RUNTIME_DIR']).name.startswith('rove-editor-')
library = c.CDLL(find_library('X11'))
Window = c.c_ulong
class Attributes(c.Structure):
    _fields_ = [('x', c.c_int), ('y', c.c_int), ('width', c.c_int), ('height', c.c_int),
                ('border_width', c.c_int), ('depth', c.c_int), ('visual', c.c_void_p), ('root', Window),
                ('window_class', c.c_int), ('bit_gravity', c.c_int), ('win_gravity', c.c_int), ('backing_store', c.c_int),
                ('backing_planes', c.c_ulong), ('backing_pixel', c.c_ulong), ('save_under', c.c_int),
                ('colormap', c.c_ulong), ('map_installed', c.c_int), ('map_state', c.c_int),
                ('all_event_masks', c.c_long), ('your_event_mask', c.c_long), ('do_not_propagate_mask', c.c_long),
                ('override_redirect', c.c_int), ('screen', c.c_void_p)]
class ClassHint(c.Structure):
    _fields_ = [('name', c.c_void_p), ('class_name', c.c_void_p)]
library.XOpenDisplay.argtypes = [c.c_char_p]; library.XOpenDisplay.restype = c.c_void_p
library.XDefaultRootWindow.argtypes = [c.c_void_p]; library.XDefaultRootWindow.restype = Window
library.XQueryTree.argtypes = [c.c_void_p, Window, c.POINTER(Window), c.POINTER(Window), c.POINTER(c.POINTER(Window)), c.POINTER(c.c_uint)]
library.XGetWindowAttributes.argtypes = [c.c_void_p, Window, c.POINTER(Attributes)]
library.XGetClassHint.argtypes = [c.c_void_p, Window, c.POINTER(ClassHint)]
library.XTranslateCoordinates.argtypes = [c.c_void_p, Window, Window, c.c_int, c.c_int, c.POINTER(c.c_int), c.POINTER(c.c_int), c.POINTER(Window)]
library.XFree.argtypes = [c.c_void_p]; library.XCloseDisplay.argtypes = [c.c_void_p]
display = library.XOpenDisplay(None)
assert display, 'Private Xwayland display unavailable'
prefix = Path(sys.argv[1]); prefix.parent.mkdir(parents=True, exist_ok=True)
found = []; observed = []
screen = library.XDefaultRootWindow(display)
screen_attributes = Attributes()
assert library.XGetWindowAttributes(display, screen, c.byref(screen_attributes))
def visit(window, depth):
    attributes = Attributes(); hint = ClassHint()
    if library.XGetWindowAttributes(display, window, c.byref(attributes)) and attributes.map_state == 2:
        if library.XGetClassHint(display, window, c.byref(hint)):
            names = []
            for value in [hint.name, hint.class_name]:
                if value:
                    names.append(c.string_at(value).decode(errors='replace')); library.XFree(value)
            observed.append({'window': window, 'names': names, 'width': attributes.width, 'height': attributes.height})
            if any('ibus' in name.lower() for name in names) and attributes.width > 30 and attributes.height > 10:
                x = c.c_int(); y = c.c_int(); child = Window()
                assert library.XTranslateCoordinates(display, window, screen, 0, 0, c.byref(x), c.byref(y), c.byref(child))
                path = str(prefix) + '-' + str(window) + '.png'
                subprocess.run(['import', '-window', str(window), path], check=True)
                found.append({'window': window, 'names': names, 'x': x.value, 'y': y.value,
                    'width': attributes.width, 'height': attributes.height, 'image': path,
                    'screenWidth': screen_attributes.width, 'screenHeight': screen_attributes.height})
    if depth:
        root = Window(); parent = Window(); children = c.POINTER(Window)(); count = c.c_uint()
        if library.XQueryTree(display, window, c.byref(root), c.byref(parent), c.byref(children), c.byref(count)):
            try:
                for index in range(min(count.value, 500)): visit(children[index], depth - 1)
            finally:
                if children: library.XFree(children)
try:
    visit(screen, 3)
finally:
    library.XCloseDisplay(display)
prefix.with_suffix('.json').write_text(json.dumps(found, indent=2) + '\n')
prefix.with_suffix('.windows.json').write_text(json.dumps(observed, indent=2) + '\n')
print(json.dumps(found))
assert found, 'No mapped native IBus candidate panel was found'
