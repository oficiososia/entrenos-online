# Cierre de la columna natación Z6 · mantenimiento (bloques 135–141)

> **Qué es esto.** La familia "Mantenimiento · Natación Z6" tenía los diez
> niveles creados pero solo **tres con escalera**: N8, N9 y N10 (bloques 142,
> 143 y 144), diez peldaños cada uno, mano del entrenador. Los siete de abajo
> —N1 a N7, bloques 135–141— estaban **vacíos del todo**: cero `workouts`, sin
> `structure`, sin `progression_semantics`. En la hoja del catálogo salían como
> «7 niveles sin variantes». Este doc cierra la columna con 58 peldaños nuevos,
> calcados de molde del entrenador y no extrapolados de principios.
>
> **Son dos moldes, no uno** (§10). De N3 arriba, donde la dosis da para la
> gramática entera, se calca la propia columna (N8/N9/N10): diez peldaños. En
> N1 y N2 —75 y 150 m de Z6— esa gramática no cabe, y se calca el molde que el
> entrenador ya tiene escrito para «zona dura, mantenimiento, dosis diminuta»,
> `natación × Z8 × mantenimiento`: rampas de tres y cinco peldaños ordenadas
> por longitud de pieza. 3 + 5 + 10·5 = 58.
>
> **Verificación**: ninguna cifra de las tablas está estimada. Los 58 peldaños
> se parsean con `lib/workouts/parser` y se miden con `lib/workouts/hardness`
> en `lib/library/columna-nado-z6-mantenimiento.test.ts`, que corre en cada
> `npm test`. Resultado: 58/58 `parsed`, 58/58 con la pieza más larga en el
> tope de 100 m o por debajo, cero series de ≥30 repeticiones, escalón de
> dureza en el v4 en los cinco niveles de molde, rampa monótona en los dos de
> rampa corta, y ni un texto repetido en toda la columna.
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

Cuatro invariantes duros. El primero vale para los 58 peldaños nuevos; los
otros tres son la firma de ESTA gramática y se le exigen a los cinco niveles
que la calcan (N3–N7), no a las dos rampas cortas del §10 — a 75 m no hay v4 en
el que poner un escalón:

1. **Ninguna pieza pasa de 100 m.** Es el tope medido de nado Z6 en la
   doctrina ([`doctrina-escalera.md`](doctrina-escalera.md) §2.1), y es lo que
   explica que a esta escala la columna **no remate en continuo**: con 700 m de
   dosis y un tope de 100, el continuo no cabe. (Abajo del todo sí cabe: la
   dosis entera de N1 son 75 m y su último peldaño es una sola pieza. El tope
   no se rompe — es que la dosis pasa por debajo de él.)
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
| N1 | 60 | 1,313 m/s | 79 | **75** |
| N2 | 120 | 1,333 m/s | 160 | **150** |
| N3 | 180 | 1,354 m/s | 244 | **250** |
| N4 | 240 | 1,375 m/s | 330 | **350** |
| N5 | 300 | 1,396 m/s | 419 | **400** |
| N6 | 360 | 1,417 m/s | 510 | **500** |
| N7 | 420 | 1,438 m/s | 604 | **600** |
| N8–N10 | 480/540/600 | 1,458–1,500 | — | 700/800/900 (suyos) |

**Los dos números que dudé, y cómo se cerraron.** N1 y N2 declaran 60 s y 120 s
—75 y 150 m de Z6— y a ese tamaño **no caben diez peldaños distintos** con
combos de 25/50/100 en dos bloques. La primera siembra (2026-08-10) leyó eso
como un hueco de la tabla y les puso el suelo de la columna **gemela de
carrera** (carrera × Z6 × mantenimiento), que en esos mismos niveles dice
`180, 180, 180, …`: N1 = N2 = 180 s = 250 m.

**El entrenador lo corrigió el 2026-08-11: el 60 s era intencionado** — «N1
hace 3×25». La dosis declarada es la buena y los suelos prestados se
retiraron. Lo que no cabía no era la dosis: era el molde. Ver §10, que es
donde N1 y N2 pasan a tener su propia forma de escalera.

## 3. Los ritmos de salida: calcados de la hermana, nivel a nivel

Los `C/…` no se han inventado ni interpolado del molde: salen de la columna
**hermana `natación × Z6 × desarrollo_activar`** (bloques 105–111), que sí
tiene los diez niveles escritos. Misma disciplina, misma zona, mismo nivel,
otro objetivo — la coordenada nº 1 de la ley del detector.

| Niveles | 100 | 50 | 25 | 75 (interpolado) |
|---|---|---|---|---|
| N1–N4 | `C/2’15` | `C/1’30` | `C/45"` | `C/2’` (proporción: 1’52) |
| N5–N6 | `C/2’` | `C/1’15` | `C/40"` | `C/1’40` (proporción: 1’37) |
| N7 | `C/1’50` | `C/1’` | `C/30"` | `C/1’25` |

El 75 no está en la tabla de la hermana —el entrenador casi no usa esa
distancia en esta familia— y va interpolado **hacia arriba**: más descanso del
que daría la proporción pura, porque quedarse corto de salida en Z6 convierte
la serie en Z4 de mala calidad. Validado por el entrenador el 2026-08-11, al
hilo del §10 (donde el 75 deja de ser un remate ocasional y pasa a ser un
peldaño entero en N1 y N2).

(El N7 de la hermana ya usa los mismos ritmos que el N8 del molde: la columna
enlaza sin salto.)

## 4. Los peldaños, medidos

`Z6` = metros en zona · `Rec` = fuera de zona (descansos Z1 + la cola Z5 del
v1) · `Pieza` = tramo continuo más largo · `Dureza` = medida con
`measureHardness`.


#### N1 — 75 m de Z6 (bloque) · rampa corta

Sin descansos entre medias: la dosis entera es una sola tanda, igual que en el
molde de Z8. Las tres longitudes de pieza que caben en 75 m, en orden.

| # | Peldaño | Z6 | Rec | Pieza | Piezas | Dureza |
|---|---|---|---|---|---|---|
| 1 | `3x25Z6 C/45"` | 75 | 0 | 25 | 3 | 0.333 |
| 2 | `1x50Z6 C/1’30 + 1x25Z6 C/45"` | 75 | 0 | 50 | 2 | 0.667 |
| 3 | `1x75Z6 C/2’` | 75 | 0 | 75 | 1 | 1.000 |

El v1 es literalmente el «N1 hace 3×25» del entrenador, y el v3 el único
peldaño continuo de toda la columna: a 75 m la dosis entera **sí** cabe en una
pieza, así que aquí la dirección `hacia_continuo` llega hasta el final.

#### N2 — 150 m de Z6 (bloque) · rampa corta

| # | Peldaño | Z6 | Rec | Pieza | Piezas | Dureza |
|---|---|---|---|---|---|---|
| 1 | `6x25Z6 C/45"` | 150 | 0 | 25 | 6 | 0.167 |
| 2 | `3x50Z6 C/1’30` | 150 | 0 | 50 | 3 | 0.333 |
| 3 | `2x75Z6 C/2’` | 150 | 0 | 75 | 2 | 0.500 |
| 4 | `1x100Z6 C/2’15 + 2x25Z6 C/45"` | 150 | 0 | 100 | 3 | 0.667 |
| 5 | `1x100Z6 C/2’15 + 1x50Z6 C/1’30` | 150 | 0 | 100 | 2 | 0.667 |

Los dos primeros peldaños son el calco literal del molde de Z8 —`6x25` y
`3x50` a volumen fijo— y miden su misma dureza (0,167 y 0,333). N2 no remata
en continuo porque 150 > 100: se queda a un paso, con el 100 y una cola.

#### N3 — 250 m de Z6 (bloque) · molde

La dosis más pequeña en la que todavía cabe la gramática entera. Fue la
escalera compartida de N1–N3 (§9) hasta que el §10 devolvió a N1 y N2 su dosis
declarada; se queda en el único nivel cuya dosis siempre fue la suya.

| # | Peldaño | Z6 | Rec | Pieza | Piezas | Dureza |
|---|---|---|---|---|---|---|
| 1 | `2x50Z6 C/1’30 R=100Z1 + 4x25Z6 C/45" R=100Z1 + 1x50Z5 C/1’30` | 200 | 250 | 50 | 6 | 0.250 |
| 2 | `2x(1x50Z6 C/1’30 + 3x25Z6 C/45")R=100Z1` | 250 | 200 | 50 | 8 | 0.200 |
| 3 | `2x(2x50Z6 C/1’30 + 1x25Z6 C/45")R=100Z1` | 250 | 200 | 50 | 6 | 0.200 |
| 4 | `1x100Z6 C/2’15 R=100Z1 + 2x50Z6 C/1’30 R=100Z1 + 2x25Z6 C/45"` | 250 | 200 | 100 | 5 | 0.400 |
| 5 | `2x50Z6 C/1’30 R=100Z1 + 1x100Z6 C/2’15 R=100Z1 + 2x25Z6 C/45"` | 250 | 200 | 100 | 5 | 0.400 |
| 6 | `2x(1x100Z6 C/2’15 + 1x25Z6 C/45")R=100Z1` | 250 | 200 | 100 | 4 | 0.400 |
| 7 | `1x100Z6 C/2’15 + 1x50Z6 C/1’30 + 2x25Z6 C/45" R=100Z1 + 1x50Z6 C/1’30` | 250 | 100 | 100 | 5 | 0.400 |
| 8 | `1x100Z6 C/2’15 + 1x50Z6 C/1’30 R=100Z1 + 2x50Z6 C/1’30` | 250 | 100 | 100 | 4 | 0.400 |
| 9 | `2x100Z6 C/2’15 R=150Z1 + 2x25Z6 C/45"` | 250 | 150 | 100 | 4 | 0.400 |
| 10 | `2x100Z6 C/2’15 R=150Z1 + 1x50Z6 C/1’30` | 250 | 150 | 100 | 3 | 0.400 |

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

La señal determinista (`corr(variation_index, …)`) pone los cinco niveles de
molde dentro de la banda de los tres del entrenador — no es un parecido de
vista:

| | N3 | N4 | N5 | N6 | N7 | **N8** | **N9** | **N10** |
|---|---|---|---|---|---|---|---|---|
| lin. dureza | 0,77 | 0,74 | 0,75 | 0,77 | 0,75 | **0,67** | **0,73** | **0,71** |
| lin. volumen | 0,52 | 0,52 | 0,52 | 0,29 | 0,52 | **0,69** | **0,49** | **0,52** |
| mecánica | mixta | mixta | mixta | mixta | **densidad** | **densidad** | **densidad** | **densidad** |

**N1 y N2 no salen en esa tabla, y es la prueba de que son otra cosa** — se les
mide contra su propio molde, no contra este:

| | N1 | N2 |
|---|---|---|
| lin. dureza | 1,00 | 0,97 |
| lin. volumen | — (constante exacto: no hay varianza que correlacionar) | — |
| mecánica | `consolidacion` | `consolidacion` |

Que la mecánica calculada salga `consolidacion` en las dos **no es un
accidente que haya que declarar con un flag**: es la traducción literal de
`direccion: 'hacia_continuo'`. En una rampa corta el volumen está clavado y lo
único que se mueve es la continuidad —las piezas se funden—, que es
exactamente lo que `classifyProgressionMechanic` llama consolidación. En la
primera siembra, con N1 forzado al molde a 250 m, esa misma etiqueta salía
`consolidacion` por accidente aritmético y hubo que taparla con
`mecanica_contradice` (§6.6). Ahora la etiqueta y la intención coinciden solas.

## 6. Decisiones al escalar (y dónde dudé)

1. **La gramática se calca entera de N5 a N7**, donde la dosis da para los
   tres bloques del molde. El N7 es el calco literal: es la fórmula de N8 con
   K=3 (D = 300 + 100·3 = 600), incluidos los `12x25` del v1 y el `2x(3x100)`
   del v10.
2. **De N4 hacia abajo, los tres bloques pasan a dos.** No es un capricho: el
   `3x100Z6` del v4 son 300 m, más que la dosis entera de N3. El esqueleto del
   molde dice «2–3 bloques» y abajo se usa el 2. **Por debajo de N3 no quedan
   bloques que quitar**, y ahí es donde el molde deja de aplicar del todo: es
   el §10.
3. **El v1 conserva su cola en Z5 en los cinco niveles de molde**, con el
   mismo número de 50 que su tramo de apertura (así el trabajo total del v1 =
   dosis, como en el molde). Lo que encoge con la dosis es el número de 25.
   Las rampas cortas no tienen peldaño de zona mixta: a esa dosis, gastar un
   tercio del trabajo en Z5 dejaría la celda sin Z6 que mantener.
4. ~~**N1, N2 y N3 comparten la escalera LITERAL**~~ — **superado por el §10.**
   Fue cierto mientras los tres niveles estaban a 250 m: con la misma dosis y
   los mismos ritmos de salida no había nada que distinguiera un nivel de
   otro, y tres escaleras distintas habrían sido diferenciación fingida. Al
   devolverle a N1 y N2 su dosis declarada (75 y 150 m) sí hay algo que los
   distingue —el tamaño— y cada uno recupera su escalera. El flag
   `serie_identica_niveles` se retira. La escalera unificada sobrevive en N3,
   que es de donde salió su v1.
5. **La dureza absoluta sube al bajar de nivel, y es correcto.** A 250 m, una
   pieza de 100 es el 40 % del total; a 900 m es el 11 %. Por eso el escalón
   de N1 va de 0,20 a 0,40 y el de N10 de 0,08 a 0,11. La FORMA es la misma
   (escalón en el v4 + meseta); lo que cambia es la escala, igual que el doc
   de carrera Z3 midió que «los totales pequeños comprimen la curva» (§3.4 de
   aquel cierre). **Llevado al extremo, ese mismo hecho es lo que rompe el
   molde en N1 y N2**: cuando una sola pieza de 100 se lleva el 67 % de la
   celda (N2) o directamente no cabe en ella (N1), ya no hay curva que
   comprimir. Ver §10.
6. ~~**La mecánica calculada de N1 sale `consolidacion`, no `densidad`**~~ —
   **superado dos veces.** El flag `mecanica_contradice` se retiró en el §9,
   cuando N1 pasó a `mixta` con la escalera unificada. Hoy N1 vuelve a salir
   `consolidacion`, pero ya no contradice nada: es lo que debe salir de una
   rampa `hacia_continuo` (§5).
7. **Piezas donde dudé**: el `1x75` como remate (v10 de N4, v9 de N5) —el 75
   existe en el molde, en el v10 de N9— y la acumulación de formas
   `100 + cola` en N3, donde entre el tope de 100 y la dosis no cabe otra
   gramática. Se corrigen en la UI sin tocar el resto de la escalera. (El
   `1x50` suelto del v1 de la vieja N2 ya no existe: ese nivel se reescribió
   entero en el §10.)

## 7. Qué se escribió en BD

Sembrado el 2026-08-10 sobre los bloques 135–141, que estaban vacíos
(verificado antes de escribir: 0 `workouts` en los siete), y corregido después
por el §8, el §9 y el §10. **La tabla es el estado de HOY**, no el de la
primera pasada.

| Qué | Dónde |
|---|---|
| Los 58 peldaños, ya medidos (`measure_unit`, `zone_amount`, `recovery_amount`, `longest_bout`, `pieces`, `density`, `continuity`, `hardness`) | `workouts`, `source='llm_variation'`, `peldano_locked=false` |
| `progression_mechanic` + `hardness_span` | `workout_blocks` (calculados con `computeLadderMechanic`): `consolidacion` en N1–N2, `mixta` en N3–N6, `densidad` en N7 |
| `progression_semantics` con las mismas diez claves que los bloques del entrenador | `workout_blocks` — `volumen_zona='constante'` y `origen='agente'` en los siete; `direccion='rotacion'` en N3–N7 y **`'hacia_continuo'` en N1–N2**; confianza `alta` en N4–N7 y `media` en N1–N3 |
| `target_volume_meters` = total del v1 (zona + recuperación), la misma convención que N8–N10 (950/1050/1150) | `workout_blocks`: **75/150**/450/550/600/750/850 (N1 y N2 no llevan descanso: su objetivo *es* su dosis) |
| `zone_volume_seconds` = lo que declara la tabla del entrenador, 60·N, **sin suelos prestados** (§10) | `workout_blocks`: 60/120/180/240/300/360/420 |
| `target_duration_seconds`: 60·N → **NULL**, como en N8–N10 (la duración sale de la medida, no de un campo tecleado) | `workout_blocks` |

Reproducible con `scripts/seed-columna-nado-z6-mantenimiento.ts` (dry-run por
defecto, `--apply` para escribir). El script es **convergente**, no solo
idempotente: deja los siete bloques exactamente como los describe
`lib/library/columna-nado-z6-mantenimiento.ts` —borra lo que sobra, reinserta
lo que cambió de texto, deja quieto lo que ya coincide— y aborta si encuentra
material del entrenador en las celdas. Lo único que no toca es
`progression_semantics`: es prosa con criterio, no se deriva de ninguna
medida, y va a mano.

**Para deshacerlo**: `delete from workouts where block_id between 135 and 141
and source = 'llm_variation'` y volver a poner en los siete bloques
`target_duration_seconds = 60 * nivel`, `zone_volume_seconds = 60 * nivel`,
`target_volume_meters = null`, `progression_mechanic = null`,
`hardness_span = null`, `progression_semantics = null`.

## Dudas para el entrenador (las gordas)

1. ~~**El suelo de N1 y N2**~~ — **CERRADA el 2026-08-11 (§10).** El 60 s era
   intencionado: «N1 hace 3×25». Los suelos prestados se retiraron y esos dos
   niveles se reescribieron a su escala, con tres y cinco peldaños. Fue
   exactamente el desenlace que esta duda anticipaba.
2. ~~**N1, N2 y N3 con la misma dosis**~~ — **CERRADA dos veces.** Primero el
   §9 (2026-08-10): los tres comparten escalera literal. Después el §10, que
   al devolverles la dosis declarada deshizo la premisa —ya no tienen la misma
   dosis— y con ella el reparto: la escalera unificada se queda solo en N3.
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

## 9. Unificación de N1–N3 (2026-08-10)

El entrenador cierra la duda 2: los tres niveles de 250 m **comparten escalera
literal**. Se sustituyen las tres escaleras entrelazadas por una sola,
replicada en los bloques 135, 136 y 137, y las tres celdas ganan el flag
`serie_identica_niveles`.

La escalera que queda no es ninguna de las tres anteriores: es el peldaño que
mejor calcaba su posición del molde en cada índice —v1 de la vieja N3 (tres
tramos 50 → 25 → cola Z5, la forma del molde), v2 de la vieja N2 (bloques
`2x(50s + 25s)`, con los 50 abriendo como en el molde), v3–v7 y v10 de la vieja
N1 (son las que conservan el agrupado `Nx(…)R=` y el sándwich del v5), v8 el
que sustituyó la revisión del §8, y v9 el remate `2x100 + cola de 25` que es
literalmente el v9 del molde a escala de dos bloques.

Efecto medido: el macro-descanso queda constante en 100 hasta el v8 y sube a
150 en v9–v10 — la misma forma que el molde (constante en el medio, un escalón
al final) — y ningún peldaño se pasa ya del techo de recuperación en estos tres
niveles. La mecánica calculada de N1 deja de ser `consolidacion` y pasa a
`mixta` como sus dos hermanas, así que el flag `mecanica_contradice` se retira.

Quedan 50 textos distintos en la columna: 10 compartidos por N1–N3 y 10 por
cada nivel de N4 a N7. *(Estado a 2026-08-10. El §10 lo deshace al día
siguiente: N1 y N2 recuperan su dosis y dejan de compartir escalera.)*

## 10. N1 y N2 vuelven a su dosis, y con ella a otro molde (2026-08-11)

El entrenador cierra la **duda 1**, la única decisión de este cierre que no
salía de un dato suyo:

> «N1 hace 3×25.»

Con eso se cae el suelo prestado de la columna gemela de carrera (§2). Los 60 s
y 120 s declarados de N1 y N2 **eran intencionados**: no son un hueco de la
tabla, son la dosis. N1 = 75 m de Z6, N2 = 150 m.

### 10.1 Lo que se rompe al restituir la dosis

La dosis no cabía en el molde, y esa era exactamente la razón por la que la
primera pasada la había cambiado. Restituirla obliga a decidir qué se rompe:

* Un `3x100Z6` son 300 m — **cuatro veces** la dosis entera de N1.
* En N1 el 100 **ni siquiera entra**: la dosis entera son 75 m. En N2 entra,
  pero se come el 67 % de la celda de una sentada.
* Las tres piezas de la firma (25 / 50 / 100), el escalón del v4, el
  macro-descanso que sube y el v1 de zona mixta necesitan sitio los cuatro. A
  75 m no hay sitio para ninguno.

Estirar el molde hasta aquí solo se puede hacer de una forma: repartiendo 75 m
de diez maneras «distintas» que en realidad son la misma. Eso es literalmente
la «fila degenerada casi idéntica» contra la que avisa la ley del detector, y
es lo que la duda 1 ya anticipaba —«esos niveles tendrán tres o cuatro
peldaños, no diez»—.

### 10.2 No se encoge el molde: se calca OTRO

La doctrina no dice «calca N8–N10»; dice **«si existe molde de Borja para esa
mecánica, se CALCA, no se extrapola de principios»**
([`doctrina-escalera.md`](doctrina-escalera.md) §5.bis). La mecánica de aquí no
es «nado Z6 mantenimiento a 700 m»: es **zona dura, objetivo mantenimiento,
dosis diminuta**. Y de esa el entrenador tiene molde escrito, en otra columna:

**`natación × Z8 × mantenimiento`** (bloques 261–266, N5–N10). Cada celda tiene
**tres** peldaños escritos —`vi1`–`vi3`—, a volumen fijo, ordenados por longitud
de pieza y sin descansos entre medias:

| # | Peldaño del entrenador | Pieza | Dureza |
|---|---|---|---|
| 1 | `6x25 c/1’` | 25 | 0,167 |
| 2 | `3x50 c/2` | 50 | 0,333 |
| 3 | `3x75 c/3` | 75 | 0,500 |

Los dos primeros peldaños de N2 miden **0,167 y 0,333**: los mismos números.
No es un parecido de vista — es el mismo molde a la misma escala.

*De dónde sale este dato, para que se pueda auditar sin abrir la BD*:
[`informe-peldanos-unicos.md`](informe-peldanos-unicos.md) §6 censa esos seis
bloques con sus tres filas y observa que **el `vi3` ya toca el tope de zona
(75 m)** — que es justo la razón por la que la columna se queda en tres y no
sigue; y [`semantica-catalogo-completo.md`](semantica-catalogo-completo.md) §1
los clasifica como «parciales, fuera de alcance», que es de donde sale que
**no lleven `progression_semantics`** (§10.3.2).

Un matiz honesto: esa columna del entrenador está ella misma incompleta, y el
informe sugiere que sus tres filas quizá deban renumerarse a `vi8`–`vi10` el
día que se cierre. Lo que se calca aquí no es su numeración —que está en
duda— sino **su gramática**: volumen clavado, piezas que se funden, sin
descansos entre medias. Eso no depende de en qué índice acaben.

Su eje es el que el contrato de la semántica llama
`direccion: 'hacia_continuo'` — «se funden las piezas… remata en el seguido» —
y no `'rotacion'`, que es el del molde grande. Por eso las dos rampas declaran
`hacia_continuo` en su `progression_semantics` (§7) mientras N3–N7 siguen en
`rotacion`: **son dos escaleras con ejes distintos dentro de la misma
columna**, y ahora la semántica lo dice en voz alta en vez de fingir que la
columna es homogénea.

### 10.3 Las dos cosas en que las rampas se apartan de ese molde

1. **El 100.** El molde de Z8 remata en 75 porque en velocidad pura no se nadan
   piezas más largas. En Z6 el tope de la doctrina es 100 y esta columna lo usa
   en todos sus niveles, así que **donde cabe, la rampa llega hasta él**: N2 lo
   alcanza en su v4. En N1 no cabe (100 > 75) y la rampa remata en el 75, que
   allí es el continuo de verdad.
2. **El volumen.** El tercer peldaño del entrenador (`3x75` = 225 m sobre una
   celda de 150) se pasa un 50 %. Ese material no lleva
   `progression_semantics`, y esta columna sí: declara `volumen_zona:
   'constante'` en los tres bloques del entrenador. **Manda lo declarado**,
   así que aquí los peldaños miden la dosis EXACTA — 75 y 150, sin desviación.

### 10.4 Por qué tres y cinco peldaños, y no cuatro ni diez

No es una elección de gusto, y por eso está en la ley y no en la prosa. Las
longitudes de pieza legales de una dosis son los múltiplos de 25 hasta el menor
entre el tope de zona (100) y la dosis entera. Eso es `legalBoutLengths()` en
`lib/library/nado-z6-ladder-law.ts`, y es lo que fija el censo de peldaños
REALES que tiene un nivel:

* **75 m** → 25, 50, 75. Tres. El 100 no cabe.
* **150 m** → 25, 50, 75, 100. Cuatro… y un quinto, porque a 150 m el 100 admite
  dos colas distintas (`+2x25` y `+1x50`) que son formas de verdad, no relleno.

La ley `checkShortRampLaw` exige que la rampa **agote** esas longitudes: ni una
menos —sería dejarse un peldaño que existe— ni una inventada. Y exige lo que
hace honesta a una rampa de tres frente a una de diez con relleno: volumen
exacto en todos (el eje es la longitud; si además se moviera el volumen, el
peldaño subiría por dos sitios a la vez) y pieza y dureza que **solo crecen**,
que es lo que significa fundirse hacia el continuo.

`checkLadderLaw` reparte según `shape`: lo común a toda escalera de nado Z6
—tope de 100, menos de 30 repeticiones, ni un texto repetido— se comprueba en
las dos formas; la firma del molde (escalón en el v4, macro-descanso que sube,
mínimo de tres piezas) solo se le exige a `molde`, porque exigírsela a una
rampa de tres sería pedirle que fuera otra cosa.

### 10.5 Qué cambia en el repo y en BD

| | Antes (§9) | Ahora |
|---|---|---|
| Peldaños de la columna | 70 (10×7) | **58** (3 + 5 + 10×5) |
| Textos distintos | 50 | **58** — ya no hay ninguno compartido |
| Dosis N1 / N2 | 250 / 250 m (suelo prestado) | **75 / 150 m** (declarada) |
| `zone_volume_seconds` N1 / N2 | 180 / 180 | **60 / 120** |
| `target_volume_meters` N1 / N2 | 450 / 450 | **75 / 150** |
| Mecánica N1 / N2 | `mixta` / `mixta` | **`consolidacion`** en las dos |
| `direccion` N1 / N2 | `rotacion` | **`hacia_continuo`** |
| Flags | `serie_identica_niveles` en N1–N3 | **retirado** (ya no comparten nada) |

Los bloques 142/143/144 siguen sin tocarse, y N3–N7 no cambian ni un carácter:
la corrección es quirúrgica sobre los dos niveles cuya dosis estaba prestada.

**El script se vuelve convergente.** Hasta hoy solo era idempotente: saltaba
los índices ocupados y avisaba de los conflictos sin pisarlos, que es lo
correcto cuando siembras celdas vacías por primera vez. Pero esta columna se ha
corregido ya tres veces sobre lo sembrado (§8, §9 y este §10) y cada corrección
se aplicaba a mano en SQL — que es justo como acaba desincronizándose el repo
de la BD. Ahora `scripts/seed-columna-nado-z6-mantenimiento.ts` deja los siete
bloques **exactamente** como los describe el módulo: borra los peldaños que
sobran (N1 pasa de 10 a 3: hay siete que barrer), reinserta los que cambiaron
de texto, deja quietos los que ya coinciden, y recalcula por bloque la
mecánica, la dosis declarada y el volumen objetivo. Correr dos veces seguidas
no escribe nada la segunda vez. Sigue abortando si encuentra material del
entrenador, y sigue sin tocar `progression_semantics` — esa es la parte que va
a mano, y lo que hay que escribirle está en la tabla de arriba.
