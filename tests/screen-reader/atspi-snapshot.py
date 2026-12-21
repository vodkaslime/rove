"""Read the real AT-SPI application tree for the selected Electron processes."""
import json
import sys
import gi

gi.require_version('Atspi', '2.0')
from gi.repository import Atspi

pids = {int(value) for value in sys.argv[1:]}
rows = []
applications = []

def visit(node, depth=0):
    assert depth < 100 and len(rows) < 5000, 'Unexpectedly large accessible tree'
    row = {'name': node.get_name(), 'role': node.get_role_name(), 'description': node.get_description(),
        'states': [state.value_nick for state in node.get_state_set().get_states()], 'depth': depth}
    text = node.get_text_iface()
    if text:
        row['text'] = Atspi.Text.get_text(text, 0, -1)
        row['selections'] = []
        for index in range(Atspi.Text.get_n_selections(text)):
            selection = Atspi.Text.get_selection(text, index)
            row['selections'].append({'start': selection.start_offset, 'end': selection.end_offset,
                'text': Atspi.Text.get_text(text, selection.start_offset, selection.end_offset)})
    rows.append(row)
    for index in range(node.get_child_count()):
        visit(node.get_child_at_index(index), depth + 1)

desktop = Atspi.get_desktop(0)
for index in range(desktop.get_child_count()):
    application = desktop.get_child_at_index(index)
    pid = application.get_process_id()
    applications.append({'name': application.get_name(), 'pid': pid})
    if pid in pids:
        visit(application)
print(json.dumps({'applications': applications, 'requestedPids': sorted(pids), 'rows': rows}))
