import { terminalReconnectionScenarios } from './terminal-reconnection-scenarios.js'
if (!process.env.ROVE_TEST_EXECUTABLE) throw new Error('ROVE_TEST_EXECUTABLE must identify the packaged desktop executable')
terminalReconnectionScenarios(true, process.env.ROVE_TEST_EXECUTABLE)
