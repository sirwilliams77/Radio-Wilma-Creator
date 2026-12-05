@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo === 1/3 Szablony ===
call npm run prepare-templates
if errorlevel 1 goto blad
echo === 2/3 Testy ===
call npm test
if errorlevel 1 goto blad
echo === 3/3 Instalator ===
call npm run dist
if errorlevel 1 goto blad
echo.
echo GOTOWE: instalator jest w folderze dist
pause
exit /b 0
:blad
echo.
echo BLAD - przerwano. Wyslij mi to okno.
pause
exit /b 1
