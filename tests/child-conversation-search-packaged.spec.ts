import { childConversationSearchScenario } from './child-conversation-search-scenarios.js'
if (!process.env.ROVE_TEST_EXECUTABLE) throw new Error('ROVE_TEST_EXECUTABLE must identify the packaged desktop executable')
childConversationSearchScenario(true, process.env.ROVE_TEST_EXECUTABLE)
