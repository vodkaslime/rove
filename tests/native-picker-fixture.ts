import { mkdir, writeFile } from 'node:fs/promises'
import { delimiter, join } from 'node:path'

const quote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`

/** Exercise the original Linux picker command path with deterministic child-process choices. */
export async function nativePickerEnvironment(root: string) {
  const bin = join(root, 'picker-bin'), script = join(root, 'picker.cjs'), choice = join(root, 'picker-choice.json')
  await mkdir(bin, { recursive: true })
  await writeFile(script, `const fs = require('node:fs');
const choice = JSON.parse(fs.readFileSync(process.env.ROVE_TEST_PICKER_FILE, 'utf8'));
fs.appendFileSync(process.env.ROVE_TEST_PICKER_FILE + '.calls', JSON.stringify(process.argv.slice(2)) + '\\n');
if (choice === null) process.exit(1);
process.stdout.write(choice + '\\n');
`)
  await writeFile(join(bin, 'zenity'), `#!/bin/sh\nexec ${quote(process.execPath)} ${quote(script)} "$@"\n`, { mode: 0o755 })
  await writeFile(choice, 'null')
  return { PATH: `${bin}${delimiter}${process.env.PATH ?? ''}`, ROVE_TEST_PICKER_FILE: choice }
}
