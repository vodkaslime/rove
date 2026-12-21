import { terminalContrastScenario } from './terminal-contrast-scenarios.js'
if (!process.env.ROVE_TEST_EXECUTABLE) throw new Error('ROVE_TEST_EXECUTABLE must identify the packaged desktop executable')
terminalContrastScenario(true, process.env.ROVE_TEST_EXECUTABLE)
