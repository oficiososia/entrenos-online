# Cierre de la columna natación Z6 · mantenimiento (bloques 135–141)

> **Qué es esto.** La familia "Mantenimiento · Natación Z6" tenía los diez
> niveles creados pero solo **tres con escalera**: N8, N9 y N10 (bloques 142,
> 143 y 144), diez peldaños cada uno, mano del entrenador. Los siete de abajo
> —N1 a N7, bloques 135–141— estaban **vacíos del todo**: cero `workouts`, sin
> `structure`, sin `progression_semantics`. En la hoja del catálogo salían como
> «7 niveles sin variantes». Este doc cierra la columna con 70 peldaños nuevos,
> calcados del molde de la propia columna.
>
> **Verificación**: ninguna cifra de las tablas está estimada. Los 70 peldaños
> se parsean con `lib/workouts/parser` y se miden con `lib/workouts/hardness`
> en `lib/library/columna-nado-z6-mantenimiento.test.ts`, que corre en cada
> `npm test`. Resultado: 70/70 `parsed`, 70/70 con la pieza más larga en el
> tope de 100 m o por debajo, cero series de ≥30 repeticiones, escalón de
> dureza en el v4 en los siete niveles y ni un texto repetido en toda la
> columna.
>
> **Qué NO toca**: los bloques 142/143/144. El molde es del entrenador y se
> queda como está.

---

## 1. El molde: lo que dicen N8, N9 y N10

Leído de BD (workouts de los bloques 142–144 + su `progression_semantics`), no
de memoria. Los tres niveles son **la misma gramática de diez posiciones** con
los números escalados — el eje NIVEL de
[`bloque-motor-progresion-diseno.md`](../../bloque-motor-progresion-diseno.md)
§1.1: misma estructura, magnitud mayor.

Con `K` = número de 50 del bloque base (N8 K=4 · N9 K=5 · N10 K=6) y dosis
**D = 300 + 100K** (700 / 800 / 900 m):

| # | Forma | Volumen |
|---|---|---|
| 1 | `Kx50Z6 + 12x25Z6 + Kx50**Z5**` en tres tramos R=150/100 Z1 | D − 50K en Z6 (el último tercio va en Z5 → flag `zona_mixta_v1`) |
| 2 | `2x(Kx50Z6 + Mx25Z6)R=200Z1` | ≈ D |
| 3 | `3x(ax50Z6 + bx25)R=200Z1` — los 25 se agotan (en N10 ya no hay) | ≈ D |
| 4 | `3x100Z6 R=200Z1 + Kx50Z6 R=150Z1 + 2Kx25Z6` | D exacto |
| 5 | `Kx50Z6 R=200Z1 + 3x100Z6 R=200Z1 + Kx50Z6` (sándwich) | D exacto |
| 6 | `3x(100Z6 + Px25Z6)R=200Z1` | ≈ D |
| 7 | `3x(100Z6 + 2x50Z6 + Qx25Z6)R=200Z1` (el combo completo) | ≈ D |
| 8 | `3x(100Z6 + Rx50Z6)R=200Z1` | ≈ D |
| 9 | `3x(2x100Z6 + cola corta)R=**300**Z1` | ≈ D |
| 10 | `3x(2–3x100Z6 + cola)R=300Z1` — **sin continuo final** | ≈ D |

Y su firma, literal de la `perilla` que ya llevan los tres bloques:

> «rota combos con deriva de fondo: los 25s mandan en v1–v3 y se agotan, los
> 100s toman el mando de v4 en adelante; la dureza da un escalón y hace meseta
> — no hay continuo final»

Cuatro invariantes duros que se han respetado en los 70 peldaños nuevos:

1. **Ninguna pieza pasa de 100 m.** Es el tope medido de nado Z6 en la
   doctrina ([`doctrina-escalera.md`](doctrina-escalera.md) §2.1), y es lo que
   explica que esta columna **no remate en continuo**: el continuo no cabe.
2. **El escalón está en el v4**, no antes: v1–v3 van a 25/50, del v4 en
   adelante manda el 100.
3. **El macro-descanso sube un escalón al final** (v9–v10), nunca antes.
4. **El v1 es de zona mixta**: cierra en Z5, no en Z6.

## 2. La dosis de cada nivel (la decisión de fondo)

Las siete celdas no traían escalera, pero **sí traían dosis declarada**: la
tabla de `20260620160000_zone_volume_backfill.sql`, que para natación × Z6 ×
mantenimiento dice 60·N segundos (60, 120, 180 … 600).

Esa tabla **cuadra con los peldaños reales del entrenador en la parte alta**:
sus 700 / 800 / 900 m de Z6 en N8/N9/N10 contra los 480 / 540 / 600 s
declarados dan 1,458 / 1,481 / 1,500 m/s — un ritmo de Z6 que sube ~0,021 m/s
por nivel, exactamente como se espera. Es decir: la tabla declarada **es** la
dosis, y se convierte a metros con el ritmo que implican sus propios peldaños.

Aplicada hacia abajo:

| Nivel | s declarados | ritmo implícito | m predichos | **dosis usada** |
|---|---|---|---|---|
| N1 | 60 → **180** | 1,313 m/s | 236 | **250** |
| N2 | 120 → **180** | 1,333 m/s | 240 | **250** |
| N3 | 180 | 1,354 m/s | 244 | **250** |
| N4 | 240 | 1,375 m/s | 330 | **350** |
| N5 | 300 | 1,396 m/s | 419 | **400** |
| N6 | 360 | 1,417 m/s | 510 | **500** |
| N7 | 420 | 1,438 m/s | 604 | **600** |
| N8–N10 | 480/540/600 | 1,458–1,500 | — | 700/800/900 (suyos) |

**Los dos números que cambié, y por qué.** N1 y N2 declaraban 60 s y 120 s: a
ese tamaño (75 y 160 m de Z6) **no caben diez peldaños distintos** con combos
de 25/50/100 en dos bloques, y generar hacia abajo desde ahí produce
justamente las «filas degeneradas casi idénticas entre sí» contra las que
avisa la ley del detector. La columna **gemela de carrera** (carrera × Z6 ×
mantenimiento) en esa misma tabla dice `180, 180, 180, 240, 300, 360, 420,
480, 540, 600`: **idéntica a la de nado de N3 a N10, con suelo en los tres
niveles bajos**. Es la misma rampa con la parte de abajo cerrada, así que la
de nado va con el suelo de su gemela: N1 = N2 = 180 s = 250 m.

Es la única decisión de este cierre que no se deduce de un dato del
entrenador, y es la duda 1 de abajo.

## 3. Los ritmos de salida: calcados de la hermana, nivel a nivel

Los `C/…` no se han inventado ni interpolado del molde: salen de la columna
**hermana `natación × Z6 × desarrollo_activar`** (bloques 105–111), que sí
tiene los diez niveles escritos. Misma disciplina, misma zona, mismo nivel,
otro objetivo — la coordenada nº 1 de la ley del detector.

| Niveles | 100 | 50 | 25 | 75 (interpolado) |
|---|---|---|---|---|
| N1–N4 | `C/2’15` | `C/1’30` | `C/45"` | `C/2’` |
| N5–N6 | `C/2’` | `C/1’15` | `C/40"` | `C/1’40` |
| N7 | `C/1’50` | `C/1’` | `C/30"` | `C/1’25` |

(El N7 de la hermana ya usa los mismos ritmos que el N8 del molde: la columna
enlaza sin salto.)

## 4. Los peldaños, medidos

`Z6` = metros en zona · `Rec` = fuera de zona (descansos Z1 + la cola Z5 del
v1) · `Pieza` = tramo continuo más largo · `Dureza` = medida con
`measureHardness`.


#### N1 — 250 m de Z6 (bloque)

| # | Peldaño | Z6 | Rec | Pieza | Piezas | Dureza |
|---|---|---|---|---|---|---|
| 1 | `8x25Z6 C/45" R=100Z1 + 1x50Z5 C/1’30` | 200 | 150 | 25 | 8 | 0.125 |
| 2 | `2x(3x25Z6 C/45" + 1x50Z6 C/1’30)R=100Z1` | 250 | 200 | 50 | 8 | 0.200 |
| 3 | `2x(2x50Z6 C/1’30 + 1x25Z6 C/45")R=100Z1` | 250 | 200 | 50 | 6 | 0.200 |
| 4 | `1x100Z6 C/2’15 R=100Z1 + 2x50Z6 C/1’30 R=100Z1 + 2x25Z6 C/45"` | 250 | 200 | 100 | 5 | 0.400 |
| 5 | `2x50Z6 C/1’30 R=100Z1 + 1x100Z6 C/2’15 R=100Z1 + 2x25Z6 C/45"` | 250 | 200 | 100 | 5 | 0.400 |
| 6 | `2x(1x100Z6 C/2’15 + 1x25Z6 C/45")R=100Z1` | 250 | 200 | 100 | 4 | 0.400 |
| 7 | `1x100Z6 C/2’15 + 1x50Z6 C/1’30 + 2x25Z6 C/45" R=100Z1 + 1x50Z6 C/1’30` | 250 | 100 | 100 | 5 | 0.400 |
| 8 | `1x100Z6 C/2’15 + 1x75Z6 C/2’ R=100Z1 + 1x50Z6 C/1’30 + 1x25Z6 C/45"` | 250 | 100 | 100 | 4 | 0.400 |
| 9 | `1x100Z6 C/2’15 + 1x50Z6 C/1’30 R=150Z1 + 1x100Z6 C/2’15` | 250 | 150 | 100 | 3 | 0.400 |
| 10 | `2x100Z6 C/2’15 R=150Z1 + 1x50Z6 C/1’30` | 250 | 150 | 100 | 3 | 0.400 |

#### N2 — 250 m de Z6 (bloque)

| # | Peldaño | Z6 | Rec | Pieza | Piezas | Dureza |
|---|---|---|---|---|---|---|
| 1 | `1x50Z6 C/1’30 R=100Z1 + 6x25Z6 C/45" R=100Z1 + 1x50Z5 C/1’30` | 200 | 250 | 50 | 7 | 0.250 |
| 2 | `2x(1x50Z6 C/1’30 + 3x25Z6 C/45")R=100Z1` | 250 | 200 | 50 | 8 | 0.200 |
| 3 | `3x50Z6 C/1’30 R=100Z1 + 2x50Z6 C/1’30` | 250 | 100 | 50 | 5 | 0.200 |
| 4 | `1x100Z6 C/2’15 R=100Z1 + 3x50Z6 C/1’30` | 250 | 100 | 100 | 4 | 0.400 |
| 5 | `3x50Z6 C/1’30 R=100Z1 + 1x100Z6 C/2’15` | 250 | 100 | 100 | 4 | 0.400 |
| 6 | `1x100Z6 C/2’15 + 2x25Z6 C/45" R=100Z1 + 1x100Z6 C/2’15` | 250 | 100 | 100 | 4 | 0.400 |
| 7 | `1x100Z6 C/2’15 + 1x50Z6 C/1’30 + 1x25Z6 C/45" R=100Z1 + 1x75Z6 C/2’` | 250 | 100 | 100 | 4 | 0.400 |
| 8 | `1x100Z6 C/2’15 R=150Z1 + 1x100Z6 C/2’15 + 2x25Z6 C/45"` | 250 | 150 | 100 | 4 | 0.400 |
| 9 | `1x100Z6 C/2’15 + 1x75Z6 C/2’ R=150Z1 + 1x75Z6 C/2’` | 250 | 150 | 100 | 3 | 0.400 |
| 10 | `2x100Z6 C/2’15 R=150Z1 + 2x25Z6 C/45"` | 250 | 150 | 100 | 4 | 0.400 |

#### N3 — 250 m de Z6 (bloque)

| # | Peldaño | Z6 | Rec | Pieza | Piezas | Dureza |
|---|---|---|---|---|---|---|
| 1 | `2x50Z6 C/1’30 R=100Z1 + 4x25Z6 C/45" R=100Z1 + 1x50Z5 C/1’30` | 200 | 250 | 50 | 6 | 0.250 |
| 2 | `4x50Z6 C/1’30 R=100Z1 + 2x25Z6 C/45"` | 250 | 100 | 50 | 6 | 0.200 |
| 3 | `3x50Z6 C/1’30 R=100Z1 + 4x25Z6 C/45"` | 250 | 100 | 50 | 7 | 0.200 |
| 4 | `1x100Z6 C/2’15 R=150Z1 + 1x50Z6 C/1’30 + 4x25Z6 C/45"` | 250 | 150 | 100 | 6 | 0.400 |
| 5 | `4x25Z6 C/45" + 1x50Z6 C/1’30 R=150Z1 + 1x100Z6 C/2’15` | 250 | 150 | 100 | 6 | 0.400 |
| 6 | `2x(1x100Z6 C/2’15 + 1x25Z6 C/45")R=150Z1` | 250 | 300 | 100 | 4 | 0.400 |
| 7 | `1x100Z6 C/2’15 + 2x50Z6 C/1’30 R=150Z1 + 2x25Z6 C/45"` | 250 | 150 | 100 | 5 | 0.400 |
| 8 | `1x100Z6 C/2’15 + 1x50Z6 C/1’30 R=150Z1 + 2x50Z6 C/1’30` | 250 | 150 | 100 | 4 | 0.400 |
| 9 | `2x100Z6 C/2’15 R=200Z1 + 2x25Z6 C/45"` | 250 | 200 | 100 | 4 | 0.400 |
| 10 | `2x100Z6 C/2’15 R=200Z1 + 1x50Z6 C/1’30` | 250 | 200 | 100 | 3 | 0.400 |

#### N4 — 350 m de Z6 (bloque)

| # | Peldaño | Z6 | Rec | Pieza | Piezas | Dureza |
|---|---|---|---|---|---|---|
| 1 | `2x50Z6 C/1’30 R=100Z1 + 6x25Z6 C/45" R=100Z1 + 2x50Z5 C/1’30` | 250 | 300 | 50 | 8 | 0.200 |
| 2 | `2x(2x50Z6 C/1’30 + 3x25Z6 C/45")R=150Z1` | 350 | 300 | 50 | 10 | 0.143 |
| 3 | `2x(3x50Z6 C/1’30 + 1x25Z6 C/45")R=150Z1` | 350 | 300 | 50 | 8 | 0.143 |
| 4 | `2x100Z6 C/2’15 R=150Z1 + 1x50Z6 C/1’30 R=100Z1 + 4x25Z6 C/45"` | 350 | 250 | 100 | 7 | 0.286 |
| 5 | `2x50Z6 C/1’30 R=150Z1 + 2x100Z6 C/2’15 R=150Z1 + 2x25Z6 C/45"` | 350 | 300 | 100 | 6 | 0.286 |
| 6 | `2x(1x100Z6 C/2’15 + 3x25Z6 C/45")R=150Z1` | 350 | 300 | 100 | 8 | 0.286 |
| 7 | `2x(1x100Z6 C/2’15 + 1x50Z6 C/1’30 + 1x25Z6 C/45")R=150Z1` | 350 | 300 | 100 | 6 | 0.286 |
| 8 | `3x(1x100Z6 C/2’15)R=150Z1 + 2x25Z6 C/45"` | 350 | 450 | 100 | 5 | 0.286 |
| 9 | `2x(1x100Z6 C/2’15 + 1x50Z6 C/1’30)R=200Z1 + 2x25Z6 C/45"` | 350 | 400 | 100 | 6 | 0.286 |
| 10 | `2x(1x100Z6 C/2’15 + 1x75Z6 C/2’)R=200Z1` | 350 | 400 | 100 | 4 | 0.286 |

#### N5 — 400 m de Z6 (bloque)

| # | Peldaño | Z6 | Rec | Pieza | Piezas | Dureza |
|---|---|---|---|---|---|---|
| 1 | `2x50Z6 C/1’15 R=100Z1 + 8x25Z6 C/40" R=100Z1 + 2x50Z5 C/1’15` | 300 | 300 | 50 | 10 | 0.167 |
| 2 | `2x(2x50Z6 C/1’15 + 4x25Z6 C/40")R=150Z1` | 400 | 300 | 50 | 12 | 0.125 |
| 3 | `2x(4x50Z6 C/1’15)R=150Z1` | 400 | 300 | 50 | 8 | 0.125 |
| 4 | `2x100Z6 C/2’ R=150Z1 + 2x50Z6 C/1’15 R=100Z1 + 4x25Z6 C/40"` | 400 | 250 | 100 | 8 | 0.250 |
| 5 | `2x50Z6 C/1’15 R=150Z1 + 2x100Z6 C/2’ R=150Z1 + 2x50Z6 C/1’15` | 400 | 300 | 100 | 6 | 0.250 |
| 6 | `2x(1x100Z6 C/2’ + 4x25Z6 C/40")R=150Z1` | 400 | 300 | 100 | 10 | 0.250 |
| 7 | `2x(1x100Z6 C/2’ + 1x50Z6 C/1’15 + 2x25Z6 C/40")R=150Z1` | 400 | 300 | 100 | 8 | 0.250 |
| 8 | `2x(1x100Z6 C/2’ + 2x50Z6 C/1’15)R=150Z1` | 400 | 300 | 100 | 6 | 0.250 |
| 9 | `2x(1x100Z6 C/2’ + 1x75Z6 C/1’40 + 1x25Z6 C/40")R=200Z1` | 400 | 400 | 100 | 6 | 0.250 |
| 10 | `2x(2x100Z6 C/2’)R=200Z1` | 400 | 400 | 100 | 4 | 0.250 |

#### N6 — 500 m de Z6 (bloque)

| # | Peldaño | Z6 | Rec | Pieza | Piezas | Dureza |
|---|---|---|---|---|---|---|
| 1 | `2x50Z6 C/1’15 R=150Z1 + 12x25Z6 C/40" R=100Z1 + 2x50Z5 C/1’15` | 400 | 350 | 50 | 14 | 0.125 |
| 2 | `2x(2x50Z6 C/1’15 + 6x25Z6 C/40")R=200Z1` | 500 | 400 | 50 | 16 | 0.100 |
| 3 | `3x(3x50Z6 C/1’15 + 1x25Z6 C/40")R=200Z1` | 525 | 600 | 50 | 12 | 0.095 |
| 4 | `3x100Z6 C/2’ R=200Z1 + 2x50Z6 C/1’15 R=150Z1 + 4x25Z6 C/40"` | 500 | 350 | 100 | 9 | 0.200 |
| 5 | `2x50Z6 C/1’15 R=200Z1 + 3x100Z6 C/2’ R=200Z1 + 2x50Z6 C/1’15` | 500 | 400 | 100 | 7 | 0.200 |
| 6 | `3x(1x100Z6 C/2’ + 3x25Z6 C/40")R=200Z1` | 525 | 600 | 100 | 12 | 0.190 |
| 7 | `3x(1x100Z6 C/2’ + 1x50Z6 C/1’15 + 1x25Z6 C/40")R=200Z1` | 525 | 600 | 100 | 9 | 0.190 |
| 8 | `3x(1x100Z6 C/2’ + 1x50Z6 C/1’15)R=200Z1` | 450 | 600 | 100 | 6 | 0.222 |
| 9 | `2x(2x100Z6 C/2’ + 2x25Z6 C/40")R=250Z1` | 500 | 500 | 100 | 8 | 0.200 |
| 10 | `2x(2x100Z6 C/2’ + 1x50Z6 C/1’15)R=250Z1` | 500 | 500 | 100 | 6 | 0.200 |

#### N7 — 600 m de Z6 (bloque)

| # | Peldaño | Z6 | Rec | Pieza | Piezas | Dureza |
|---|---|---|---|---|---|---|
| 1 | `3x50Z6 C/1’ R=150Z1 + 12x25Z6 C/30" R=100Z1 + 3x50Z5 C/1’` | 450 | 400 | 50 | 15 | 0.111 |
| 2 | `2x(3x50Z6 C/1’ + 6x25Z6 C/30")R=200Z1` | 600 | 400 | 50 | 18 | 0.083 |
| 3 | `3x(4x50Z6 C/1’)R=200Z1` | 600 | 600 | 50 | 12 | 0.083 |
| 4 | `3x100Z6 C/1’50 R=200Z1 + 3x50Z6 C/1’ R=150Z1 + 6x25Z6 C/30"` | 600 | 350 | 100 | 12 | 0.167 |
| 5 | `3x50Z6 C/1’ R=200Z1 + 3x100Z6 C/1’50 R=200Z1 + 3x50Z6 C/1’` | 600 | 400 | 100 | 9 | 0.167 |
| 6 | `3x(1x100Z6 C/1’50 + 4x25Z6 C/30")R=200Z1` | 600 | 600 | 100 | 15 | 0.167 |
| 7 | `3x(1x100Z6 C/1’50 + 1x50Z6 C/1’ + 2x25Z6 C/30")R=200Z1` | 600 | 600 | 100 | 12 | 0.167 |
| 8 | `3x(1x100Z6 C/1’50 + 2x50Z6 C/1’)R=200Z1` | 600 | 600 | 100 | 9 | 0.167 |
| 9 | `2x(2x100Z6 C/1’50 + 2x50Z6 C/1’)R=300Z1` | 600 | 600 | 100 | 8 | 0.167 |
| 10 | `2x(3x100Z6 C/1’50)R=300Z1` | 600 | 600 | 100 | 6 | 0.167 |

## 5. Cómo rima con el molde

La señal determinista (`corr(variation_index, …)` calculada en Postgres sobre
lo ya sembrado) pone los siete niveles nuevos dentro de la banda de los tres
del entrenador — no es un parecido de vista:

| | N1 | N2 | N3 | N4 | N5 | N6 | N7 | **N8** | **N9** | **N10** |
|---|---|---|---|---|---|---|---|---|---|---|
| lin. dureza | 0,81 | 0,77 | 0,77 | 0,74 | 0,75 | 0,77 | 0,75 | **0,67** | **0,73** | **0,71** |
| lin. volumen | 0,52 | 0,52 | 0,52 | 0,52 | 0,52 | 0,29 | 0,52 | **0,69** | **0,49** | **0,52** |
| mecánica | consol. | mixta | mixta | mixta | mixta | mixta | **densidad** | **densidad** | **densidad** | **densidad** |

## 6. Decisiones al escalar (y dónde dudé)

1. **La gramática se calca entera de N5 a N7**, donde la dosis da para los
   tres bloques del molde. El N7 es el calco literal: es la fórmula de N8 con
   K=3 (D = 300 + 100·3 = 600), incluidos los `12x25` del v1 y el `2x(3x100)`
   del v10.
2. **De N4 hacia abajo, los tres bloques pasan a dos.** No es un capricho: el
   `3x100Z6` del v4 son 300 m, más que la dosis entera de N1–N3. El esqueleto
   del molde dice «2–3 bloques» y abajo se usa el 2.
3. **El v1 conserva su cola en Z5 en los siete niveles**, con el mismo número
   de 50 que su tramo de apertura (así el trabajo total del v1 = dosis, como
   en el molde). Lo que encoge con la dosis es el número de 25.
4. **N1, N2 y N3 comparten dosis (250 m) pero no escalera.** Tres escaleras
   entrelazadas, como se hizo en carrera Z3 con N2/N3
   ([`cierre-columna-z3-mantenimiento.md`](cierre-columna-z3-mantenimiento.md)
   §3.5): N1 arranca más fragmentada (`8x25`), N3 es la más parecida al N4, y
   **ningún texto se repite** — ni dentro de un nivel ni entre niveles (el test
   lo comprueba sobre los 70).
5. **La dureza absoluta sube al bajar de nivel, y es correcto.** A 250 m, una
   pieza de 100 es el 40 % del total; a 900 m es el 11 %. Por eso el escalón
   de N1 va de 0,20 a 0,40 y el de N10 de 0,08 a 0,11. La FORMA es la misma
   (escalón en el v4 + meseta); lo que cambia es la escala, igual que el doc
   de carrera Z3 midió que «los totales pequeños comprimen la curva» (§3.4 de
   aquel cierre).
6. **La mecánica calculada de N1 sale `consolidacion`, no `densidad`.** Es la
   consecuencia aritmética del punto anterior y va declarada con el flag
   `mecanica_contradice` en su semántica, en vez de forzar la etiqueta.
7. **Piezas donde dudé**: el `1x50` suelto del v1 de N2, el `1x75` como remate
   (v8–v9 de N1/N2 y v10 de N4) —el 75 existe en el molde, en el v10 de N9—, y
   la acumulación de formas `100 + cola` en los tres niveles de 250 m, donde
   entre el tope de 100 y la dosis no cabe otra gramática. Se corrigen en la
   UI sin tocar el resto de la escalera.

## 7. Qué se escribió en BD

Sembrado el 2026-08-10 sobre los bloques 135–141, que estaban vacíos
(verificado antes de escribir: 0 `workouts` en los siete).

| Qué | Dónde |
|---|---|
| Los 70 peldaños, ya medidos (`measure_unit`, `zone_amount`, `recovery_amount`, `longest_bout`, `pieces`, `density`, `continuity`, `hardness`) | `workouts`, `source='llm_variation'`, `peldano_locked=false` |
| `progression_mechanic` + `hardness_span` | `workout_blocks` (calculados con `computeLadderMechanic`) |
| `progression_semantics` con las mismas diez claves que los bloques del entrenador | `workout_blocks` — `direccion='rotacion'`, `volumen_zona='constante'`, `origen='agente'`, confianza `alta` en N4–N7 y `media` en N1–N3 |
| `target_volume_meters` = total del v1 (zona + recuperación), la misma convención que N8–N10 (950/1050/1150) | `workout_blocks`: 350/450/450/550/600/750/850 |
| `zone_volume_seconds` de N1 y N2: 60 y 120 → **180** (el suelo de la gemela de carrera, §2) | `workout_blocks` |
| `target_duration_seconds`: 60·N → **NULL**, como en N8–N10 (la duración sale de la medida, no de un campo tecleado) | `workout_blocks` |

Reproducible con `scripts/seed-columna-nado-z6-mantenimiento.ts` (dry-run por
defecto, `--apply` para escribir; idempotente y aborta si encuentra material
del entrenador en las celdas).

**Para deshacerlo**: `delete from workouts where block_id between 135 and 141
and source = 'llm_variation'` y volver a poner en los siete bloques
`target_duration_seconds = 60 * nivel`, `zone_volume_seconds = 60 * nivel`,
`target_volume_meters = null`, `progression_mechanic = null`,
`hardness_span = null`, `progression_semantics = null`.

## Dudas para el entrenador (las gordas)

1. **El suelo de N1 y N2** (§2). La tabla declaraba 60 s y 120 s de Z6; van
   sembrados a 180 s / 250 m, que es lo que declara su columna gemela de
   carrera en esos mismos niveles. Si el 60 s era intencionado —un N1 que solo
   toca 3×25 de Z6 para mantener la velocidad—, esta columna se re-siembra
   entera a esa escala; pero entonces esos niveles tendrán tres o cuatro
   peldaños, no diez, porque a 75 m no hay diez formas distintas.
2. **N1, N2 y N3 con la misma dosis.** Sus dos columnas hermanas de nado Z6
   repiten la escalera *idéntica* en los niveles bajos (activar en N1–N4,
   progresión en N1–N3). Aquí van entrelazadas y distintas. Si prefiere que
   los tres niveles bajos compartan escalera literal, es borrar dos y
   duplicar la tercera.
3. **El descanso a nivel bajo.** Está acoplado al tamaño del bloque (R=100–150
   en N1–N3 frente a R=200–300 del molde), no calcado por posición. Para Z6 es
   descanso completo igualmente, pero si prefiere el calco literal del molde
   es un campo por fila.

## 8. Revisión posterior (2026-08-10) — dos peldaños sustituidos

Repasada la columna ya sembrada, con las métricas leídas de BD y no del
módulo. La integridad salió limpia (los 70 textos con el mismo md5 que el
repo, la `structure` de cada uno cuadrando con sus propias métricas al
recorrerla en SQL, el molde intacto), pero la lectura de entrenador encontró
dos peldaños que valía la pena cambiar. Ya están sustituidos aquí, en BD y en
las tablas del §4:

1. **N3 v8 era un paso atrás.** Decía
   `2x(1x100Z6 C/2’15 + 1x25Z6 C/45")R=200Z1`, que es EXACTAMENTE el v6 con el
   macro-descanso subido de 150 a 200: mismo trabajo, más descanso → el
   peldaño 8 salía más fácil que el 6. En el molde el descanso también crece
   al final (200→300), pero allí crece **también el bloque** (1×100 → 2×100) y
   el peldaño sí endurece. Ahora dice
   `1x100Z6 C/2’15 + 1x50Z6 C/1’30 R=150Z1 + 2x50Z6 C/1’30`: mismos 250 m, el
   bloque pasa de 125 a 150 y el descanso vuelve a 150 (ratio 1,60 → 0,60).
2. **N6 v6 se quedaba corto de volumen.** Con `2x25` por bloque medía 450 m
   contra los 500 de la celda (−10 %, el borde de la tolerancia) y dejaba el
   ratio de descanso en 1,33. Con `3x25` mide 525, que es el mismo total que
   sus vecinos v3 y v7, y el ratio baja a 1,14.

**Lo que se deja como está, a propósito.** Cuatro peldaños siguen por encima
del techo de recuperación del molde (1,20 de recuperación por metro de
trabajo): N6 v8 (1,33), N4 v8 (1,29) y los v1 de N2 y N3 (1,25). Los dos
primeros son series de `Nx(100 + …)` con el `R=200`/`R=150` del entrenador y
un bloque más pequeño que el suyo; corregir el ratio significaría **añadir
trabajo a una sesión cuyo objetivo es mantenimiento**, que es peor remedio que
la enfermedad — en tiempo real esos peldaños dan 1:2,6 de trabajo:descanso,
por encima del mínimo de 1:2 que pide la doctrina de Z6. Los dos v1 tienen el
ratio inflado por construcción: son el peldaño de zona mixta, su Z6 está
adrede por debajo de la dosis y la cola en Z5 cuenta como recuperación.

**Sobre el descanso, para que conste**: la relación 1:2 de Z6 la sostienen los
`R=…Z1` entre bloques, no los `C/`. Contando en tiempo (y no en metros, que
engaña porque el Z1 se nada mucho más lento), los peldaños caen entre 1:1,7 y
1:2,1. Los `C/` por sí solos van entre 1:0,6 y 1:1,4 — son ritmo de salida,
no recuperación.
