@echo off
REM ============================================================
REM scripts/run-six-tests-headed.bat
REM Ejecuta los 6 tests E2E en modo headed (Chrome visible).
REM Haz doble-click o ejecuta desde una terminal CMD/PowerShell.
REM Vive en scripts/; trabaja siempre desde la raiz del repo.
REM ============================================================
cd /d "%~dp0.."
echo.
echo ========================================
echo   6 Tests Guia - Playwright HEADED
echo ========================================
echo.

REM --- Comprobacion previa de autenticacion ---
echo [PRE-CHECK] Verificando sesion de autenticacion...
echo.
if exist "tests\.auth\coach.json" (
    echo [OK] tests\.auth\coach.json encontrado.
    echo      Si Chrome se abre pero redirige a /login, la sesion ha caducado.
    echo      Ejecuta login manual y guarda de nuevo el coach.json.
) else (
    echo [AVISO] tests\.auth\coach.json NO existe.
    echo.
    echo   Sin este archivo Y sin .env.test con credenciales, los tests
    echo   @auth-required se SKIPPEAN automaticamente y la suite acaba
    echo   en segundos sin abrir Chrome.
    echo.
    echo   Opciones para solucionarlo:
    echo     A) Crea un .env.test con:
    echo          E2E_USER_EMAIL=tu@email.com
    echo          E2E_USER_PASSWORD=tu_password
    echo     B) O asegurate de que tests\.auth\coach.json existe con cookies sb-*
    echo.
)
echo.

if not exist "test-results\six-guide" mkdir "test-results\six-guide"

echo Lanzando Playwright headed...
echo Screenshots se guardaran en: test-results\six-guide\
echo.

REM Marcar la hora de inicio para detectar ejecucion demasiado rapida
set START_TIME=%TIME%

npx playwright test six-tests-guide --headed --reporter=list

set EXIT_CODE=%ERRORLEVEL%

echo.
echo ----------------------------------------
echo  Ejecucion terminada (codigo: %EXIT_CODE%)
echo ----------------------------------------
echo.
echo  Si Chrome NO se abrio y la suite acabo en menos de 5 segundos:
echo    -> Los tests fueron SKIPPED por falta de autenticacion.
echo    -> Revisa que tests\.auth\coach.json existe y tiene cookies sb-*.
echo    -> O crea .env.test con E2E_USER_EMAIL y E2E_USER_PASSWORD.
echo.
echo  Para ver el reporte HTML completo:
echo    npx playwright show-report
echo.

REM Pausa de 5 segundos antes del pause final para que el usuario pueda leer
timeout /t 5 /nobreak >nul 2>&1

pause
