import { nativeWorkspaceWindowScenarios } from './native-workspace-windows-scenarios.js'
if (!process.env.ROVE_TEST_EXECUTABLE) throw new Error('ROVE_TEST_EXECUTABLE must identify the packaged desktop executable')
nativeWorkspaceWindowScenarios(true, process.env.ROVE_TEST_EXECUTABLE)
