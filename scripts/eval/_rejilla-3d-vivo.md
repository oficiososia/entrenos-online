# La rejilla de una celda en LAS TRES DISCIPLINAS — generada en vivo

Modelo **gpt-5.6-terra** · `metadata.run_id = 'rejilla3d-msxe71la'` · usuario de coste: el entrenador.

La FORMA la pone la aritmética (`lib/workouts/cell-matrix.ts`, con los parámetros MEDIDOS de sus peldaños por `lib/library/matriz-celda.ts`); el LLM **solo pone el recupero**. Cada casilla se verifica con `verifyCell` contra su forma, su fila, su columna y la notación.


---

## BICI-Z4-PUERTO-N10

ciclismo·Z4·desarrollo_activar·N10. Su escalera es una rejilla ya: dos rampas de continuidad (6x8'→4x12'→3x17'→2x25'→50' y 6x10'→4x15'→3x20'→2x30'→60'). Mide en SEGUNDOS y lleva contexto de PUERTO, así que activa la rama `sClimb` del tope continuo. Al ser N10 no hay techo de nivel.

`ciclismo` · `Z4` · `desarrollo_activar` · **N10** · bloque 21 · 10 peldaños.

### Su escalera (las anclas del eje de filas)

1. `6x8’ PZ4, subiendo puerto`
2. `4x12’ PZ4, subiendo puerto`
3. `3x17’ PZ4, subiendo puerto`
4. `2x25’ PZ4, subiendo puerto`
5. `50’ PZ4, subiendo puerto`
6. `6x10’ PZ4, subiendo puerto`
7. `4x15’ PZ4, subiendo puerto`
8. `3x20’ PZ4, subiendo puerto`
9. `2x30’ PZ4, subiendo puerto`
10. `60’ PZ4, subiendo puerto`

### Los parámetros, medidos de sus peldaños

| Parámetro | Valor | De dónde sale |
|---|---|---|
| unidad de la celda | `s` | `measureHardness(...).unit` sobre la semilla |
| volumen base | `2880 s` | medido en Z4 sobre `6x8’ PZ4, subiendo puerto` |
| grano (quantum) | `60` | medido: máximo común divisor de las 10 pieza(s) que él escribe en esta celda (480, 600, 720, 900, 1020, 1200, 1500, 1800, 3000, 3600 s). En tiempo no hay cuadrícula física que respetar: el grano es solo el suyo |
| pieza mínima | `480` | medido: la pieza más corta que él escribe en esta celda (10 de 10 peldaños leídos) |
| pieza máxima | `3600` | tope de tramo continuo de ciclismo/Z4 en la doctrina (doctrina §2.1), rama de PUERTO — sus peldaños llevan contexto de cuesta. Él escribe como mucho 3600 s aquí, así que la rejilla ofrece formas MÁS continuas que las suyas: salen marcadas como pieza que no escribe aquí (✎), que es información de novedad, no un reproche |
| tope de repeticiones | `29` | doctrina §2.2: «<30 repeticiones SIEMPRE» (`DEFAULT_MAX_REPS`) |
| escalón de volumen | `+10.0%` | escalón de N10 de la tabla por nivel. LA DECISIÓN SIGUE ABIERTA Y ES SUYA: la literatura por SESIÓN da +10% (Frandsen 2025) y su práctica medida da +20% (LADDER_DOCTRINE.volumeStepRatio, 230 escalones reales suyos, eje de CALENDARIO). Los dos números están citados; ninguno se elige aquí |
| filas propuestas | `7` | 1 fila(s) ANCLADAS en las continuidades de sus propios peldaños (10 peldaños medibles de 10) + 6 de relleno de la rejilla por defecto. El ancla garantiza que sus entrenos tienen casilla; el relleno propone formas nuevas, que es lo que se busca. Cuántas SOBREVIVEN lo dicta la geometría: una fila sin ni una casilla se cae |
| techo del nivel | `sin techo` | N10 es el nivel más alto del catálogo (`athlete_levels` tiene 10 filas): no hay celda de N11 de la que sacar el techo, y no hay otra fuente medida para éste |

### El eje de volumen (columnas)

| Columna | Volumen | Escalón pedido | Escalón real | Formas | Filas que sobreviven | Tope |
|---|---|---|---|---|---|---|
| 1 | 2880 s | base | — | 5 | — |  |
| 2 | 3180 s | +10.0% | +10.4% | 5 | 5 |  |
| 3 | 3540 s | +10.0% | +11.3% | 6 | 5 |  |

### El esqueleto (5 filas × 3 columnas) — pura aritmética

| Fila (continuidad) | 2880 s | 3180 s | 3540 s |
|---|---|---|---|
| 0.200 | `6x480` | `6x540` _(1.9%)_ | `5x720` _(1.7%)_ |
| 0.250 | `4x720` | `4x780` _(1.9%)_ | `4x900` _(1.7%)_ |
| 0.333 | `3x960` | `3x1080` _(1.9%)_ | `3x1200` _(1.7%)_ |
| 0.500 | `2x1440` | `2x1560` _(1.9%)_ | `2x1740` _(1.7%)_ |
| 1.000 | `1x2880` | `1x3180` | `1x3540` |

Su semilla `6x8’ PZ4, subiendo puerto` (continuidad 1.000): casilla (fila 5, col 1).

Contención de su escalera: **10 de 10** peldaños medibles tienen fila (y 10 tienen además casilla en la columna base).

### La matriz escrita (el LLM pone el recupero) — 20.7 s, 3 citas RAG

| Fila | 2880 s | 3180 s | 3540 s |
|---|---|---|---|
| 0.200 | `6x8’ PZ4 r=3’, subiendo puerto` ❌ | `6x9’ PZ4 r=3’, subiendo puerto` ❌ | `5x12’ PZ4 r=4’, subiendo puerto` ❌ |
| 0.250 | `4x12’ PZ4 r=4’, subiendo puerto` ❌ | `4x13’ PZ4 r=4’, subiendo puerto` ❌ | `4x15’ PZ4 r=4’, subiendo puerto` ❌ |
| 0.333 | `3x16’ PZ4 r=5’, subiendo puerto` ❌ | `3x18’ PZ4 r=5’, subiendo puerto` ❌ | `3x20’ PZ4 r=5’, subiendo puerto` ❌ |
| 0.500 | `2x24’ PZ4 r=6’, subiendo puerto` ❌ | `2x26’ PZ4 r=6’, subiendo puerto` ❌ | `2x29’ PZ4 r=7’, subiendo puerto` ❌ |
| 1.000 | `1x48’ PZ4, subiendo puerto` ❌ | `1x53’ PZ4, subiendo puerto` ❌ | `1x59’ PZ4, subiendo puerto` ❌ |

**Verificación (`verifyCell`): 0 de 15 casillas cuadran.** Sin devolver: 0. Casillas gemelas: 0.

- ❌ fila 1, col 1 — `6x8’ PZ4 r=3’, subiendo puerto`: no parsea (status=partial)
- ❌ fila 1, col 2 — `6x9’ PZ4 r=3’, subiendo puerto`: no parsea (status=partial)
- ❌ fila 1, col 3 — `5x12’ PZ4 r=4’, subiendo puerto`: no parsea (status=partial)
- ❌ fila 2, col 1 — `4x12’ PZ4 r=4’, subiendo puerto`: no parsea (status=partial)
- ❌ fila 2, col 2 — `4x13’ PZ4 r=4’, subiendo puerto`: no parsea (status=partial)
- ❌ fila 2, col 3 — `4x15’ PZ4 r=4’, subiendo puerto`: no parsea (status=partial)
- ❌ fila 3, col 1 — `3x16’ PZ4 r=5’, subiendo puerto`: no parsea (status=partial)
- ❌ fila 3, col 2 — `3x18’ PZ4 r=5’, subiendo puerto`: no parsea (status=partial)
- ❌ fila 3, col 3 — `3x20’ PZ4 r=5’, subiendo puerto`: no parsea (status=partial)
- ❌ fila 4, col 1 — `2x24’ PZ4 r=6’, subiendo puerto`: no parsea (status=partial)
- ❌ fila 4, col 2 — `2x26’ PZ4 r=6’, subiendo puerto`: no parsea (status=partial)
- ❌ fila 4, col 3 — `2x29’ PZ4 r=7’, subiendo puerto`: no parsea (status=partial)
- ❌ fila 5, col 1 — `1x48’ PZ4, subiendo puerto`: no parsea (status=partial)
- ❌ fila 5, col 2 — `1x53’ PZ4, subiendo puerto`: no parsea (status=partial)
- ❌ fila 5, col 3 — `1x59’ PZ4, subiendo puerto`: no parsea (status=partial)

_Rationale del modelo: Se aplica recuperación creciente con la duración de cada repetición, manteniendo como referencias 8’ con 3’, 12-15’ con 4’ y 20’ con 5’. Las piezas continuas de una sola repetición no llevan recupero._

### Avisos que emite la ruta viva

- El eje de volumen no tiene techo MEDIDO: N10 es el nivel más alto del catálogo (`athlete_levels` tiene 10 filas): no hay celda de N11 de la que sacar el techo, y no hay otra fuente medida para éste. No se inventa uno; las columnas suben mientras el escalón lo permita.
- 10 casilla(s) usan piezas de 540, 780, 960, 1080, 1440, 1560, 1740, 2880, 3180, 3540 s, que él no escribe en esta celda (aquí escribe 480, 600, 720, 900, 1020, 1200, 1500, 1800, 3000, 3600). La rejilla solo conoce un mínimo, un máximo y un grano, así que propone los múltiplos intermedios. Se MARCA, no se rechaza: la forma es variación y se informa.
- volumen 3540: forma 6x600 (continuidad 0.167) descartada — otra forma le disputa la misma fila y está más cerca.
- 5 filas de 7 continuidades pedidas: el resto no aporta una forma distinta. El número de filas lo dicta la geometría, no la convención de 10.


---

## BICI-Z6-CUESTA-N5

ciclismo·Z6·desarrollo_activar·N5. Peldaños ANIDADOS (`2x(6x1' cuesta 5-7% PZ6 r'=1'15 PZ2) r'=10'PZ1`), el caso duro del parser. Tiene N6 poblado, así que el techo de nivel SÍ existe.

`ciclismo` · `Z6` · `desarrollo_activar` · **N5** · bloque 149 · 10 peldaños.

### Su escalera (las anclas del eje de filas)

1. `2x(3x(60"PZ6/20"; 40"PZ6/20"; 20"PZ6/20" r’=3’))R’=10’PZ1`
2. `6x(60"PZ6/20"; 40"PZ6/20"; 20"PZ6/20")r’=5’ en llano`
3. `2x(6x1’ cuesta 5-7% PZ6 r’= 1’15 PZ2) r’=10’PZ1`
4. `2x(6x1’ cuesta 5-7% PZ6 r’= 1’ PZ2) r’=10’PZ1`
5. `2x(6x1’ cuesta 5-7% PZ6 r’= 45" PZ2) r’=10’PZ1`
6. `12x1’ cuesta 5-7% PZ6 r’=1’15 PZ2`
7. `12x1’ cuesta 5-7% PZ6 r’=1’ PZ2`
8. `12x1’ cuesta 5-7% PZ6 r’=45"PZ2`
9. `8x1’30 cuesta 5-7%PZ6 r’=2’PZ2`
10. `8x1’30 cuesta 5-7%PZ6 r’=1’30PZ2`

### Los parámetros, medidos de sus peldaños

| Parámetro | Valor | De dónde sale |
|---|---|---|
| unidad de la celda | `s` | `measureHardness(...).unit` sobre la semilla |
| volumen base | `720 s` | medido en Z6 sobre `2x(3x(60"PZ6/20"; 40"PZ6/20"; 20"PZ6/20" r’=3’))R’=10’PZ1` |
| grano (quantum) | `10` | medido: máximo común divisor de las 4 pieza(s) que él escribe en esta celda (20, 40, 60, 90 s). En tiempo no hay cuadrícula física que respetar: el grano es solo el suyo |
| pieza mínima | `20` | medido: la pieza más corta que él escribe en esta celda (10 de 10 peldaños leídos) |
| pieza máxima | `1200` | tope de tramo continuo de ciclismo/Z6 en la doctrina (doctrina §2.1), rama de PUERTO — sus peldaños llevan contexto de cuesta. Él escribe como mucho 90 s aquí, así que la rejilla ofrece formas MÁS continuas que las suyas: salen marcadas como pieza que no escribe aquí (✎), que es información de novedad, no un reproche |
| tope de repeticiones | `29` | doctrina §2.2: «<30 repeticiones SIEMPRE» (`DEFAULT_MAX_REPS`) |
| escalón de volumen | `+10.0%` | escalón de N5 de la tabla por nivel. LA DECISIÓN SIGUE ABIERTA Y ES SUYA: la literatura por SESIÓN da +10% (Frandsen 2025) y su práctica medida da +20% (LADDER_DOCTRINE.volumeStepRatio, 230 escalones reales suyos, eje de CALENDARIO). Los dos números están citados; ninguno se elige aquí |
| filas propuestas | `8` | 3 fila(s) ANCLADAS en las continuidades de sus propios peldaños (10 peldaños medibles de 10) + 5 de relleno de la rejilla por defecto. El ancla garantiza que sus entrenos tienen casilla; el relleno propone formas nuevas, que es lo que se busca. Cuántas SOBREVIVEN lo dicta la geometría: una fila sin ni una casilla se cae |
| techo del nivel | `840` | volumen en zona de ESTA MISMA celda en N6 (workout_blocks 150, `zone_volume_seconds` = 840 s). Su doctrina: el nivel fija el volumen absoluto y el techo |

### El eje de volumen (columnas)

| Columna | Volumen | Escalón pedido | Escalón real | Formas | Filas que sobreviven | Tope |
|---|---|---|---|---|---|---|
| 1 | 720 s | base | — | 14 | — |  |
| 2 | 790 s | +10.0% | +9.7% | 15 | 14 |  |
| 3 | 830 s | +10.0% | +5.1% | 13 | 15 |  |

### El esqueleto (8 filas × 3 columnas) — pura aritmética

| Fila (continuidad) | 720 s | 790 s | 830 s |
|---|---|---|---|
| 0.065 | `14x50` _(2.8%)_ | `16x50` _(1.3%)_ | `17x50` _(2.4%)_ |
| 0.083 | `12x60` | `13x60` _(1.3%)_ | `12x70` _(1.2%)_ |
| 0.125 | `8x90` | `8x100` _(1.3%)_ | `9x90` _(2.4%)_ |
| 0.200 | `5x140` _(2.8%)_ | `5x160` _(1.3%)_ | `5x170` _(2.4%)_ |
| 0.250 | `4x180` | `4x200` _(1.3%)_ | `4x210` _(1.2%)_ |
| 0.333 | `3x240` | `3x260` _(1.3%)_ | `3x280` _(1.2%)_ |
| 0.500 | `2x360` | `2x390` _(1.3%)_ | `2x410` _(1.2%)_ |
| 1.000 | `1x720` | `1x790` | `1x830` |

Su semilla `2x(3x(60"PZ6/20"; 40"PZ6/20"; 20"PZ6/20" r’=3’))R’=10’PZ1` (continuidad 0.065): casilla (fila 1, col 1).

Contención de su escalera: **10 de 10** peldaños medibles tienen fila (y 10 tienen además casilla en la columna base).

### La matriz escrita (el LLM pone el recupero) — 14.1 s, 3 citas RAG

| Fila | 720 s | 790 s | 830 s |
|---|---|---|---|
| 0.065 | `14x50"Z6 r=1'40"` | `16x50"Z6 r=1'40"` | `17x50"Z6 r=1'40"` |
| 0.083 | `12x1'Z6 r=2'` | `13x1'Z6 r=2'` | `12x1'10"Z6 r=2'20"` |
| 0.125 | `8x1'30"Z6 r=3'` | `8x1'40"Z6 r=3'20"` | `9x1'30"Z6 r=3'` |
| 0.200 | `5x2'20"Z6 r=4'40"` | `5x2'40"Z6 r=5'20"` | `5x2'50"Z6 r=5'40"` |
| 0.250 | `4x3'Z6 r=6'` | `4x3'20"Z6 r=6'40"` | `4x3'30"Z6 r=7'` |
| 0.333 | `3x4'Z6 r=8'` | `3x4'20"Z6 r=8'40"` | `3x4'40"Z6 r=9'20"` |
| 0.500 | `2x6'Z6 r=12'` | `2x6'30"Z6 r=13'` | `2x6'50"Z6 r=13'40"` |
| 1.000 | `1x12'Z6` | `1x13'10"Z6` | `1x13'50"Z6` |

**Verificación (`verifyCell`): 24 de 24 casillas cuadran.** Sin devolver: 0. Casillas gemelas: 0.


_Rationale del modelo: Se aplica una recuperación de 1:2 trabajo:descanso como mínimo para preservar la calidad propia de Z6. El recupero progresa proporcionalmente con la duración de cada repetición y las piezas continuas no llevan recupero._

### Avisos que emite la ruta viva

- 20 casilla(s) usan piezas de 50, 70, 100, 140, 160, 170, 180, 200, 210, 240, 260, 280, 360, 390, 410, 720, 790, 830 s, que él no escribe en esta celda (aquí escribe 20, 40, 60, 90). La rejilla solo conoce un mínimo, un máximo y un grano, así que propone los múltiplos intermedios. Se MARCA, no se rechaza: la forma es variación y se informa.
- columna 830: se pidió +10.0% y el eje da +5.1% (-4.9 pp, más de los 3 de margen). Manda la alineación de filas: el volumen que conserva más filas de la columna anterior no es el que pedía el escalón.
- volumen 720: forma 24x30 (continuidad 0.042) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 720: forma 18x40 (continuidad 0.056) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 720: forma 10x70 (continuidad 0.100) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 720: forma 9x80 (continuidad 0.111) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 720: forma 7x100 (continuidad 0.143) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 720: forma 6x120 (continuidad 0.167) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 790: forma 26x30 (continuidad 0.038) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 790: forma 20x40 (continuidad 0.050) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 790: forma 11x70 (continuidad 0.091) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 790: forma 10x80 (continuidad 0.100) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 790: forma 9x90 (continuidad 0.111) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 790: forma 7x110 (continuidad 0.143) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 790: forma 6x130 (continuidad 0.167) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 830: forma 28x30 (continuidad 0.036) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 830: forma 21x40 (continuidad 0.048) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 830: forma 14x60 (continuidad 0.071) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 830: forma 7x120 (continuidad 0.143) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 830: forma 6x140 (continuidad 0.167) descartada — otra forma le disputa la misma fila y está más cerca.


---

## CARRERA-Z3-N5

carrera·Z3·desarrollo_activar·N5. Es la celda de referencia del código (13.000 m) y mide en METROS, no en segundos: sirve para comprobar la unidad. Techo = los 15.000 de su N6.

`carrera` · `Z3` · `desarrollo_activar` · **N5** · bloque 5 · 10 peldaños.

### Su escalera (las anclas del eje de filas)

1. `26x500Z3 r=15"Z1`
2. `18x700Z3 r=20"Z1 +400Z3`
3. `13x1000Z3 r=30"Z1`
4. `10x1300Z3 r=35"Z1`
5. `8x1500Z3 r=35"Z1 +1000Z3`
6. `6x2000Z3 r=40"Z1 +1000Z3`
7. `4x3000Z3 r=50"Z1 +1000Z3`
8. `7000+6000Z3 r=1’30"Z1`
9. `8000+5000Z3 r=1’Z1`
10. `13000Z3`

### Los parámetros, medidos de sus peldaños

| Parámetro | Valor | De dónde sale |
|---|---|---|
| unidad de la celda | `m` | `measureHardness(...).unit` sobre la semilla |
| volumen base | `13000 m` | medido en Z3 sobre `26x500Z3 r=15"Z1` |
| grano (quantum) | `100` | medido: máximo común divisor de las 13 pieza(s) que él escribe en esta celda (400, 500, 700, 1000, 1300, 1500, 2000, 3000, 5000, 6000, 7000, 8000, 13000 m). En tiempo no hay cuadrícula física que respetar: el grano es solo el suyo |
| pieza mínima | `400` | medido: la pieza más corta que él escribe en esta celda (10 de 10 peldaños leídos) |
| pieza máxima | `13000` | su tramo más largo en esta celda (13000 m). `CONTINUOUS_CAP` no tiene fila para carrera/Z3 en m, y un hueco en una tabla de doctrina significa NO MEDIDO, no SIN LÍMITE |
| tope de repeticiones | `29` | doctrina §2.2: «<30 repeticiones SIEMPRE» (`DEFAULT_MAX_REPS`) |
| escalón de volumen | `+10.0%` | escalón de N5 de la tabla por nivel. LA DECISIÓN SIGUE ABIERTA Y ES SUYA: la literatura por SESIÓN da +10% (Frandsen 2025) y su práctica medida da +20% (LADDER_DOCTRINE.volumeStepRatio, 230 escalones reales suyos, eje de CALENDARIO). Los dos números están citados; ninguno se elige aquí |
| filas propuestas | `10` | 8 fila(s) ANCLADAS en las continuidades de sus propios peldaños (10 peldaños medibles de 10) + 2 de relleno de la rejilla por defecto. El ancla garantiza que sus entrenos tienen casilla; el relleno propone formas nuevas, que es lo que se busca. Cuántas SOBREVIVEN lo dicta la geometría: una fila sin ni una casilla se cae |
| techo del nivel | `15000` | volumen en zona de ESTA MISMA celda en N6 (workout_blocks 6, `zone_volume_meters` = 15000 m). Su doctrina: el nivel fija el volumen absoluto y el techo |

### El eje de volumen (columnas)

| Columna | Volumen | Escalón pedido | Escalón real | Formas | Filas que sobreviven | Tope |
|---|---|---|---|---|---|---|
| 1 | 13000 m | base | — | 16 | — |  |
| 2 | 14300 m | +10.0% | +10.0% | 18 | 15 | ⛔ detenido |

### El esqueleto (10 filas × 2 columnas) — pura aritmética

| Fila (continuidad) | 13000 m | 14300 m |
|---|---|---|
| 0.038 | `26x500` | `24x600` _(0.7%)_ |
| 0.053 | `19x700` _(2.3%)_ | `18x800` _(0.7%)_ |
| 0.077 | `13x1000` | `13x1100` |
| 0.100 | `10x1300` | `10x1400` _(2.1%)_ |
| 0.125 | `8x1600` _(1.5%)_ | `8x1800` _(0.7%)_ |
| 0.148 | `7x1900` _(2.3%)_ | `7x2000` _(2.1%)_ |
| 0.219 | `5x2600` | `5x2900` _(1.4%)_ |
| 0.333 | `3x4300` _(0.8%)_ | `3x4800` _(0.7%)_ |
| 0.503 | `2x6500` | `2x7100` _(0.7%)_ |
| 1.000 | `1x13000` | — |

Su semilla `26x500Z3 r=15"Z1` (continuidad 0.038): casilla (fila 1, col 1).

Contención de su escalera: **10 de 10** peldaños medibles tienen fila (y 10 tienen además casilla en la columna base).

### La matriz escrita (el LLM pone el recupero) — 10.4 s, 3 citas RAG

| Fila | 13000 m | 14300 m |
|---|---|---|
| 0.038 | `26x500Z3 r=15"Z1` | `24x600Z3 r=15"Z1` |
| 0.053 | `19x700Z3 r=20"Z1` | `18x800Z3 r=20"Z1` |
| 0.077 | `13x1000Z3 r=30"Z1` | `13x1100Z3 r=30"Z1` |
| 0.100 | `10x1300Z3 r=35"Z1` | `10x1400Z3 r=35"Z1` |
| 0.125 | `8x1600Z3 r=35"Z1` | `8x1800Z3 r=40"Z1` |
| 0.148 | `7x1900Z3 r=40"Z1` | `7x2000Z3 r=40"Z1` |
| 0.219 | `5x2600Z3 r=50"Z1` | `5x2900Z3 r=50"Z1` |
| 0.333 | `3x4300Z3 r=1'Z1` | `3x4800Z3 r=1'Z1` |
| 0.503 | `2x6500Z3 r=1'30"Z1` | `2x7100Z3 r=1'30"Z1` |
| 1.000 | `1x13000Z3` | — |

**Verificación (`verifyCell`): 19 de 19 casillas cuadran.** Sin devolver: 0. Casillas gemelas: 0.


_Rationale del modelo: Se mantiene recuperación activa Z1 y una progresión escalonada del recupero conforme aumenta la duración de cada repetición. Las columnas conservan el mismo criterio de descanso por rango de longitud._

### Avisos que emite la ruta viva

- 13 casilla(s) usan piezas de 600, 800, 1100, 1400, 1600, 1800, 1900, 2600, 2900, 4300, 4800, 6500, 7100 m, que él no escribe en esta celda (aquí escribe 400, 500, 700, 1000, 1300, 1500, 2000, 3000, 5000, 6000, 7000, 8000, 13000). La rejilla solo conoce un mínimo, un máximo y un grano, así que propone los múltiplos intermedios. Se MARCA, no se rechaza: la forma es variación y se informa.
- techo de nivel: el eje de volumen se detiene en 14300 porque el techo de N5 es 15000 (volumen en zona de ESTA MISMA celda en N6 (workout_blocks 6, `zone_volume_meters` = 15000 m). Su doctrina: el nivel fija el volumen absoluto y el techo). El escalón más corto de la banda (15100) ya lo cruzaría, así que esa columna no se genera. Lo que toca a partir de aquí no es estirar la columna: es SUBIR DE NIVEL — más dosis con la misma celda ya es la celda del nivel siguiente.
- volumen 13000: forma 22x600 (continuidad 0.045) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 13000: forma 16x800 (continuidad 0.063) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 13000: forma 12x1100 (continuidad 0.083) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 13000: forma 11x1200 (continuidad 0.091) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 13000: forma 6x2200 (continuidad 0.167) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 13000: forma 4x3200 (continuidad 0.250) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 14300: forma 29x500 (continuidad 0.034) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 14300: forma 20x700 (continuidad 0.050) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 14300: forma 16x900 (continuidad 0.063) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 14300: forma 14x1000 (continuidad 0.071) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 14300: forma 12x1200 (continuidad 0.083) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 14300: forma 11x1300 (continuidad 0.091) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 14300: forma 9x1600 (continuidad 0.111) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 14300: forma 6x2400 (continuidad 0.167) descartada — otra forma le disputa la misma fila y está más cerca.
- volumen 14300: forma 4x3600 (continuidad 0.250) descartada — otra forma le disputa la misma fila y está más cerca.
- hueco: continuidad ≈1.00 no cabe en el volumen 14300.


---

## CARRERA-Z4-N5

carrera·Z4·desarrollo_activar·N5. Mide en SEGUNDOS. Su escalera de 10 peldaños es `10x3'Z4` con el recupero bajando de r=2' a r=30": DIEZ peldaños de la MISMA forma. El eje de filas de la matriz sólo puede anclarse en una continuidad.

`carrera` · `Z4` · `desarrollo_activar` · **N5** · bloque 27 · 10 peldaños.

### Su escalera (las anclas del eje de filas)

1. `10x3’Z4 r=2’Z1`
2. `10x3’Z4 r=1’50"Z1`
3. `10x3’Z4 r=1’40"Z1`
4. `10x3’Z4 r=1’30"Z1`
5. `10x3’Z4 r=1’20"Z1`
6. `10x3’Z4 r=1’10"Z1`
7. `10x3’Z4 r=1’ Z1`
8. `10x3’Z4 r=50"Z1`
9. `10x3’Z4 r=40"Z1`
10. `10x3’Z4 r=30"Z1`

### Los parámetros, medidos de sus peldaños

| Parámetro | Valor | De dónde sale |
|---|---|---|
| unidad de la celda | `s` | `measureHardness(...).unit` sobre la semilla |
| volumen base | `1800 s` | medido en Z4 sobre `10x3’Z4 r=2’Z1` |
| grano (quantum) | `180` | medido: máximo común divisor de las 1 pieza(s) que él escribe en esta celda (180 s). En tiempo no hay cuadrícula física que respetar: el grano es solo el suyo |
| pieza mínima | `180` | medido: la pieza más corta que él escribe en esta celda (10 de 10 peldaños leídos) |
| pieza máxima | `180` | su tramo más largo en esta celda (180 s). `CONTINUOUS_CAP` no tiene fila para carrera/Z4 en s, y un hueco en una tabla de doctrina significa NO MEDIDO, no SIN LÍMITE |
| tope de repeticiones | `29` | doctrina §2.2: «<30 repeticiones SIEMPRE» (`DEFAULT_MAX_REPS`) |
| escalón de volumen | `+10.0%` | escalón de N5 de la tabla por nivel. LA DECISIÓN SIGUE ABIERTA Y ES SUYA: la literatura por SESIÓN da +10% (Frandsen 2025) y su práctica medida da +20% (LADDER_DOCTRINE.volumeStepRatio, 230 escalones reales suyos, eje de CALENDARIO). Los dos números están citados; ninguno se elige aquí |
| filas propuestas | `8` | 1 fila(s) ANCLADAS en las continuidades de sus propios peldaños (10 peldaños medibles de 10) + 7 de relleno de la rejilla por defecto. El ancla garantiza que sus entrenos tienen casilla; el relleno propone formas nuevas, que es lo que se busca. Cuántas SOBREVIVEN lo dicta la geometría: una fila sin ni una casilla se cae |
| techo del nivel | `2100` | volumen en zona de ESTA MISMA celda en N6 (workout_blocks 28, `zone_volume_seconds` = 2100 s). Su doctrina: el nivel fija el volumen absoluto y el techo |

### El eje de volumen (columnas)

| Columna | Volumen | Escalón pedido | Escalón real | Formas | Filas que sobreviven | Tope |
|---|---|---|---|---|---|---|
| 1 | 1800 s | base | — | 1 | — |  |
| 2 | 1980 s | +10.0% | +10.0% | 1 | 1 | ⛔ detenido |

### El esqueleto (2 filas × 2 columnas) — pura aritmética

| Fila (continuidad) | 1800 s | 1980 s |
|---|---|---|
| 0.083 | — | `11x180` |
| 0.100 | `10x180` | — |

Su semilla `10x3’Z4 r=2’Z1` (continuidad 0.100): casilla (fila 2, col 1).

Contención de su escalera: **10 de 10** peldaños medibles tienen fila (y 10 tienen además casilla en la columna base).

### La matriz escrita (el LLM pone el recupero) — 5.3 s, 3 citas RAG

| Fila | 1800 s | 1980 s |
|---|---|---|
| 0.083 | — | `11x3’Z4 r=1’ Z1` |
| 0.100 | `10x3’Z4 r=1’ Z1` | — |

**Verificación (`verifyCell`): 2 de 2 casillas cuadran.** Sin devolver: 0. Casillas gemelas: 0.


_Rationale del modelo: Para repeticiones de 3’ en Z4 se mantiene un recupero activo de 1’ en Z1, suficiente para sostener el umbral sin convertir el trabajo en intervalos excesivamente discontinuos. Se aplica el mismo criterio en ambas filas al tratarse de piezas de idéntica duración._

### Avisos que emite la ruta viva

- techo de nivel: el eje de volumen se detiene en 1980 porque el techo de N5 es 2100 (volumen en zona de ESTA MISMA celda en N6 (workout_blocks 28, `zone_volume_seconds` = 2100 s). Su doctrina: el nivel fija el volumen absoluto y el techo). La columna base ya está en el techo o por encima. Lo que toca a partir de aquí no es estirar la columna: es SUBIR DE NIVEL — más dosis con la misma celda ya es la celda del nivel siguiente.
- volumen 1800: solo 1 forma(s) válida(s) — se deja trocear mal y su columna saldrá casi vacía.
- volumen 1980: solo 1 forma(s) válida(s) — se deja trocear mal y su columna saldrá casi vacía.
- hueco: continuidad ≈0.08 no cabe en el volumen 1800.
- hueco: continuidad ≈0.10 no cabe en el volumen 1980.
- 2 filas de 8 continuidades pedidas: el resto no aporta una forma distinta. El número de filas lo dicta la geometría, no la convención de 10.


---

## NADO-Z6-N5-CONTROL

natación·Z6·desarrollo_activar·N5, de CONTROL: misma zona y mismo objetivo que el caso de bici, para comparar las tres disciplinas con el mismo arnés y el mismo modelo. Mide en METROS y es la única disciplina con piso de descanso medido, así que es la única donde esa comprobación puede ejecutarse.

`natacion` · `Z6` · `desarrollo_activar` · **N5** · bloque 109 · 10 peldaños.

### Su escalera (las anclas del eje de filas)

1. `3x(6x50Z6 C/1’15) R=200Z1`
2. `2x(2x100Z6 C/2’ + 2x50Z6 C/1’15 + 4x25Z6 C/40")R=200Z1`
3. `3x100Z6 C/2’ r=200Z1 + 6x50Z6 C/1’15 r=200Z1 + 12x25Z6 C/40"`
4. `2x(2x100Z6 C/2’ + 3x50Z6 C/1’15 + 4x25 Z6 C/40")200Z1`
5. `3x(2x(1x100Z6 C/2’ + 1x50Z6 C/1’15))200Z1`
6. `3x(2x100Z6 C/2’ + 4x25Z6 C/40")R=200Z1`
7. `3x(2x100Z6 C/2’ + 2x50 Z6 C/1’15)R=200Z1`
8. `3x(2x100Z6 C/2’ + 4x25 C/40") R=200Z1`
9. `2x(3x100z6 C/2’ r=100Z1 + 3x50Z6 C/1’15)R=200Z1`
10. `3x(3x100Z6 C/2’)R=200Z1`

### Los parámetros, medidos de sus peldaños

| Parámetro | Valor | De dónde sale |
|---|---|---|
| unidad de la celda | `m` | `measureHardness(...).unit` sobre la semilla |
| volumen base | `900 m` | medido en Z6 sobre `3x(6x50Z6 C/1’15) R=200Z1` |
| grano (quantum) | `25` | medido: máximo común divisor de las 3 pieza(s) NADABLES que él escribe en esta celda (25, 50, 100 m). NO es la longitud de piscina: ésa autorizaría piezas intermedias que él no escribe |
| pieza mínima | `25` | medido: la pieza más corta que él escribe en esta celda (10 de 10 peldaños leídos) |
| pieza máxima | `100` | tope de tramo continuo de natacion/Z6 en la doctrina (doctrina §2.1). Él escribe como mucho 100 m aquí, así que la rejilla ofrece formas MÁS continuas que las suyas: salen marcadas como pieza que no escribe aquí (✎), que es información de novedad, no un reproche |
| tope de repeticiones | `29` | doctrina §2.2: «<30 repeticiones SIEMPRE» (`DEFAULT_MAX_REPS`) |
| escalón de volumen | `+10.0%` | escalón de N5 de la tabla por nivel. LA DECISIÓN SIGUE ABIERTA Y ES SUYA: la literatura por SESIÓN da +10% (Frandsen 2025) y su práctica medida da +20% (LADDER_DOCTRINE.volumeStepRatio, 230 escalones reales suyos, eje de CALENDARIO). Los dos números están citados; ninguno se elige aquí |
| filas propuestas | `9` | 4 fila(s) ANCLADAS en las continuidades de sus propios peldaños (10 peldaños medibles de 10) + 5 de relleno de la rejilla por defecto. El ancla garantiza que sus entrenos tienen casilla; el relleno propone formas nuevas, que es lo que se busca. Cuántas SOBREVIVEN lo dicta la geometría: una fila sin ni una casilla se cae |
| techo del nivel | `sin techo` | la celda de N6 existe (workout_blocks 110) pero tiene `zone_volume_meters` sin poblar: no hay techo medido y no se inventa |

### El eje de volumen (columnas)

| Columna | Volumen | Escalón pedido | Escalón real | Formas | Filas que sobreviven | Tope |
|---|---|---|---|---|---|---|
| 1 | 900 m | base | — | 3 | — |  |
| 2 | 1000 m | +10.0% | +11.1% | 3 | 3 |  |
| 3 | 1100 m | +10.0% | +10.0% | 3 | 3 |  |

### El esqueleto (4 filas × 3 columnas) — pura aritmética

| Fila (continuidad) | 900 m | 1000 m | 1100 m |
|---|---|---|---|
| 0.056 | `18x50` | `20x50` | `22x50` |
| 0.074 | — | `13x75` _(2.5%)_ | `15x75` _(2.3%)_ |
| 0.093 | `12x75` | `10x100` | `11x100` |
| 0.111 | `9x100` | — | — |

Su semilla `3x(6x50Z6 C/1’15) R=200Z1` (continuidad 0.056): casilla (fila 1, col 1).

Contención de su escalera: **10 de 10** peldaños medibles tienen fila (y 9 tienen además casilla en la columna base).

### La matriz escrita (el LLM pone el recupero) — 12.8 s, 3 citas RAG

| Fila | 900 m | 1000 m | 1100 m |
|---|---|---|---|
| 0.056 | `18x50Z6 C/1'15"` ⓘ | `20x50Z6 C/1'15"` ⓘ | `22x50Z6 C/1'15"` ❌ ⓘ |
| 0.074 | — | `13x75Z6 C/1'40"` ⓘ | `15x75Z6 C/1'40"` ⓘ |
| 0.093 | `12x75Z6 C/1'40"` ⓘ | `10x100Z6 C/2'00"` ⓘ | `11x100Z6 C/2'00"` ⓘ |
| 0.111 | `9x100Z6 C/2'00"` ⓘ | — | — |

**Verificación (`verifyCell`): 8 de 9 casillas cuadran.** Sin devolver: 0. Casillas gemelas: 0.

- ❌ fila 1, col 3 — `22x50Z6 C/1'15"`: continuidad 0.045 fuera de su fila ≈0.056 (±15% relativo) — la forma 22x50 ya venía fuera de la fila
- ⓘ fila 1, col 1 — `18x50Z6 C/1'15"`: hay salidas (c/) y no hay ritmo de Z6 para este nivel: el piso de descanso NO se ha podido comprobar sobre ellas. Sin comprobar no es "bien" — es sin comprobar.
- ⓘ fila 1, col 2 — `20x50Z6 C/1'15"`: hay salidas (c/) y no hay ritmo de Z6 para este nivel: el piso de descanso NO se ha podido comprobar sobre ellas. Sin comprobar no es "bien" — es sin comprobar.
- ⓘ fila 1, col 3 — `22x50Z6 C/1'15"`: hay salidas (c/) y no hay ritmo de Z6 para este nivel: el piso de descanso NO se ha podido comprobar sobre ellas. Sin comprobar no es "bien" — es sin comprobar.
- ⓘ fila 2, col 2 — `13x75Z6 C/1'40"`: hay salidas (c/) y no hay ritmo de Z6 para este nivel: el piso de descanso NO se ha podido comprobar sobre ellas. Sin comprobar no es "bien" — es sin comprobar.
- ⓘ fila 2, col 3 — `15x75Z6 C/1'40"`: hay salidas (c/) y no hay ritmo de Z6 para este nivel: el piso de descanso NO se ha podido comprobar sobre ellas. Sin comprobar no es "bien" — es sin comprobar.
- ⓘ fila 3, col 1 — `12x75Z6 C/1'40"`: hay salidas (c/) y no hay ritmo de Z6 para este nivel: el piso de descanso NO se ha podido comprobar sobre ellas. Sin comprobar no es "bien" — es sin comprobar.
- ⓘ fila 3, col 2 — `10x100Z6 C/2'00"`: hay salidas (c/) y no hay ritmo de Z6 para este nivel: el piso de descanso NO se ha podido comprobar sobre ellas. Sin comprobar no es "bien" — es sin comprobar.
- ⓘ fila 3, col 3 — `11x100Z6 C/2'00"`: hay salidas (c/) y no hay ritmo de Z6 para este nivel: el piso de descanso NO se ha podido comprobar sobre ellas. Sin comprobar no es "bien" — es sin comprobar.
- ⓘ fila 4, col 1 — `9x100Z6 C/2'00"`: hay salidas (c/) y no hay ritmo de Z6 para este nivel: el piso de descanso NO se ha podido comprobar sobre ellas. Sin comprobar no es "bien" — es sin comprobar.

_Rationale del modelo: Se usa salida fija (C/) en toda la matriz, escalando el intervalo con la longitud de la repetición: 50 m, 75 m y 100 m. Se mantiene el mismo criterio para piezas idénticas en todas las filas y volúmenes._

### Avisos que emite la ruta viva

- El eje de volumen no tiene techo MEDIDO: la celda de N6 existe (workout_blocks 110) pero tiene `zone_volume_meters` sin poblar: no hay techo medido y no se inventa. No se inventa uno; las columnas suben mientras el escalón lo permita.
- 3 casilla(s) usan piezas de 75 m, que él no escribe en esta celda (aquí escribe 25, 50, 100). La rejilla solo conoce un mínimo, un máximo y un grano, así que propone los múltiplos intermedios. Se MARCA, no se rechaza: la forma es variación y se informa.
- hueco: continuidad ≈0.07 no cabe en el volumen 900.
- hueco: continuidad ≈0.11 no cabe en el volumen 1000.
- hueco: continuidad ≈0.11 no cabe en el volumen 1100.
- 4 filas de 9 continuidades pedidas: el resto no aporta una forma distinta. El número de filas lo dicta la geometría, no la convención de 10.
