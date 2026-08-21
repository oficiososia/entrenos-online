# =============================================================================
# scripts/run-six-tests-headed.ps1
# Ejecuta los 6 tests E2E de la guía en modo headed (Chrome visible).
# =============================================================================
# Uso: abrir PowerShell en la raíz del proyecto y ejecutar:
#   .\scripts\run-six-tests-headed.ps1
#
# O para incluir las llamadas reales a la IA:
#   $env:RUN_AI_TESTS="true"; .\scripts\run-six-tests-headed.ps1
# =============================================================================

$ErrorActionPreference = "Continue"
# El script vive en scripts/; la raíz del repo es su directorio padre.
$ProjectRoot = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location $ProjectRoot

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  6 Tests Guia - Playwright HEADED" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# Crear directorio de screenshots si no existe
$screenshotsDir = Join-Path $ProjectRoot "test-results\six-guide"
if (-not (Test-Path $screenshotsDir)) {
    New-Item -ItemType Directory -Path $screenshotsDir -Force | Out-Null
    Write-Host "[Setup] Creado directorio de screenshots: $screenshotsDir" -ForegroundColor Green
}

# Verificar que el dev server está corriendo (o que webServer lo arrancará)
Write-Host "[Setup] Verificando que localhost:3000 responde..." -ForegroundColor Yellow
$devRunning = $false
try {
    $response = Invoke-WebRequest -Uri "http://localhost:3000" -TimeoutSec 3 -UseBasicParsing -ErrorAction SilentlyContinue
    if ($response.StatusCode -eq 200) {
        $devRunning = $true
        Write-Host "[Setup] Dev server ya corriendo en localhost:3000" -ForegroundColor Green
    }
} catch {
    Write-Host "[Setup] Dev server no detectado — Playwright lo arrancara via webServer config" -ForegroundColor Yellow
}

Write-Host ""
Write-Host "[Run] Lanzando Playwright en modo headed..." -ForegroundColor Cyan
Write-Host "      Spec: tests/e2e/six-tests-guide.spec.ts" -ForegroundColor Gray
Write-Host "      Screenshots en: test-results/six-guide/" -ForegroundColor Gray
Write-Host ""

# Ejecutar el test
$env:PLAYWRIGHT_FORCE_TTY = "1"
npx playwright test six-tests-guide --headed --reporter=list

$exitCode = $LASTEXITCODE

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  Resultado: exit code $exitCode" -ForegroundColor $(if ($exitCode -eq 0) { "Green" } else { "Red" })
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# Listar screenshots generados
$screenshots = Get-ChildItem -Path $screenshotsDir -Filter "*.png" -ErrorAction SilentlyContinue
if ($screenshots.Count -gt 0) {
    Write-Host "Screenshots generados ($($screenshots.Count)):" -ForegroundColor Green
    foreach ($s in $screenshots | Sort-Object Name) {
        Write-Host "  $($s.Name)" -ForegroundColor Gray
    }
} else {
    Write-Host "No se generaron screenshots (el test pudo haber fallado antes)" -ForegroundColor Yellow
}

Write-Host ""
Write-Host "Para ver el reporte HTML completo:" -ForegroundColor Cyan
Write-Host "  npx playwright show-report" -ForegroundColor White
Write-Host ""

exit $exitCode
