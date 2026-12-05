@echo off
chcp 65001 >nul
cd /d "%~dp0"
where git >nul 2>nul
if errorlevel 1 (
  echo BLAD: nie znaleziono git. Zainstaluj Git for Windows ze strony git-scm.com.
  pause
  exit /b 1
)
set "REPO=https://github.com/sirwilliams77/Radio-Wilma-Creator.git"
set "DIR=%CD:\=/%"
git config --global --get-all safe.directory | findstr /c:"%DIR%" >nul 2>nul
if errorlevel 1 git config --global --add safe.directory "%DIR%"
if not exist .git git init -b main
git remote get-url origin >nul 2>nul
if errorlevel 1 git remote add origin %REPO%
git fetch origin
if errorlevel 1 goto blad
set "VER=?"
for /f "usebackq delims=" %%v in (`node -p "require('./package.json').version" 2^>nul`) do set "VER=%%v"
git rev-parse --verify HEAD >nul 2>nul
if not errorlevel 1 (
  git merge-base HEAD origin/main >nul 2>nul
  if errorlevel 1 git reset --soft origin/main
) else (
  git reset --soft origin/main
)
git add .
git commit -m "Radio Wilma Creator %VER%"
git push -u origin main
if errorlevel 1 goto blad
echo.
echo Gotowe: wersja %VER% wyslana na GitHub.
pause
exit /b 0
:blad
echo.
echo BLAD. Jesli pojawilo sie okno logowania GitHub, zaloguj sie i uruchom plik jeszcze raz. W razie innego bledu wyslij mi to okno.
pause
exit /b 1
