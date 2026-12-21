import { sessionSearchScenario } from './session-search-scenarios.js'
if (!process.env.ROVE_TEST_EXECUTABLE) throw new Error('ROVE_TEST_EXECUTABLE must identify the packaged desktop executable')
sessionSearchScenario(true, process.env.ROVE_TEST_EXECUTABLE)
