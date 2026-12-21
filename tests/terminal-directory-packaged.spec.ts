import { terminalDirectoryScenario } from './terminal-directory-scenarios.js'
if (!process.env.ROVE_TEST_EXECUTABLE) throw new Error('ROVE_TEST_EXECUTABLE must identify the packaged desktop executable')
terminalDirectoryScenario(true, process.env.ROVE_TEST_EXECUTABLE)
