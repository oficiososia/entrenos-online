# Grafo de progresiones — derivabilidad de la etiqueta de mando

Filas totales 3416 · en lotes de confianza 2974
Transiciones: 5234 (variación 2634, nivel 2600)

## Eje VARIACION — 2634 transiciones

### Reparto por estimador

| mando | A · métrica (pieza MEDIA) | A' · métrica (pieza MÁS LARGA) | B (gramática) |
|---|---|---|---|
| continuidad | 629 (23.9%) | 374 (14.2%) | 24 (0.9%) |
| volumen | 328 (12.5%) | 624 (23.7%) | 298 (11.3%) |
| densidad | 367 (13.9%) | 494 (18.8%) | 152 (5.8%) |
| compuesta | 1168 (44.3%) | 872 (33.1%) | 412 (15.6%) |
| nada | 121 (4.6%) | 249 (9.5%) | 18 (0.7%) |
| abstiene | 21 (0.8%) | 21 (0.8%) | 1730 (65.7%) |

Desglose de las **1168 compuestas** (lente pieza media): ambos-suben 521 (44.6%) · vol-baja-cont-sube 342 (29.3%) · vol-sube-cont-baja 184 (15.8%) · ambos-bajan 121 (10.4%)

### Concordancia A↔B

- Comparables (ninguno se abstiene): **904** de 2634 = 34.3%
- **Acuerdo: 747/904 = 82.6%**
- Acuerdo sobre el TOTAL de transiciones del eje: 28.4%

- Excluyendo las que no mueven nada en ninguno: **729/886 = 82.3%**

### Matriz de confusión (filas = A métrica, columnas = B gramática)

| A \ B | continuidad | volumen | densidad | compuesta | nada | abstiene |
|---|---|---|---|---|---|---|
| **continuidad** | 0 | 4 | 0 | 64 | 0 | 561 |
| **volumen** | 0 | 235 | 0 | 0 | 0 | 93 |
| **densidad** | 0 | 26 | 152 | 1 | 0 | 188 |
| **compuesta** | 24 | 22 | 0 | 342 | 0 | 780 |
| **nada** | 0 | 11 | 0 | 5 | 18 | 87 |
| **abstiene** | 0 | 0 | 0 | 0 | 0 | 21 |

### Desacuerdos (157) — los 6 patrones más frecuentes, con ejemplo

- **A=continuidad / B=compuesta** — 64 casos. Ej. carrera|Z4|desarrollo_habilidad: `2x(2500Z4 r=4’ + 3x1000Z4 r=1’30)R=3’` → `2x(2500Z4 r=4’ + 2x1500Z4 r=2’)R=3’` (palancas: nReps,repSize,descanso)
- **A=densidad / B=volumen** — 26 casos. Ej. carrera|Z5|mantenimiento: `3x(2x1’Z5 r=1’)r=5’Z1` → `2x(3x1’Z5 r=1’)r=5’Z1` (palancas: series,nReps)
- **A=compuesta / B=continuidad** — 24 casos. Ej. carrera|Z3|mantenimiento: `4x(6’Z3+4’Z1)` → `4x(7’Z3+3’Z1)` (palancas: continuo,continuo)
- **A=compuesta / B=volumen** — 22 casos. Ej. natacion|Z7|desarrollo_generico: `3x(1x75 c/4’;1x50 c/1’30) R’:3’ o 200Z1` → `3x(1x75 c/4’;2x50 c/1’30) R’:3’ o 200Z1` (palancas: nReps)
- **A=nada / B=volumen** — 11 casos. Ej. carrera|Z5|desarrollo_activar: `3x(6x500Z5 r=1’)r=5’Z1` → `2x(9x500Z5 r=1’)r=5’Z1` (palancas: series,nReps)
- **A=nada / B=compuesta** — 5 casos. Ej. ciclismo|Z4|desarrollo_activar: `6x8’ PZ4, subiendo puerto` → `4x12’ PZ4, subiendo puerto` (palancas: nReps,repSize)

## Eje NIVEL — 2600 transiciones

### Reparto por estimador

| mando | A · métrica (pieza MEDIA) | A' · métrica (pieza MÁS LARGA) | B (gramática) |
|---|---|---|---|
| continuidad | 14 (0.5%) | 13 (0.5%) | 128 (4.9%) |
| volumen | 584 (22.5%) | 850 (32.7%) | 645 (24.8%) |
| densidad | 12 (0.5%) | 12 (0.5%) | 12 (0.5%) |
| compuesta | 884 (34.0%) | 618 (23.8%) | 373 (14.3%) |
| nada | 1085 (41.7%) | 1086 (41.8%) | 1062 (40.8%) |
| abstiene | 21 (0.8%) | 21 (0.8%) | 380 (14.6%) |

Desglose de las **884 compuestas** (lente pieza media): ambos-suben 688 (77.8%) · vol-sube-cont-baja 171 (19.3%) · vol-baja-cont-sube 16 (1.8%) · ambos-bajan 9 (1.0%)

### Concordancia A↔B

- Comparables (ninguno se abstiene): **2217** de 2600 = 85.3%
- **Acuerdo: 1945/2217 = 87.7%**
- Acuerdo sobre el TOTAL de transiciones del eje: 74.8%

- Excluyendo las que no mueven nada en ninguno: **886/1158 = 76.5%**

### Matriz de confusión (filas = A métrica, columnas = B gramática)

| A \ B | continuidad | volumen | densidad | compuesta | nada | abstiene |
|---|---|---|---|---|---|---|
| **continuidad** | 0 | 0 | 0 | 7 | 0 | 7 |
| **volumen** | 0 | 526 | 0 | 7 | 0 | 51 |
| **densidad** | 1 | 0 | 1 | 0 | 0 | 10 |
| **compuesta** | 124 | 119 | 0 | 359 | 0 | 282 |
| **nada** | 3 | 0 | 11 | 0 | 1059 | 12 |
| **abstiene** | 0 | 0 | 0 | 0 | 3 | 18 |

### Desacuerdos (272) — los 6 patrones más frecuentes, con ejemplo

- **A=compuesta / B=continuidad** — 124 casos. Ej. carrera|Z4|mantenimiento: `12’Z4` → `14’Z4` (palancas: continuo)
- **A=compuesta / B=volumen** — 119 casos. Ej. carrera|Z4|desarrollo_habilidad: `2x(4000Z4 r=4’ + 3x1000Z4 r=1’30)R=3’` → `2x(4000Z4 r=4’ + 4x1000Z4 r=1’30)R=3’` (palancas: nReps)
- **A=nada / B=densidad** — 11 casos. Ej. natacion|Z6|desarrollo_activar: `3x(2x100Z6 C/2’ + 2x50 Z6 C/1’15)R=200Z1` → `3x(2x100Z6 C/1’50 + 2x50 Z6 C/1’)R=200Z1` (palancas: salida,salida)
- **A=continuidad / B=compuesta** — 7 casos. Ej. carrera|Z4|desarrollo_habilidad: `2x(3000Z4 r=4’ + 4x1000Z4 r=1’30)R=3’` → `2x(4000Z4 r=4’ + 3x1000Z4 r=1’30)R=3’` (palancas: continuo,nReps)
- **A=volumen / B=compuesta** — 7 casos. Ej. carrera|Z5|desarrollo_activar: `5x(700Z5 r=2’ + 2x400Z5 r=1’)r=3’` → `4x(800Z5 r=3’ + 3x400Z5 r=1’)r=3’` (palancas: series,continuo,descanso,nReps)
- **A=nada / B=continuidad** — 3 casos. Ej. natacion|Z5|desarrollo_habilidad: `4x50/10" + 6x200/100Z1 + 12x75/25 Z1 (95%RZ6)` → `4x50/15" + 6x200/100Z1 + 12x75/25 Z1 (95%RZ6)` (palancas: continuo)

## Coste de contenido — entrenos sin arista TIPADA

- Entrenos del corpus: 2974
- En alguna escalera (≥4 peldaños): 2974
- Con al menos una arista de mando reconocible: **2935** (98.7%)
- **AISLADOS (ninguna arista tipada): 39** (1.3%)
