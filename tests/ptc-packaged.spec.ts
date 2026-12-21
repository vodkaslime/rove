import { ptcScenarios } from './ptc-scenarios.js'
if (!process.env.ROVE_TEST_EXECUTABLE) throw new Error('ROVE_TEST_EXECUTABLE must identify the packaged desktop executable')
ptcScenarios(true, process.env.ROVE_TEST_EXECUTABLE)
