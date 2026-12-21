import { attachmentDraftScenarios } from './attachment-drafts-scenarios.js'
if (!process.env.ROVE_TEST_EXECUTABLE) throw new Error('ROVE_TEST_EXECUTABLE must identify the packaged desktop executable')
attachmentDraftScenarios(true, process.env.ROVE_TEST_EXECUTABLE)
