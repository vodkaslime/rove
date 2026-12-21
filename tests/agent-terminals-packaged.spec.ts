import { agentTerminalScenarios } from './agent-terminal-scenarios.js'
if (!process.env.ROVE_TEST_EXECUTABLE) throw new Error('ROVE_TEST_EXECUTABLE must identify the packaged desktop executable')
agentTerminalScenarios(true, process.env.ROVE_TEST_EXECUTABLE)
