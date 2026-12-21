import { subagentFileScenarios } from './subagent-files-scenarios.js'
if (!process.env.ROVE_TEST_EXECUTABLE) throw new Error('ROVE_TEST_EXECUTABLE must identify the packaged desktop executable')
subagentFileScenarios(true, process.env.ROVE_TEST_EXECUTABLE)
