# ¿Reproduce la medida de dureza el orden del coach?

> Bloques con escalera (>=8 peldaños): **255**.
> Medibles por estructura: **163**. No medibles (series por distancia
> o estructura pobre, ver nota en hardness.ts): **60**.

## Veredicto

| Métrica | Spearman medio vs. el orden del coach | escaleras donde aplica |
|---|---|---|
| **dureza (mezcla 50/50)** | **0.652** | 163 |
| densidad sola | 0.559 | 162 |
| continuidad sola | 0.565 | 133 |

### Búsqueda del peso que MEJOR reproduce su criterio

_0 = solo continuidad · 1 = solo densidad_

| peso densidad | Spearman medio | sin inversiones |
|---|---|---|
| 0.00 | 0.565 | 71/163 |
| 0.10 | 0.669 | 43/163 |
| 0.20 | 0.672 | 43/163 |
| 0.30 | 0.673 | 43/163 |
| 0.40 | 0.663 | 43/163 |
| 0.50 | 0.652 | 43/163 |
| 0.60 | 0.642 | 43/163 |
| 0.70 | 0.622 | 43/163 |
| 0.80 | 0.607 | 43/163 |
| 0.90 | 0.590 | 43/163 |
| 1.00 | 0.563 | 44/163 |

- Escaleras SIN una sola inversión: **11/163** (7%)
- Escaleras con Spearman >= 0,80: **73/163** (45%)

### Con la TERCERA dimensión: el volumen en zona

Las escaleras que peor encajaban no mueven descanso ni fragmentación: mueven
el TRABAJO (`4x40" R'=3'` → `4x50" R'=3'`). Es la R3 del histórico. Mejor
combinación encontrada:

| volumen | densidad | continuidad | Spearman | sin inversiones |
|---|---|---|---|---|
| 0.0 | 0.2 | 0.8 | 0.672 | 43/163 |
| 0.0 | 0.4 | 0.6 | 0.663 | 43/163 |
| 0.0 | 0.6 | 0.4 | 0.640 | 43/163 |
| 0.0 | 0.8 | 0.2 | 0.607 | 43/163 |
| 0.0 | 0.0 | 1.0 | 0.565 | 71/163 |
| 0.0 | 1.0 | 0.0 | 0.559 | 44/163 |
| 0.2 | 0.2 | 0.6 | 0.544 | 15/163 |
| 0.2 | 0.4 | 0.4 | 0.530 | 15/163 |

## Mecánica dominante detectada

| Mecánica | Escaleras |
|---|---|
| mixta | 68 |
| densidad | 58 |
| consolidacion | 37 |

## Las 15 que peor encajan (mirar primero)

| bloque | coordenada | mec. | ρ dureza | inv. | primero | último |
|---|---|---|---|---|---|---|
| 105 | natacion/Z6/desarrollo_activar/N1 | mixta | -0.52 | 3 | `3x(5x50Z6 C/1’30) R=100Z1` | `3x(2x100Z6 C/2’15)R=100Z1` |
| 106 | natacion/Z6/desarrollo_activar/N2 | mixta | -0.52 | 3 | `3x(5x50Z6 C/1’30) R=100Z1` | `3x(2x100Z6 C/2’15)R=100Z1` |
| 107 | natacion/Z6/desarrollo_activar/N3 | mixta | -0.52 | 3 | `3x(5x50Z6 C/1’30) R=100Z1` | `3x(2x100Z6 C/2’15)R=100Z1` |
| 108 | natacion/Z6/desarrollo_activar/N4 | mixta | -0.52 | 3 | `3x(5x50Z6 C/1’30) R=100Z1` | `3x(2x100Z6 C/2’15)R=100Z1` |
| 111 | natacion/Z6/desarrollo_activar/N7 | mixta | -0.30 | 5 | `3x(8x50Z6 C/1’) R=200Z1` | `3x(4x100Z6 C/1’50)R=200Z1` |
| 112 | natacion/Z6/desarrollo_activar/N8 | mixta | -0.22 | 5 | `3x(8x50Z6 C/1’) R=200Z1` | `3x(4x100Z6 C/1’50)R=200Z1` |
| 114 | natacion/Z6/desarrollo_activar/N10 | mixta | -0.12 | 3 | `3x(10x50Z6 C/1’) R=200Z1` | `3x(5x100Z6 C/1’45)R=200Z1` |
| 113 | natacion/Z6/desarrollo_activar/N9 | mixta | -0.11 | 4 | `3x(9x50Z6 C/1’) R=200Z1` | `3x(5x100Z6 C/1’45)R=200Z1` |
| 109 | natacion/Z6/desarrollo_activar/N5 | mixta | -0.03 | 4 | `3x(6x50Z6 C/1’15) R=200Z1` | `3x(3x100Z6 C/2’)R=200Z1` |
| 110 | natacion/Z6/desarrollo_activar/N6 | mixta | -0.03 | 4 | `3x(6x50Z6 C/1’15) R=200Z1` | `3x(3x100Z6 C/2’)R=200Z1` |
| 85 | carrera/Z5/desarrollo_activar/N1 | consolidacion | 0.06 | 1 | `3x(3x300Z5 r=1’)r=5’Z1` | `3x1000Z5 R=3’` |
| 86 | carrera/Z5/desarrollo_activar/N2 | consolidacion | 0.06 | 1 | `3x(3x300Z5 r=1’)r=5’Z1` | `3x1000Z5 R=3’` |
| 87 | carrera/Z5/desarrollo_activar/N3 | consolidacion | 0.06 | 1 | `3x(4x300Z5 r=1’)r=5’Z1` | `4x1000Z5 R=3’` |
| 124 | natacion/Z6/desarrollo_habilidad/N10 | consolidacion | 0.12 | 4 | `3x(200Z6 r=100Z1 + 8x50 Z6 C/1’ )R` | `6x300 Z6  r’=2’30 o 100 Z1` |
| 122 | natacion/Z6/desarrollo_habilidad/N8 | consolidacion | 0.12 | 4 | `3x(200Z6 r=100Z1 + 6x50 Z6 C/1’ )R` | `6x250 Z6  r’=2’30 o 100 Z1` |

_Generado por scripts/eval/hardness-validate.ts_