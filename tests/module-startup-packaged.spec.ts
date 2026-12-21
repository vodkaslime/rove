import { moduleStartupScenario } from './module-startup-scenarios.js'
if (!process.env.ROVE_TEST_EXECUTABLE) throw new Error('ROVE_TEST_EXECUTABLE must identify the packaged desktop executable')
moduleStartupScenario(true, process.env.ROVE_TEST_EXECUTABLE)
