# La matriz de una celda — segunda tirada, con el motor arreglado

Modelo **gpt-5.6-terra** · `run_id=matriz-v2-28732`

> La FORMA la pone la aritmética y se verifica; el LLM **solo pone el recupero**. Filas = hacia el esfuerzo más continuo. Columnas = volumen, subiendo por porcentaje.

## PARCIAL — natación/Z3/desarrollo_activar/N5 — existe con 1 peldaño (`10x100Z3 c/2'`, de máquina)

**Escalones de volumen** (paso pedido +10%, redondeado a 25 m):

| Volumen | Incremento real | Formas que admite |
|---|---|---|
| 1000 m | base | 6 |
| 1100 m | +10.0% | 4 |
| 1200 m | +9.1% | 7 |

**7 filas**, salidas de la geometría (no de la convención de 10).

Avisos del esqueleto:

- hueco: continuidad ≈0.13 no cabe en el volumen 1100.
- hueco: continuidad ≈0.20 no cabe en el volumen 1100.
- hueco: continuidad ≈0.33 no cabe en el volumen 1000.
- hueco: continuidad ≈0.33 no cabe en el volumen 1100.

### La matriz

| Fila (continuidad) | 1000 m | 1100 m | 1200 m |
|---|---|---|---|
| 0.08 | `10x100Z3 c/2'` | `11x100Z3 c/2'` | `12x100Z3 c/2'` |
| 0.13 | `8x125Z3 c/2'20"` | — | `8x150Z3 c/2'45"` |
| 0.20 | `5x200Z3 c/3'30"` | — | `6x200Z3 c/3'30"` |
| 0.25 | `4x250Z3 c/4'20"` | `4x275Z3 c/4'45"` | `4x300Z3 c/5'10"` |
| 0.33 | — | — | `3x400Z3 c/6'35"` |
| 0.50 | `2x500Z3 c/8'10"` | `2x550Z3 c/8'55"` | `2x600Z3 c/9'45"` |
| 1.00 | `1x1000Z3` | `1x1100Z3` | `1x1200Z3` |

**Verificación: las 17 casillas cuadran.** Forma, volumen, continuidad y notación.

_Se usa de forma uniforme la convención de salida c/, con pausas reales crecientes según aumenta la longitud de la repetición y siempre por encima del piso de 10 segundos. Las piezas continuas de una sola repetición no llevan recupero._

## VACIA — natación/Z3/desarrollo_generico/N5 — la coordenada NO existe en el catálogo

**Escalones de volumen** (paso pedido +10%, redondeado a 25 m):

| Volumen | Incremento real | Formas que admite |
|---|---|---|
| 1000 m | base | 6 |
| 1100 m | +10.0% | 4 |
| 1200 m | +9.1% | 7 |

**7 filas**, salidas de la geometría (no de la convención de 10).

Avisos del esqueleto:

- hueco: continuidad ≈0.13 no cabe en el volumen 1100.
- hueco: continuidad ≈0.20 no cabe en el volumen 1100.
- hueco: continuidad ≈0.33 no cabe en el volumen 1000.
- hueco: continuidad ≈0.33 no cabe en el volumen 1100.

### La matriz

| Fila (continuidad) | 1000 m | 1100 m | 1200 m |
|---|---|---|---|
| 0.08 | `10x100Z3 r=25"` | `11x100Z3 r=25"` | `12x100Z3 r=25"` |
| 0.13 | `8x125Z3 r=27"` | — | `8x150Z3 r=28"` |
| 0.20 | `5x200Z3 r=30"` | — | `6x200Z3 r=30"` |
| 0.25 | `4x250Z3 r=32"` | `4x275Z3 r=32"` | `4x300Z3 r=33"` |
| 0.33 | — | — | `3x400Z3 r=35"` |
| 0.50 | `2x500Z3 r=37"` | `2x550Z3 r=37"` | `2x600Z3 r=38"` |
| 1.00 | `1x1000Z3` | `1x1100Z3` | `1x1200Z3` |

**Verificación: las 17 casillas cuadran.** Forma, volumen, continuidad y notación.

_Se usa recuperación explícita (r=) en toda la matriz y se escala progresivamente con la longitud de cada repetición, tomando como anclajes 100 m/25", 200 m/30" y 400 m/35". Las piezas continuas de una sola repetición no llevan recupero._

## DESDE-ENTRENO — natación/Z4/desarrollo_habilidad/N5 — partiendo del entreno REAL del entrenador `3x200Z4 r=15" R=100Z1 · 4x200Z4 r=15"` (workout 3575)

Semilla: `3x200Z4 r=15" R=100Z1 · 4x200Z4 r=15"` → **1400 m medidos en Z4**.

**Escalones de volumen** (paso pedido +10%, redondeado a 25 m):

| Volumen | Incremento real | Formas que admite |
|---|---|---|
| 1400 m | base | 6 |
| 1600 m | +14.3% | 4 |
| 1800 m | +12.5% | 8 |

**6 filas**, salidas de la geometría (no de la convención de 10).

Avisos del esqueleto:

- volumen 1400: forma 28x50 (continuidad 0.036) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 1400: forma 7x200 (continuidad 0.143) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 1800: forma 24x75 (continuidad 0.042) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 1800: forma 18x100 (continuidad 0.056) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 1800: forma 9x200 (continuidad 0.111) descartada — otra forma le disputa la misma fila y está más cerca.
- hueco: continuidad ≈0.20 no cabe en el volumen 1400.
- hueco: continuidad ≈0.20 no cabe en el volumen 1600.
- hueco: continuidad ≈0.33 no cabe en el volumen 1400.
- hueco: continuidad ≈0.33 no cabe en el volumen 1600.
- hueco: continuidad ≈0.50 no cabe en el volumen 1800.
- 6 filas de 7 continuidades pedidas: el resto no aporta una forma distinta. El número de filas lo dicta la geometría, no la convención de 10.

### La matriz

| Fila (continuidad) | 1400 m | 1600 m | 1800 m |
|---|---|---|---|
| 0.08 | `14x100Z4 r=25"` | `16x100Z4 r=25"` | `12x150Z4 r=30"` |
| 0.13 | `8x175Z4 r=35"` | `8x200Z4 r=35"` | `8x225Z4 r=40"` |
| 0.20 | — | — | `6x300Z4 r=45"` |
| 0.25 | `4x350Z4 r=50"` | `4x400Z4 r=50"` | `4x450Z4 r=55"` |
| 0.33 | — | — | `3x600Z4 r=1'00"` |
| 0.50 | `2x700Z4 r=1'10"` | `2x800Z4 r=1'15"` | — |

**Verificación: las 13 casillas cuadran.** Forma, volumen, continuidad y notación.

_Se usa recuperación explícita (r=) en toda la matriz, incrementándola progresivamente con la longitud de cada repetición. Todos los descansos superan el piso real de 10 segundos y conservan el mismo criterio entre filas y volúmenes._

## SUYO-DOS-TAMAÑOS — natación/Z4/desarrollo_habilidad/N7 — desde `9x100Z4 r=15" · R=100Z1 · 18x50Z4 r=8"` (workout 3578)

Semilla: `9x100Z4 r=15" · R=100Z1 · 18x50Z4 r=8"` → **1800 m medidos en Z4**.

**Escalones de volumen** (paso pedido +10%, redondeado a 25 m):

| Volumen | Incremento real | Formas que admite |
|---|---|---|
| 1800 m | base | 8 |
| 2000 m | +11.1% | 6 |
| 2250 m | +12.5% | 7 |

**5 filas**, salidas de la geometría (no de la convención de 10).

Avisos del esqueleto:

- volumen 1800: forma 24x75 (continuidad 0.042) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 1800: forma 18x100 (continuidad 0.056) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 1800: forma 9x200 (continuidad 0.111) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 2000: forma 20x100 (continuidad 0.050) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 2000: forma 16x125 (continuidad 0.063) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 2250: forma 18x125 (continuidad 0.056) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 2250: forma 10x225 (continuidad 0.100) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 2250: forma 6x375 (continuidad 0.167) descartada — otra forma le disputa la misma fila y está más cerca.
- hueco: continuidad ≈0.25 no cabe en el volumen 2250.
- hueco: continuidad ≈0.33 no cabe en el volumen 2000.
- 5 filas de 7 continuidades pedidas: el resto no aporta una forma distinta. El número de filas lo dicta la geometría, no la convención de 10.

### La matriz

| Fila (continuidad) | 1800 m | 2000 m | 2250 m |
|---|---|---|---|
| 0.08 | `12x150Z4 r=15"` | `10x200Z4 r=20"` | `15x150Z4 r=15"` |
| 0.13 | `8x225Z4 r=25"` | `8x250Z4 r=25"` | `9x250Z4 r=25"` |
| 0.20 | `6x300Z4 r=30"` | `5x400Z4 r=35"` | `5x450Z4 r=40"` |
| 0.25 | `4x450Z4 r=40"` | `4x500Z4 r=45"` | — |
| 0.33 | `3x600Z4 r=50"` | — | `3x750Z4 r=1'` |

**Verificación: las 13 casillas cuadran.** Forma, volumen, continuidad y notación.

_Se usa recuperación explícita y progresiva con la longitud de cada repetición, siempre por encima del piso de 10 segundos. Las formas idénticas mantienen el mismo recupero entre columnas, preservando la coherencia por fila._

## SUYO-PIRAMIDE — natación/Z4/desarrollo_progresion/N7 — desde `2x200Z4 r=15" · R=100Z1 · 2x300Z4 r=20" · R=100Z1 · 2x400Z4 r=25"` (workout 3567)

Semilla: `2x200Z4 r=15" · R=100Z1 · 2x300Z4 r=20" · R=100Z1 · 2x400Z4 r=25"` → **1800 m medidos en Z4**.

**Escalones de volumen** (paso pedido +10%, redondeado a 25 m):

| Volumen | Incremento real | Formas que admite |
|---|---|---|
| 1800 m | base | 8 |
| 2000 m | +11.1% | 6 |
| 2250 m | +12.5% | 7 |

**5 filas**, salidas de la geometría (no de la convención de 10).

Avisos del esqueleto:

- volumen 1800: forma 24x75 (continuidad 0.042) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 1800: forma 18x100 (continuidad 0.056) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 1800: forma 9x200 (continuidad 0.111) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 2000: forma 20x100 (continuidad 0.050) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 2000: forma 16x125 (continuidad 0.063) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 2250: forma 18x125 (continuidad 0.056) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 2250: forma 10x225 (continuidad 0.100) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 2250: forma 6x375 (continuidad 0.167) descartada — otra forma le disputa la misma fila y está más cerca.
- hueco: continuidad ≈0.25 no cabe en el volumen 2250.
- hueco: continuidad ≈0.33 no cabe en el volumen 2000.
- 5 filas de 7 continuidades pedidas: el resto no aporta una forma distinta. El número de filas lo dicta la geometría, no la convención de 10.

### La matriz

| Fila (continuidad) | 1800 m | 2000 m | 2250 m |
|---|---|---|---|
| 0.08 | `12x150Z4 r=20"` | `10x200Z4 r=25"` | `15x150Z4 r=20"` |
| 0.13 | `8x225Z4 r=25"` | `8x250Z4 r=30"` | `9x250Z4 r=30"` |
| 0.20 | `6x300Z4 r=30"` | `5x400Z4 r=35"` | `5x450Z4 r=40"` |
| 0.25 | `4x450Z4 r=40"` | `4x500Z4 r=45"` | — |
| 0.33 | `3x600Z4 r=50"` | — | `3x750Z4 r=1'` |

**Verificación: las 13 casillas cuadran.** Forma, volumen, continuidad y notación.

_Se usa recuperación explícita en toda la matriz, escalada progresivamente con la longitud de cada repetición y siempre por encima del piso real de 10 segundos. Las piezas idénticas mantienen el mismo recupero entre columnas._
