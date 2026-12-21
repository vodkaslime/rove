import { pluginStatusScenario } from './plugin-status-scenarios.js'
if (!process.env.ROVE_TEST_EXECUTABLE) throw new Error('ROVE_TEST_EXECUTABLE must identify the packaged desktop executable')
pluginStatusScenario(true, process.env.ROVE_TEST_EXECUTABLE)
