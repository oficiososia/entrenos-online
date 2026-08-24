# Sembrar una columna desde el N10 — el entrenador escribe la foto, nosotros hacemos la escalera

> **Qué es esto.** El entrenador redefinió qué es "crear un bloque principal": *«en la
> parte de bloque principal el entrenador escribiría el nivel 10 y con nuestros agentes
> o herramientas habría que proponer los diez escalones y la progresión, indicando al
> entrenador primero si quiere la progresión completa con IA o la hace él y nosotros
> hacemos los peldaños»*. O sea: crear un bloque principal **no es crear un entreno, es
> sembrar una COLUMNA del catálogo** — una `workout_families` entera: 10 celdas
> (`workout_blocks`, una por nivel) × 10 peldaños (`workouts.variation_index` 1..10).
>
> **Verificación**: todo lo que sigue está contrastado contra el código de hoy
> (`lib/ai/rung-generator.ts`, `lib/library/propagate-family.ts`,
> `lib/workouts/hardness.ts`, `components/library/ladder-preview.tsx`,
> `components/library/new-piece-form.tsx`) y contra la BD real
> (`nlxoxzvtykvjuzbwkubs`: 3.336 workouts en 438 bloques, 39 filas en `ai_usage`).
> Donde no hay dato, lo digo en vez de estimarlo en silencio.

---

## 0. El hallazgo que cambia el problema

El encargo asumía que el camino "todo IA" son **~100 generaciones medidas**. No lo son.

`propagateFamily` (`lib/library/propagate-family.ts:419`) coge los peldaños del bloque
canónico y los reescribe nivel a nivel con `resolveWithRule(structure, level_n, 1, rule)`
— **aritmética pura, cero llamadas al LLM, instantáneo**. Si el N10 tiene sus 10
peldaños, los 9 niveles restantes salen completos sin gastar un céntimo.

Luego el coste real del camino A no es 100 × LLM. Es:

| Capa | Qué produce | Cuántos | Coste |
|---|---|---|---|
| **0 · Aritmética** | los 81 peldaños derivados (9 niveles × 9) | 81 | **$0**, instantáneo |
| **1 · Catálogo** | peldaños que ya existen medidos y cuadran (`findOrGenerateRung` busca ANTES de generar, `rung-generator.ts:814-831`) | variable | **$0** |
| **2 · LLM** | los 9 peldaños del nivel **testigo**, y solo las excepciones de las otras capas | 9 + excepciones | céntimos |

Eso reordena el diseño entero: **el único trabajo caro y revisable es UN nivel de nueve
peldaños.** Todo lo demás es una regla y una multiplicación. Y de ahí sale la respuesta
al problema central — cómo se revisan 100 entrenos sin morir: **no se revisan 100. Se
revisa 1 molde, 1 regla, y se mira la forma de los otros 81.**

---

## 1. Qué falta hoy

1. **No hay por dónde sembrar una columna.** `components/library/new-piece-form.tsx`
   crea UNA pieza, y en la pestaña de bloque principal lo hace con `level: 10` y
   `objective: 'desarrollo_generico'` **a fuego** (L113/L120). No pregunta nivel, no
   pregunta objetivo, no crea familia, no propaga.
2. **La familia no tiene pantalla.** `app/(app)/library/families/[familyId]/` contiene
   `actions.ts` y `actions.test.ts` — **no hay `page.tsx`**. `FamilyScalingRulePane`
   (535 líneas, con sus tres estados `empty|pending|accepted`) se monta de prestado en
   la ficha del bloque. El hueco está cavado desde la F6 de junio y sigue vacío.
3. **No hay validador de monotonía en runtime.** La monotonía estricta de dureza
   (`inversions(...) === 0`, `MIN_RUNGS = 8`) vive solo en
   `scripts/eval/hardness-validate.ts:63`. En `lib/` y `app/` no hay ninguno. Los dos
   cierres de columna Z3 la verificaron **dentro del script de siembra**, no en el motor.
4. **El generador de escalera prohíbe la ondulación.** `generateLadderProposal`
   (`lib/ai/catalog-generators.ts:484`, `superRefine` en :509) sigue exigiendo reps
   no-crecientes (:573-580) y tamaño no-decreciente (:582-589) e iso-volumen forzado
   (:534-540, tolerancia `0.01`). La doctrina §5.1 mandó quitarlo hace una semana y
   sigue vivo: **con ese contrato no se puede sembrar una columna Z4**, cuyo repertorio
   es 43/11/46 (sube/iso/**baja**) y ~70% de peldaños con pirámides.
5. **No existe trabajo en background. Nada.** 0 `waitUntil`, 0 `after(`, `vercel.json`
   sin `crons`, sin `pg_cron` ni `pgmq`, sin edge functions. El único precedente de
   trabajo masivo (`components/library/bulk-regenerate-client.tsx`) es un pool de 3
   `fetch` **en el navegador**: si el coach cierra la pestaña, el lote muere.
6. **Z1–Z3 no tienen regla de escalado medida.** `measuredTierForZone`
   (`propagate-family.ts:245-258`) solo cubre Z4–Z8. Para una columna Z3 —justo las dos
   cerradas esta semana— la propuesta determinista se bloquea con `zone_not_measured`
   y la regla tiene que venir de la IA o del coach.
7. **`sin_cerrar` no hace nada.** Es un string dentro de
   `workout_blocks.progression_semantics.flags`, lo llevan **2 filas** (bloques 10 y 20)
   y **ningún código lo lee** para decidir: `ladder-bars.ts` lo ignora en
   `HARDNESS_POISONED` (:82) y `VOLUME_POISONED` (:89); solo se pinta como texto en el
   popover (`catalog-sheet.tsx:1313`). Existe el vocabulario, no el comportamiento.
8. **Las alternativas colgadas están construidas y sin estrenar.** Migración
   `20260804193000_alternativas_colgadas.sql`, aplicada el 04-08. En producción:
   **3.336 espina, 0 colgadas.** El mecanismo está listo y nadie lo usa.

### 1.bis Las tres mentiras del formulario (y la cuarta)

| # | Mentira | Dónde | Qué hago |
|---|---|---|---|
| (1) | El calentamiento se guarda con `zone:"Z1"` a fuego y duración tecleada | `new-piece-form.tsx:371` — `blocks: durMin > 0 ? [{reps:1, zone:"Z1", duration_s: …}] : []` | **Se muere con este diseño.** Un calentamiento pasa por el mismo parser que el bloque principal (`NotationInput`), y "10' suave + 4x30 progresivos" se guarda como dos piezas con sus zonas. La pestaña de calentamiento deja de tener campo Duración. Encaja con el modelo de cuatro actos y con `feat: partir el calentamiento en preparacion y activacion` (7de94fb). |
| (2) | Tags auto-inferidos con el formulario vacío | `InferredTagsPreview` (:249-269) se monta sin condición (:761); en `warmup` `piece-detection.ts:137` añade `aerobico_bajo` incondicional; en `main_block` el `zone:"Z4"` por defecto (:295) produce `umbral` + `continuo` de la nada. Se persisten con `source:"auto_form"`. | **Bug puro, se arregla aparte y ya.** No inferir hasta que el campo esté sucio (`dirty`), y no persistir tags cuyo origen sea un valor por defecto. No es parte de este diseño: es deuda que este diseño no debe heredar. |
| (3) | Pide duración a mano aunque el parser ya la deduce | Invertido respecto a lo esperado: `notation-input.tsx:180-192` calcula `estimateTotalSeconds()` y la pinta como `~{totalMin} min` (:266-270) **y la tira** — el `structure` del modo texto pone `duration_s: null` (:343-346) y el bloque se guarda con `target_duration_seconds: null` (`new-piece-actions.ts:233`). El input manual solo existe en las pestañas que **no** parsean. | **La duración deja de ser un campo.** Sale siempre de la medida (`measureHardness` → `zoneSeconds`/`zone_amount`). Si el texto no parsea, no hay duración — y eso es información, no un hueco que rellenar a mano. |
| (4) | *La de propina* | El coach ve "~32 min" en pantalla y en BD queda NULL | Lo mismo que (3): la pantalla y la BD leen del mismo sitio o no se enseña. |

**Decisión sobre el formulario**: no crece a asistente. `new-piece-form` **se queda para
piezas sueltas** (calentamientos, vueltas a la calma, sesiones) y pierde la pestaña de
bloque principal, porque un bloque principal ya no es una pieza suelta: es la semilla de
una columna. El flujo nuevo vive en pantalla propia (§4). Lo que sí se comparte es el
`NotationInput` con medida en vivo — un solo componente, un solo parser, una sola verdad.

---

## 2. Contrato y flujo

### 2.1 Las dos preguntas del arranque

```
foto del coach  →  ¿techo o suelo?  →  ¿quién pone los niveles?  →  testigo  →  columna
```

**Pregunta 1 — ¿la foto es el techo o el suelo?** La ley del detector dice, literal:
*«Antes de decidir en qué peldaño está un entreno suelto, compara siempre con la familia
hermana o columna vecina que tenga escalera completa al mismo nivel y el mismo total»*.
Y avisa de que la hipótesis "el único es el LÍMITE" es buen *default* pero no universal:
en carrera Z8 mantenimiento, `6x10" prog a Z8 r=2'` resultó ser el **suelo** (bl.287).
Generar hacia abajo desde un suelo produce filas degeneradas casi idénticas.

Luego el arranque **ejecuta el detector antes de preguntar nada**:

```ts
// lib/library/find-sibling-mould.ts (nuevo, puro)
export interface MouldCandidate {
  block_id: number
  level_n: number
  objective_code: string
  zone_code: string
  discipline_code: DisciplineCode
  /** Los 10 peldaños medidos de la hermana — el molde a calcar. */
  rungs: ReadonlyArray<{ idx: number; text: string; hardness: number; zone_amount: number }>
  /** Por qué es hermana, en orden de preferencia. */
  match: "mismo_total" | "misma_zona_otro_objetivo" | "misma_zona_otra_disciplina" | "mismo_objetivo_otra_zona"
  /** |total_hermana − total_foto| / total_hermana */
  volume_diff: number
}

export function findSiblingMould(
  photo: { discipline_code: DisciplineCode; zone_code: string; objective_code: string; level_n: number; zone_amount: number; unit: "s" | "m" },
  candidates: readonly CandidateCell[],
): MouldCandidate | null
```

Orden de búsqueda, de mejor a peor —**y el primero que exista gana, no se mezcla**:

1. **Misma disciplina + misma zona + otro objetivo, mismo nivel, mismo total ±5%**, con
   escalera completa (≥8 peldaños medidos). Es la definición operativa de "hermana" del
   doc de doctrina (bl.287 / `desarrollo_generico`).
2. Misma disciplina + misma zona + otro objetivo, **otro nivel**, total más cercano.
3. Misma zona, **otra disciplina** — solo se calca la *curva de dureza*, nunca el texto
   (la dimensión de prescripción cambia: bici siempre minutos, nado siempre metros,
   carrera mixta).
4. **Mismo objetivo, zona vecina** — última opción, y el agente lo declara en su
   rationale (la doctrina ya manda heredar el repertorio de la zona vecina donde la
   confianza es media/baja).

**Si no hay ninguna hermana**: no invento y no pido un segundo entreno "por si acaso".
Pido **el peldaño 1** —y solo entonces—, porque con dos puntos tengo la horquilla y con
uno solo no sé ni si voy hacia arriba. La UI lo dice con esas palabras: *«No tengo con
qué compararlo. Escríbeme también el más fácil de esta columna y te hago los ocho de en
medio.»* Eso resuelve de paso el "¿techo o suelo?": si me da dos, el más duro medido es
el 10 y el otro el 1, y no hay que preguntar nada.

> **Por qué pedir el peldaño 1 y no inventar desde la doctrina.** El corolario 1 de la
> ley del detector es explícito: *«Si existe molde de Borja para esa mecánica, se CALCA
> — no se extrapola de principios.»* Cuando no hay molde, extrapolar es exactamente lo
> que produjo `40x400` y `92x25`. Un dato del coach cuesta 20 segundos y vale más que
> nueve generaciones.

**Pregunta 2 — ¿quién pone los niveles?**

- **Camino A (todo IA)**: la foto de N10 la escribe él; las fotos de N1..N9 salen de la
  `scaling_rule` de la familia; los 90 peldaños salen del molde.
- **Camino B (niveles suyos)**: escribe las fotos que quiera (las 10, o 3, o 1 más).
  Los huecos se escalan. Los peldaños los hacemos siempre nosotros — eso no es opcional
  en ninguno de los dos caminos, porque es lo que él pidió.

Los dos caminos convergen tras el testigo: la única diferencia es de dónde salen las 10
fotos. Eso es importante para la obra: **no son dos flujos, son dos orígenes del mismo
flujo.**

### 2.2 El orden de siembra (qué se persiste y cuándo)

Esta es la decisión de persistencia, y la resuelvo **sin tabla nueva y sin migración**.

| T | Qué | Dónde se escribe | Marca |
|---|---|---|---|
| **T0** | La foto del coach | `workout_families` (crear si no existe) + `workout_blocks` del N10 + `workouts` con `variation_index=10` | `source='coach'`, `peldano_locked=true` |
| **T1** | Los 9 peldaños del testigo | `workouts` 1..9 del mismo bloque canónico | `source='llm_variation'`, `peldano_locked=false` |
| **T2** | La regla de escalado | `workout_families.scaling_rule` | `progression_proposal_source` |
| **T3** | Los 81 derivados, **solo de los niveles aprobados** | `propagateFamily(familyId, db, { onlyLevels })` | `derived_from_canonical_at` |

**Por qué NO un borrador aparte, ni una tabla `column_seed_runs`, ni las colgadas:**

- **Las colgadas no sirven.** `parent_workout_id` apunta a **un peldaño de la espina del
  mismo bloque**. Una columna en propuesta abarca 10 bloques que aún no existen: no hay
  padre del que colgar. Las colgadas son el mecanismo de *afinar un peldaño ya sembrado*
  — y ese sí es su sitio aquí (§3.4), pero no el del borrador.
- **Nada persistido es inaceptable.** Sin background jobs, un `POST` que genera 9
  peldaños con 3 intentos y 90 s de timeout cada uno **no cabe en una función**. El
  trabajo tiene que ser reanudable, y para reanudarse tiene que estar escrito.
- **Una tabla de borrador es duplicar el catálogo.** Tendría las mismas columnas, la
  misma medida, los mismos invariantes — y una segunda verdad que mantener sincronizada.
- **La foto del coach no puede ser un borrador jamás.** Es suya. Se escribe en cuanto la
  teclea. Si el proceso muere después, lo que queda en el catálogo es exactamente lo que
  había antes de esta funcionalidad: una celda con su foto y sin escalera. Ese es el
  estado que los dos cierres de columna Z3 se encontraron y supieron cerrar.

**El estado "en obras" es un flag, no una tabla.** El bloque canónico nace con
`progression_semantics.flags = ["en_siembra"]`, `confianza: "baja"`, `origen: "agente"`.
Al aprobar el coach: se quita el flag, `origen: "coach"`, `confianza` según el detector.

> **Por qué `en_siembra` y no reutilizar `sin_cerrar`.** `sin_cerrar` ya lo llevan los
> bloques 10 y 20 con el significado del coach *«esta columna está sin desarrollar»*.
> Darle comportamiento cambiaría esas dos filas de golpe y sin querer. `flags` es
> `readonly string[]` con parser tolerante (`progression-semantics.ts`), así que añadir
> un valor **no necesita migración**. Son dos ideas distintas y merecen dos palabras:
> `sin_cerrar` = "esto lo sé y lo asumo", `en_siembra` = "estoy trabajando en ello".

### 2.3 El motor, ensamblado

```ts
// lib/library/seed-column.ts (nuevo — orquesta, no reimplementa)

/** Paso 1: la foto entra al catálogo y crea la columna. Sin IA. */
export async function plantPhoto(db: Db, input: {
  coord: CellCoord            // discipline_code, zone_code, objective_code, level_n
  text: string
}): Promise<{ familyId: string; blockId: number; workoutId: number; metrics: HardnessMetrics }>

/** Paso 2: el testigo. 9 llamadas a un motor que YA existe. */
export async function generateWitnessLadder(db: Db, input: {
  blockId: number
  mould: MouldCandidate | null       // de findSiblingMould
  targets: readonly number[]         // 9 durezas objetivo, del molde o de la horquilla
  signal?: AbortSignal
}): Promise<ReadonlyArray<RungProposal>>   // findOrGenerateRung, uno por peldaño

/** Paso 3: los 81. Aritmética. `onlyLevels` ya existe en PropagateFamilyOptions. */
//  propagateFamily(familyId, db, { onlyLevels: approvedLevels, anchorLevel: 10 })
```

`generateWitnessLadder` **no genera nada nuevo**: llama 9 veces a
`findOrGenerateRung(db, {…coord, durezaObjetivo, volumen: {modo:'igual'}, tolerancia,
excludeWorkoutIds}, {usageTool: 'sembrar_columna'})`, que ya hace buscar → generar →
medir → verificar ley dura → reintentar (3 intentos) → fallo honesto con avisos. Lo único
que aporta la capa nueva es **de dónde salen las 9 durezas objetivo**:

- **Con molde**: la curva de la hermana, calcada posición a posición. Los dos cierres Z3
  lo hicieron así — molde b8: `0,042 · 0,053 · 0,079 · 0,105 · 0,132 · 0,158 · 0,211 ·
  0,526 · 0,632 · 1,0`; molde b18: `0,056 · 0,067 · 0,083 · 0,100 · 0,111 · 0,167 ·
  0,200 · 0,333 · 0,500 · 1,0`. La rima con el molde salió 0,011–0,045 (activar).
- **Sin molde, con horquilla** (el coach dio p1 y p10): interpolación geométrica entre
  `h(p1)` medida y `1,0`, porque las dos curvas reales son convexas, no rectas.
- **Sin molde y sin horquilla**: no se genera. Se pide el peldaño 1. No hay tercera vía.

**El paralelismo**: pool de 3, copiado de `bulk-regenerate-client.tsx:53`
(`MAX_CONCURRENT = 3`) — el único patrón de lote que existe y que ya está depurado
(el P1 de fallos parciales está cerrado: cuenta el booleano de retorno, no intentos,
`:239-241, :354-368`). 9 peldaños con pool de 3 son ~3 tandas: cabe de sobra en un
request. Los 81 derivados no llaman a nadie.

---

## 3. La revisión de 100 entrenos

Este es el problema. La respuesta corta: **el coach nunca revisa 100 entrenos, porque
los 100 no son 100 objetos independientes — son el producto de 1 molde y 1 regla.** Se
revisa lo que los genera y se mira la forma de lo generado.

### 3.1 La muestra no es un muestreo: es un ORDEN

La jugada central es que **la muestra representativa se decide antes de generar, no
después**. Se genera **primero y solo** el nivel testigo. El coach lo lee entero. Si el
molde es suyo, se abre el grifo; si no, se ha gastado el 10% del trabajo y ninguna
paciencia.

**El testigo es N10.** Tres razones, en orden de peso:

1. **Él escribió su peldaño 10.** Tiene el ancla en la cabeza; juzgar los 9 que llevan
   hasta ella es juzgar el camino a un sitio que conoce.
2. **Es la dosis más alta**, donde la ley dura muerde más fuerte (topes de tramo
   continuo, <30 repes) y donde el repertorio de la zona se ve entero.
3. **Es el canónico.** Es literalmente el único nivel del que salen los otros nueve
   (`anchorLevel: 10`). Si el testigo es bueno y la regla es buena, los 81 son buenos
   por construcción — y lo que quede lo caza la medida.

Y **la horquilla de N1** son 2 textos más: el peldaño 1 y el 9 del nivel más pequeño,
porque ahí es donde vive la degeneración (el corolario del detector: *generar hacia
abajo desde un suelo produce filas casi idénticas*).

> **La muestra obligatoria son 11 textos: los 9 del testigo + los peldaños 1 y 9 de N1.
> Los otros 79 no se leen — se miran.**

### 3.2 Los otros 79 se ven como FORMA (Boceto B, reutilizado tal cual)

`components/library/ladder-preview.tsx` ya dibuja una escalera como esqueleto + perilla
+ barras, y —clave— **no come filas de BD**: come 4 valores derivados
(`catalog-sheet.tsx:1297-1336`).

```ts
interface LadderPreviewProps {
  summary:    LadderSummary                  // summarizeLadder(steps)
  mode:       "off" | "compact" | "full"
  steps:      readonly string[]
  bars?:      LadderBars | null              // buildLadderBars(rungs, semantics)
  semantics?: ProgressionSemantics | null
}
```

Para pintar la rejilla 10×10 basta producir, por nivel, `{idx, text, hardness}` de sus
10 peldaños. **Se reutiliza sin tocar el componente.** Lo único que hay que añadirle es
una prop de variante: hoy llama a `ProgressionHeader` con `variant="cell"` **a fuego**
(`ladder-preview.tsx:117`), tipografía 10–11px y `truncate` en cascada — dimensionado
para celda de rejilla. `ProgressionHeader` ya soporta `variant="popover"` (14px, sin
truncate); solo falta dejar elegir. Es un cambio de una línea y su test.

La escala de dureza de las barras es **absoluta 0–1** (`ladder-bars.ts`), justo lo que
hace falta: las filas de distintos niveles son comparables entre sí de un vistazo.

Lo que el ojo caza en esa rejilla, y que ninguna tabla de 100 filas enseña:

| Lo que se ve | Lo que significa |
|---|---|
| Una fila que no sube | La escalera de ese nivel no progresa (`hardness_span` ≈ 0) |
| Dos filas idénticas | El escalado no separa esos niveles → `ladder_collapses` |
| Una barra que rompe la rampa | Un peldaño fuera de sitio (el precipicio p7→p8 del molde b8 fue P1-3 en la revisión del 05-08) |
| Una fila más corta | Peldaños que no se pudieron generar |
| Una fila con **una sola barra al final** | Celda huérfana: tiene su foto y le falta la escalera — **el catálogo no lo disimula** |

### 3.3 Aprobar: la unidad es el NIVEL

Tres granos posibles, y elijo uno:

- **Columna entera** → todo o nada. Rechaza la realidad: si 2 niveles salen mal, tirar
  8 buenos es absurdo.
- **Peldaño** → 100 decisiones. Es el problema, no la solución.
- **Nivel** ✔ → un nivel es un producto coherente: un bloque y su escalera de 10. Se
  siembra **atómicamente** (los 10 peldaños en una transacción) o no se siembra. Un
  nivel medio sembrado es una escalera que miente.

**Si aprueba 8 y rechaza 2:**

1. Los 8 se siembran **ya** — `propagateFamily(familyId, db, { onlyLevels: [10,9,8,7,6,5,3,2] })`.
   `onlyLevels` ya existe en `PropagateFamilyOptions` (`propagate-family.ts:67-106`). No
   hay que esperar a los otros 2.
2. Los 2 rechazados **no desaparecen: quedan huérfanos**. Su celda se crea con la foto
   escalada en `variation_index = 10` y **sin peldaños 1..9**. Ese estado no hay que
   inventarlo: es exactamente el que se encontraron los dos cierres de columna Z3
   —*«los 8 bloques huérfanos no estaban vacíos: tenían exactamente un entreno, el punto
   final de la progresión»*— y para el que ya existe todo el circuito de cierre. La
   rejilla lo pinta como una fila con una sola barra al final, que se lee de un vistazo
   como "aquí falta la escalera".

   > **Ojo con el invariante.** El docblock de `onlyLevels` (`propagate-family.ts:72-77`)
   > declara que *«nunca deja una familia con menos de 10 niveles»*. Un nivel rechazado
   > **no** puede ser un nivel ausente. Por eso la aprobación parcial es de dos piezas:
   > `propagateFamily({onlyLevels: aprobados})` para los que llevan escalera, y un
   > `upsertOrphanLevel(level_n)` que crea la celda con su foto escalada y nada más para
   > los rechazados. La familia siempre tiene sus 10 celdas.
3. El planificador no puede elegir lo que no está: una celda con un solo peldaño ofrece
   ese peldaño y ya. No hace falta filtro nuevo. Lo que sí hace falta es que la celda
   huérfana lleve `flags: ["sin_cerrar"]` — **aquí sí**, y con su significado original:
   *esto lo sé y lo asumo*.
4. Al rechazar, **una sola pregunta**: *«¿de quién es la culpa?»*
   - **De este nivel** → se rehace solo ese (9 generaciones, ~1 céntimo).
   - **De la regla** → el coach toca la perilla, y **antes de gastar** se le dice a qué
     niveles afecta el cambio. Los aprobados que la nueva regla no mueve **se quedan
     como están**; solo se rehacen los que cambian.

Esa segunda rama es la que evita el bucle infinito: un rechazo que en realidad acusa a
la regla no debe arreglarse regenerando un nivel una y otra vez.

### 3.4 El lápiz rojo

**Lo que él toca queda intocable.** Ya hay tres candados en el esquema y no hace falta
ninguno nuevo:

| Candado | Columna | Efecto |
|---|---|---|
| Peldaño | `workouts.peldano_locked` | `propagateFamily` lo salta al derivar |
| Nivel | `workout_blocks.level_locked` | `upsertDerivedBlock` salta el bloque entero |
| Autoría | `workouts.source` | `'coach'` = suyo; `'llm_variation'` = generado; `NULL` = histórico importado |

Reglas:

- Todo lo generado nace `source='llm_variation'`, `peldano_locked=false`. **Etiquetado,
  como pidió.**
- Todo lo que él edita pasa a `source='coach'` y `peldano_locked=true` en el mismo
  guardado. Editar **es** bloquear: no hay que acordarse de pulsar un candado.
- La foto nace `source='coach'` + `peldano_locked=true` desde T0.
- La rejilla marca lo suyo con `✎`. En la revisión, la cuenta *«lápiz rojo: N celdas
  tuyas»* va siempre visible: es la garantía de que regenerar no le va a borrar nada.
- **Para probar una variante de un peldaño sin tocar la espina, ahí sí van las
  alternativas colgadas** — `variation_index NULL` + `parent_workout_id`. Construidas,
  aplicadas, 0 filas en producción. Este flujo es su primer uso natural.

### 3.5 Las tres pantallas

Boceto completo en `scratchpad/bocetos-columna.txt`. Resumen:

**① La foto** — un `NotationInput` con medida en vivo, el veredicto del detector
(«hermana encontrada: bl.41, mismo total, 10/10 → CALCO su molde»), y la bifurcación
A/B. Un solo botón: `[Hacer el testigo — 9 peldaños]`.

**② El testigo** — los 9 generados + la foto, en texto, con su dureza y su barra:

```
  #   forma                          dureza   barra
  1   10x500 Z4 r=1'30Z1              0,10   █▌··················
  …
  9   3000Z4 r=4'Z1 +2000Z4           0,60   █████████···········
 10   5000Z4                ✎ TUYA    1,00   ████████████████████

  ✓ monotonía estricta 1→10, sin inversiones      ✓ 10/10 parsed
  ✓ el 10 es tuyo y mide 1,00 — nadie lo toca     ✓ <30 repes · tramo bajo techo
  ⚠ salto p8→p9: 0,50 → 0,60 …                    [suavizar] [así está bien]

  ¿El molde es tuyo?   [No — cámbialo]   [Sí — escala a los 9 niveles ▸]
```

**③ El taller de la columna** — la rejilla 10×10 de barras, las perillas arriba, el
estado por fila a la derecha:

```
      peldaño→  1  2  3  4  5  6  7  8  9 10   volumen   estado
 N10 ✎testigo  ▁ ▁ ▂ ▂ ▃ ▄ ▅ ▆ ▇ █   5.000 m  ✓ aprobado
 N9            ▁ ▁ ▂ ▂ ▃ ▄ ▅ ▆ ▇ █   4.500 m  ✓
 …
 N4            ▁ ▂ ▂ ▃ ▄ ▄ ▅ ▆ ▇ █   2.400 m  ⚠ calcado de N5
 N1            ▁ ▂ ▃ ▄ ▅ ▅ ▆ ▇ ▇ █   1.200 m  ✗ p7 30x40 → 30 repes
```

> **Nota de doctrina que la pantalla debe enseñar.** Aquí **no** hay "freno final". El
> *«la escalera TERMINA CON FRENO (82%)»* de la doctrina §2.6 es del **eje semana** (el
> calendario). El **eje peldaño** va de fragmentado a continuo y termina en la foto, con
> dureza **1,00 por construcción** (pieza única ⇒ `continuity = 1`), que es siempre el
> máximo. Son dos ejes y confundirlos rompe el invariante de monotonía. La UI dice
> "peldaño" en un eje y "semana" en el otro, nunca "progresión" a secas.

---

## 4. Dónde vive

**Pantalla nueva, y es la que faltaba desde junio.**

| Ruta | Qué | Estado |
|---|---|---|
| `/library?type=block&…` | La hoja del catálogo. **Punto de entrada**: celda vacía → `[Sembrar esta columna]` | existe |
| `/library/families/new` | ① La foto + el detector + A/B | **nueva** |
| `/library/families/[familyId]` | ② testigo y ③ taller — y por fin la casa de `FamilyScalingRulePane` | **`page.tsx` nuevo** (el directorio y sus `actions.ts` ya existen) |
| `/library/new` | `NewPieceForm`, **sin** la pestaña de bloque principal | se recorta |

La entrada está en la rejilla porque es donde él piensa: ve el hueco de la columna y lo
llena. `/library/families/[familyId]` deja de ser un directorio con acciones huérfanas y
pasa a ser **el taller de la columna** — permanente, no un asistente de un solo uso: se
vuelve a él para rehacer un nivel, cambiar la regla o cerrar un hueco meses después.

---

## 5. Invariantes verificables en código

Los ocho primeros son los que los dos cierres de columna Z3 verificaron **dentro del
script**. La obra consiste en subirlos al motor, donde valen para siempre.

| # | Invariante | Umbral | Dónde vive hoy | Dónde debe vivir |
|---|---|---|---|---|
| I1 | Todo peldaño sembrado está **medido** | `metrics.measurable === true` y `unit != null` | `rung-generator.ts:727` (`verifyAttempt`) | igual + guard de siembra |
| I2 | **Monotonía estricta** de dureza p1→p10 | `inversions === 0`, sin tolerancia | `scripts/eval/hardness-validate.ts:63` | `lib/library/ladder-invariants.ts` (nuevo) |
| I3 | El peldaño 10 mide **exactamente 1,0** | `hardness === 1` | script de siembra Z3 | mismo módulo |
| I4 | La foto es del coach y no se toca | `variation_index === 10` && `source IN (NULL,'coach')` && texto idéntico → si no, **abortar sin escribir** | script de siembra Z3, paso 5 | server action de siembra |
| I5 | Volumen por peldaño dentro de banda | `abs(zone_amount − objetivo)/objetivo <= 0.03` | script Z3 | `ladder-invariants.ts` |
| I6 | Repeticiones | `total_reps < 30` (`MAX_REPS`); el script Z3 usó `> 28` | `rung-generator.ts:297` (`checkHardLaw`) | ya está — extender a la siembra |
| I7 | Tramo continuo bajo techo por zona×disciplina | `CONTINUOUS_CAP` (`rung-generator.ts:238-259`) | ya está | ya está |
| I8 | Dimensión de prescripción = la del ancla | `metrics.unit === anchorUnit` | ya está | ya está |
| I9 | **Idempotencia**: nunca pisar | `(block_id, variation_index)` ocupado: mismo texto → skip; distinto → conflicto y **no escribir** | script Z3, paso 6 | server action |
| I10 | **No degeneración vertical** | por posición de peldaño, `distinctValues > 1` entre los 10 niveles (mismo criterio que `ladder_collapses`, `propagate-family.ts:315`) | parcial | `ladder-invariants.ts` |
| I11 | Un nivel se siembra **atómico** | 10 filas, o 1 (huérfano: solo la foto), nunca entre medias | — | transacción de la server action |
| I11b | La familia siempre tiene **10 celdas** | `count(workout_blocks WHERE family_id) === 10` tras cualquier siembra | declarado en `propagate-family.ts:72-77`, no verificado | `ladder-invariants.ts` |
| I12 | **Backup antes de escribir** | volcado `.jsonl` de las filas actuales de los bloques afectados | script Z3, paso 7 | server action |
| I13 | La celda nueva nace con su semántica | `progression_semantics` v1 no nulo, `origen`, `confianza`, `flags` | piloto de semántica | `plantPhoto` |
| I14 | Sin regla de escalado **no se escribe nada** | `{ok:false, code:"no_scaling_rule"}` antes de cualquier `insert` | `propagate-family.ts:508-522` | ya está |

**Gotchas de medida que los invariantes deben respetar** (los tres cuestan un día si se
descubren tarde):

1. `HardnessMetrics.zoneSeconds` **contiene metros** cuando `unit === "m"`. El campo
   miente en el nombre, no en el valor.
2. En celdas de metros con descansos en tiempo (la notación normal del coach),
   `densityReliable = false` y entonces **`hardness === continuity` exacto**
   (`hardness.ts:616-627`). Consecuencia: **cambiar el descanso NO mueve la dureza**.
   Por eso los 104 peldaños reacoplados en `0126b61` salieron con dureza idéntica. Un
   invariante que espere que tocar el descanso mueva la dureza está mal escrito.
3. `metrics_computed_at` es parte del estado: una fila no medible tiene las 8 métricas a
   NULL **y el sello puesto**. Comparar solo valores deja 483 filas "pendientes de por
   vida" (`backfill-hardness-metrics.ts:217-226`).

---

## 6. El coste, con números

**Precios reales** (`lib/ai/pricing.ts:10-32`), $/1M tokens:

| modelo | input | output | cached |
|---|---|---|---|
| `openai/gpt-5-mini` | **0,25** | **2,00** | 0,025 |
| `openai/gpt-5` | 1,25 | 10,00 | 0,125 |

**Corrección al encargo**: `modelFor('workout_ladder')` **sí** existe y es `gpt-5-mini`
(`model-config.ts:114`), pero **no es el que se usa aquí**. `workout_ladder` lo consume
`generateLadderProposal` (`catalog-generators.ts:598`), que hace la escalera entera en
UNA llamada — y es justo el que tiene el `superRefine` que prohíbe pirámides (§1.4).
El motor bueno, `findOrGenerateRung`, usa `modelFor("workout_variation")` → también
`gpt-5-mini`, y registra `task: "workout_variation"` (`rung-generator.ts:868, 877`),
**un registro de `ai_usage` por intento**.

**Y el dato honesto: no hay histórico.** `ai_usage` tiene **39 filas en total**
(2026-05-26 → 2026-07-31): 35 de `chat` y 4 de `voice_transcription`. **Cero** de
`workout_variation` o `workout_ladder`. Las cifras de abajo son **modeladas, no
medidas** — y la primera fase de la obra es medirlas de verdad.

Modelo, por peldaño: prompt con celda + 3 hermanos de referencia + mecánica + ley dura
≈ 2.000 tokens de entrada; salida (JSON corto + razonamiento de un modelo *reasoning*)
≈ 800.

```
por intento:  2.000/1e6 × $0,25  +  800/1e6 × $2,00  =  $0,0005 + $0,0016 = $0,0021
por peldaño (≈1,3 intentos medios):                                        ≈ $0,0027
```

| Escenario | Generaciones LLM | Coste | Tiempo (pool de 3) |
|---|---|---|---|
| **Testigo** (9 peldaños) | 9 | **≈ $0,025** | ~40 s |
| **Camino A realista** — testigo + aritmética + excepciones | 9 + ~10 | **≈ $0,05** | ~1,5 min |
| **Camino A, peor caso** — el escalado no vale y se generan los 90 | 90 | **≈ $0,25** | ~6 min |
| **Peor caso absoluto** — los 90 agotan los 3 intentos | 270 | **≈ $0,57** | ~18 min |
| Rehacer un nivel | 9 | **≈ $0,025** | ~40 s |

O sea: **la columna entera cuesta entre 5 y 60 céntimos**, y el 90% de las veces estará
cerca del suelo porque los 81 derivados son aritmética. Para calibrar: un solo turno de
chat cuesta **$0,0153** (media medida de las 35 filas reales) — **una columna completa
en el escenario realista cuesta lo que tres mensajes al copiloto.**

**Cómo se le avisa antes de lanzar.** Nunca con un número inventado:

1. Antes del testigo: *«9 peldaños. Te digo el coste exacto cuando acabe.»* No se pide
   permiso para 2 céntimos.
2. **Después del testigo, con el coste real ya medido en `ai_usage`**, se extrapola con
   dato propio: *«el testigo han sido 9 peldaños y $0,0Y. Los 81 restantes son
   aritmética: $0. Si alguno no cuadra, cada rehecho cuesta ~$0,0Y/9.»*
3. Antes de cualquier lote > 20 generaciones (rehacer varios niveles), confirmación
   explícita con el número extrapolado del testigo de esa misma columna.

Ese orden es lo bueno de generar el testigo primero: **el aviso de coste deja de ser una
estimación y pasa a ser una medida.**

---

## 7. Fases de obra, de menor a mayor riesgo

> [!IMPORTANT]
> **Ninguna de estas cuatro fases se construyó tal como está escrita, y el marco cambió
> debajo.** Comprobado el 2026-08-24: `lib/library/ladder-invariants.ts` y
> `lib/library/find-sibling-mould.ts` **no existen**, y `app/(app)/library/families/[familyId]/`
> tiene `actions.ts` pero no la pantalla de F3.
>
> El motivo no es que se olvidara: es que **la escalera dejó de ser la forma principal**.
> `65e35b1` (2026-08-20) puso la rejilla primero y dejó «Tus peldaños» debajo, y la siembra
> de una columna se resolvió por la rejilla (`4cd5bb9`, `4a953ef`). Los diez invariantes de
> §6 siguen siendo buenos como doctrina —siguen viviendo en los scripts que este documento
> cita— pero el plan de obra que los subía al motor está **superado**, no pendiente.

**F0 · Medir lo que no está medido** *(sin riesgo, media hora)*
Lanzar 9 `findOrGenerateRung` contra una celda ya cerrada (la columna Z3 mantenimiento
sirve) y leer `ai_usage`. Sustituir las cifras del §6 por las reales. **Sin esto, el
resto del presupuesto es literatura.**

**F1 · Los invariantes, del script al motor** *(bajo riesgo, todo puro)*
`lib/library/ladder-invariants.ts`: I2, I3, I5, I10 como funciones puras con sus tests.
Portadas literalmente de `scripts/eval/hardness-validate.ts` y de los dos scripts de
siembra. No cambia comportamiento: solo deja de estar en un script que nadie ejecuta.

**F2 · El detector** *(bajo riesgo, puro)*
`lib/library/find-sibling-mould.ts` con los 4 niveles de parentesco. Test de oro: dada
la foto de la columna Z3 activar, debe encontrar b8; dada la de mantenimiento, b18.
**Se valida contra los dos cierres ya hechos** — si el detector no reproduce los moldes
que un humano eligió esta semana, el detector está mal.

**F3 · El taller, en solo lectura** *(bajo riesgo, sin escrituras)*
`app/(app)/library/families/[familyId]/page.tsx` con la rejilla 10×10 de `LadderPreview`
+ `FamilyScalingRulePane` (que por fin tiene casa) sobre familias **existentes**. Añadir
la prop de variante a `LadderPreview` (:117). Aquí se ve si la rejilla de 100 barras se
lee de verdad **antes de construir nada que genere**.

**F4 · Sembrar la foto** *(riesgo medio: escribe)*
`/library/families/new` + `plantPhoto`. Crea familia + bloque N10 + la foto con
`source='coach'`. Con I4, I9, I12 y I13. Es la mitad del camino B y ya vale sola: hoy no
se puede crear una columna desde la UI.

**F5 · El testigo** *(riesgo medio: gasta dinero)*
`generateWitnessLadder` + pantalla ②, pool de 3, avisos honestos del `RungProposal`. Sin
propagación todavía: se siembra un N10 completo y ya. **Comprobación**: el testigo de la
columna Z3 activar debería parecerse a lo que se sembró a mano el 04-08.

**F6 · La propagación aprobada por niveles** *(riesgo alto: 81 filas de golpe)*
Cablear `propagateFamily(..., {onlyLevels})` a la aprobación, con I11 (atómico por
nivel) e I12 (backup). Aquí se cierra el flujo. El riesgo es real: es donde
`propagate-family.ts:477-491` documenta el daño medido (`10x200 Z2` → 36.000 m).

**F7 · Recortar el formulario** *(riesgo bajo, pero toca algo vivo)*
Quitar la pestaña de bloque principal de `new-piece-form`, arreglar la mentira (1) del
calentamiento y el bug (2) de los tags. Va al final a propósito: hasta que F4–F6 no
funcionen, el formulario es el único camino que hay.

**F8 · El contrato de `generateLadderProposal`** *(riesgo alto, se aparta)*
Quitar el `superRefine` que prohíbe pirámides (§1.4). **No es de esta obra** — este
diseño no usa ese generador — pero mientras siga así, cualquier otro camino que sí lo
use no puede sembrar Z4. Queda anotado como deuda que bloquea, no como tarea de aquí.

---

## 8. Preguntas abiertas para el coach (3)

**1. Tu N10 encogido, ¿sigue siendo tu N10?**
Tu foto es `5000Z4`. Escalada a N1 son 1.200 m. En el peldaño 9 de N10 escribirías
`3000Z4 r=4' +2000Z4` — dos trozos con un descanso gordo. ¿El peldaño 9 de N1 es
`700Z4 r=2' +500Z4`, la misma forma encogida, o a 1.200 m tú ya no partes en dos y
escribes `1200Z4` de una tirada? Lo pregunto porque tu propia doctrina dice que la forma
del remate depende de la **escala** de la dosis, no solo de la zona (a 60″ rematas en
pieza única; a 300 m rematas en dos con macro-descanso). Si la respuesta es "la misma
forma encogida", los 81 peldaños salen de la aritmética y esto es barato y rápido. Si es
"a dosis pequeña cambia la forma", hacen falta dos o tres moldes por columna y hay que
generar más.

**2. Cuando escribes un entreno en una columna vacía, ¿estás escribiendo el más duro?**
Damos por hecho que sí: la foto va al peldaño 10 y construimos hacia abajo. Pero en
carrera Z8 mantenimiento tu `6x10" prog a Z8 r=2'` resultó ser el **más fácil** de su
escalera, no el más duro. ¿Prefieres que lo demos por hecho siempre y tú corriges cuando
falle, o que te lo preguntemos cada vez que no encontremos una columna hermana con la
que compararlo?

**3. Una columna con dos huecos, ¿entra al catálogo o espera?**
Si de los 10 niveles apruebas 8 y dos no te convencen: ¿siembro los 8 ya —y esos dos
niveles se quedan con su foto y sin escalera, con el hueco a la vista en la rejilla— o
prefieres que una columna no entre hasta estar completa? Lo pregunto porque hoy hay
columnas así en el catálogo (marcadas `sin_cerrar`) y funcionan; pero es tu catálogo y
tu criterio de qué es aceptable enseñarle a un atleta.
