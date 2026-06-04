@echo off
REM ============================================================
REM run-six-tests-headed.bat
REM Ejecuta los 6 tests E2E en modo headed (Chrome visible).
REM Haz doble-click o ejecuta desde una terminal CMD/PowerShell.
REM ============================================================
cd /d "%~dp0"
echo.
echo ========================================
echo   6 Tests Guia - Playwright HEADED
echo ========================================
echo.
echo Lanzando Playwright headed...
echo Screenshots se guardaran en: test-results\six-guide\
echo.

if not exist "test-results\six-guide" mkdir "test-results\six-guide"

npx playwright test six-tests-guide --headed --reporter=list

echo.
echo Listo. Para ver el reporte HTML:
echo   npx playwright show-report
echo.
pause
