import { conversationEventsScenario } from './conversation-events-scenarios.js'
if (!process.env.ROVE_TEST_EXECUTABLE) throw new Error('ROVE_TEST_EXECUTABLE must identify the packaged desktop executable')
conversationEventsScenario(true, process.env.ROVE_TEST_EXECUTABLE)
