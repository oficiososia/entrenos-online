# ¿Reproduce la medida de dureza el orden del coach?

> Bloques con escalera (>=8 peldaños): **306**.
> Medibles por estructura: **255**. No medibles (series por distancia
> o estructura pobre, ver nota en hardness.ts): **50**.

## Veredicto

| Métrica | Spearman medio vs. el orden del coach | escaleras donde aplica |
|---|---|---|
| **dureza (mezcla 50/50)** | **0.600** | 255 |
| densidad sola | 0.474 | 200 |
| continuidad sola | 0.550 | 245 |

### Búsqueda del peso que MEJOR reproduce su criterio

_0 = solo continuidad · 1 = solo densidad_

| peso densidad | Spearman medio | sin inversiones |
|---|---|---|
| 0.00 | 0.550 | 41/255 |
| 0.10 | 0.608 | 29/255 |
| 0.20 | 0.604 | 29/255 |
| 0.30 | 0.600 | 29/255 |
| 0.40 | 0.592 | 27/255 |
| 0.50 | 0.583 | 27/255 |
| 0.60 | 0.571 | 25/255 |
| 0.70 | 0.565 | 23/255 |
| 0.80 | 0.555 | 19/255 |
| 0.90 | 0.547 | 18/255 |
| 1.00 | 0.538 | 21/255 |

- Escaleras SIN una sola inversión: **28/255** (11%)
- Escaleras con Spearman >= 0,80: **120/255** (47%)

### Con la TERCERA dimensión: el volumen en zona

Las escaleras que peor encajaban no mueven descanso ni fragmentación: mueven
el TRABAJO (`4x40" R'=3'` → `4x50" R'=3'`). Es la R3 del histórico. Mejor
combinación encontrada:

| volumen | densidad | continuidad | Spearman | sin inversiones |
|---|---|---|---|---|
| 0.2 | 0.2 | 0.6 | 0.644 | 36/255 |
| 0.2 | 0.4 | 0.4 | 0.624 | 44/255 |
| 0.2 | 0.0 | 0.8 | 0.612 | 39/255 |
| 0.0 | 0.2 | 0.8 | 0.609 | 29/255 |
| 0.4 | 0.2 | 0.4 | 0.599 | 44/255 |
| 0.2 | 0.6 | 0.2 | 0.598 | 34/255 |
| 0.0 | 0.4 | 0.6 | 0.596 | 27/255 |
| 0.6 | 0.2 | 0.2 | 0.574 | 34/255 |

## Mecánica dominante detectada

| Mecánica | Escaleras |
|---|---|
| consolidacion | 104 |
| mixta | 76 |
| densidad | 75 |

## Las 15 que peor encajan (mirar primero)

| bloque | coordenada | mec. | ρ dureza | inv. | primero | último |
|---|---|---|---|---|---|---|
| 144 | natacion/Z6/mantenimiento/N10 | mixta | -0.88 | 4 | `6x50Z6 C/1’ R=150Z1 + 12x25Z6 C/30` | `3x(3x100Z6 C/1’45)R=300Z1` |
| 105 | natacion/Z6/desarrollo_activar/N1 | mixta | -0.75 | 6 | `3x(5x50Z6 C/1’30) R=100Z1` | `3x(2x100Z6 C/2’15)R=100Z1` |
| 106 | natacion/Z6/desarrollo_activar/N2 | mixta | -0.75 | 6 | `3x(5x50Z6 C/1’30) R=100Z1` | `3x(2x100Z6 C/2’15)R=100Z1` |
| 107 | natacion/Z6/desarrollo_activar/N3 | mixta | -0.75 | 6 | `3x(5x50Z6 C/1’30) R=100Z1` | `3x(2x100Z6 C/2’15)R=100Z1` |
| 108 | natacion/Z6/desarrollo_activar/N4 | mixta | -0.75 | 6 | `3x(5x50Z6 C/1’30) R=100Z1` | `3x(2x100Z6 C/2’15)R=100Z1` |
| 142 | natacion/Z6/mantenimiento/N8 | mixta | -0.64 | 6 | `4x50Z6 C/1’ R=150Z1 + 12x25Z6 C/30` | `3x(2x100Z6 C/1’50 +1x50Z6)R=300Z1` |
| 234 | ciclismo/Z7/mantenimiento/N10 | consolidacion | -0.63 | 2 | `7x40"Z7 R’:3’Z1` | `9x50"Z7 R’:3’Z1` |
| 143 | natacion/Z6/mantenimiento/N9 | mixta | -0.61 | 5 | `5x50Z6 C/1’ R=150Z1 + 12x25Z6 C/30` | `3x(2x100Z6 C/1’45 +1x75Z6)R=300Z1` |
| 233 | ciclismo/Z7/mantenimiento/N9 | consolidacion | -0.50 | 2 | `7x40"Z7 R’:3’Z1` | `8x50"Z7 R’:3’Z1` |
| 109 | natacion/Z6/desarrollo_activar/N5 | mixta | -0.41 | 4 | `3x(6x50Z6 C/1’15) R=200Z1` | `3x(3x100Z6 C/2’)R=200Z1` |
| 110 | natacion/Z6/desarrollo_activar/N6 | mixta | -0.41 | 4 | `3x(6x50Z6 C/1’15) R=200Z1` | `3x(3x100Z6 C/2’)R=200Z1` |
| 83 | ciclismo/Z5/desarrollo_habilidad/N10 | mixta | -0.39 | 3 | `Puerto 4km sensacion PZ4/Z5 último` | `2x15’ PZ5 cuesta 5%, r’:la bajada` |
| 111 | natacion/Z6/desarrollo_activar/N7 | mixta | -0.38 | 6 | `3x(8x50Z6 C/1’) R=200Z1` | `3x(4x100Z6 C/1’50)R=200Z1` |
| 112 | natacion/Z6/desarrollo_activar/N8 | mixta | -0.38 | 6 | `3x(8x50Z6 C/1’) R=200Z1` | `3x(4x100Z6 C/1’50)R=200Z1` |
| 124 | natacion/Z6/desarrollo_habilidad/N10 | densidad | -0.36 | 4 | `3x(200Z6 r=100Z1 + 8x50 Z6 C/1’ )R` | `6x300 Z6  r’=2’30 o 100 Z1` |

_Generado por scripts/eval/hardness-validate.ts_