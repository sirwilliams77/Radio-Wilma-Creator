@echo off
chcp 65001 >nul
cd /d "%~dp0"
where git >nul 2>nul
if errorlevel 1 (
  echo BLAD: nie znaleziono git. Zainstaluj Git for Windows ze strony git-scm.com.
  pause
  exit /b 1
)
if not exist .git (
  git init -b main
  git remote add origin https://github.com/sirwilliams77/Radio-Wilma-Creator.git
)
git add .
git commit -m "Radio Wilma Creator 0.3.0"
git pull origin main --allow-unrelated-histories --no-edit
git push -u origin main
echo.
echo Gotowe. Jesli pojawilo sie okno logowania GitHub, zaloguj sie i uruchom ten plik jeszcze raz.
pause
