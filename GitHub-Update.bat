@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"

echo ============================================
echo   Spur fuer Spur - Update veroeffentlichen
echo ============================================
echo.

git status --short
echo.

set /p COMMITMSG="Kurze Beschreibung der Aenderung (Enter fuer Standardtext): "
if "%COMMITMSG%"=="" set COMMITMSG=Update vom %DATE% %TIME%

git add -A
git commit -m "%COMMITMSG%"
if errorlevel 1 (
    echo.
    echo Hinweis: Kein Commit noetig ^(vermutlich keine Aenderungen^).
)

echo.
echo Push nach GitHub...
git push

echo.
echo ============================================
echo   Fertig. Actions-Tab auf GitHub pruefen,
echo   um das Deployment zu verfolgen.
echo ============================================
echo.
pause
