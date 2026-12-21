import { hostReferenceScenario } from './host-reference-scenarios.js'
if (!process.env.ROVE_TEST_EXECUTABLE) throw new Error('ROVE_TEST_EXECUTABLE must identify the packaged desktop executable')
hostReferenceScenario(true, process.env.ROVE_TEST_EXECUTABLE)
