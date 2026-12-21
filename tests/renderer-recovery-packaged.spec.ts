import { rendererRecoveryScenarios } from './renderer-recovery-scenarios.js'
if (!process.env.ROVE_TEST_EXECUTABLE) throw new Error('ROVE_TEST_EXECUTABLE must identify the packaged desktop executable')
rendererRecoveryScenarios(true, process.env.ROVE_TEST_EXECUTABLE)
