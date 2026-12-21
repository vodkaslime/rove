import { powerShellVisibleScenario } from './powershell-visible-scenarios.js'
if (!process.env.ROVE_TEST_EXECUTABLE) throw new Error('ROVE_TEST_EXECUTABLE must identify the packaged desktop executable')
powerShellVisibleScenario(true, process.env.ROVE_TEST_EXECUTABLE)
