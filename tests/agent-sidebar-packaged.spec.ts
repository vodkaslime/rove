import { agentSidebarScenarios } from './agent-sidebar-scenarios.js'
if (!process.env.ROVE_TEST_EXECUTABLE) throw new Error('ROVE_TEST_EXECUTABLE must identify the packaged desktop executable')
agentSidebarScenarios(true, process.env.ROVE_TEST_EXECUTABLE)
