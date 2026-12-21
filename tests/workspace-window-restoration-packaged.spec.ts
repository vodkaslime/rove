import { nativeWorkspaceWindowRestorationScenarios } from './native-workspace-window-restoration-scenarios.js'
if (!process.env.ROVE_TEST_EXECUTABLE) throw new Error('ROVE_TEST_EXECUTABLE must identify the packaged desktop executable')
nativeWorkspaceWindowRestorationScenarios(true, process.env.ROVE_TEST_EXECUTABLE)
