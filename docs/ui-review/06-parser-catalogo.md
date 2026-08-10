# Mapa del catálogo contra el parser

Entrenos analizados: **3368**

## Estado guardado en BD vs re-parseo de hoy

- Guardado: parsed: 3043 · partial: 235 · manual: 90
- Re-parseado ahora: parsed: 3097 · partial: 264 · unparsed: 7
- Pasan a `parsed` y hoy no lo están: **100**

## Minas: medida guardada que el parser NO reproduce

Celdas con una medida buena en BD cuyo texto, re-parseado, da menos de la mitad.
Guardar esa celda desde la UI (que re-parsea) machacaría el dato bueno.

Total: **7**

| coordenada | guardado | parser | texto |
|---|---|---|---|
| natacion Z8 desarrollo_generico N5 | 300 m | — | `2x(2x(75/2’ Z8/1’)) + 400 remadas/técnica/nado Z1` |
| natacion Z8 desarrollo_generico N6 | 300 m | — | `2x(2x(75/2’ Z8/1’)) + 400 remadas/técnica/nado Z1` |
| natacion Z8 desarrollo_generico N9 | 675 m | — | `3x(3x75 c/2:45 Z8 + 600 remadas/técnica/nado Z1` |
| natacion Z8 desarrollo_generico N10 | 675 m | — | `3x(3x75 c/2:45 Z8 + 600 remadas/técnica/nado Z1` |
| ciclismo Z5 desarrollo_habilidad N10 | 300 m | — | `Puerto 4km sensacion PZ4/Z5 últimos 300m PZ6` |
| ciclismo Z5 desarrollo_habilidad N10 | 600 m | — | `Puerto 4km sensacion PZ4/Z5 últimos 600m PZ6` |
| ciclismo Z5 desarrollo_habilidad N10 | 1000 m | — | `Puerto 4km sensacion PZ4/Z5 últimos 1000m PZ6` |

Concentración por coordenada:

- natacion Z8 desarrollo_generico: 4
- ciclismo Z5 desarrollo_habilidad: 3

## Lo que al parser le sigue faltando

| n | disciplina | patrón | ejemplo |
|---|---|---|---|
| 30 | ciclismo | `Nx(Nx N"ZN - N" de pie + N" sentado r’:N’) R’:N’ ZN` | `3x(2x 40"Z7 - 10" de pie + 30" sentado r’:2’) R’:4’ Z1` |
| 26 | ciclismo | `NxN" al N% R’=N’. R:N’ZN + NxN" al N% R’=N’` | `2x30" al 100% R’=3’. R:5’Z1  + 3x20" al 100% R’=2’` |
| 23 | ciclismo | `NxN’ progresivo PZN a PZN cuesta N-N% r= bajada` | `4x2’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada` |
| 20 | ciclismo | `Nx(N"PZN/N"; N"PZN/N"; N"PZN/N")r’=N’ en llano` | `2x(60"PZ6/20"; 40"PZ6/20"; 20"PZ6/20")r’=3’ en llano` |
| 10 | natacion | `NxN/N"ZN + NxN/N" zZN` | `4x100/45"Z6 + 8x50/30" zZ6` |
| 10 | ciclismo | `Nx(N"PZN/N"; N"PZN/N"; N"PZN/N" r’=N’) en llano` | `2x(60"PZ6/20"; 40"PZ6/20"; 20"PZ6/20" r’=5’) en llano` |
| 10 | ciclismo | `Nx(Nx(N"PZN/N"; N"PZN/N"; N"PZN/N" r’=N’))R’=N’PZN` | `2x(2x(60"PZ6/20"; 40"PZ6/20"; 20"PZ6/20" r’=3’))R’=10’PZ1` |
| 10 | ciclismo | `Nx(N’ progresivos PZN a PZN)r’:bajada` | `2x(4’ progresivos PZ3 a PZ6)r’:bajada` |
| 10 | ciclismo | `N’ puerto progresivos PZN a PZN` | `8’ puerto progresivos PZ3 a PZ6` |
| 8 | ciclismo | `NxN’ PZN, subiendo puerto` | `6x8’ PZ4, subiendo puerto` |
| 6 | natacion | `Nx(Nx(N/N’ + N ZN/N’)) + N remadas/técnica/nado ZN` | `2x(2x(75/2’ + 25 Z8/1’)) + 500 remadas/técnica/nado Z1` |
| 6 | ciclismo | `N’PZN/bajada; N’ prog PZN-PZN/bajada; N’PZN/bajada; N’PZN/bajada;` | `7’PZ4/bajada; 5’ prog PZ4-PZ5/bajada; 3’PZ5/bajada; 1’PZ6/ba` |
| 6 | ciclismo | `NxN" al N% R’=N’. R:N’ZN + NxN" al N% R’=N’ +NxN" R=N’` | `2x30" al 100% R’=3’. R:5’Z1  + 3x20" al 100% R’=2’ +5x10" R=` |
| 5 | ciclismo | `Nx(N’ +N’ cuesta N-N% PZN r’=N’/N’)r’=N’ PZN` | `4x(2’ +1’ cuesta 5-7% PZ6 r’=3’/2’)r’=5’ PZ1` |
| 5 | ciclismo | `NxN’N progresivo PZN a PZN cuesta N-N% r= bajada` | `4x2’15 progresivo PZ5 a PZ6 cuesta 5-7% r= bajada` |
| 4 | natacion | `NxNZN C/N’N + NxNZN C/N’N + NxN ZN C/N")NZN` | `2x100Z6 C/2’15 + 4x50Z6 C/1’30 + 8x25 Z6 C/45")200Z1` |
| 4 | natacion | `Nx(N c/N"+ N/ZN)/NZN` | `3x(50 c/45"+ 25/Z8)/400Z1` |
| 4 | natacion | `NxN/N" + Nx(NxN/NZN + NxN/NZN)R=NZN (N%RZN)` | `4x50/15" + 2x(2x300/100Z1 + 2x100/100Z1)R=200Z1 (95%RZ6)` |
| 4 | ciclismo | `N’PZN/bajada; N’ prog PZN-PZN/bajada; N’PZN/bajada; N’PZN/bajada; N’al` | `10’PZ4/bajada; 7’ prog PZ4-PZ5/bajada; 5’PZ5/bajada; 3’PZ6/b` |
| 3 | natacion | `Nx(N/NZN + N/NZN + N)R=NZN (N%RZN)` | `2x(350/100Z1 + 250/100Z1 + 200)R=200Z1 (95%RZ6)` |
| 3 | natacion | `NxN/N" + NxN N%RZN r=NZN` | `4x50/15" + 6x300 95%RZ6 r=100Z1` |
| 3 | ciclismo | `Nx(N’+N’ cuesta N-N% PZN r’=N’/N’)r’=N’ PZN` | `4x(3’+1’ cuesta 5-7% PZ6 r’=3’/2’)r’=5’ PZ1` |
| 3 | ciclismo | `Puerto Nkm sensacion PZN/ZN últimos Nm PZN` | `Puerto 4km sensacion PZ4/Z5 últimos 300m PZ6` |
| 3 | ciclismo | `NxN’ PZN cuesta N%, r’:la bajada` | `6x5’ PZ5 cuesta 5%, r’:la bajada` |
| 2 | natacion | `Nx(Nx(N/N’N + N ZN/N’)) + N remadas/técnica/nado ZN` | `2x(2x(50/1’45 + 25 Z8/1’)) + 400 remadas/técnica/nado Z1` |
| 2 | natacion | `Nx(Nx(N/N’ ZN/N’)) + N remadas/técnica/nado ZN` | `2x(2x(75/2’ Z8/1’)) + 400 remadas/técnica/nado Z1` |
| 2 | natacion | `NxN/N" + NxN/NZN + NxN/N ZN (N%RZN)` | `4x50/10" + 6x200/100Z1 + 12x75/25 Z1 (95%RZ6)` |
| 2 | natacion | `NxN/N" + Nx(N/NZN + N/NZN) (N%RZN)` | `4x50/10" + 8x(200/100Z1 + 75/25Z1) (95%RZ6)` |
| 2 | natacion | `NxN/NZN (N%RZN)` | `9x300/100Z1 (95%RZ6)` |
| 2 | natacion | `Nx(NxN c/N:N ZN + N remadas/técnica/nado ZN` | `3x(3x75 c/2:45 Z8 + 600 remadas/técnica/nado Z1` |
