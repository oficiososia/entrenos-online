# Cierre de la columna carrera Z3 · desarrollo_activar (bloques 1–9)

> **Qué es esto.** La columna carrera Z3 · "Activar y recuperar" estaba **sin
> desarrollar**: N1–N7 y N9 tenían solo la foto final del coach (`7000Z3` …
> `21000Z3`, un único entreno por bloque, en `variation_index=10`), N8 tenía la
> escalera bendecida en julio (bloque 8) y N10 está a medio cerrar (doctrina en
> obras, ver §4). El coach autorizó cerrar la columna **usando lo que ya hay
> como molde** (respuesta a Q1 de
> [`semantica-progresiones-piloto.md`](../../../specs/autoria-directa-entrenador/semantica-progresiones-piloto.md),
> 2026-08-04). Este doc propone los peldaños 1–9 de los 8 niveles huérfanos
> (72 entrenos), calcados del N8 y verificados con código; la siembra la hace
> [`scripts/seed-columna-z3-activar.ts`](../../../../scripts/seed-columna-z3-activar.ts)
> (dry-run por defecto). **Nada de esto pisa material del coach**: las fotos
> del peldaño 10 no se tocan y el coach corrige en la UI.
>
> **Verificación**: cada peldaño propuesto se parseó con
> `lib/workouts/parser` y se midió con `lib/workouts/hardness`
> (`measureHardness`) — la dureza de las tablas es **medida, no estimada**.
> Resultado: 72/72 `parsed`, volumen dentro de ±3% (peor caso −1,43 %),
> máximo 27 repeticiones, dureza estrictamente monótona en los 8 niveles.
> El propio script de siembra repite estas comprobaciones en cada dry-run.

## 1. El molde extraído del N8 (bloque 8, 68′, ~19.000 m)

1. **El volumen no se mueve**: ~19.000 m Z3 en los 10 peldaños (solo el p1
   desborda +1,05 %); lo que progresa es la FORMA — `hacia_continuo ·
   constante` en el contrato del piloto.
2. **Se funden las piezas**: 24×800 → 19×1000 → 12×1500 → 9×2000 → 7×2500 →
   6×3000 → 4×4000 → dos trozos → el tirón; la pieza crece ×1,2–×1,5 por
   peldaño y, cuando no divide el total, una **pieza suelta que cuadra**
   (`+1000Z3`) cierra la cuenta.
3. **El descanso acompaña a la pieza**: 25″→30″→35″→40″→45″→50″→1′→1′30″,
   siempre `Z1` activo… y **se desploma a 1′ en el p9**, justo antes del
   continuo — la firma de esta columna (la hermana de mantenimiento, bloque
   18, hace lo contrario: pico de 2′20″ en el p9).
4. **El remate en dos trozos es asimétrico y el largo va primero**:
   `10000+9000` (52/48) → `12000+7000` (63/37) → `19000` seguido.
5. **Dureza medida** (con la notación corregida, ver §3.1): 0,042 → 0,053 →
   0,079 → 0,105 → 0,132 → 0,158 → 0,211 → 0,526 → 0,632 → 1,0. En esta
   columna (metros con descansos en tiempo) la densidad no es fiable y la
   dureza es la **continuidad** (pieza más larga / total): la curva es
   convexa, como manda fundir piezas.

## 2. Los peldaños propuestos (dureza medida con el parser del repo)

La foto de cada nivel **ya está en `variation_index=10`** en los 8 bloques
(workouts 1441, 1533, 1634, 1737, 1840, 1943, 2044, 2250 — todos `source`
NULL): no hay nada que recolocar y el script lo re-verifica y aborta si no
fuera así. Se proponen los índices 1–9, `source='llm_variation'`.

Rima con el molde (máx |Δ dureza| por posición frente a la curva del §1.5):
N1 0,045 · N2 0,036 · N3 0,029 · N4 0,024 · N5 0,020 · N6 0,011 · N7 0,016 ·
N9 0,013 — las ocho curvas riman con el N8 y no con la hermana b18 (Δ 0,19–0,24
frente a ella, que remata en `2x4500` simétrico).

#### N1 (bloque 1, foto 7.000 m)

| # | Peldaño | Volumen | Dureza medida |
|---|---|---|---|
| 1 | `23x300Z3 r=25"Z1` | 6900 m | 0.043 |
| 2 | `17x400Z3 r=30"Z1 +200Z3` | 7000 m | 0.057 |
| 3 | `14x500Z3 r=35"Z1` | 7000 m | 0.071 |
| 4 | `10x700Z3 r=40"Z1` | 7000 m | 0.100 |
| 5 | `7x1000Z3 r=45"Z1` | 7000 m | 0.143 |
| 6 | `5x1200Z3 r=50"Z1 +1000Z3` | 7000 m | 0.171 |
| 7 | `4x1500Z3 r=1’Z1 +1000Z3` | 7000 m | 0.214 |
| 8 | `4000+3000Z3 r=1’30"Z1` | 7000 m | 0.571 |
| 9 | `4500+2500Z3 r=1’Z1` | 7000 m | 0.643 |
| 10 | `7000Z3` — **foto del coach** | 7000 m | 1.000 |

#### N2 (bloque 2, foto 8.000 m)

| # | Peldaño | Volumen | Dureza medida |
|---|---|---|---|
| 1 | `27x300Z3 r=25"Z1` | 8100 m | 0.037 |
| 2 | `20x400Z3 r=30"Z1` | 8000 m | 0.050 |
| 3 | `13x600Z3 r=35"Z1 +200Z3` | 8000 m | 0.075 |
| 4 | `10x800Z3 r=40"Z1` | 8000 m | 0.100 |
| 5 | `8x1000Z3 r=45"Z1` | 8000 m | 0.125 |
| 6 | `6x1200Z3 r=50"Z1 +800Z3` | 8000 m | 0.150 |
| 7 | `5x1600Z3 r=1’Z1` | 8000 m | 0.200 |
| 8 | `4500+3500Z3 r=1’30"Z1` | 8000 m | 0.563 |
| 9 | `5000+3000Z3 r=1’Z1` | 8000 m | 0.625 |
| 10 | `8000Z3` — **foto del coach** | 8000 m | 1.000 |

#### N3 (bloque 3, foto 9.000 m)

| # | Peldaño | Volumen | Dureza medida |
|---|---|---|---|
| 1 | `22x400Z3 r=25"Z1 +200Z3` | 9000 m | 0.044 |
| 2 | `18x500Z3 r=30"Z1` | 9000 m | 0.056 |
| 3 | `12x750Z3 r=35"Z1` | 9000 m | 0.083 |
| 4 | `10x900Z3 r=40"Z1` | 9000 m | 0.100 |
| 5 | `7x1200Z3 r=45"Z1 +600Z3` | 9000 m | 0.133 |
| 6 | `6x1500Z3 r=50"Z1` | 9000 m | 0.167 |
| 7 | `4x2000Z3 r=1’Z1 +1000Z3` | 9000 m | 0.222 |
| 8 | `5000+4000Z3 r=1’30"Z1` | 9000 m | 0.556 |
| 9 | `5500+3500Z3 r=1’Z1` | 9000 m | 0.611 |
| 10 | `9000Z3` — **foto del coach** | 9000 m | 1.000 |

#### N4 (bloque 4, foto 11.000 m)

| # | Peldaño | Volumen | Dureza medida |
|---|---|---|---|
| 1 | `22x500Z3 r=25"Z1` | 11000 m | 0.045 |
| 2 | `18x600Z3 r=30"Z1 +200Z3` | 11000 m | 0.055 |
| 3 | `13x800Z3 r=35"Z1 +600Z3` | 11000 m | 0.073 |
| 4 | `10x1100Z3 r=40"Z1` | 11000 m | 0.100 |
| 5 | `7x1500Z3 r=45"Z1 +500Z3` | 11000 m | 0.136 |
| 6 | `5x2000Z3 r=50"Z1 +1000Z3` | 11000 m | 0.182 |
| 7 | `4x2500Z3 r=1’Z1 +1000Z3` | 11000 m | 0.227 |
| 8 | `6000+5000Z3 r=1’30"Z1` | 11000 m | 0.545 |
| 9 | `7000+4000Z3 r=1’Z1` | 11000 m | 0.636 |
| 10 | `11000Z3` — **foto del coach** | 11000 m | 1.000 |

#### N5 (bloque 5, foto 13.000 m)

| # | Peldaño | Volumen | Dureza medida |
|---|---|---|---|
| 1 | `26x500Z3 r=25"Z1` | 13000 m | 0.038 |
| 2 | `18x700Z3 r=30"Z1 +400Z3` | 13000 m | 0.054 |
| 3 | `13x1000Z3 r=35"Z1` | 13000 m | 0.077 |
| 4 | `10x1300Z3 r=40"Z1` | 13000 m | 0.100 |
| 5 | `8x1500Z3 r=45"Z1 +1000Z3` | 13000 m | 0.115 |
| 6 | `6x2000Z3 r=50"Z1 +1000Z3` | 13000 m | 0.154 |
| 7 | `4x3000Z3 r=1’Z1 +1000Z3` | 13000 m | 0.231 |
| 8 | `7000+6000Z3 r=1’30"Z1` | 13000 m | 0.538 |
| 9 | `8000+5000Z3 r=1’Z1` | 13000 m | 0.615 |
| 10 | `13000Z3` — **foto del coach** | 13000 m | 1.000 |

#### N6 (bloque 6, foto 15.000 m)

| # | Peldaño | Volumen | Dureza medida |
|---|---|---|---|
| 1 | `25x600Z3 r=25"Z1` | 15000 m | 0.040 |
| 2 | `18x800Z3 r=30"Z1 +600Z3` | 15000 m | 0.053 |
| 3 | `12x1200Z3 r=35"Z1 +600Z3` | 15000 m | 0.080 |
| 4 | `10x1500Z3 r=40"Z1` | 15000 m | 0.100 |
| 5 | `7x2000Z3 r=45"Z1 +1000Z3` | 15000 m | 0.133 |
| 6 | `6x2500Z3 r=50"Z1` | 15000 m | 0.167 |
| 7 | `5x3000Z3 r=1’Z1` | 15000 m | 0.200 |
| 8 | `8000+7000Z3 r=1’30"Z1` | 15000 m | 0.533 |
| 9 | `9500+5500Z3 r=1’Z1` | 15000 m | 0.633 |
| 10 | `15000Z3` — **foto del coach** | 15000 m | 1.000 |

#### N7 (bloque 7, foto 17.000 m)

| # | Peldaño | Volumen | Dureza medida |
|---|---|---|---|
| 1 | `24x700Z3 r=25"Z1` | 16800 m | 0.042 |
| 2 | `19x900Z3 r=30"Z1` | 17100 m | 0.053 |
| 3 | `13x1300Z3 r=35"Z1` | 16900 m | 0.077 |
| 4 | `9x1800Z3 r=40"Z1 +800Z3` | 17000 m | 0.106 |
| 5 | `7x2200Z3 r=45"Z1 +1600Z3` | 17000 m | 0.129 |
| 6 | `6x2700Z3 r=50"Z1 +800Z3` | 17000 m | 0.159 |
| 7 | `4x3500Z3 r=1’Z1 +3000Z3` | 17000 m | 0.206 |
| 8 | `9000+8000Z3 r=1’30"Z1` | 17000 m | 0.529 |
| 9 | `11000+6000Z3 r=1’Z1` | 17000 m | 0.647 |
| 10 | `17000Z3` — **foto del coach** | 17000 m | 1.000 |

#### N9 (bloque 9, foto 21.000 m)

| # | Peldaño | Volumen | Dureza medida |
|---|---|---|---|
| 1 | `23x900Z3 r=25"Z1` | 20700 m | 0.043 |
| 2 | `19x1100Z3 r=30"Z1` | 20900 m | 0.053 |
| 3 | `13x1600Z3 r=35"Z1` | 20800 m | 0.077 |
| 4 | `9x2200Z3 r=40"Z1 +1200Z3` | 21000 m | 0.105 |
| 5 | `7x2800Z3 r=45"Z1 +1400Z3` | 21000 m | 0.133 |
| 6 | `6x3500Z3 r=50"Z1` | 21000 m | 0.167 |
| 7 | `4x4500Z3 r=1’Z1 +3000Z3` | 21000 m | 0.214 |
| 8 | `11000+10000Z3 r=1’30"Z1` | 21000 m | 0.524 |
| 9 | `13000+8000Z3 r=1’Z1` | 21000 m | 0.619 |
| 10 | `21000Z3` — **foto del coach** | 21000 m | 1.000 |

En N9 los peldaños 8–9 son literalmente los del molde con +1000 en cada
trozo (`10000+9000`→`11000+10000`, `12000+7000`→`13000+8000`).

## 3. Decisiones tomadas al escalar (y dónde dudé)

1. **La notación de cola NO es la del N8 bendecido, es la del coach.** El
   bendecido escribe `12x1500+1000Z3 r=35"Z1` y el parser manda las 12×1500
   (sin etiqueta de zona) a recuperación: 5 de sus 9 peldaños miden un falso
   1,0 — el flag `senal_rota_parser` del piloto, aquí medido. La forma que
   parsea como se pretende es la que el coach usa en su Excel
   (`4000Z5 r=5’Z1 +3000Z5`): **zona en la serie, descanso dentro, cola con
   zona** → `12x1500Z3 r=35"Z1 +1000Z3` (medido: 13 piezas, dureza 0,079).
   Todos los peldaños con cola van así. Los textos del bloque 8 NO se tocan
   (no es mi mandato), pero son candidatos a re-notación + re-backfill.
2. **Regla de la cola** (la "lógica de fusión" del molde, hecha explícita):
   si la pieza redonda divide el total, serie pura (como `19x1000` del molde
   o toda la hermana b18); si no divide y el resto es ≤1,5 %, serie pura con
   resto (como `24x800`=+1,05 % del molde — de ahí 23x300, 27x300, 24x700,
   19x900, 13x1300, 23x900, 19x1100, 13x1600); si el resto pasa de 1,5 %,
   cola redonda que cuadra exacto. Nunca una pieza no-redonda (múltiplos de
   100; 750 está en el vocabulario bendecido de la hermana).
3. **Descansos calcados POR POSICIÓN del N8**: 25″/30″/35″/40″/45″/50″/1′/
   1′30″/1′ en los 8 niveles, siempre `Z1`. Dentro de cada nivel el descanso
   crece con la pieza (la pieza crece por posición) y se desploma en el p9 —
   la ley del acople se cumple. **Duda gorda**: la hermana acopla por TAMAÑO
   (da 40″ a los 1000 donde el molde da 30″, y 2′20″ a los 4500), así que a
   nivel bajo mis descansos quedan proporcionalmente generosos (25″ tras
   piezas de 300) y en N9 justos (25″ tras 900). Elegí el calco literal del
   molde porque es la escalera bendecida DE ESTA columna; si el coach
   prefiere el acople por tamaño, es un retoque de un solo campo por fila.
4. **Dónde el volumen obligó a cambiar el número de piezas**: en N1 el p6-p7
   bajan a 5+cola/4+cola (con 7.000 no salen las 6-7 piezas del molde en
   redondo); en N2 el p1 sube a 27 repes (8.000/300; 28 es el tope real —
   la alternativa exacta `26x300+200` metía cola en un p1, cosa que el molde
   no hace); en N3 el p1 es el único p1 con cola (`22x400+200`; la
   alternativa sin cola se iba a +2,2 %); en N5 el p5 queda en 9 piezas
   (`8x1500+1000`, dureza 0,115 — el escalón p4→p5 más corto de la columna;
   la alternativa fiel a la fracción era `7x1700+1100`, piezas de 1700 que el
   coach no escribe).
5. **Piezas donde dudé**: `2700` (N7 p6) y `1300/2200/2800` (N5/N7/N9) son el
   calco honesto de la fracción del molde (múltiplos de 100) pero menos "de
   catálogo" que 2500/3000; `9500+5500` (N6 p9) parte en medias-mil donde el
   molde parte en miles (el 63/37 exacto de 15.000 no sale en miles). El
   coach los corrige en la UI si le chirrían.
6. **N3 rima adrede con la hermana b18** (mismo total, 9.000): comparte
   piezas (18×500, 12×750, 10×900, 6×1500) con los descansos y el remate de
   ESTA columna (asimétrico + desplome, no `2x4500 r=2′20″`). Es la ley del
   detector aplicada — la familia hermana completa como guía — pero deja dos
   escaleras parecidas en columnas vecinas: que el coach diga si quiere más
   divergencia.
7. **Bandas de progresión de pieza**: mayormente ×1,10–1,25; hay saltos ×1,4–
   ×1,5 donde los da el propio molde (800→1000→1500) o donde el redondeo
   obliga (N1 700→1000). La banda es guía, no corsé (doctrina §3).

## 4. N10 (bloque 10, 80′): los 4 sembrados frente al mecanismo de sus 6

Mecanismo de los 6 del coach (vi5–vi10): **sobre fijo de 80′** y la zona se
come la recuperación. El trío cerrado vi7–vi9 fija además la **celda de 10′**
(8 repeticiones) y desliza el reparto dentro de ella: `8x(6’Z3+4’Z1)` (48′ de
Z3) → `8x(7’+3’)` (56′) → `8x(8’+2’)` (64′) → `80’Z3`. Las dos pirámides
(vi5 `2x(10+8+6+4+2’Z3 r=3’Z1)r=2’Z1` = 60′, vi6 `10+9+…+1’ r=3’Z1` = 55′)
son su paréntesis de repertorio (flag `desvio_repertorio`) y quedan por
ENCIMA de los 48′ del vi7 — la costura sin resolver es suya. Los 4 sembrados,
uno a uno (los mismos, a media escala, viven en el bloque 20):

- **vi1 `20x(1’Z3+3’Z1)`** — Sobre 80′ ✓ y prolonga la rampa por abajo (20′
  de Z3). **Chirría triple**: celda de 4′ (las suyas son de 10′), 20
  repeticiones (él usa 8) y densidad 0,25 — descanso 3× el trabajo, muy por
  debajo del suelo de sus peldaños propios (0,60). La pieza de 1′ existe en
  su repertorio, pero como remate de su escalera vi6, no como 20 repes
  uniformes.
- **vi2 `16x(2’Z3+3’Z1)`** — Sobre ✓, 32′ de Z3 en rampa. El módulo `2’Z3
  r=3’` es literalmente el remate de su pirámide vi5, o sea, pieza suya —
  pero celda de 5′, 16 repes y densidad 0,40: la gramática sigue siendo
  ajena. **Chirría**, algo menos que vi1.
- **vi3 `10x(4’Z3+4’Z1)`** — Sobre ✓, 40′ de Z3 encaja limpio en el hueco
  bajo sus 48′; 10 repes ≈ sus 8; pieza de 4′ está en su pirámide; densidad
  0,50 roza su suelo. Lo único ajeno es la celda de 8′ (con su celda sería
  `8x(5’+5’)`). **Encaja a medias**: la dosis sí, la celda no.
- **vi4 `10x(5’Z3+3’Z1)`** — Densidad 0,625: dentro de su banda (≥0,60), y
  pieza de 5′ plausible. Pero mete **50′ de Z3, por encima de los 48′ del
  vi7**: invierte la rampa de minutos-en-zona justo en la costura con su
  primer peldaño propio (el mismo solape que ya tienen sus pirámides).
  **Encaja en densidad, chirría en la costura.**

En resumen: los 4 conservan el sobre de 80′ y el descanso 3′–4′ de sus
pirámides, pero ninguno respeta la celda de 10′ del trío cerrado. La decisión
de fondo — si la rampa baja se construye con celda fija (`8x(1’+9’)`…) o con
celda variable (lo sembrado) — es exactamente la doctrina en obras que el
coach tiene que cerrar. **No propongo sustitutos.**

## 5. Semántica de cada celda nueva (formato del piloto)

Para sembrar en `progression_semantics` cuando el coach bendiga: las 8 celdas
comparten contrato — `direccion='hacia_continuo'`, `volumen_zona='constante'`,
`origen='agente'`, `confianza='alta'` (material recién construido contra el
molde, curva medida sin inversiones), flags `[]`. Esqueleto y perilla por
celda:

| Celda | Esqueleto | Perilla |
|---|---|---|
| **1** · N1 · 30′ | 7.000 m Z3 (±3 %); N piezas iguales + a veces una suelta que cuadra; r corto Z1 | se funden las piezas: 23×300 r25″ → 4500+2500 r1′ → 7.000 del tirón; el descanso crece 25″→1′30″ y se desploma antes del seguido |
| **2** · N2 · 34′ | íd. a 8.000 m | íd.: 27×300 r25″ → 5000+3000 r1′ → 8.000 del tirón |
| **3** · N3 · 38′ | íd. a 9.000 m | íd.: 22×400 r25″ → 5500+3500 r1′ → 9.000 del tirón (piezas de la hermana b18, remate de esta columna) |
| **4** · N4 · 44′ | íd. a 11.000 m | íd.: 22×500 r25″ → 7000+4000 r1′ → 11.000 del tirón |
| **5** · N5 · 50′ | íd. a 13.000 m | íd.: 26×500 r25″ → 8000+5000 r1′ → 13.000 del tirón |
| **6** · N6 · 56′ | íd. a 15.000 m | íd.: 25×600 r25″ → 9500+5500 r1′ → 15.000 del tirón |
| **7** · N7 · 62′ | íd. a 17.000 m | íd.: 24×700 r25″ → 11000+6000 r1′ → 17.000 del tirón |
| **9** · N9 · 74′ | íd. a 21.000 m | íd.: 23×900 r25″ → 13000+8000 r1′ → 21.000 del tirón (p8–p9 = los del N8 con +1000 por trozo) |

## 6. Siembra

`scripts/seed-columna-z3-activar.ts` — patrón de
`scripts/reimport-carrera-excel.ts`: **dry-run por defecto**, `--apply` para
escribir. Antes de insertar: re-verifica que la foto de cada bloque está en
el índice 10 con el texto esperado y `source` NULL (aborta si no), re-parsea
y re-mide cada peldaño (misma ley dura de §2) y salta los índices ya
ocupados (idempotente, respeta `UNIQUE(block_id, variation_index)`). Con
`--apply` vuelca antes un backup `.jsonl` de todas las filas actuales de los
8 bloques. Tras aplicar: correr `scripts/backfill-hardness-metrics.ts` para
las columnas derivadas.
