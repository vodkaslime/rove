import { terminalAccessibilityScenarios } from './terminal-accessibility-scenarios.js'
if (!process.env.ROVE_TEST_EXECUTABLE) throw new Error('ROVE_TEST_EXECUTABLE must identify the packaged desktop executable')
terminalAccessibilityScenarios(true, process.env.ROVE_TEST_EXECUTABLE)
