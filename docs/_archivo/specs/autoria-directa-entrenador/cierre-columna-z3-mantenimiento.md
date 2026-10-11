# Cierre de la columna carrera Z3 · mantenimiento (bloques 11–17 y 19)

> **Qué es esto.** La columna carrera Z3 · "Mantenimiento" estaba **sin
> desarrollar**: N1–N7 y N9 tenían solo la foto final del coach (`3000Z3` …
> `10000Z3`, un único entreno por bloque, en `variation_index=10`), N8 tenía
> la escalera bendecida en julio (bloque 18, 18×500→9000) y N10 está a medio
> cerrar (doctrina en obras — sobre fijo en minutos, ver §4). Es la repetición
> exacta de la receta que cerró la columna hermana
> ([`cierre-columna-z3-activar.md`](cierre-columna-z3-activar.md), autorizada
> por el coach como respuesta a Q1 de
> [`semantica-progresiones-piloto.md`](../../../specs/autoria-directa-entrenador/semantica-progresiones-piloto.md),
> 2026-08-04), pero con el molde de ESTA columna: el bloque 18. Este doc
> propone los peldaños 1–9 de los 8 niveles huérfanos (72 entrenos); la
> siembra la hace
> [`scripts/seed-columna-z3-mantenimiento.ts`](../../../../scripts/seed-columna-z3-mantenimiento.ts)
> (dry-run por defecto). **Nada de esto pisa material del coach**: las fotos
> del peldaño 10 no se tocan, b18 y b20 no se tocan, y el coach corrige en la
> UI.
>
> **Verificación**: cada peldaño propuesto se parseó con
> `lib/workouts/parser` y se midió con `lib/workouts/hardness`
> (`measureHardness`) — la dureza de las tablas es **medida, no estimada**.
> Resultado: 72/72 `parsed`, volumen dentro de ±3% (peor caso +1,25 %),
> máximo 20 repeticiones, dureza estrictamente monótona y pieza larga
> creciente en los 8 niveles. El propio script de siembra repite estas
> comprobaciones en cada dry-run.

## 1. El molde extraído del b18 (bloque 18, 36′, 9.000 m)

Leído de BD (workouts 2714–2722 + foto 2146), no de memoria:

1. **El volumen no se mueve**: 9.000 m Z3 exactos en los 10 peldaños — b18
   no necesita ni una cola porque todas sus piezas dividen el total; lo que
   progresa es la FORMA — `hacia_continuo · constante` en el contrato del
   piloto.
2. **Se funden las piezas**: 18×500 → 15×600 → 12×750 → 10×900 → 9×1000 →
   6×1500 → 5×1800 → 3×3000 → 2×4500 → 9.000 del tirón; la pieza crece
   ×1,1–×1,5 por peldaño con un ×2 final (4500→9000). En los niveles donde
   la fracción no divide el total, se aplica la **regla de la cola** de la
   receta activar (§3.2): pieza redonda + cola redonda que cuadra.
3. **El descanso crece CON la pieza hasta un PICO de 2′20″ en el p9**:
   20″→25″→30″→35″→40″→1′→1′10″→1′40″→2′20″, siempre `Z1`, **sin desplome**
   antes del continuo — la firma de mantenimiento (la hermana activar hace
   lo contrario: desploma a 1′ en el p9, justo antes del seguido).
4. **El remate es SIMÉTRICO en piezas iguales**: p8 = 3×3000 (tercios
   puros), p9 = 2×4500 (mitades) — nunca dos trozos asimétricos (`12000+7000`
   es gramática de la columna activar, aquí no existe).
5. **Dureza medida** = continuidad (pieza más larga / total): 0,056 → 0,067
   → 0,083 → 0,100 → 0,111 → 0,167 → 0,200 → 0,333 → 0,500 → 1,0. Curva
   convexa con los saltos gordos al final (tercios → mitades → continuo).

## 2. Los peldaños propuestos (dureza medida con el parser del repo)

La foto de cada nivel **ya está en `variation_index=10`** en los 8 bloques
(workouts 1440, 1532, 1633, 1736, 1839, 1942, 2043, 2249 — todos `source`
NULL): no hay nada que recolocar y el script lo re-verifica y aborta si no
fuera así. Se proponen los índices 1–9, `source='llm_variation'`.

Rima con el molde (máx |Δ dureza| por posición frente a la curva del §1.5):
N1 0,100 · N2 0,175 · N3 0,208 · N4 0,040 · N5 0,056 · N6 0,095 · N7 0,051 ·
N9 0,033. Seis de las ocho curvas riman claramente con b18 y no con la
hermana activar (contra ella: 0,13–0,23). En los dos niveles de 4.000 m
(N2/N3) la métrica cruda queda casi empatada (0,175 vs 0,164 y 0,208 vs
0,217): el total pequeño comprime la curva hacia arriba (ver §3.4) y el
número deja de discriminar — la FIRMA, en cambio, es inequívoca en los 8:
remate 2×(mitad) simétrico, descanso en pico 2′20″ en p9 y ninguna pareja
asimétrica.

#### N1 (bloque 11, foto 3.000 m, 16′)

| # | Peldaño | Volumen | Dureza medida |
|---|---|---|---|
| 1 | `15x200Z3 r=20"Z1` | 3000 m | 0.067 |
| 2 | `10x300Z3 r=25"Z1` | 3000 m | 0.100 |
| 3 | `7x400Z3 r=30"Z1 +200Z3` | 3000 m | 0.133 |
| 4 | `6x500Z3 r=35"Z1` | 3000 m | 0.167 |
| 5 | `5x600Z3 r=40"Z1` | 3000 m | 0.200 |
| 6 | `4x750Z3 r=1’Z1` | 3000 m | 0.250 |
| 7 | `3x900Z3 r=1’10"Z1 +300Z3` | 3000 m | 0.300 |
| 8 | `3x1000Z3 r=1’40"Z1` | 3000 m | 0.333 |
| 9 | `2x1500Z3 r=2’20"Z1` | 3000 m | 0.500 |
| 10 | `3000Z3` — **foto del coach** | 3000 m | 1.000 |

#### N2 (bloque 12, foto 4.000 m, 16′)

| # | Peldaño | Volumen | Dureza medida |
|---|---|---|---|
| 1 | `10x400Z3 r=20"Z1` | 4000 m | 0.100 |
| 2 | `8x500Z3 r=25"Z1` | 4000 m | 0.125 |
| 3 | `6x600Z3 r=30"Z1 +400Z3` | 4000 m | 0.150 |
| 4 | `5x800Z3 r=35"Z1` | 4000 m | 0.200 |
| 5 | `4x1000Z3 r=40"Z1` | 4000 m | 0.250 |
| 6 | `3x1200Z3 r=1’Z1 +400Z3` | 4000 m | 0.300 |
| 7 | `2x1500Z3 r=1’10"Z1 +1000Z3` | 4000 m | 0.375 |
| 8 | `2x1800Z3 r=1’40"Z1 +400Z3` | 4000 m | 0.450 |
| 9 | `2x2000Z3 r=2’20"Z1` | 4000 m | 0.500 |
| 10 | `4000Z3` — **foto del coach** | 4000 m | 1.000 |

#### N3 (bloque 13, foto 4.000 m, 16′)

| # | Peldaño | Volumen | Dureza medida |
|---|---|---|---|
| 1 | `8x500Z3 r=20"Z1` | 4000 m | 0.125 |
| 2 | `5x700Z3 r=25"Z1 +500Z3` | 4000 m | 0.175 |
| 3 | `4x900Z3 r=30"Z1 +400Z3` | 4000 m | 0.225 |
| 4 | `3x1100Z3 r=35"Z1 +700Z3` | 4000 m | 0.275 |
| 5 | `3x1200Z3 r=40"Z1 +400Z3` | 4000 m | 0.300 |
| 6 | `2x1500Z3 r=1’Z1 +1000Z3` | 4000 m | 0.375 |
| 7 | `2x1600Z3 r=1’10"Z1 +800Z3` | 4000 m | 0.400 |
| 8 | `2x1700Z3 r=1’40"Z1 +600Z3` | 4000 m | 0.425 |
| 9 | `2x2000Z3 r=2’20"Z1` | 4000 m | 0.500 |
| 10 | `4000Z3` — **foto del coach** | 4000 m | 1.000 |

#### N4 (bloque 14, foto 5.000 m, 20′)

| # | Peldaño | Volumen | Dureza medida |
|---|---|---|---|
| 1 | `16x300Z3 r=20"Z1 +200Z3` | 5000 m | 0.060 |
| 2 | `12x400Z3 r=25"Z1 +200Z3` | 5000 m | 0.080 |
| 3 | `10x500Z3 r=30"Z1` | 5000 m | 0.100 |
| 4 | `8x600Z3 r=35"Z1 +200Z3` | 5000 m | 0.120 |
| 5 | `6x750Z3 r=40"Z1 +500Z3` | 5000 m | 0.150 |
| 6 | `5x1000Z3 r=1’Z1` | 5000 m | 0.200 |
| 7 | `4x1200Z3 r=1’10"Z1 +200Z3` | 5000 m | 0.240 |
| 8 | `3x1500Z3 r=1’40"Z1 +500Z3` | 5000 m | 0.300 |
| 9 | `2x2500Z3 r=2’20"Z1` | 5000 m | 0.500 |
| 10 | `5000Z3` — **foto del coach** | 5000 m | 1.000 |

#### N5 (bloque 15, foto 6.000 m, 24′)

| # | Peldaño | Volumen | Dureza medida |
|---|---|---|---|
| 1 | `15x400Z3 r=20"Z1` | 6000 m | 0.067 |
| 2 | `12x500Z3 r=25"Z1` | 6000 m | 0.083 |
| 3 | `10x600Z3 r=30"Z1` | 6000 m | 0.100 |
| 4 | `8x750Z3 r=35"Z1` | 6000 m | 0.125 |
| 5 | `6x1000Z3 r=40"Z1` | 6000 m | 0.167 |
| 6 | `5x1200Z3 r=1’Z1` | 6000 m | 0.200 |
| 7 | `4x1500Z3 r=1’10"Z1` | 6000 m | 0.250 |
| 8 | `3x2000Z3 r=1’40"Z1` | 6000 m | 0.333 |
| 9 | `2x3000Z3 r=2’20"Z1` | 6000 m | 0.500 |
| 10 | `6000Z3` — **foto del coach** | 6000 m | 1.000 |

6.000 divide en todo: es el único nivel que, como el propio b18, no necesita
ni una cola (series puras 15/12/10/8/6/5/4/3/2).

#### N6 (bloque 16, foto 7.000 m, 28′)

| # | Peldaño | Volumen | Dureza medida |
|---|---|---|---|
| 1 | `11x600Z3 r=20"Z1 +400Z3` | 7000 m | 0.086 |
| 2 | `8x800Z3 r=25"Z1 +600Z3` | 7000 m | 0.114 |
| 3 | `7x900Z3 r=30"Z1 +700Z3` | 7000 m | 0.129 |
| 4 | `6x1100Z3 r=35"Z1 +400Z3` | 7000 m | 0.157 |
| 5 | `5x1300Z3 r=40"Z1 +500Z3` | 7000 m | 0.186 |
| 6 | `5x1400Z3 r=1’Z1` | 7000 m | 0.200 |
| 7 | `3x2000Z3 r=1’10"Z1 +1000Z3` | 7000 m | 0.286 |
| 8 | `2x3000Z3 r=1’40"Z1 +1000Z3` | 7000 m | 0.429 |
| 9 | `2x3500Z3 r=2’20"Z1` | 7000 m | 0.500 |
| 10 | `7000Z3` — **foto del coach** | 7000 m | 1.000 |

#### N7 (bloque 17, foto 8.000 m, 32′)

| # | Peldaño | Volumen | Dureza medida |
|---|---|---|---|
| 1 | `16x500Z3 r=20"Z1` | 8000 m | 0.063 |
| 2 | `11x700Z3 r=25"Z1 +300Z3` | 8000 m | 0.087 |
| 3 | `9x900Z3 r=30"Z1` | 8100 m | 0.111 |
| 4 | `7x1100Z3 r=35"Z1 +300Z3` | 8000 m | 0.138 |
| 5 | `6x1300Z3 r=40"Z1 +200Z3` | 8000 m | 0.163 |
| 6 | `5x1500Z3 r=1’Z1 +500Z3` | 8000 m | 0.187 |
| 7 | `4x2000Z3 r=1’10"Z1` | 8000 m | 0.250 |
| 8 | `3x2500Z3 r=1’40"Z1 +500Z3` | 8000 m | 0.313 |
| 9 | `2x4000Z3 r=2’20"Z1` | 8000 m | 0.500 |
| 10 | `8000Z3` — **foto del coach** | 8000 m | 1.000 |

#### N9 (bloque 19, foto 10.000 m, 38′)

| # | Peldaño | Volumen | Dureza medida |
|---|---|---|---|
| 1 | `20x500Z3 r=20"Z1` | 10000 m | 0.050 |
| 2 | `14x700Z3 r=25"Z1 +200Z3` | 10000 m | 0.070 |
| 3 | `12x800Z3 r=30"Z1 +400Z3` | 10000 m | 0.080 |
| 4 | `10x1000Z3 r=35"Z1` | 10000 m | 0.100 |
| 5 | `9x1100Z3 r=40"Z1` | 9900 m | 0.111 |
| 6 | `6x1600Z3 r=1’Z1 +400Z3` | 10000 m | 0.160 |
| 7 | `5x2000Z3 r=1’10"Z1` | 10000 m | 0.200 |
| 8 | `3x3000Z3 r=1’40"Z1 +1000Z3` | 10000 m | 0.300 |
| 9 | `2x5000Z3 r=2’20"Z1` | 10000 m | 0.500 |
| 10 | `10000Z3` — **foto del coach** | 10000 m | 1.000 |

En N9 el p8 es literalmente el p8 del molde con cola (`3x3000` de b18
`+1000Z3`) — el mismo gesto que hizo activar en su N9 (los trozos del molde
con +1000 cada uno). La rima 0,033 lo confirma: N9 es b18 a escala ×10/9.

## 3. Decisiones tomadas al escalar (y dónde dudé)

1. **La notación de cola es la del coach, separada.** Igual que en la
   receta activar (§3.1 de aquel doc): zona en la serie, descanso dentro,
   cola con zona → `13x600Z3 r=35"Z1 +200Z3`, NUNCA la forma pegada
   `13x600+200Z3` que el parser mide mal (`senal_rota_parser`). b18 no
   necesita colas; mis niveles sí, y todas van separadas y medidas.
2. **Regla de la cola** (heredada de la receta, aplicada sin cambios): si la
   pieza redonda divide el total, serie pura (como TODO b18 y todo mi N5);
   si no divide y el resto es ≤1,5 %, serie pura con resto (N7 p3 `9x900` =
   +1,25 %; N9 p5 `9x1100` = −1,00 %); si pasa de 1,5 %, cola redonda que
   cuadra exacto, siempre menor que la pieza. Piezas redondas: múltiplos de
   100 (750 en el vocabulario bendecido de b18).
3. **Descansos calcados POR POSICIÓN del b18**: 20″/25″/30″/35″/40″/1′/
   1′10″/1′40″/2′20″ en los 8 niveles, siempre `Z1`. Dentro de cada nivel el
   descanso crece con la pieza y hace PICO en el p9, justo antes del
   continuo — la ley del acople con la firma de esta columna. **Duda gorda**
   (la misma de la receta, espejada): el calco por posición deja descansos
   proporcionalmente generosos a nivel bajo (2′20″ antes de 2×1500 en N1) y
   justos en N9 (20″ tras 500 con 10.000 de total). Elegí el calco literal
   porque es la escalera bendecida DE ESTA columna; si el coach prefiere
   acoplar por tamaño, es un retoque de un campo por fila.
4. **Los totales pequeños comprimen la curva**: la fracción 1/18 del molde
   pide piezas de 167–222 m en N1–N3, que no existen en el vocabulario. N1
   arranca en `15x200` (única pieza NUEVA como principal — 200 solo existía
   como cola en el catálogo de carrera; a cambio conserva los tercios en p8
   y las mitades en p9, como b18) y N2/N3 arrancan en 1/10–1/8 del total.
   Por eso su rima numérica es floja (0,10–0,21) donde N4–N9 riman 0,03–0,10:
   no es infidelidad al molde, es el suelo del vocabulario.
5. **N2 y N3 comparten foto** (`4000Z3`, 16′ ambos — así está en BD, ver
   dudas). Construí dos escaleras ENTRELAZADAS sobre el mismo total: N3
   arranca más dura (0,125 vs 0,100) y va por encima de N2 en todas las
   posiciones, ningún texto se repite en la misma posición, y solo comparten
   el remate forzado `2x2000` (4000/2 no tiene otra mitad). El `1700` de N3
   p8 existe para esquivar el duplicado literal con N2 p8 (`2x1800+400`).
6. **Esquivar a la vecina activar en los totales compartidos**: mi N6
   (7.000) y mi N7 (8.000) comparten total con activar N1 y N2 recién
   sembrados. Cero formas repetidas: por eso N6 arranca en `11x600+400` (el
   `17x400+200`/`14x500`/`10x700`/`7x1000` honestos del molde a 7.000 son
   literalmente los peldaños de activar N1) y N7 usa `16x500`/`9x900`/
   `4x2000` donde activar N2 usa `20x400`/`10x800`/`8x1000`. El coste es la
   rima de N6 (0,095, la peor de los niveles grandes); el remate simétrico
   con pico de descanso garantiza además que ningún peldaño mío se confunde
   con los suyos (activar remata asimétrico con desplome).
7. **Piezas donde dudé**: `200` (N1 p1, pieza nueva como principal), `1700`
   (N3 p8, calco menos "de catálogo" — mismo caso que el 2700 de activar),
   `1300` (N6 p5, fracción honesta ya bendecida en activar N7), y los
   niveles de 4.000 acumulan peldaños `2x pieza+cola` (p6–p9 en N3) porque
   entre 1/3 y 1/2 de 4.000 no cabe otra gramática redonda. El coach los
   corrige en la UI si le chirrían.

## 4. b20 (N10, 40′): fuera de este cierre

El bloque 20 sigue **sin cerrar por doctrina** (sobre fijo en minutos, lo
dijo el coach): vi5–vi10 son suyas (dos pirámides + el trío de celda fija
`4x(6’+4’)`→`4x(7’+3’)`→`4x(8’+2’)`→`40’Z3`) y vi1–vi4 son los 4 sembrados a
media escala de la columna activar. La decisión de fondo (celda fija vs
celda variable en la rampa baja) es la misma que en activar §4 y la tiene
que cerrar él. **No se propone nada para b20 y el script no lo toca.**

## 5. Semántica de cada celda nueva (formato del piloto)

Para sembrar en `progression_semantics` cuando el coach bendiga: las 8
celdas comparten contrato — `direccion='hacia_continuo'`,
`volumen_zona='constante'`, `origen='agente'`, `confianza='alta'` (material
recién construido contra el molde, curva medida sin inversiones), flags
`[]`. Esqueleto y perilla por celda:

| Celda | Esqueleto | Perilla |
|---|---|---|
| **1** · N1 · 16′ | 3.000 m Z3 (±3 %); N piezas iguales + a veces una cola redonda que cuadra; r corto Z1 | se funden las piezas: 15×200 r20″ → 2×1500 r2′20″ → 3.000 del tirón; el descanso crece 20″→2′20″ y hace PICO antes del seguido, sin desplome |
| **2** · N2 · 16′ | íd. a 4.000 m | íd.: 10×400 r20″ → 2×2000 r2′20″ → 4.000 del tirón |
| **3** · N3 · 16′ | íd. a 4.000 m | íd.: 8×500 r20″ → 2×2000 r2′20″ → 4.000 del tirón (escalera entrelazada por encima de N2, misma foto) |
| **4** · N4 · 20′ | íd. a 5.000 m | íd.: 16×300+200 r20″ → 2×2500 r2′20″ → 5.000 del tirón |
| **5** · N5 · 24′ | íd. a 6.000 m | íd.: 15×400 r20″ → 2×3000 r2′20″ → 6.000 del tirón (todo series puras, como b18) |
| **6** · N6 · 28′ | íd. a 7.000 m | íd.: 11×600+400 r20″ → 2×3500 r2′20″ → 7.000 del tirón (formas esquivan a activar N1) |
| **7** · N7 · 32′ | íd. a 8.000 m | íd.: 16×500 r20″ → 2×4000 r2′20″ → 8.000 del tirón (formas esquivan a activar N2) |
| **9** · N9 · 38′ | íd. a 10.000 m | íd.: 20×500 r20″ → 2×5000 r2′20″ → 10.000 del tirón (p8 = el p8 de b18 +1000) |

## 6. Siembra

`scripts/seed-columna-z3-mantenimiento.ts` — patrón de
`scripts/seed-columna-z3-activar.ts` (a su vez de
`scripts/reimport-carrera-excel.ts`): **dry-run por defecto**, `--apply`
para escribir. Antes de insertar: re-verifica que la foto de cada bloque
está en el índice 10 con el texto esperado y `source` NULL (aborta si no —
mover material del coach se decide mirándolo, no en silencio), re-parsea y
re-mide cada peldaño (misma ley dura de §2) y salta los índices ya ocupados
(idempotente, respeta `UNIQUE(block_id, variation_index)`). Con `--apply`
vuelca antes un backup `.jsonl` de todas las filas actuales de los 8
bloques. Tras aplicar: correr `scripts/backfill-hardness-metrics.ts` para
las columnas derivadas.

Resumen del dry-run (2026-08-04, sin escribir nada):

```
CIERRE COLUMNA carrera Z3 · mantenimiento — modo: DRY RUN (no escribe nada)
Fotos verificadas: 8/8 bloques con la foto del coach en el índice 10.
  N1 · bloque 11 · foto 3000Z3  → 9 peldaños, dureza 0.0667 → 0.5000
  N2 · bloque 12 · foto 4000Z3  → 9 peldaños, dureza 0.1000 → 0.5000
  N3 · bloque 13 · foto 4000Z3  → 9 peldaños, dureza 0.1250 → 0.5000
  N4 · bloque 14 · foto 5000Z3  → 9 peldaños, dureza 0.0600 → 0.5000
  N5 · bloque 15 · foto 6000Z3  → 9 peldaños, dureza 0.0667 → 0.5000
  N6 · bloque 16 · foto 7000Z3  → 9 peldaños, dureza 0.0857 → 0.5000
  N7 · bloque 17 · foto 8000Z3  → 9 peldaños, dureza 0.0625 → 0.5000
  N9 · bloque 19 · foto 10000Z3 → 9 peldaños, dureza 0.0500 → 0.5000
Peldaños a insertar: 72 · ya sembrados iguales: 0 · conflictos: 0
DRY RUN — nada se ha escrito. Relanza con --apply para aplicar.
```

Las durezas fila a fila del dry-run coinciden con las tablas del §2 (misma
medición, mismo parser). No se ha pasado `--apply`: la siembra queda a la
espera del visto bueno del coach.

## Dudas para el coach (las gordas)

1. **N2 y N3 tienen la MISMA foto** (`4000Z3`) y la misma duración de bloque
   (16′) — también N1 dura 16′ con 3.000 m. Si eso es un hueco del catálogo
   (¿N3 debía ser 4.500 o 18′?), las fotos las corrige él y esta propuesta
   se re-siembra encima; mientras, van dos escaleras entrelazadas no
   idénticas sobre el mismo total.
2. **Calco de descansos por posición vs por tamaño** (§3.3): a nivel bajo
   quedan generosos (2′20″ antes de 2×1500 en N1), en N9 justos. Un solo
   campo por fila si prefiere el acople por tamaño.
3. **Vocabulario estirado donde el total obligó**: `200` como pieza
   principal (N1 p1), `1700` (N3 p8) y la acumulación de `2x pieza+cola` en
   los niveles de 4.000 (§3.7). Si alguno chirría, se corrige en la UI sin
   tocar el resto de la escalera.
