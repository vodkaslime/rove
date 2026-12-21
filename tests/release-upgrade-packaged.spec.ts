import { releaseUpgradeScenario } from './release-upgrade-scenarios.js'

if (!process.env.ROVE_TEST_EXECUTABLE) throw new Error('ROVE_TEST_EXECUTABLE must identify the candidate packaged desktop')
releaseUpgradeScenario(process.env.ROVE_TEST_EXECUTABLE)
