import { subagentTerminalScenarios } from './subagent-terminal-scenarios.js'
if (!process.env.ROVE_TEST_EXECUTABLE) throw new Error('ROVE_TEST_EXECUTABLE must identify the packaged desktop executable')
subagentTerminalScenarios(true, process.env.ROVE_TEST_EXECUTABLE)
