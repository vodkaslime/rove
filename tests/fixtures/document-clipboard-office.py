"""Drive a disposable real LibreOffice instance for native clipboard acceptance."""
import json
import os
from pathlib import Path
import subprocess
import sys
import time
import uuid

import uno
from com.sun.star.beans import PropertyValue


def prop(name, value):
    result = PropertyValue()
    result.Name = name
    result.Value = value
    return result


profile = Path(sys.argv[1]).resolve()
pipe = 'rove_clipboard_' + uuid.uuid4().hex
process = subprocess.Popen([
    'libreoffice', '-env:UserInstallation=' + profile.as_uri(),
    '--accept=pipe,name=' + pipe + ';urp;StarOffice.ComponentContext',
    '--norestore', '--nodefault', '--nofirststartwizard', '--nologo',
], env={**os.environ, 'SAL_USE_VCLPLUGIN': 'gen'}, stdout=sys.stderr, stderr=sys.stderr)
context = uno.getComponentContext()
resolver = context.ServiceManager.createInstanceWithContext('com.sun.star.bridge.UnoUrlResolver', context)
deadline = time.monotonic() + 25
try:
    while True:
        try:
            remote = resolver.resolve('uno:pipe,name=' + pipe + ';urp;StarOffice.ComponentContext')
            break
        except Exception:
            if process.poll() is not None or time.monotonic() > deadline:
                raise
            time.sleep(0.1)
    desktop = remote.ServiceManager.createInstanceWithContext('com.sun.star.frame.Desktop', remote)
    dispatcher = remote.ServiceManager.createInstanceWithContext('com.sun.star.frame.DispatchHelper', remote)
    documents = []
    print(json.dumps({'ready': True}), flush=True)
    for line in sys.stdin:
        request = json.loads(line)
        try:
            command = request['command']
            if command == 'close':
                break
            if command == 'writer-copy':
                document = desktop.loadComponentFromURL(Path(request['path']).resolve().as_uri(), '_blank', 0,
                    (prop('Hidden', False), prop('ReadOnly', False), prop('MacroExecutionMode', 0)))
                documents.append(document)
                frame = document.CurrentController.Frame
                frame.ContainerWindow.setVisible(True)
                frame.ContainerWindow.toFront()
                dispatcher.executeDispatch(frame, '.uno:SelectAll', '', 0, ())
                dispatcher.executeDispatch(frame, '.uno:Copy', '', 0, ())
                result = {'text': document.Text.String}
            elif command in ('writer-paste', 'writer-open'):
                destination = Path(request['path']).resolve()
                document = desktop.loadComponentFromURL('private:factory/swriter' if command == 'writer-paste' else destination.as_uri(), '_blank', 0,
                    (prop('Hidden', False), prop('MacroExecutionMode', 0)))
                documents.append(document)
                frame = document.CurrentController.Frame
                frame.ContainerWindow.setVisible(True)
                frame.ContainerWindow.toFront()
                if command == 'writer-paste':
                    dispatcher.executeDispatch(frame, '.uno:Paste', '', 0, ())
                    document.storeAsURL(destination.as_uri(), (prop('FilterName', 'writer8'), prop('Overwrite', True)))
                graphics = []
                for name in document.GraphicObjects.ElementNames:
                    graphic = document.GraphicObjects.getByName(name)
                    size = graphic.Graphic.SizePixel if graphic.Graphic else None
                    graphics.append({'name': name, 'width': size.Width if size else 0, 'height': size.Height if size else 0})
                result = {'text': document.Text.String, 'graphics': graphics, 'tables': document.TextTables.Count}
            elif command == 'calc-copy':
                document = desktop.loadComponentFromURL('private:factory/scalc', '_blank', 0, (prop('Hidden', False),))
                documents.append(document)
                sheet = document.Sheets.getByIndex(0)
                cells = sheet.getCellRangeByName('A1:C3')
                cells.setDataArray((('Name', 'Value', 'Notes'), ('Alpha', 42, 'Bold cell'), ('Beta', 7, 'Second line')))
                sheet.getCellRangeByName('A1:C1').CharWeight = 150
                sheet.getCellRangeByName('C2').CharWeight = 150
                document.CurrentController.select(cells)
                frame = document.CurrentController.Frame
                frame.ContainerWindow.setVisible(True)
                frame.ContainerWindow.toFront()
                dispatcher.executeDispatch(frame, '.uno:Copy', '', 0, ())
                result = {'cells': cells.getDataArray()}
            else:
                raise ValueError('Unknown clipboard fixture command')
            print(json.dumps({'id': request['id'], 'result': result}), flush=True)
        except Exception as error:
            print(json.dumps({'id': request['id'], 'error': str(error)}), flush=True)
finally:
    for document in locals().get('documents', []):
        try:
            document.setModified(False)
            document.close(True)
        except Exception:
            pass
    try:
        desktop.terminate()
    except Exception:
        pass
    try:
        process.wait(timeout=5)
    except subprocess.TimeoutExpired:
        process.terminate()
        process.wait(timeout=5)
