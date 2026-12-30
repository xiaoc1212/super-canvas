@echo off
setlocal
for /f "tokens=2 delims=:" %%A in ('chcp') do set "previousCodePage=%%A"
chcp 65001 >nul
cd /d "%~dp0"
set "PATH=D:\node;%PATH%"
call npm run electron:dev -- %*
set "exitCode=%errorlevel%"
if defined previousCodePage chcp %previousCodePage% >nul
if not "%exitCode%"=="0" pause
exit /b %exitCode%
