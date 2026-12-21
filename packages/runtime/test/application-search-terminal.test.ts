import test from 'node:test'
import assert from 'node:assert/strict'
import headless from '@xterm/headless'
import { terminalLine } from '../../desktop-terminal/src/client/application-search.js'

test('terminal search joins soft wraps and maps wide, combining and astral characters to cells', async () => {
  const terminal=new headless.Terminal({cols:10,rows:5,allowProposedApi:true})
  try {
    await new Promise<void>(resolve=>terminal.write('hello 中文😀z e\u0301!\r\nother',resolve))
    const line=terminalLine(terminal.buffer.active,0,terminal.cols)
    // The blank padding before a wide character at a soft wrap is not authored text.
    assert.equal(line.text,'hello 中文😀z e\u0301!')
    assert.equal(line.cells[6].width,2)
    assert.deepEqual(line.cells[line.text.indexOf('😀')],line.cells[line.text.indexOf('😀')+1])
    assert.equal(terminalLine(terminal.buffer.active,line.next,terminal.cols).text,'other')
  } finally {terminal.dispose()}
})
