"""Create a genuine LibreOffice DOCX with a disposable profile (no user data)."""
from pathlib import Path
import base64
import json
import os
import struct
import subprocess
import sys
import tempfile
import time
import uuid
import zlib
import uno
from com.sun.star.beans import PropertyValue


def prop(name, value):
    result = PropertyValue()
    result.Name, result.Value = name, value
    return result


output = Path(sys.argv[1]).resolve()
assert not output.exists(), 'Do not overwrite an existing fixture.'
output.mkdir(parents=True)
with tempfile.TemporaryDirectory(prefix='rove-word-writer-') as temporary:
    profile = Path(temporary) / 'profile'
    pipe = 'rove_word_' + uuid.uuid4().hex
    process = subprocess.Popen(['libreoffice', '-env:UserInstallation=' + profile.as_uri(),
        '--headless', '--accept=pipe,name=' + pipe + ';urp;StarOffice.ComponentContext',
        '--norestore', '--nodefault', '--nofirststartwizard', '--nologo'], stdout=sys.stderr, stderr=sys.stderr)
    desktop, document = None, None
    try:
        context = uno.getComponentContext()
        resolver = context.ServiceManager.createInstanceWithContext('com.sun.star.bridge.UnoUrlResolver', context)
        deadline = time.monotonic() + 25
        while True:
            try:
                remote = resolver.resolve('uno:pipe,name=' + pipe + ';urp;StarOffice.ComponentContext')
                break
            except Exception:
                if process.poll() is not None or time.monotonic() > deadline:
                    raise
                time.sleep(0.1)
        desktop = remote.ServiceManager.createInstanceWithContext('com.sun.star.frame.Desktop', remote)
        def chunk(kind, data):
            return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data) & 0xffffffff)
        pixels = b''.join(b'\0' + bytes([40, 170, 210]) * 160 for _ in range(90))
        png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 160, 90, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(pixels)) + chunk(b'IEND', b'')
        (output / 'word-picture.png').write_bytes(png)
        html = '''<!doctype html><html><head><meta charset="utf-8"><title>Word field guide</title></head><body>
        <h1><a name="overview"></a>Word field guide</h1>
        <p>A <strong>bold finding</strong> with <em>careful emphasis</em>, <u>underlined words</u> and <s>removed words</s>.</p>
        <p><a href="#overview">Back to overview</a> and <a href="https://example.com/guide">Public reference</a>.</p>
        <p><a href="#picture">Picture bookmark</a> and <a href="#measurement">Table bookmark</a>.</p>
        <h2>Media and measurements</h2>
        <p>Before the picture</p><p><a name="picture"></a><img src="word-picture.png" alt="Cyan field" width="160" height="90"></p><p>After the picture.</p>
        <ul><li>First observation<ul><li>Nested observation</li></ul></li><li>Second observation</li></ul>
        <ol><li>First step</li><li>Second step</li></ol>
        <table border="1"><tr><th>Item</th><th>Value</th></tr><tr><td><a name="measurement"></a>Alpha</td><td><b>42</b></td></tr></table>
        <p>Chinese writing: 本地文档与图片。</p><p>Final paragraph for autosave.</p></body></html>'''
        html = html.replace('src="word-picture.png"', 'src="data:image/png;base64,' + base64.b64encode(png).decode() + '"')
        source = output / 'word-source.html'; source.write_text(html)
        document = desktop.loadComponentFromURL(source.as_uri(), '_blank', 0,
            (prop('Hidden', True), prop('MacroExecutionMode', 0), prop('UpdateDocMode', 0)))
        cursor = document.Text.createTextCursor(); cursor.gotoEnd(False)
        note = document.createInstance('com.sun.star.text.Footnote')
        document.Text.insertTextContent(cursor, note, False)
        note.Text.String = 'A real Writer footnote with supporting details.'
        destination = output / 'word-field-guide.docx'
        document.storeAsURL(destination.as_uri(), (prop('FilterName', 'Office Open XML Text'), prop('Overwrite', False)))
        (output / 'generation.json').write_text(json.dumps({'generator': subprocess.check_output(['libreoffice', '--version'], text=True).strip(),
            'document': destination.name, 'graphics': document.GraphicObjects.Count,
            'tables': document.TextTables.Count, 'footnotes': document.Footnotes.Count}, indent=2) + '\n')
    finally:
        if document:
            document.setModified(False); document.close(True)
        if desktop:
            desktop.terminate()
        try:
            process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            process.terminate(); process.wait(timeout=5)
