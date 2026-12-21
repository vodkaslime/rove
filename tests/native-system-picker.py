"""Operate only Harness's actual GNOME directory chooser through accessibility."""
import sys
import time
import gi

gi.require_version('Atspi', '2.0')
from gi.repository import Atspi


def descendants(node):
    yield node
    for child in node:
        yield from descendants(child)


def wait_for(read, description):
    deadline = time.monotonic() + 15
    while time.monotonic() < deadline:
        value = read()
        if value is not None:
            return value
        time.sleep(0.1)
    raise RuntimeError('Timed out waiting for ' + description)


frame = wait_for(lambda: next((frame for app in Atspi.get_desktop(0) for frame in app
                              if frame.get_name() == 'Select Workspace Directory'), None), 'the original native chooser')
# GNOME can remember the previous scenario's now-removed fixture directory.
# Dismiss only that fixture's system error before acting on the main chooser.
nodes = list(descendants(frame))
if any(node.get_role_name() == 'alert' for node in nodes):
    if not any('rove picker project-' in node.get_name() for node in nodes):
        raise RuntimeError('Unexpected OS chooser alert')
    buttons = [node for node in nodes if node.get_role_name() == 'button' and node.get_name() == 'OK']
    if not buttons[-1].get_action_iface().do_action(0):
        raise RuntimeError('The OS chooser refused to dismiss its previous-directory error')
    wait_for(lambda: True if not any(node.get_role_name() == 'alert' for node in descendants(frame)) else None,
             'the previous-directory error to close')
if sys.argv[1] == 'cancel':
    button_name = 'Close'
else:
    name = sys.argv[1]
    row = wait_for(lambda: next((node for node in descendants(frame)
                                if node.get_role_name() == 'table cell' and node.get_name() == name + '. Folder'), None), name)
    if not row.get_parent().get_selection_iface().select_child(row.get_index_in_parent()):
        raise RuntimeError('The OS chooser refused folder selection')
    button_name = 'OK'
button = wait_for(lambda: next((node for node in descendants(frame)
                               if node.get_role_name() == 'button' and node.get_name() == button_name), None), button_name)
if not button.get_action_iface().do_action(0):
    raise RuntimeError('The OS chooser refused ' + button_name)
