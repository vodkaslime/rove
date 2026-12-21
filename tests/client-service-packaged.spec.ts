import { clientServiceScenario } from './client-service-scenarios.js'
if (!process.env.ROVE_TEST_EXECUTABLE) throw new Error('ROVE_TEST_EXECUTABLE must identify the packaged desktop executable')
clientServiceScenario(true, process.env.ROVE_TEST_EXECUTABLE)
