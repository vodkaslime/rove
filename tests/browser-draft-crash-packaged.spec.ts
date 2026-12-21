import { browserDraftCrashScenarios } from './browser-draft-crash-scenarios.js'
if (!process.env.ROVE_TEST_EXECUTABLE) throw new Error('ROVE_TEST_EXECUTABLE must identify the packaged desktop executable')
browserDraftCrashScenarios(true, process.env.ROVE_TEST_EXECUTABLE)
