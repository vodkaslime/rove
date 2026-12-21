import { conversationDeletionScenario } from './conversation-deletion-scenarios.js'

if (!process.env.ROVE_TEST_EXECUTABLE) throw new Error('ROVE_TEST_EXECUTABLE must identify the packaged desktop')
conversationDeletionScenario(true, process.env.ROVE_TEST_EXECUTABLE)
