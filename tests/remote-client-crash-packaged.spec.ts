import { remoteClientCrashScenarios } from './remote-client-crash-scenarios.js'
if (!process.env.ROVE_TEST_EXECUTABLE) throw new Error('ROVE_TEST_EXECUTABLE must identify the packaged desktop executable')
remoteClientCrashScenarios(true, process.env.ROVE_TEST_EXECUTABLE)
