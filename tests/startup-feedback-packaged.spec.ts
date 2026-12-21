import { startupInstallerScenarios } from './startup-feedback-scenarios.js'

if (!process.env.ROVE_TEST_EXECUTABLE) throw new Error('Set ROVE_TEST_EXECUTABLE to the packaged rove executable')
startupInstallerScenarios(process.env.ROVE_TEST_EXECUTABLE)
