@echo off
setlocal DisableDelayedExpansion
set "signTool=%ROVE_DESKTOP_WINDOWS_SIGNTOOL%"
set "certificateFile=%ROVE_DESKTOP_WINDOWS_CER_FILE%"
set "tokenPin=%ROVE_DESKTOP_WINDOWS_TOKEN_PIN%"
set "keyContainer=%ROVE_DESKTOP_WINDOWS_KEY_CONTAINER%"
set "targetFile=%ROVE_DESKTOP_WINDOWS_SIGN_TARGET%"
set "appendSignature="
if "%ROVE_DESKTOP_WINDOWS_SIGN_APPEND%"=="1" set "appendSignature=/as"
set "ROVE_DESKTOP_WINDOWS_SIGNTOOL="
set "ROVE_DESKTOP_WINDOWS_CER_FILE="
set "ROVE_DESKTOP_WINDOWS_TOKEN_PIN="
set "ROVE_DESKTOP_WINDOWS_KEY_CONTAINER="
set "ROVE_DESKTOP_WINDOWS_SIGN_TARGET="
set "ROVE_DESKTOP_WINDOWS_SIGN_APPEND="
set "signTool=" & set "certificateFile=" & set "tokenPin=" & set "keyContainer=" & set "targetFile=" & set "appendSignature=" & "%signTool%" sign /v /fd sha256 /f "%certificateFile%" /kc "[{{%tokenPin%}}]=%keyContainer%" /csp "eToken Base Cryptographic Provider" %appendSignature% /tr http://timestamp.digicert.com /td sha256 "%targetFile%"
exit /b %errorlevel%
