@echo off
setlocal
set ELECTRON_RUN_AS_NODE=1
"%~dp0..\Nah Center.exe" "%~dp0..\resources\app\bin\nah.js" %*
