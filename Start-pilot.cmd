@echo off
setlocal
cd /d "%~dp0" || goto folderError
if not exist "server.mjs" goto folderError

node --version >nul 2>&1
if errorlevel 1 goto missingNode
node --no-warnings -e "const v=process.versions.node.split('.').map(Number); if (v[0]<22 || (v[0]===22 && v[1]<17)) process.exit(1); require('node:sqlite');" >nul 2>&1
if errorlevel 1 goto wrongNode

set "PORT=4177"
echo Aerts Action Bike - lokale leasingpilot
echo Open http://127.0.0.1:4177/ in je browser zodra de server gestart is.
echo Laat dit venster open. Druk op Ctrl+C om te stoppen.
echo.
node server.mjs
if not errorlevel 1 exit /b 0
echo.
echo De server is gestopt met een fout. Bekijk de melding hierboven.
echo Bij EADDRINUSE is poort 4177 al in gebruik. Controleer of de pilot al draait.
goto failed

:folderError
echo De projectmap of server.mjs ontbreekt. Pak eerst de volledige projectmap uit.
goto failed

:missingNode
echo Node.js is niet gevonden. Gebruik Node.js 22.17 of nieuwer en open de starter opnieuw.
goto failed

:wrongNode
echo Deze pilot vereist Node.js 22.17 of nieuwer met ingebouwde node:sqlite.
echo Gevonden versie:
node --version

:failed
pause
exit /b 1
