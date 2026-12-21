import { nativeWorkspaceWindowPackageScenarios } from './native-workspace-window-packages-scenarios.js'
if (!process.env.ROVE_TEST_EXECUTABLE) throw new Error('ROVE_TEST_EXECUTABLE must identify the packaged desktop executable')
nativeWorkspaceWindowPackageScenarios(process.env.ROVE_TEST_EXECUTABLE)
