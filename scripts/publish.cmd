@echo off
setlocal
rem Started from PowerShell 7, this names modules that Windows PowerShell can't load. Without it, Get-FileHash is found.
set "PSModulePath="
title Canvas publish
rem A fixed release of the MCP Registry publisher, checked against the SHA-256 GitHub lists for it (mcp-publisher.json).
cd /d "%~dp0"
for /f "delims=" %%v in ('node -p "require('./mcp-publisher.json').version"') do set "PUBLISHER_VERSION=%%v"
for /f "delims=" %%v in ('node -p "require('./mcp-publisher.json').windows"') do set "PUBLISHER_SHA256=%%v"
set "TOOLS=%LOCALAPPDATA%\mcp-publisher\%PUBLISHER_VERSION%"
set "PUBLISHER=%TOOLS%\mcp-publisher.exe"
rem Both projects sit next to each other in one folder; this file is in the Local one.
for %%d in ("%~dp0..") do set "LOCAL=%%~fd"
for %%d in ("%~dp0..\..\canvas-lms-mcp-server") do set "REMOTE=%%~fd"
set "FAILED="
set "BLOCKED="

if not exist "%PUBLISHER%" (
  echo Getting the MCP Registry publisher %PUBLISHER_VERSION% from GitHub...
  mkdir "%TOOLS%" 2>nul
  curl.exe -fsSL -o "%TOOLS%\mcp-publisher.tar.gz" https://github.com/modelcontextprotocol/registry/releases/download/%PUBLISHER_VERSION%/mcp-publisher_windows_amd64.tar.gz
  call :unpack "%TOOLS%\mcp-publisher.tar.gz"
)
if not exist "%PUBLISHER%" (
  echo Could not get mcp-publisher.exe. Check your internet connection and run this again.
  pause
  exit /b 1
)

echo ============================================================
echo  Step 1 of 4: check both projects before anything is published
echo ============================================================
call :check "%LOCAL%"
call :check "%REMOTE%"
echo.
echo --- Shared tools: the core folder must be the same in both projects
cd /d "%LOCAL%"
node scripts\sync-core.mjs --check "%REMOTE%"
if errorlevel 1 set "BLOCKED=%BLOCKED% core"
if defined BLOCKED goto blocked
echo.
echo Every check passed.
pause

echo.
echo ============================================================
echo  Step 2 of 4: sign in to npm
echo ============================================================
call npm login
echo.
pause

echo.
echo ============================================================
echo  Step 3 of 4: sign in to GitHub for the MCP Registry
echo ============================================================
"%PUBLISHER%" login github
echo.
pause

echo.
echo ============================================================
echo  Step 4 of 4: publish to npm, then the MCP Registry
echo ============================================================
call :npm "%LOCAL%"
call :npm "%REMOTE%"
call :registry "%LOCAL%"
call :registry "%REMOTE%"

echo.
echo ============================================================
if defined FAILED (
  echo  Finished with problems:%FAILED%
  echo  Fix what the messages above say, then run this again.
  echo  Anything already published is skipped.
) else (
  echo  All published.
)
echo ============================================================
pause
exit /b 0

:blocked
echo.
echo ============================================================
echo  Nothing was published. These checks failed:%BLOCKED%
echo  Fix what the messages above say, then run this again.
echo ============================================================
pause
exit /b 1

:unpack
set "GOT="
for /f "delims=" %%h in ('powershell -NoProfile -Command "(Get-FileHash -Algorithm SHA256 -LiteralPath '%~1').Hash"') do set "GOT=%%h"
if /i not "%GOT%"=="%PUBLISHER_SHA256%" (
  echo The download doesn't match the checksum GitHub lists for it, so it wasn't used.
  del "%~1" 2>nul
  exit /b 0
)
"%SystemRoot%\System32\tar.exe" -xzf "%~1" -C "%TOOLS%" mcp-publisher.exe
del "%~1" 2>nul
exit /b 0

:check
call :details "%~1"
echo.
echo --- Checking %NAME% %VERSION%
set "DIRTY="
for /f "delims=" %%c in ('git status --porcelain') do set "DIRTY=1"
if defined DIRTY goto check_dirty
rem Only a commit that is main on GitHub and has the version's tag, so anyone can find what was published.
node scripts\release-check.mjs --release
if errorlevel 1 (
  set "BLOCKED=%BLOCKED% %NAME%:versions"
  exit /b 0
)
echo Installing exactly what the lock file lists.
call npm ci --omit=dev
if errorlevel 1 (
  set "BLOCKED=%BLOCKED% %NAME%:install"
  exit /b 0
)
set "LOG=%TEMP%\canvas-publish-%NAME%-tests.log"
echo Running the tests. This takes a few minutes.
call npm test >"%LOG%" 2>&1
if errorlevel 1 (
  echo The tests failed. The last lines:
  powershell -NoProfile -Command "Get-Content -Tail 25 -LiteralPath '%LOG%'"
  echo The whole log is in %LOG%
  set "BLOCKED=%BLOCKED% %NAME%:tests"
  exit /b 0
)
echo The tests passed.
exit /b 0
:check_dirty
echo This project has changes that aren't committed. Commit them first, so what's published is what was tested:
git status --short
set "BLOCKED=%BLOCKED% %NAME%:uncommitted"
exit /b 0

:details
cd /d "%~1"
for /f "delims=" %%n in ('node -p "require('./package.json').name"') do set "NAME=%%n"
for /f "delims=" %%v in ('node -p "require('./package.json').version"') do set "VERSION=%%v"
exit /b 0

:listed
set "SEEN="
for /f "delims=" %%s in ('npm view %NAME%@%VERSION% version 2^>nul') do set "SEEN=%%s"
exit /b 0

:npm
call :details "%~1"
echo.
echo --- npm: %NAME% %VERSION%
call :listed
if "%SEEN%"=="%VERSION%" (
  echo Already on npm, skipping.
  exit /b 0
)
call npm publish
if errorlevel 1 set "FAILED=%FAILED% npm:%NAME%"
exit /b 0

:registry
call :details "%~1"
echo.
echo --- MCP Registry: %NAME% %VERSION%
for /f "delims=" %%s in ('node -p "encodeURIComponent(require('./server.json').name)"') do set "SERVER=%%s"
curl.exe -fs -o nul "https://registry.modelcontextprotocol.io/v0/servers/%SERVER%/versions/%VERSION%"
if not errorlevel 1 (
  echo Already in the MCP Registry, skipping.
  exit /b 0
)
echo Waiting for npm to list it. This can take a few minutes.
set /a TRIES=0
:waiting
call :listed
if "%SEEN%"=="%VERSION%" goto ready
set /a TRIES+=1
if %TRIES% geq 40 (
  echo npm still doesn't list it after 10 minutes, so this one was skipped.
  set "FAILED=%FAILED% registry:%NAME%"
  exit /b 0
)
ping -n 16 127.0.0.1 >nul
goto waiting
:ready
"%PUBLISHER%" publish
if errorlevel 1 set "FAILED=%FAILED% registry:%NAME%"
exit /b 0
