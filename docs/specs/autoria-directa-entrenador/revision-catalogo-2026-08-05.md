# Revisión independiente del catálogo — 2026-08-05

> **Encargo del coach**: «hay que revisar que todo está bien y que los entrenos
> son correctos». Revisión en dos pasadas sobre los **3.326 peldaños / 462
> celdas** de la BD (proyecto `nlxoxzvtykvjuzbwkubs`, **solo lectura**): (A)
> integridad mecánica por SQL sobre toda la base, (B) lectura de entrenador
> sobre 40 peldaños dirigidos — los 18 extremos (p1/p9) de las dos columnas
> sembradas hoy, 18 del medio, y los que la pasada A señaló.
>
> **Vara**: [`doctrina-escalera.md`](doctrina-escalera.md) (ley dura §2,
> repertorio §3, ley del detector §5.bis) y los dos cierres de hoy
> ([activar](../../_archivo/specs/autoria-directa-entrenador/cierre-columna-z3-activar.md) ·
> [mantenimiento](../../_archivo/specs/autoria-directa-entrenador/cierre-columna-z3-mantenimiento.md)). Los fallos ya
> flaggeados en [`semantica-progresiones-piloto.md`](semantica-progresiones-piloto.md)
> §3 no se re-descubren: se verifica si siguen vivos y se dice.
>
> **No se ha tocado nada.** Este documento es el veredicto; arreglar lo decide
> el coach.

## Veredicto en 5 líneas

1. **Lo sembrado hoy está limpio**: 144/144 peldaños `parsed`, volumen dentro de
   ±1,43 %, ni un peldaño >30 repes, dureza estrictamente monótona en los 16
   niveles y las 18 fotos del coach intactas en el índice 10 con `source` NULL.
   Cero colas pegadas remanentes en TODA la BD: la re-notación del bloque 8
   cerró ese agujero.
2. **Pero el catálogo NO está sano fuera de esas dos columnas**: hay un fallo de
   parseo estructural —el descanso que no lleva zona (send-off `c/` de nado, o
   `R=` en mayúscula)— que suelda las repeticiones en una sola pieza y fabrica
   **85 peldaños con dureza inflada hasta 1,000**. Nado Z7 entera y nado Z3
   entera son datos que mienten.
3. **El descanso es invisible para la máquina en toda la carrera por distancia**:
   718 peldaños con `r=…` escrito tienen `recovery_amount = 0` y `density =
   1,000`. La dureza de esas celdas mide solo «cómo de larga es la pieza más
   larga» — la arquitectura del descanso (la palanca R6 de la doctrina) no se
   mide en ningún sitio.
4. **El backfill de `zone_volume_meters` de hoy metió un canónico que miente en
   ~50 celdas**: la mediana de la espina no es un objetivo en familias
   `creciente` (carrera Z6/Z7 `desarrollo_progresion` recorren 600→2.800 m con
   un «canónico» de 1.200-1.700), y `deriveAnchorVolume` lo usa como OBJETIVO
   DURO a ±3-5 %.
5. **A ojo de entrenador**, lo sembrado hoy es correcto pero tiene tres cosas
   que un coach cambiaría: piezas de 200 m a Z3 (64″ de trabajo), el descanso
   calcado por posición (el mismo 20″/25″ para piezas que van de 64″ a 3′10″), y
   el precipicio p7→p8 de la columna activar (la dureza se multiplica por 2,5 de
   golpe). Nada de eso es un dato roto: es retoque de un campo por fila.

| Bloque de la revisión | Resultado |
|---|---|
| Peldaños totales / celdas | 3.326 / 462 |
| `parsed` · `partial` · `manual` | 2.991 · 245 · 90 |
| Colas pegadas `Nxpieza+colaZn` remanentes | **0** (patrón extinguido) |
| Peldaños con >30 repeticiones | **0** (máximo real: 30, #2288) |
| Peldaños con el parser soldando repes | **101** (85 con dureza ≥0,7) |
| Peldaños con descanso escrito y `recovery_amount = 0` | **718** |
| Celdas sin canónico en la unidad de su contenido | 13 |
| Celdas vacías (0 peldaños) | 34 |
| Celdas relleno de 1 peldaño (Z1/Z2) | 90 |
| Colgadas huérfanas / índices raros / padres rotos | **0** |

Defectos: **5 P0 · 8 P1 · 7 P2**.

---

## Lo que está BIEN y no hay que tocar

- **Las dos columnas sembradas hoy (bloques 1-9 y 11-19, 144 peldaños)**. Fila a
  fila: `parsed`, `source='llm_variation'`, volumen dentro de ±1,43 % (peor caso
  b1 vi1 `23x300` = −1,43 %; b2 vi1 `27x300` = +1,25 %; b17 vi3 `9x900` =
  +1,25 %), dureza estrictamente creciente del p1 al p10 en los 16 niveles, pieza
  larga creciente, y las 18 fotos del coach (#1440, #1441, #1532, #1533, #1633,
  #1634, #1736, #1737, #1839, #1840, #1942, #1943, #2043, #2044, #2249, #2250,
  #2146, #2147) intactas en `variation_index=10` con `source` NULL. **La siembra
  hizo lo que prometía.**
- **La re-notación del bloque 8**. Los 5 peldaños re-escritos (#2725-#2729) ahora
  miden lo que se pretendía: `12x1500Z3 r=35"Z1 +1000Z3` da 13 piezas y dureza
  0,079 (antes 1,000 falso). El flag `senal_rota_parser` del piloto queda
  **cerrado en esa celda**, y el patrón `Nxpieza+colaZn` ha desaparecido de toda
  la BD (regex sobre las 3.326 descripciones: 0 aciertos).
- **La ley dura de repeticiones se respeta**: máximo del catálogo 30 (`30x200Z6
  r=20"Z1`, #2288, material del coach), y las columnas nuevas topan en 27
  (b2 vi1) — dentro de lo que el propio coach escribe (28x200 en bl.183).
- **La espina (`structure` JSONB) es correcta incluso donde la métrica falla**.
  #3404 `23x300Z3 r=25"Z1` tiene sus 23 repeticiones con el paso `rest
  duration_s: 25` bien puesto. El fallo del P0-2 es de la métrica derivada, no
  del árbol: **lo que se publica al reloj está bien**.
- **La geometría del catálogo es sólida**: 0 colgadas huérfanas, 0 `variation_index`
  fuera de 1..10, 0 `parent_workout_id` apuntando a la nada o a otro bloque, 0
  duplicados de `(block_id, variation_index)`.
- **El molde b18 y la curva de mantenimiento**. La escalera bendecida
  (18×500 → 2×4500 → 9.000) y las ocho que la calcan tienen la mejor forma del
  catálogo: sin saltos bruscos, remate simétrico, y ni una pieza fuera del
  vocabulario salvo las tres que el propio doc declara.

---

## Pasada B — lectura de entrenador, entreno a entreno

57 peldaños leídos: los 36 extremos de las dos columnas nuevas (p1 y p9 de los 18
niveles), 12 del medio y 9 que la pasada A señaló. Veredicto: ✔ lo pondría tal
cual · ~ lo pondría con un retoque de un campo · ✗ no lo pondría.

### Los 9 p1 de activar (el arranque fraccionado)

| Peldaño | Pieza | r | trabajo:descanso | Veredicto |
|---|---|---|---|---|
| b1 N1 `23x300Z3 r=25"Z1` | 77″ | 25″ | 3,1:1 | ~ 23 trozos para 30′ de tempo es mucho trasteo; el ratio está bien |
| b2 N2 `27x300Z3 r=25"Z1` | 77″ | 25″ | 3,1:1 | ~ 27 repes es el tope del catálogo por una pieza demasiado corta |
| b3 N3 `22x400Z3 r=25"Z1 +200Z3` | 101″ | 25″ | 4,1:1 | ~ la cola de 200 m es decoración: 23×400 y fuera |
| b4 N4 `22x500Z3 r=25"Z1` | 120″ | 25″ | 4,8:1 | ✔ |
| b5 N5 `26x500Z3 r=25"Z1` | 115″ | 25″ | 4,6:1 | ✔ |
| b6 N6 `25x600Z3 r=25"Z1` | 134″ | 25″ | 5,4:1 | ✔ |
| b7 N7 `24x700Z3 r=25"Z1` | 153″ | 25″ | 6,1:1 | ✔ clavado en el molde |
| b8 N8 `24x800Z3 r=25"Z1` | 172″ | 25″ | 6,9:1 | ✔ es el molde |
| b9 N9 `23x900Z3 r=25"Z1` | **190″** | 25″ | **7,6:1** | ~ **25″ tras 3′10″ de tempo no es un descanso**: o 45-60″ o quítalo |

### Los 9 p9 de activar (el remate en dos trozos)

`4500+2500` (N1) · `5000+3000` (N2) · `5500+3500` (N3) · `7000+4000` (N4) ·
`8000+5000` (N5) · `9500+5500` (N6) · `11000+6000` (N7) · `12000+7000` (N8) ·
`13000+8000` (N9) — todos `r=1’Z1`.

✔ los siete redondos: el corte asimétrico con el trozo largo primero es gramática
del coach y la proporción 63/37 se sostiene. ~ **`9500+5500`** (N6) parte en
medias-mil donde el resto parte en miles: escribiría `9000+6000`. ~ el `r=1’`
después de 13 km (N9) es simbólico — un entrenador pone 2-3′ o no pone nada; pero
es la firma declarada de esta columna, así que lo dejo como retoque opcional.

### Los 9 p1 de mantenimiento

| Peldaño | Pieza | Veredicto |
|---|---|---|
| b11 N1 `15x200Z3 r=20"Z1` | **64″** | ✗ **el peor de los 144**: 200 m no es una pieza de Z3, y 15 paradas en 16′ de sesión |
| b12 N2 `10x400Z3 r=20"Z1` | 96″ | ✔ |
| b13 N3 `8x500Z3 r=20"Z1` | 120″ | ✔ ratio idéntico al molde |
| b14 N4 `16x300Z3 r=20"Z1 +200Z3` | 72″ | ~ misma objeción que b11, más suave; la cola de 200 sobra |
| b15 N5 `15x400Z3 r=20"Z1` | 96″ | ✔ |
| b16 N6 `11x600Z3 r=20"Z1 +400Z3` | 144″ | ✔ (la cola es el 67 % de la pieza; en el límite) |
| b17 N7 `16x500Z3 r=20"Z1` | 120″ | ✔ |
| b18 N8 `18x500Z3 r=20"Z1` | 120″ | ✔ el molde bendecido |
| b19 N9 `20x500Z3 r=20"Z1` | 114″ | ✔ |

### Los 9 p9 de mantenimiento (mitades con pico de descanso)

`2x1500` (N1) · `2x2000` (N2 y N3) · `2x2500` (N4) · `2x3000` (N5) · `2x3500`
(N6) · `2x4000` (N7) · `2x4500` (N8, el molde) · `2x5000` (N9), todos `r=2’20"Z1`.

✔ La forma es impecable: mitades puras, sin colas, con el pico de descanso justo
antes del continuo. ~ Salvo el **N1**: `2x1500Z3 r=2’20"Z1` mete 2′20″ de parón en
una sesión cuyo trabajo son 13′. Ese descanso es de una serie de Z4, no de un
mantenimiento suave. 60-70″ bastan.

### Del medio (12 peldaños)

✔ b3 vi3 `12x750Z3 r=35"Z1`, b5 vi3 `13x1000Z3 r=35"Z1`, b6 vi6 `6x2500Z3
r=50"Z1`, b15 vi5 `6x1000Z3 r=40"Z1`, b18 vi6 `6x1500Z3 r=1’Z1`, b19 vi7
`5x2000Z3 r=1’10"Z1` — los pondría tal cual, y la fusión de piezas peldaño a
peldaño se lee como una progresión de verdad.

~ b7 vi6 `6x2700Z3 r=50"Z1 +800Z3`: `2700` no es una distancia de catálogo.
~ b7 vi7 `4x3500Z3 r=1’Z1 +3000Z3`: la cola es el 86 % de la pieza (ver P1-4).
~ b5 vi5 `8x1500Z3 r=45"Z1 +1000Z3`: escalón p4→p5 casi plano (0,100→0,115).
✗ b13 vi7 `2x1600Z3 r=1’10"Z1 +800Z3` y b13 vi8 `2x1700Z3 r=1’40"Z1 +600Z3`:
son la misma sesión dos veces (ver P1-5).
~ b16 vi6 `5x1400Z3 r=1’Z1`: `1400` sale del reparto, no del vocabulario; con
`5x1400` el salto desde `5x1300+500` es de 100 m — no es un peldaño.

### Los que señaló la pasada A (9)

✗ #647 `9x100 Z7 c/4’` — el dato dice 900 m continuos a Z7. Imposible (P0-1).
✗ #2688 y ✗ #2689 `6x100Z3 c/2'` — dos peldaños idénticos, ambos h=1,000 (P0-4).
✗ #2791 `2x60" prog a Z8 R=3’` — soldado a 120″; invierte el orden con el vi8 (P0-1).
✗ #50 `4x75 Z7 c/5’`, ✗ #49 `3x75z7 c/4’`, ✗ #646 `4x100z7 c/4’` — mismo fallo.
~ #2315 `10+9+8+7+6+5+4+3+2+1’ r=3’Z1` (b10 vi6) — entreno correcto de entrenador
(escalera descendente clásica), pero sin etiqueta de zona: no se mide y no entra
en la dureza de la celda. Un `Z3` en el texto lo arregla.
~ #2288 `30x200Z6 r=20"Z1` — 30 repes a Z6 con 20″. Es material del coach y a ojo
se sostiene (200 m a Z6 ≈ 35-40″), pero está justo en el límite de la ley.

**Nota importante**: los 7 ✗ de esta tanda **no son entrenos malos, son datos
rotos**. `9x100 Z7 c/4’` es una serie de sprints perfectamente escrita por el
coach; lo que está mal es que la BD la mide como un 900 continuo.

**Resumen de la lectura (57 peldaños)**: **33 ✔** · **14 ~** · **10 ✗**. De los
144 sembrados hoy, **el único que no pondría es `15x200Z3 r=20"` (b11 vi1)**, y
los dos que fundiría en uno son b13 vi7/vi8. Todo lo demás es material que un
entrenador firma, con 12 retoques de un campo por fila.

---

## P0 — datos que mienten

### P0-1 · El parser suelda las repeticiones cuando el descanso no lleva zona

**Qué pasa.** `parseLeaf` solo crea un paso `rest` cuando reconoce el token de
descanso; el send-off de natación (`c/1'45`, `C/2'`) y el `R=` en mayúscula sin
zona (`R=3’`) no generan paso de descanso. Entonces las piezas de trabajo quedan
**adyacentes** y `measureHardness` las funde en un solo tramo continuo:
`continuity = longest_bout / zone_amount` se va a 1,000 y, como la dureza pesa
0,7 la continuidad, la celda entera miente.

**Evidencia (SQL A2/A3, detector `pieces < factor líder`)**: 101 peldaños
afectados, **85 fundidos a `pieces = 1` con dureza ≥ 0,7**.

| Peldaño | Texto | Medido | Debería |
|---|---|---|---|
| #647 (b204 nado Z7 N10 vi10) | `9x100 Z7 c/4’` | `pieces=1 · lb=900 · cont=1,000 · h=1,000` | 9 piezas de 100, lb=100, h≈0,11 |
| #2791 (b301 carrera Z8 N9 vi7) | `2x60" prog a Z8 R=3’` | `pieces=1 · lb=120 · h=0,820` | 2 piezas de 60", h≈0,50 |
| #2688 (b524 nado Z3 N1 vi1) | `6x100Z3 c/2'` | `pieces=1 · lb=600 · h=1,000` | 6 piezas de 100, h≈0,17 |
| #49 (b205 nado Z7 N1 vi10) | `3x75z7 c/4’` | `pieces=1 · lb=225 · h=1,000` | 3 piezas de 75, h≈0,33 |

Un 900 m continuo a Z7 no existe: es fisiológicamente imposible y el catálogo lo
afirma en 20 filas.

**Daño colateral**: esto es lo que produce los «techos de tramo continuo»
imposibles del §2.1 de la doctrina (254 peldaños de nado Z6 con `longest_bout`
>100 m, 20 de nado Z7 >100 m). Buena parte de esos «incumplimientos» son el
parser, no el coach.

**Reparto**: nado Z3 activar 20 · carrera Z8 mant. 12 · nado Z8 mant. 12 · nado
Z7 genérico 10 · nado Z7 mant. 10 · bici Z4 activar 8 · nado Z6 activar 8 · bici
Z5 hab. 4 · bici Z6 hab. 1.

**Arreglo propuesto.** En `lib/workouts/parser.ts`: (a) reconocer el send-off
`c/`/`C/` como intervalo con `send_off_s`, y en `hardness.ts` cortar el
`currentBout` en cada repetición aunque el descanso sea implícito; (b) aceptar
`R=` / `R’=` / `R:` en mayúscula como descanso aunque no traiga zona. Después,
re-correr `scripts/backfill-hardness-metrics.ts` sobre las 101 filas.

**SQL de evidencia**: anexo Q7.

---

### P0-2 · El descanso es invisible en toda la carrera por distancia (718 peldaños)

**Qué pasa.** Cuando el trabajo va en metros y el descanso en tiempo,
`recovery_amount` se queda a **0** y `density` a **1,000**. `measureHardness`
marca `densityReliable = false` (unidades cruzadas) y la dureza colapsa a
`continuity` pura: el peso 0,3 de la densidad se descarta.

**Evidencia (Q8)**: 718 peldaños de carrera con `r=…` escrito y
`recovery_amount = 0` — Z3 162, Z6 200, Z5 170, Z7 100, Z4 70, Z8 16. Incluye
**los 144 sembrados hoy**. En nado, donde el coach escribe el descanso en metros
(`r=100Z1`), sí se mide (118 filas correctas).

```
density por disciplina×zona×unidad:
  carrera Z3 'm' (180 filas): min 1.000  max 1.000
  carrera Z6 'm' (200 filas): min 1.000  max 1.000
  carrera Z7 'm' (100 filas): min 1.000  max 1.000
  carrera Z3 's'  (18 filas): min 0.250  max 1.000   <- aquí sí discrimina
```

**Por qué importa.** La doctrina §3 dice que la palanca de Z8 (y de nado Z6) es
**la arquitectura del descanso** (R6: «el macro-descanso se evapora 5′→3′→2′→0»).
Esa palanca **no se mide en ninguna celda de carrera por distancia**. Cualquier
detector de drift, cualquier validador de «descanso acoplado creciente» y
cualquier estimación de TSS que use densidad está ciego ahí. Y la mitad de la
dureza (el 30 %) simplemente no se calcula.

**Matiz importante**: la espina JSONB sí lleva el descanso correcto (verificado
en #3404 y #3484), así que la publicación a intervals.icu y lo que ve el atleta
están bien. Es la métrica derivada la que está muda.

**Arreglo propuesto.** Convertir el descanso a la unidad del trabajo usando el
ritmo implícito de la celda (`zone_volume_seconds / zone_volume_meters`) o, mejor,
persistir `recovery_seconds` y `recovery_meters` por separado y calcular la
densidad siempre en segundos. Hoy hay un campo escalar que no puede representar
dos unidades.

---

### P0-3 · Tras el backfill, `zone_volume_meters` significa cuatro cosas distintas

**Qué pasa.** `scripts/backfill-zone-volume-meters.ts` (archivo 2026-10-11-scripts-versionados) rellenó 141 celdas con la
**mediana** del `zone_amount` de la espina, redondeada a 50 m. En celdas de
volumen constante eso es exacto y correcto. En celdas `creciente` o de
`rotación`, la mediana **no es un objetivo**: es el punto medio de una rampa.

**Evidencia (Q4, rango de `zone_amount` de la celda como % del canónico
backfilleado):**

| Familia | Celdas | Canónico | Rango de la espina |
|---|---|---|---|
| carrera Z4 `desarrollo_habilidad` | 10 | 4.000-16.000 | hasta **150 %** |
| carrera Z7 `desarrollo_progresion` | 10 | 1.200-2.750 | **110-122 %** |
| nado Z6 `desarrollo_progresion` | 10 | 750-900 | **97-120 %** |
| carrera Z6 `desarrollo_progresion` | 10 | 1.700-3.250 | **98-112 %** |
| nado Z6 `desarrollo_habilidad` | 10 | 700-1.800 | 52-82 % |
| **carrera Z3 activar (hoy)** | 9 | 7.000-21.000 | **0,8-1,8 %** ✓ |
| **carrera Z3 mantenimiento (hoy)** | 9 | 3.000-10.000 | **0,3-1,3 %** ✓ |

Caso concreto — **b538, carrera Z7 progresión N1, canónico 1.200 m**:

```
vi1  3x200 Z7 r=2’    =  600 m   (−50 %)
vi5  3x350 Z7 r=3’    = 1050 m   (−13 %)
vi10 4x500 Z7 r=4’    = 2000 m   (+67 %)
```

Ni un solo peldaño de esa celda está a ±3 % de su «canónico». **La celda es una
rampa de volumen creciente y el canónico la describe como si fuera constante.**

**Por qué es P0 y no P2.** `deriveAnchorVolume`
(`lib/ai/rung-generator.ts:528-548`) usa ese canónico como **objetivo duro**:
alimenta `targetVolume`, que filtra el catálogo (`volumeMatches`), va literal al
prompt del LLM («Volumen en zona objetivo: X EXACTOS») y hace que
`verifyAttempt` rechace y reintente. Tolerancia ±5 % por defecto y **±3 %** en
`generate_workout_alternative` (`lib/ai/alternative-tools.ts:329-332`). El ancla
se calcula **antes** de que `deriveMechanic` sepa que la celda es de volumen
creciente. Resultado: pedir un peldaño nuevo en carrera Z7 progresión N1
producirá 1.200 m — aplanando la rampa.

Efecto secundario: antes del backfill el ancla caía a la rama «mediana de
hermanos medibles», que se **recalculaba en vivo**. Ahora es un número
congelado hoy que se desincroniza en cuanto la espina cambie.

**Además, `zone_volume_seconds` ya arrastraba dos semánticas**:
- **sobre de sesión** (b10 = 4.800 s = 80′, pero el Z3 real va de 1.200 a 4.800 s);
- **volumen del primer peldaño** (b245 carrera Z7 mant. N1 = 60 s, y la escalera
  sube a 140 s).

**Arreglo propuesto.** (a) Marcar el origen del canónico (`coach_excel` |
`mediana_espina`) o no rellenarlo en celdas cuya espina tenga rango >10 %; (b)
en `deriveAnchorVolume`, calcular `deriveMechanic` ANTES y, si la mecánica es
`volumen`, no usar el canónico como ancla sino interpolar por posición del
peldaño; (c) revertir a NULL las ~50 celdas `creciente`/`rotación` del backfill
(el `.jsonl` de rollback está en `~/entrenos-backups/backfill-zone-volume-meters.2026-08-05T15-02-33-921Z.jsonl`).

---

### P0-4 · La columna nado Z3 no es una escalera: son 10 pares de gemelos

**Evidencia (Q9)**: los 10 bloques (512, 524-532) tienen **2 peldaños y los dos
son el mismo texto literal**, y los 20 están mal medidos por el P0-1.

```
b524 N1  vi1 #2688 6x100Z3 c/2'      pz=1 lb=600  h=1.000
b524 N1  vi2 #2689 6x100Z3 c/2'      pz=1 lb=600  h=1.000   <- idéntico
b532 N10 vi1 #2704 14x100Z3 c/1'5"   pz=1 lb=1400 h=1.000
b532 N10 vi2 #2705 14x100Z3 c/1'5"   pz=1 lb=1400 h=1.000   <- idéntico
```

A ojo de entrenador el contenido es razonable (100s a Z3 al c/, subiendo repes y
apretando el send-off por nivel: el escalado por nivel es limpio y sensato). Lo
roto es la **estructura**: dos filas iguales no son una progresión, y la señal
`hardness=1,000` en las 20 dice «el peldaño más duro posible» para lo que es un
peldaño 1. Cualquier selector que ordene por dureza tratará nado Z3 como la zona
más dura del catálogo.

**Arreglo propuesto.** Borrar el duplicado (dejar `vi1`) y decidir con el coach si
esta columna necesita escalera de 10 o si es una celda de «sesión computada»
(doctrina §2.9). Y arreglar P0-1 para que las 10 filas midan lo que son.

---

### P0-5 · Nado Z7 es una columna ciega (160 sin medir + 20 mal medidos de 200)

**Evidencia (Q10)**: de los 200 peldaños de nado Z7 (b195-b214), **160 no tienen
`zone_amount` ni `hardness`** pese a estar `parsed`, y de los 40 medidos, 20
están soldados por el P0-1.

Causa: las descripciones sin etiqueta de zona (`6x50 c/2’`, `2x(1x100 c/4’;4x50
c/1’)R’:3’ o 200Z1`) hacen que `flatten` marque `inZone = false` para trabajo
real — el parser lo cuenta **como descanso, en silencio y sin warning**. Solo las
4 filas por celda que llevan `Z7` pegado se miden… y las que además usan `c/` se
sueldan.

```
b204 N10 vi2  20x50 c/1’            -> sin medir (no hay Z7 en el texto)
b204 N10 vi3  2x(6x75 Z7 r’:1’30")  -> pz=12 lb=75  h=0.083   ✓ bien
b204 N10 vi10 9x100 Z7 c/4’         -> pz=1  lb=900 h=1.000   ✗ soldado
```

Consecuencia práctica: **el 80 % de nado Z7 no existe para el motor**. No se puede
seleccionar por dureza, no entra en la dureza de la celda, no alimenta el
sparkline ni el detector de drift.

**Arreglo propuesto.** Re-notar las 160 filas añadiendo `Z7` a la serie principal
(mismo gesto que la re-notación del bloque 8: es un cambio de texto, no de
entreno) y arreglar P0-1. Prioridad alta porque es una columna entera.

---

## P1 — violan doctrina o chirrían a ojo de entrenador

### P1-1 · El descanso calcado POR POSICIÓN queda 2-3× fuera del molde en los niveles bajos

Es la «duda gorda» que los dos docs de cierre declararon. **Confirmada y
cuantificada.** El molde b18 usa 20″ para una pieza de 120″ (`18x500` a 4:00/km)
→ ratio descanso/pieza **0,167**. Los calcos:

| Celda | Peldaño | Duración de la pieza | Descanso | ratio | vs molde |
|---|---|---|---|---|---|
| b11 N1 mant. | `15x200Z3 r=20"` | **64″** | 20″ | 0,31 | **×1,9** |
| b13 N3 mant. | `8x500Z3 r=20"` | 120″ | 20″ | 0,167 | ×1,0 ✓ |
| b19 N9 mant. | `20x500Z3 r=20"` | 114″ | 20″ | 0,175 | ×1,05 ✓ |
| b1 N1 act. | `23x300Z3 r=25"` | 77″ | 25″ | 0,32 | ×1,9 |
| b9 N9 act. | `23x900Z3 r=25"` | **190″** | 25″ | 0,13 | **×0,79** |
| b11 N1 mant. | `2x1500Z3 r=2’20"` | 480″ | 140″ | 0,29 | ×2,2 |
| b19 N9 mant. | `2x5000Z3 r=2’20"` | 1140″ | 140″ | 0,12 | ×0,74 |

Traducción de entrenador: **25″ después de 900 m de tempo (3′10″) no es un
descanso, es pararse a atarse el cordón** — o lo quitas y escribes el continuo,
o le das 45-60″. Y **2′20″ entre dos 1.500 en N1 es descanso de Z4 aplicado a un
Z3 suave**: en una sesión de 16′ metes 2′20″ de parón, casi el 15 % del sobre.

Arreglo: es el retoque de **un solo campo por fila** que el propio doc ofrecía
como alternativa (acople por TAMAÑO, no por posición). Regla concreta:
`r ≈ 0,17 × duración de la pieza`, redondeado a 5″, con suelo de 20″ y techo de
2′30″. Eso reproduce el molde exactamente y arregla los extremos.

### P1-2 · `15x200Z3 r=20"` (b11 N1 vi1, #3476) — la pieza no existe a Z3

200 m al ritmo implícito de esa celda (5:20/km) son **64 segundos**. Un
entrenador no fracciona 16′ de tempo en 15 trozos de un minuto: eso es textura
de Z6 aplicada a una dosis de Z3. El propio doc lo declara («única pieza NUEVA
como principal — 200 solo existía como cola»). Confirmo que chirría: es el peor
peldaño de los 144.

Alternativa que respeta el molde y el vocabulario: `10x300Z3 r=20"` para el p1 y
correr los demás un puesto, o arrancar directamente en `8x400 r=20"` (aunque el
resto se salga del ±1,5 %: para una sesión de 16′ prefiero 3.200 m redondos que
15 piezas de 200).

### P1-3 · El precipicio p7→p8 de la columna activar (los 9 niveles)

| Nivel | p7 | dureza | p8 | dureza | salto |
|---|---|---|---|---|---|
| N1 | `4x1500 +1000` (5 piezas) | 0,214 | `4000+3000` (2 piezas) | 0,571 | **×2,67** |
| N5 | `4x3000 +1000` (5 piezas) | 0,231 | `7000+6000` | 0,538 | ×2,33 |
| N9 | `4x4500 +3000` (5 piezas) | 0,214 | `11000+10000` | 0,524 | ×2,45 |

Los siete primeros peldaños suben ×1,2-1,4 cada uno y luego, de golpe, la sesión
pasa de cinco trozos a dos. **Falta el peldaño de tres trozos.** La hermana de
mantenimiento sí lo tiene (b18 p8 = `3x3000`), y por eso su curva es suave
(0,200 → 0,333 → 0,500). El molde N8 de activar arrastra el mismo hueco, así que
el calco es fiel — pero fiel a un defecto.

Arreglo: insertar un `3x…` entre el p7 y el p8 (p.ej. N1 `3x2000 +1000`,
h≈0,286) y correr la escalera, o aceptar que la columna activar tiene 7 peldaños
útiles y 3 de remate.

### P1-4 · La cola compite con la pieza en 39 peldaños

La regla declarada es «cola siempre menor que la pieza». Se cumple, pero por poco:

| Peldaño | Texto | cola/pieza |
|---|---|---|
| b7 N7 vi7 (#3464) | `4x3500Z3 r=1’Z1 +3000Z3` | **86 %** |
| b1 N1 vi6 (#3409) | `5x1200Z3 r=50"Z1 +1000Z3` | 83 % |
| b16 N6 vi3 (#3523) | `7x900Z3 r=30"Z1 +700Z3` | 78 % |
| b8 N8 vi7 (#2729) | `4x4000Z3 r=1'Z1 +3000Z3` | 75 % (molde) |

`4x3500 +3000` un entrenador lo lee y pregunta «¿y por qué no 5×3400?». Cuando
la cola pasa del 50 % de la pieza deja de ser una cola y es una pieza más corta
mal disfrazada. Propuesta de regla: **cola ≤ 50 % de la pieza**; si no cabe,
mover una unidad al número de repeticiones.

### P1-5 · La meseta del N3 de mantenimiento (b13 vi6-vi9)

```
vi6  2x1500Z3 r=1’Z1    +1000Z3   h=0.375
vi7  2x1600Z3 r=1’10"Z1 +800Z3    h=0.400
vi8  2x1700Z3 r=1’40"Z1 +600Z3    h=0.425
vi9  2x2000Z3 r=2’20"Z1           h=0.500
```

Cuatro peldaños que son la misma sesión. La diferencia entre el vi7 y el vi8 son
100 m en la pieza y 200 en la cola: **imperceptible en el entrenamiento**, y
`1600`/`1700` no son distancias que nadie escriba. Encima N2 y N3 comparten foto
(4.000 m, 16′ los dos), así que el catálogo tiene 20 sesiones donde debería
tener 10 y un hueco de nivel. Es lo que el propio doc levanta como duda 1.

Arreglo: fundir vi7-vi8 en uno y usar el hueco para una forma distinta (una
pirámide `800+1200+1200+800`, que está en el repertorio del coach), o corregir la
coordenada de N3 (¿4.500? ¿18′?) y re-sembrar.

### P1-6 · Las coordenadas del Excel son incoherentes entre las dos columnas

Ritmo Z3 implícito por celda (`zone_volume_seconds / zone_volume_meters`):

| Nivel | activar | mantenimiento | Δ |
|---|---|---|---|
| N1 | 4:17/km | **5:20/km** | 63″/km |
| N2 | 4:15 | 4:00 | 15″ |
| N3 | 4:13 | 4:00 | 13″ |
| N4 | 4:00 | 4:00 | 0 |
| N5 | 3:51 | 4:00 | −9″ |
| N6 | 3:44 | 4:00 | −16″ |
| N7 | 3:39 | 4:00 | −21″ |
| N8 | 3:35 | 4:00 | −25″ |
| N9 | 3:31 | 3:48 | −17″ |

Dos lecturas incómodas: (a) **la columna de mantenimiento dice que N2 a N8 corren
Z3 exactamente igual, a 4:00/km** — el eje de nivel está plano, solo cambia el
volumen; (b) el N1 de mantenimiento (5:20) y el N1 de activar (4:17) describen a
dos atletas distintos. Esto es **pre-existente del Excel**, pero ahora hay 144
peldaños construidos encima, así que conviene zanjarlo antes de propagar.

### P1-7 · La tabla de techos continuos (§2.1) no sirve como validador tal cual

Medido `longest_bout` contra la tabla de la doctrina:

| Regla §2.1 | Incumplimientos |
|---|---|
| nado Z6 ≤ 100 m | **254** peldaños (máx. 750 m) |
| carrera Z6 ≤ 400 m | **63** peldaños (máx. 1.000 m) |
| nado Z7 ≤ 100 m | 20 (máx. 900 m) |
| nado Z8 ≤ 75 m | 32 (máx. 300 m) |
| nado Z5 ≤ 400 m | 4 (máx. 600 m) |

Parte de esto es el P0-1 (piezas soldadas). Pero **no todo**: los 63 de carrera Z6
son reales y vienen de la familia `desarrollo_progresion` reimportada el
2026-08-03 (`3x1000Z6 r=2’`, `5x900Z6 r=3’`), material del coach que
sencillamente no estaba en los 20 bloques con los que se midió la doctrina. La
tabla se escribió antes de esa reimportación.

**No pido cambiar los entrenos: pido actualizar la tabla** (o declarar el techo
por familia, no por zona) antes de convertirla en validador de código. Si se
codifica hoy tal cual, rechaza material bueno del coach.

### P1-8 · El índice 10 de carrera Z8 mantenimiento no es foto del coach

Los 8 bloques 295-302 tienen **9 peldaños `llm_variation` (2026-08-01) y 1 solo
del coach**, y el que sobrevive está en el `vi1`, no en el 10:

```
b301 N9 vi1  #2260  NULL         2026-05-24  6x20"prog a Z8 r=2’      <- del coach
b301 N9 vi10 #2794  llm_variation 2026-08-01  2x60" prog a Z8 R=6’    <- máquina
```

Es coherente con el corolario del §5.bis («el entreno existente era el SUELO, se
genera hacia arriba»), así que probablemente sea la tanda 2 corregida y
bendecida — pero **es la única columna del catálogo donde el índice 10 no es
material del coach**, y conviene que él lo confirme. Añadido: el texto del vi10 se
repite literal en N7-N10 y el del vi9 en N3-N6 — las «filas degeneradas casi
idénticas» que el propio doc advertía.

---

## P2 — pulido

1. **90 celdas relleno de un solo peldaño** en Z1/Z2 de las tres disciplinas. La
   doctrina §2.9 ordena retirarlas («Z1/Z2 → sesiones computadas»). Siguen ahí.
2. **34 celdas completamente vacías**: nado Z5 activar N1-N10 (b53-62), nado Z5
   habilidad N1-N6 (b63-68), nado Z5 mant. N1-N10 (b73-82), nado Z6 mant. N1-N7
   (b135-141), bici Z5 mant. N10 (b84). Tienen coordenada pero cero contenido: si
   el planificador cae ahí, no hay nada que asignar.
3. **`30x200Z6 r=20"Z1`** (#2288, b184 N10) está justo EN el límite de la ley
   «<30 SIEMPRE», no por debajo. El tope real medido del coach era 28. Decidir si
   la ley es `<30` o `≤30` antes de codificarla.
4. **Apóstrofo mezclado**: #2729 quedó con apóstrofo recto (`r=1'Z1`) mientras
   los otros 62 peldaños de las columnas nuevas usan el tipográfico (`r=1’Z1`).
   En toda la BD: 91 rectos vs 2.833 tipográficos. Parsea igual, pero rompe
   búsquedas y diffs.
5. **Piezas fuera del vocabulario** que los propios docs declaran: `9500+5500`
   (b6 vi9), `2700` (b7 vi6), `1700` (b13 vi8), `2200`/`2800` (b7/b9). Ninguna es
   un error; todas son candidatas al retoque del coach en la UI.
6. **Trazabilidad floja**: 114 de 462 bloques sin `family_id`, solo 40 familias
   para 348 bloques enlazados, `progression_semantics` sin sembrar en ninguna
   celda (esperado: pendiente de bendición), y `peldano_locked` a false en las
   3.326 filas — nada protege las fotos del coach de un `UPDATE` accidental.
7. **Observación, no defecto**: el **51,5 %** de las celdas medidas (140 de 272)
   pican en el último peldaño, frente al 25 % que la doctrina §2.6 midió en el
   histórico. La explicación es que en el catálogo el `vi10` es la foto continua
   del coach (eje *peldaño-tier*), no el pico de una escalera semanal (eje
   *peldaño-semana*) — exactamente los dos ejes que el §1 dice que están
   aplastados en un índice. Merece la pena tenerlo presente cuando se separe:
   **la escalera semanal no puede recorrer el `variation_index` de 1 a 10, porque
   eso siempre acaba en máximo.**

---

## Cómo leer las señales del piloto tras esta revisión

| Flag de `semantica-progresiones-piloto.md` §3 | Estado hoy |
|---|---|
| `senal_rota_parser` (b8) | **CERRADO** — re-notación verificada, dureza 0,042→1,0 limpia |
| `za_falsos_parser` / `h_falsos_parser` (b105-108, b124) | **VIVOS** — y son un caso del P0-1, no incidentes sueltos |
| `sin_medir_parcial` (b10 vi6, b20 vi6) | **VIVO** — `10+9+…+1’ r=3’Z1` sigue sin zona, sin medir |
| `desvio_repertorio` (b10, b20) | **VIVO** — la pirámide vi5 (h 0,321) sigue por encima del vi7 (0,267) |
| `serie_identica_niveles` | **VIVO y peor de lo descrito**: 711 grupos de texto compartidos entre celdas de la misma columna y **30 entre columnas vecinas** (Q6) |
| `mecanica_contradice` | **VIVO** — 318 celdas con `progression_mechanic`, ninguna con `progression_semantics` que la corrija |

Sobre el roce entre columnas vecinas (30 grupos, 111 filas): casi todo es choque
entre las familias reimportadas el 2026-08-03 (`desarrollo_progresion`,
`desarrollo_habilidad` de carrera Z4/Z5/Z6/Z7) y las de mayo (`mantenimiento`).
Ejemplo: `4x2’Z5 r=2’Z1` aparece en b535/b541/b547/b553/b559/b565/b571 (progresión
N1-N7) **y** en b97 (mantenimiento N3). No es material inventado — es el mismo
entreno indexado en dos columnas. Decisión del coach: ¿es legítimo o hay que
divergir?

---

## Orden de ataque sugerido (decide el coach)

1. **P0-1** (parser: send-off `c/` y `R=` sin zona). Un arreglo, ~101 filas
   reparadas, y desbloquea la mitad de los «incumplimientos» de techos del P1-7.
   Sin esto, la dureza no es fiable en cinco columnas.
2. **P0-3** (revertir el canónico backfilleado en las celdas `creciente`). Es un
   `UPDATE … SET zone_volume_meters = NULL` sobre ~50 bloques con el `.jsonl` de
   rollback ya escrito, y evita que el generador aplane rampas.
3. **P0-5 + P0-4** (re-notar nado Z7 y desduplicar nado Z3). Es trabajo de texto,
   del mismo tipo que la re-notación del b8 que hoy salió bien.
4. **P1-1** (acople del descanso por tamaño en las 144 filas nuevas) + **P1-2**
   (`15x200`). Un campo por fila, con el coach mirando.
5. **P0-2** (descanso invisible en carrera por distancia). Es el más profundo —
   toca el modelo de la métrica — y el que menos urge, porque la espina está
   bien y lo que se publica al atleta es correcto.

Lo demás (P1-3 a P1-8, P2) son decisiones de doctrina que solo el coach puede
zanjar: si la columna activar necesita el peldaño de tres trozos, si N2 y N3 de
mantenimiento comparten foto a propósito, si la tabla de techos §2.1 se actualiza
con la reimportación del 3-08, y si el índice 10 de carrera Z8 mantenimiento debe
volver a ser suyo.

---

## Anexo — queries usadas

Todas son `SELECT`. Se ejecutaron vía MCP de Supabase contra
`nlxoxzvtykvjuzbwkubs` en **solo lectura**.

**Q1 · Estado de parseo por disciplina × zona**
```sql
select d.code disc, z.code zone, count(*) workouts,
  count(*) filter (where w.structure_status='parsed') parsed,
  count(*) filter (where w.structure_status<>'parsed') otros,
  string_agg(distinct w.structure_status, ',') estados
from workouts w
join workout_blocks b on b.id=w.block_id
join disciplines d on d.id=b.discipline_id
join zones z on z.id=b.zone_id
group by 1,2 order by 1,2;
```

**Q2 · Desvíos de volumen >3 % frente al canónico de la celda**
```sql
with base as (
  select w.id, w.block_id, w.variation_index, w.measure_unit, w.zone_amount,
         d.code disc, z.code zone, o.code obj, b.level_id nivel,
         case when w.measure_unit='m' then b.zone_volume_meters
              when w.measure_unit='s' then b.zone_volume_seconds end as canon
  from workouts w
  join workout_blocks b on b.id=w.block_id
  join disciplines d on d.id=b.discipline_id
  join zones z on z.id=b.zone_id
  join objectives o on o.id=b.objective_id
  where w.zone_amount is not null
    and not (d.code='natacion' and z.code='Z6' and o.code='desarrollo_progresion')
)
select block_id, disc, zone, obj, nivel, measure_unit, max(canon) canon,
  count(*) medidos,
  count(*) filter (where canon is not null
                     and abs(zone_amount-canon)/nullif(canon,0) > 0.03) fuera_3pct,
  round(max(case when canon is not null
            then abs(zone_amount-canon)/nullif(canon,0) end)*100,1) peor_pct
from base group by 1,2,3,4,5,6
having count(*) filter (where canon is not null
                          and abs(zone_amount-canon)/nullif(canon,0) > 0.03) > 0
order by fuera_3pct desc, peor_pct desc;
```

**Q3 · Las dos columnas nuevas, fila a fila** (cambiar el rango para la hermana)
```sql
select b.id||'/N'||b.level_id||' vi'||w.variation_index||' #'||w.id
  ||' | '||w.description||' | '||coalesce(w.source,'NULL')||' '||w.structure_status
  ||' | za='||coalesce(w.zone_amount::text,'—')||coalesce(w.measure_unit,'')
  ||' canon='||coalesce(b.zone_volume_meters::text,'—')
  ||' dev='||coalesce(round((w.zone_amount-b.zone_volume_meters)
             /nullif(b.zone_volume_meters,0)::numeric*100,2)::text,'—')||'%'
  ||' | pz='||coalesce(w.pieces::text,'—')||' lb='||coalesce(w.longest_bout::text,'—')
  ||' h='||coalesce(round(w.hardness,3)::text,'—') as linea
from workouts w join workout_blocks b on b.id=w.block_id
where b.id between 1 and 10          -- 11..20 para mantenimiento
order by b.id, w.variation_index;
```

**Q4 · Rango de la espina frente al canónico backfilleado** (lista de los 141
`block_id` en el `.jsonl` de backup del backfill)
```sql
select d.code disc, z.code zona, o.code obj, count(distinct b.id) celdas,
  min(b.zone_volume_meters) canon_min, max(b.zone_volume_meters) canon_max,
  max(rel.rango_pct) rango_max_pct
from (select unnest(array[1,2,3,/* … los 141 … */,591,592]) as id) bf
join workout_blocks b on b.id=bf.id
join disciplines d on d.id=b.discipline_id
join zones z on z.id=b.zone_id
join objectives o on o.id=b.objective_id
join lateral (
  select round((max(w.zone_amount)-min(w.zone_amount))
               /nullif(b.zone_volume_meters,0)::numeric*100,1) rango_pct
  from workouts w where w.block_id=b.id and w.measure_unit='m' and w.zone_amount is not null
) rel on true
group by 1,2,3 order by rango_max_pct desc nulls last;
```

**Q5 · Colas pegadas remanentes y repeticiones >30** (los dos dieron 0 filas)
```sql
select w.id, w.block_id, w.variation_index, w.description, w.structure_status
from workouts w
where w.description ~ '[0-9]x[0-9]+\+[0-9]+Z[0-9]';

with f as (
  select w.id, w.block_id, w.variation_index, w.description, w.pieces,
    (select max((m[1])::int)
       from regexp_matches(w.description,'(?<![0-9])([0-9]{1,3})\s*x','g') m) max_factor,
    (substring(w.description from '^\s*([0-9]{1,3})\s*x'))::int primer_factor
  from workouts w
)
select * from f
where coalesce(max_factor,0)>30 or coalesce(primer_factor,0)>30 or coalesce(pieces,0)>30;
```

**Q6 · Duplicados literales entre celdas distintas de la misma disciplina**
```sql
with n as (
  select w.id, w.block_id, w.variation_index vi, lower(btrim(w.description)) txt,
         d.code disc, z.code zona, o.code obj, b.level_id nivel
  from workouts w join workout_blocks b on b.id=w.block_id
  join disciplines d on d.id=b.discipline_id
  join zones z on z.id=b.zone_id
  join objectives o on o.id=b.objective_id
), g as (
  select disc, txt, count(*) n_w, count(distinct block_id) n_celdas,
    count(distinct zona) n_zonas, count(distinct obj) n_objs,
    string_agg(distinct zona,'/') zonas, string_agg(distinct obj,' + ') objs,
    string_agg(distinct 'b'||block_id||'/N'||nivel||'/vi'||vi,' ') donde
  from n group by disc, txt
)
select disc, zonas, objs, txt, n_w, donde
from g where n_celdas>1 and (n_zonas>1 or n_objs>1)
order by disc, n_w desc;
-- variante intra-celda (destapó nado Z3):
with n as (select block_id, lower(btrim(description)) txt, count(*) c,
  string_agg('vi'||variation_index,',' order by variation_index) vis
  from workouts group by 1,2 having count(*)>1) select * from n;
```

**Q7 · Detector del parser soldando repeticiones**
```sql
with f as (
  select w.id, w.block_id, d.code disc, z.code zona, o.code obj, w.variation_index vi,
    w.description, w.pieces, w.longest_bout, w.hardness,
    (substring(w.description from '^\s*([0-9]{1,3})\s*x'))::int lider
  from workouts w join workout_blocks b on b.id=w.block_id
  join disciplines d on d.id=b.discipline_id
  join zones z on z.id=b.zone_id
  join objectives o on o.id=b.objective_id
  where w.pieces is not null
)
select disc, zona, obj, count(*) n_afectados,
  count(*) filter (where pieces=1) fundido_a_1,
  count(*) filter (where hardness>=0.7) con_h_inflada,
  string_agg(distinct block_id::text,',' order by block_id::text) bloques
from f where lider is not null and pieces < lider
group by 1,2,3 order by n_afectados desc;
```

**Q8 · Descanso invisible (unidades cruzadas) y densidad muerta**
```sql
select d.code disc, z.code zona,
  count(*) filter (where w.measure_unit='m' and w.description ~ 'r *[=:]') con_descanso_escrito,
  count(*) filter (where w.measure_unit='m' and w.description ~ 'r *[=:]'
                     and coalesce(w.recovery_amount,0)=0) rec_cero
from workouts w join workout_blocks b on b.id=w.block_id
join disciplines d on d.id=b.discipline_id join zones z on z.id=b.zone_id
where w.zone_amount is not null group by 1,2
having count(*) filter (where w.measure_unit='m' and w.description ~ 'r *[=:]')>0;

select d.code, z.code, w.measure_unit, count(*),
  round(min(w.density),3) dmin, round(max(w.density),3) dmax
from workouts w join workout_blocks b on b.id=w.block_id
join disciplines d on d.id=b.discipline_id join zones z on z.id=b.zone_id
where w.density is not null group by 1,2,3 order by 1,2,3;
```

**Q9 · Monotonía de dureza por celda con ≥8 medidos**
```sql
with m as (
  select w.block_id, w.variation_index vi, w.hardness,
    lag(w.hardness) over (partition by w.block_id order by w.variation_index) prev
  from workouts w where w.hardness is not null
), agg as (
  select block_id, count(*) medidos,
    count(*) filter (where prev is not null and hardness < prev) bajadas
  from m group by block_id
)
select d.code, z.code, o.code, count(*) celdas,
  count(*) filter (where a.bajadas=0) monotonas,
  string_agg(case when a.bajadas>0 then a.block_id||'('||a.bajadas||')' end,' ') detalle
from agg a join workout_blocks b on b.id=a.block_id
join disciplines d on d.id=b.discipline_id join zones z on z.id=b.zone_id
join objectives o on o.id=b.objective_id
where a.medidos>=8 group by 1,2,3 order by 1,2,3;
```

**Q10 · Integridad de colgadas, índices y fotos del coach**
```sql
select
  (select count(*) from workouts where variation_index is null) colgadas,
  (select count(*) from workouts
     where variation_index is not null and (variation_index<1 or variation_index>10)) fuera_rango,
  (select count(*) from workouts w left join workouts p on p.id=w.parent_workout_id
     where w.parent_workout_id is not null and p.id is null) padre_inexistente,
  (select count(*) from workouts w join workouts p on p.id=w.parent_workout_id
     where w.block_id<>p.block_id) padre_en_otro_bloque,
  (select count(*) from workouts where variation_index=10 and source is not null) foto10_con_source,
  (select count(*) from workout_blocks b
     where not exists (select 1 from workouts w where w.block_id=b.id)) bloques_vacios;
```

**Q11 · Techos de tramo continuo frente a la tabla §2.1**
```sql
select d.code disc, z.code zona, count(*) medidos, max(w.longest_bout) lb_max,
  count(*) filter (where d.code='carrera' and z.code='Z6'
                     and w.measure_unit='m' and w.longest_bout>400) c_z6_gt400,
  count(*) filter (where d.code='natacion' and z.code='Z6' and w.longest_bout>100) n_z6_gt100,
  count(*) filter (where d.code='natacion' and z.code='Z7' and w.longest_bout>100) n_z7_gt100,
  count(*) filter (where d.code='natacion' and z.code='Z8' and w.longest_bout>75)  n_z8_gt75
from workouts w join workout_blocks b on b.id=w.block_id
join disciplines d on d.id=b.discipline_id join zones z on z.id=b.zone_id
where w.longest_bout is not null group by 1,2 order by 1,2;
```

**Q12 · Ritmo Z3 implícito y trabajo:descanso en p1/p9 de las columnas nuevas**
```sql
with cel as (
  select b.id, b.level_id nivel, o.code obj,
    b.zone_volume_seconds::numeric / nullif(b.zone_volume_meters,0) s_por_m
  from workout_blocks b join objectives o on o.id=b.objective_id
  where b.id between 1 and 19 and b.id<>10 and b.zone_volume_meters is not null
)
select c.obj, 'b'||c.id||' N'||c.nivel celda,
  round(c.s_por_m*1000) seg_por_km, w.variation_index vi, w.description,
  round((substring(w.description from '^\s*[0-9]+x([0-9]+)Z'))::numeric * c.s_por_m) seg_pieza
from cel c join workouts w on w.block_id=c.id
where w.variation_index in (1,9)
order by c.obj, c.nivel, w.variation_index;
```

**Q13 · Cola vs pieza en las columnas nuevas**
```sql
with c as (
  select w.id, w.block_id, b.level_id nivel, o.code obj, w.variation_index vi, w.description,
    (substring(w.description from '^\s*[0-9]+x([0-9]+)Z'))::int pieza,
    (substring(w.description from '\+([0-9]+)Z[0-9]\s*$'))::int cola
  from workouts w join workout_blocks b on b.id=w.block_id
  join objectives o on o.id=b.objective_id
  where b.id between 1 and 19 and b.id<>10
)
select obj, 'b'||block_id||' N'||nivel||' vi'||vi celda, description, pieza, cola,
  round(100.0*cola/pieza) pct
from c where cola is not null and pieza is not null and 100.0*cola/pieza >= 50
order by pct desc;
```

**Q14 · ¿Pican las escaleras en el último peldaño? (doctrina §2.6)**
```sql
with per as (
  select w.block_id, w.variation_index vi, w.hardness,
    max(w.hardness) over (partition by w.block_id) hmax,
    max(w.variation_index) over (partition by w.block_id) vimax,
    count(*) over (partition by w.block_id) medidos
  from workouts w where w.hardness is not null
)
select count(*) celdas, count(*) filter (where hardness=hmax) pican,
  round(100.0*count(*) filter (where hardness=hmax)/count(*),1) pct
from per where vi=vimax and medidos>=8;
```
