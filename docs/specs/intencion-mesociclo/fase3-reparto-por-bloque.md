# Fase 3 — El reparto se decide bloque a bloque

> **Estado: DISEÑO. Nada implementado. Los valores de doctrina los pone el entrenador.**
> Análisis 2026-08-13, rama `fix/errores-tragados-y-migajas`. Solo lectura en BD.

Disparador, en sus palabras:

> *"Una cosa clara de mi doctrina: me baso en los principios de Cejuela, pero luego **las planificaciones no son piramidales siempre, van variando**."*
> *"Tenemos que poder elegir **sin metodología**, que es la de mi entrenador, que se basa en todo un poco sin respetar todo del todo."*

Lectura: lo suyo no es la ausencia de método. Es que **la distribución se decide bloque a
bloque, no plan a plan**.

---

## 0. Tres correcciones al planteamiento de partida

Antes de diseñar nada, tres cosas que se daban por ciertas y **no lo son**. Las tres cambian
el diseño.

### 0.1 `mesocycle_discipline_intent` NO es un post-it. Está cableada.

El planteamiento decía "tiene 0 filas y ningún motor la lee". La segunda mitad es falsa. La
cadena existe entera y está viva:

```
mesocycle_discipline_intent
  → foto-fill-core.ts:659-695   (lee la tabla, compone los hooks)
  → composeDisciplineIntentHooks()  discipline-intent-bias.ts:87
  → computeZoneDistribution({ disciplineZoneBias, disciplineQualityFreq })  foto-fill-core.ts:721-722
  → allocateSessionsByZone()  foto-fill.ts:607
  → microcycle_zone_distribution
```

La escribe `saveBlockIntents` (`app/(app)/periodization/[id]/mesocycle-mode-actions.ts:720`),
la lee `fetchBlockDisciplineIntents` (:640), y la pantalla `/periodization/[id]/objetivos`
la pinta de verdad (`block-objective-editor.tsx:661`). Fase 2c está cerrada.

**Lo que sí es cierto es más incómodo que "no está cableada": está cableada al eje que casi
no mueve.** Ver §1.

#### De los dos ejes que declara la intención, solo uno mueve algo. El otro es imposible que mueva.

`mesocycle_discipline_intent` ofrece al coach dos controles. Medido:

- **`quality_emphasis` (−2..+2) → sí mueve.** Multiplica `disciplineQualityFreq` → `nQuality`.
  Es el único lever vivo.
- **`quality_band` (`mid`|`high`) → no puede mover el aeróbico. Nunca. Por construcción.**

  ```ts
  // block-modes.ts:352-357
  if (zoneBand(zoneCode) !== bias.band) return 1;
  // zone-emphasis.ts:141-145 → zoneBand("Z1") = "low", zoneBand("Z2") = "low"
  // discipline-intent.ts:37   → QUALITY_BANDS = ["mid","high"]  ← "low" no existe
  ```

  `bias.band` solo vale `mid` o `high`; `Z1`/`Z2` son `low`; luego `qualityFactorForZone`
  devuelve **1** para las dos, siempre. El hook queda en `disciplineZoneBiasFactor` a secas.

  Esto **contradice el propio docstring** del módulo (`discipline-intent-bias.ts:24`), que
  afirma que la banda muerde *"siempre en el eje Z1↔Z2"*. Es falso, y es un error de
  documentación con consecuencias: confunde "el hook mueve Z1↔Z2" (cierto — lo hace el factor
  **base** por disciplina) con "la intención del coach mueve Z1↔Z2" (imposible).

**Neto: sobre el 69 % aeróbico del plan, la intención declarada del coach tiene exactamente
cero influencia.** Y el único lever que funciona produce un entero acotado por
`MAX_QUALITY_SESSIONS = 3` y `totalSessions − 1`.

### 0.4 El mismo patrón, tercera vez: `hoursMultiplier` está muerto y la UI promete que no

`blockModeToEngineParams` devuelve un `hoursMultiplier` por modo (base 1,12 · descarga 0,67 ·
afinamiento 0,88) y `applyBlockMode` lo adjunta al resultado (`block-modes.ts:412`).
**Ningún llamador de producción lo consume.** `recomputeZoneTargetsForDials` se queda solo con
`emphasized.zoneTargets` (`coach-dial-recompute.ts:356-372`) y `seedPlanVolumeCore` no lo pide.
Los únicos consumidores son `scripts/eval/` y un campo de una propuesta de IA que no se persiste.

Mientras tanto la UI le dice al coach **"Más volumen (horas ↑)"** / **"Volumen bajo (horas ↓↓)"**
(`mesocycle-mode-panel.tsx:96-111`). El `0,67` de descarga es además el único valor
`[evidencia]` del módulo — medido sobre 11 descargas reales suyas — y no se aplica.

Tres veces el mismo patrón: **un control que el coach mueve, un valor que se persiste, y ningún
motor al otro lado.** No es un bug puntual; es la forma que tiene este subsistema de romperse.

### 0.2 Las 0 filas no significan nada. **No hay ningún plan en la base de datos.**

Medido hoy contra `nlxoxzvtykvjuzbwkubs` como `postgres` (`rolbypassrls = true`, así que no
es RLS escondiendo filas):

| tabla | filas |
|---|---:|
| `methodology_zone_templates` | 848 |
| `athletes` | 15 |
| `training_methodologies` | 9 |
| `periodizations` | **0** |
| `mesocycles` | **0** |
| `microcycles` | **0** |
| `microcycle_zone_targets` | **0** |
| `microcycle_zone_distribution` | **0** |
| `mesocycle_discipline_intent` | **0** |
| `plan_templates` | **0** |

No es que nadie haya llegado a la pantalla de objetivos. Es que **no existe un solo plan**.
Las 0 filas de `mesocycle_discipline_intent` son exactamente las esperadas, y no son
evidencia de nada.

**Consecuencia para el coste, y es la más importante de este documento: no hay migración,
no hay backfill, no hay planes que preservar.** El cambio que se decida es el modelo desde
el día uno. Esa ventana se cierra en cuanto cree el primer plan real.

### 0.3 La metodología ya tiene escrito lo que decide — y nadie lo lee

`methodology_phase_guidance.quality_sessions_per_week` está sembrado para las 9 metodologías
× sus fases, con valores **realmente distintos**:

| metodología | base | build/específico | pico |
|---|---:|---:|---:|
| `cejuela` | 1 | 2 | 2 |
| `pyramidal` | **2** | **3** | 2 |
| `polarized_80_20` | 1 | 2 | 2 |
| `threshold_sweet_spot` | 2 | 2 | 2 |
| `block_issurin` | 1 | 2 | 2 |
| `daniels_vdot` | 1 | 2 | 2 |

Eso es doctrina real, diferenciada, persistida. `getPhaseDirective` la lee y la tipa
(`phase-directive.ts:68`). Y el **único** consumidor en todo el motor es
`macro-pipeline.ts:1499`, que la pide **solo para la fase `"descarga"`** y **solo** para
sacar `deloadVolumeReductionPct` y `taperStrategy`.

`qualitySessionsPerWeek` y `continuityTargetForZone` no los lee **nadie**. Confirmado.

Esto importa mucho más de lo que parece, y por dos razones:

1. Es el candidato más fuerte a "qué le queda por decidir a la metodología" (§3), porque no
   hay que inventarlo — ya está escrito y ya diverge.
2. **El taper es la prueba de que este reparto funciona.** `deload_volume_reduction_pct` es
   un escalar de la metodología, leído en un punto, que produce divergencia real.
   `quality_sessions_per_week` tiene forma idéntica, está sembrado con el mismo cuidado, y
   simplemente nunca recibió su punto de llamada. El diseño de abajo no inventa un modelo:
   **termina uno que está a medio construir.**

---

## 1. Dónde se pierde el reparto — el punto exacto

### 1.1 Las dos capas

| capa | tabla | unidad | quién la escribe | granularidad |
|---|---|---|---|---|
| **L1 — el reparto** | `microcycle_zone_targets` | **% de tiempo** por zona | `seedMicrocycleZoneTargets` (TS) **+ un RPC en PL/pgSQL** | por microciclo, derivada de (metodología, fase) + modo de bloque |
| **L2 — las sesiones** | `microcycle_zone_distribution` | **nº de sesiones** por zona × disciplina | `fillFotoGridCore` → `computeZoneDistribution` | por microciclo × disciplina |

La intención del coach está enchufada **solo a L2**, y solo por dos multiplicadores.

### 1.2 Por qué el % muere — las tres muertes, en una sola función

Todo ocurre dentro de `allocateSessionsByZone` (`lib/periodization/foto-fill.ts:607`). Las
sesiones se parten en dos bolsas, y el % de la metodología (`z.weight`) pierde en las dos:

**Muerte 1 — el tamaño de la bolsa de calidad ignora el %.**

```ts
// foto-fill.ts:496
export function qualitySessionCount(
  totalSessions: number,
  phase: string | null | undefined,
  microcycleType: string | null | undefined,
  hasQualityZones: boolean,          // ← el reparto entra como BOOLEANO
  disciplineFreqFactor: number = 1,
): number {
  ...
  const n = Math.round(totalSessions * fracPhase * mult * Math.max(0, disciplineFreqFactor));
```

`nQuality` sale de `QUALITY_FRACTION_BY_PHASE` × tipo de semana. **El reparto solo entra como
`hasQualityZones: boolean`.** Una metodología con 38,5 % de umbral y otra con 5 % producen
**el mismo número** de sesiones duras. Esta es la muerte principal, y es la que explica que
5 de 9 metodologías den repartos byte-idénticos.

**Muerte 2 — la bolsa aeróbica (Z1/Z2, el grueso) usa una constante, y el % está excluido a propósito.**

```ts
// foto-fill.ts:521
const AEROBIC_SESSION_WEIGHT: Record<string, number> = { Z1: 1.6, Z2: 1.0 };

// foto-fill.ts:651-653
const aWeights = zones.map((z, i) =>
  isQuality[i] ? 0 : (AEROBIC_SESSION_WEIGHT[z.zone_code] ?? 1) * zoneBias(z.zone_code),
);
```

`z.weight` no aparece. No es un descuido: el comentario de :648 lo **prohíbe** explícitamente
("NO lo multipliques por `z.weight` para revivirlo").

Y la doctrina detrás de la constante **es correcta**: Z1 = recuperación = muchas sesiones
cortas; Z2 = base = pocas y largas. El 1,6/1,0 es una **conversión de tiempo a sesiones**, no
un reparto. El error no es la doctrina — es que aplicada como *constante* **sustituye** al
input en vez de **transformarlo**.

**Muerte 3 — en la bolsa de calidad, el % solo decide un remanente que casi siempre está vacío.**

`qWeights` sí usa `z.weight` (:632). Pero antes de repartir por pesos hay una **pasada de
cobertura** (:742-746) que da 1 sesión a cada zona de calidad activa por orden de prioridad,
hasta agotar `nQuality`. Con `nQuality ∈ {1, 2}` — el caso normal — `allocateByWeights`
(:748) **no llega a ejecutarse nunca**. El % decide el resto, y el resto está vacío.

**Neto: el % de tiempo queda reducido a "qué zonas son distintas de cero" más un desempate en
un remanente que rara vez existe.** Eso es el 93 % perdido, y es estructural, no un bug.

### 1.3 La respuesta a "¿es `allocateSessionsByZone` el punto de enganche?"

**No. Y comprobarlo cambia el plan de trabajo entero.**

`allocateSessionsByZone` **ya recibe** la intención (por los dos hooks, tercer argumento
`microcycleId` incluido) y **ya recibe** el % (en `z.weight`). Recibe todo lo que necesita.
El problema no es dónde llega la intención — es **qué hace la función con lo que le llega**.

Enchufar la intención un nivel por encima (en L1, escribiendo `microcycle_zone_targets` por
bloque) **reproduciría exactamente la misma enfermedad**: los nuevos % morirían en las
mismas tres muertes. Sería trabajo invisible.

> **El punto exacto donde hay que entrar para que se note son dos funciones, no una:**
>
> **(A)** `qualitySessionCount` — `lib/periodization/foto-fill.ts:496`
> El parámetro `hasQualityZones: boolean` tiene que pasar a ser una **cantidad**: la cuota de
> calidad de esa semana (suma de `target_pct` en Z3+) y, cuando exista el cableado, el
> `quality_sessions_per_week` de la metodología para esa fase.
>
> **(B)** La rama aeróbica de `allocateSessionsByZone` — `lib/periodization/foto-fill.ts:651-653`
> `AEROBIC_SESSION_WEIGHT` debe pasar de **sustituto** del % a **divisor** del %: las sesiones
> salen de `target_pct` convertido por la duración típica de sesión de esa zona, que es lo que
> el 1,6/1,0 codifica de verdad. **No propongo los números — la razón es doctrina y la pone él.**
> Lo que fijo es la *forma*: el % tiene que entrar en el cálculo.

Solo después de (A) y (B) se vuelve visible cualquier cosa que se enchufe por encima. **Ese
es el orden y es toda la historia del coste.**

### 1.4 Dónde entra el reparto por bloque, una vez (A) y (B) existan

En `seedMicrocycleZoneTargets`, **en el sitio exacto donde ya entra `mesoIdToBlockMode`**:

```ts
// lib/methodologies/seed-zone-targets.ts:147
export async function seedMicrocycleZoneTargets(
  supabase, methodologyId,            // ← UN escalar: la metodología es del plan
  micros, mesoIdToPhaseCode,
  emphasisContext?,
  mesoIdToBlockMode?: Map<string, BlockMode | null> | null,   // ← YA es por-mesociclo
)
// ...aplicado en :241-253
const effectiveBlockMode = resolveEffectiveBlockMode(micro.mesocycle_id, mesoIdToBlockMode, emphasisContext.blockMode);
const emphasized = effectiveBlockMode ? applyBlockMode({...}) : applyZoneEmphasis({...});
```

**La fontanería de "el reparto varía por bloque" ya existe** — es `mesoIdToBlockMode`. Un
segundo mapa por-mesociclo (el reparto declarado) se sienta al lado con precedencia. No hace
falta cambiar la forma de la llamada: los 5 llamadores reales ya construyen ese mapa.

Llamadores reales (fuera de `scripts/eval/` y del worktree):
`app/(app)/periodization/actions.ts:673` · `clone-periodization-actions.ts:679` ·
`mesocycle-structure-actions.ts:538` · `lib/periodization/materialize-composed-mesocycle.ts:354` ·
`lib/periodization/reseed-zone-targets.ts:219`

### 1.5 El otro punto muerto: el resolutor de contenido es ciego

```ts
// lib/periodization/resolve-catalog-workout.ts:392
export function resolveOrGenerate(
  index, disciplineId, zoneId, zoneCode, levelId, objectiveId,
  variationSeed = 0, excludeWorkoutIds?, maxZoneNumber?,
): ResolvedWorkout | null
```

Ni fase, ni metodología, ni mesociclo. **Por firma.** Es un problema distinto del reparto y no
se arregla con nada de este documento — pero conviene no confundirlo: aunque el reparto quede
perfecto, el entreno que se sirve en cada celda sigue eligiéndose sin saber en qué bloque está.

---

## 2. Los tres parientes: ¿se solapan, se complementan o compiten?

| | granularidad | qué guarda | qué mueve HOY |
|---|---|---|---|
| `coach_block_mode` (+ `coach_limiter_discipline`) | mesociclo | modo legible (base / calidad / descarga / afinamiento) | **L1** — `microcycle_zone_targets`, vía `applyBlockMode` |
| `coach_block_objective` | mesociclo | frase libre del bloque entero | nada del motor — display + contexto de IA |
| `mesocycle_discipline_intent` | mesociclo × **disciplina** | frase + `quality_emphasis` (−2..+2) + `quality_band` | **L2** — `microcycle_zone_distribution`, vía los 2 hooks |

**Se complementan, no compiten** — y el reparto entre ellos es deliberado y está documentado
(`fase2-disciplinas-y-fuerza.md` §3.2: "dos niveles, dos tablas, sin doble conteo").

El hueco es evidente en cuanto se pone en tabla: **nadie escribe el % de zona por bloque a
voluntad del coach.** `coach_block_mode` lo hace, pero solo con 4 modos predefinidos. Esa es
exactamente la pieza que falta, y `coach_block_mode` es su antecesor directo — la Fase 3 es
"lo mismo que el modo de bloque, pero con los números en la mano en vez de 4 etiquetas".

**Dónde sí compite `coach_block_mode`: con los diales.** Un mesociclo con modo declarado
**ignora el dial de zona** para sus semanas (`applyBlockMode` sustituye a `applyZoneEmphasis`,
y los `dials` del coach no se le pasan). Documentado en `seed-zone-targets.ts:88-89`: *"Un plan
declara O un modo O diales crudos, no ambos."* Cualquier reparto por bloque hereda esa regla de
precedencia — conviene declararla explícitamente antes de añadir un cuarto control.

**Y hay un puente ya construido para que la frase deje de ser inerte.**
`inferBlockModeFromObjective(objective)` / `resolveBlockMode(objective, explicitMode)`
(`lib/periodization/compose-mesocycle.ts:121, 140`) es un matcher de palabras clave puro y ya
testeado que convierte texto libre en un `BlockMode`. Hoy se le pasa el argumento `objective`
**de la herramienta de IA**, no la columna `mesocycles.coach_block_objective`. Nadie lee la
columna persistida hacia esa función. Si en algún momento quiere que su frase mueva algo, el
gancho existe y está probado — es una línea de cableado, no un desarrollo.

---

## 3. El reparto de responsabilidades — la pregunta de diseño

**Si cada bloque decide su propio reparto, ¿qué le queda por decidir a la metodología?**

El encuadre honesto primero: **una metodología no es un reparto. Es un conjunto de reglas para
generar repartos a lo largo de una temporada.** El reparto es la *salida* de la metodología,
no la metodología. Hoy el sistema las confunde porque `methodology_zone_templates` es una tabla
de (fase → %), y eso hace que la metodología *parezca* una tabla de números.

En cuanto se separan, el reparto se ordena solo:

| decisión | dueño | por qué |
|---|---|---|
| **% por zona en un bloque concreto** | **Intención del bloque** (por defecto: metodología) | Es literalmente lo que él dice que varía. Y ya tiene sitio: `microcycle_zone_targets` con `is_manual_override`. |
| **El valor por defecto cuando él no dice nada** | **Metodología** | Su función más útil en este eje: rellena 12 bloques para que él corrija 3. Sin esto, planificar es teclear. |
| **Cuántas sesiones de calidad por semana y fase** | **Metodología** | Ya escrito, ya diferenciado, ya sembrado: `quality_sessions_per_week` (§0.3). Es el candidato más fuerte porque no hay que inventarlo. |
| **La estructura de fases** (cuántas, en qué orden, cuánto duran) | **Metodología** | Es lo que de verdad distingue a Issurin (bloques concentrados) de Matveyev (lineal) de polarizado. Y es lo que la intención por bloque **no puede** expresar: la intención vive *dentro* de un bloque que ya existe. |
| **La ondulación 3+1 / 4+1 / 2+1** | **Metodología**, ajustable por atleta | Es una regla de recuperación, no de reparto. Ya hay `mesocycles.loading_pattern`. |
| **El taper** | **Metodología** | Ya lo hace, y es el único sitio donde este modelo ya funciona (`macro-pipeline.ts:1499`). |
| **Los topes de lo admisible** | **Metodología**, como **aviso** — nunca como bloqueo | Ver §4. |

El argumento de peso para este reparto no es teórico: **es que el taper ya funciona
exactamente así.** Un escalar propiedad de la metodología, leído en un punto, que produce
divergencia real. No es una propuesta nueva — es extender el único patrón del repo que ya
demostró que funciona.

### 3.1 La estructura de fases ya es de la metodología, y ahí el reparto por bloque sería circular

No es una propuesta: `lib/methodologies/propose-structure.ts` ya lo hace.
`:425` bifurca a un **constructor de bloques completamente distinto** para `block_issurin`, y
`:435` indexa `RATIOS[methodology_code]` para repartir las semanas entre fases.

Eso marca la frontera conceptual del diseño, y conviene enunciarla:

> **La metodología decide qué bloques existen. La intención decide qué pasa dentro de un bloque.**

Por eso "metodología por bloque" sería una idea circular — el bloque no puede elegir la doctrina
que lo creó. Lo que varía por bloque es el **reparto**, no la escuela. Esto también resuelve por
qué `coach_block_objective` y `coach_block_mode` viven en `mesocycles` y `methodology_id` no:
**la separación ya está bien hecha, solo falta darle números al lado del bloque.**

---

## 4. Cuándo la intención del bloque contradice a la metodología

**Manda él. Siempre. Y el sistema lo dice en voz alta, una vez.**

Justificación, de su propia forma de trabajar: el juez es él, los parámetros de doctrina los
fija él, y esta petición existe precisamente porque se niega a que una metodología le encajone.
Un sistema que le rechace la entrada será un sistema que él rechace.

Pero **"manda él en silencio" es peor que cualquiera de los dos extremos**, porque convierte la
etiqueta de la metodología en una mentira. Tres niveles, y solo los dos primeros existen:

1. **Se aplica.** El reparto del bloque se escribe, con su procedencia registrada.
2. **Se avisa, con el número.** No "esto se desvía de Polarizado", sino
   **"Polarizado pide ~80/20 en base; este bloque va 55/45"**. Una divergencia nombrada y
   cuantificada que él puede descartar. Ya tiene casa: `plan-warnings.ts` y el panel de
   cumplimiento.
3. **Se rechaza: nunca.** Los únicos límites duros deben ser invariantes estructurales que son
   erróneos para *cualquier* metodología (que los % sumen 100, que no haya volumen negativo).
   Eso es validación, no doctrina.

### 4.1 El agujero que hay que diseñar, no descubrir

`computeMicrocycleCompliance` compara contra **los targets del propio microciclo**:

```ts
// lib/methodologies/compliance.ts:120-126
 * @param targets       Zone targets from microcycle_zone_targets
  targets: { zone_code: string; target_pct: number }[],
```

Es decir: **hoy el panel responde "¿el plan cumplió lo que el plan dijo?", no "¿el plan siguió
la metodología?"**. Mientras el reparto lo pone la metodología, las dos preguntas son la misma.
**En cuanto él sobreescriba un bloque, dejan de serlo** — y el panel seguiría diciendo
"cumple 100 %" contra los números que puso él, haciendo la divergencia **invisible por
construcción**.

Por eso el aviso de (2) no es un extra: **sin re-apuntar la comparación a la plantilla de la
metodología para esa fase, el nivel (2) no puede existir.** Va en el coste (§6, paso 6).

---

## 5. Qué significa "sin metodología" — recomendación

Cuatro candidatos:

- **(a) Un neutro plano (% iguales).** No. Es una décima metodología disfrazada, y mala: un
  reparto uniforme no es la doctrina de nadie.
- **(b) Su patrón medido de 2 años.** Tentador, y los datos existen. Pero congela una foto de
  su pasado como doctrina, y le deja sin forma de distinguir "lo que hice" de "lo que
  prescribiría". Además convierte "sin metodología" en la opción **más** opinada de todas, que
  es justo al revés.
- **(c) La casilla vacía hasta que él la rellene.** No, tal cual: sin `microcycle_zone_targets`,
  `activeZones.length === 0` y `computeZoneDistribution` **se salta la semana entera**
  (`foto-fill.ts:826`, `continue`). Vacío no produce un lienzo en blanco: produce un plan vacío.

### **(d) RECOMENDADA — "sin metodología" = sin *plantilla de fases*, no sin *números*.**

El trabajo de la metodología en este modelo es **pre-rellenar**. "Sin metodología" significa
que nada se pre-rellena *como doctrina*, pero los bloques siguen necesitando un reparto de
partida para poder editarse. Entonces:

- Se siembra desde la plantilla genérica (`distance_band = 'all'`), como andamio.
- La procedencia de cada bloque se marca **`sin metodología`**, no `polarizado`.
- **No se pinta panel de cumplimiento y no se emite ningún aviso de divergencia** — porque no
  hay nada de lo que divergir.

Esa última cláusula es lo que hace que (d) no sea "elegir una metodología por defecto y
callárselo". La diferencia no está en los números: está en que **nada le está midiendo contra
nada**. Y eso es exactamente lo que significa *"la de mi entrenador, que se basa en todo un poco
sin respetar todo del todo"*: no una ausencia de números — **una ausencia de juez**.

**Y ya está medio implementado.** `compliance-gate.ts` dice que `hasMethodology` es el único
requisito duro: *"sin ella no hay nada que comparar"*. Con `methodology_id = null` el panel ya
se oculta solo. **(d) no propone ese comportamiento: lo constata y lo completa.**

Consecuencia de segundo orden, y buena: con (d) su intención por bloque deja de ser un
*override* y pasa a ser la entrada *primaria*, con la siembra como mero andamio. Esa es la
relación correcta con su forma real de trabajar — y significa que **"sin metodología" es el
modo contra el que hay que probar el resto del diseño, no el caso raro.**

### 5.1 Dos obstáculos reales, y hay que quitarlos antes de que (d) sea usable

Hoy "sin metodología" **no** es un modo soportado. Es un estado degradado:

1. **La IA lo bloquea en duro.** `app/api/ai/generate-week-v2/route.ts:241-250` devuelve
   **400 `methodology_required`** — *"La periodización debe tener una metodología asignada para
   generar la semana con IA."* Sin metodología, el coach pierde la generación de semanas.
2. **Y en otro camino, se le asigna una a escondidas.**
   ```ts
   // lib/ai/tools.ts:1432
   let methodologyCode = "polarized_80_20" // fallback (código REAL) si no hay metodología
   ```
   Un plan "sin metodología" **se planifica como polarizado sin decírselo a nadie.**

Los dos son incompatibles con (d), y entre sí: un camino prohíbe lo que el otro finge. **El
fallback silencioso es el peor de los dos** — es exactamente la clase de mentira que el resto
de este documento intenta eliminar. Quitarlo es requisito, no mejora.

---

## 6. El coste, y su orden

**Paso 0 — Decidir los números (prerrequisito, barato).** Él fija: la conversión tiempo→sesiones
del eje aeróbico, y si `quality_sessions_per_week` es objetivo o tope. Nada se puede calibrar
antes. *Deliberadamente no propongo valores.*

**Paso 1 — `qualitySessionCount` acepta una cantidad.** `foto-fill.ts:496`.
Es el cambio que acaba con "5 de 9 idénticas". Rompe: su único llamador real (`:620`) y
**`foto-fill-regression.test.ts`**, que por diseño congela la salida actual.
**Esa batería se pondrá en rojo, y ése es el objetivo** — es el contrato que afirma que el
comportamiento de hoy es correcto, y este cambio dice que no lo es. Hay que re-basarla
deliberadamente, con él leyendo los números nuevos.

**Paso 2 — La rama aeróbica deriva del %.** `foto-fill.ts:651-653`. Misma batería, misma
re-basada. **En la misma pasada que el paso 1**, o el estado intermedio es un plan que nadie
ha visto nunca.

**Paso 3 — Cablear `quality_sessions_per_week`.** `getAllPhaseDirectives` ya existe y hace
fetch por lotes (`phase-directive.ts:94`): la lectura es gratis, solo falta el punto de
llamada en `fillFotoGridCore`.

**Paso 4 — El reparto por bloque.** Mapa por-mesociclo nuevo junto a `mesoIdToBlockMode`
(`seed-zone-targets.ts:153`, aplicado en `:241`).
**Decisión abierta que le devuelvo:** dónde vive. Argumento **en contra** de una tabla nueva —
`mesocycle_discipline_intent` tiene la forma equivocada (es por disciplina; el reparto no lo es)
y una tabla nueva duplica `microcycle_zone_targets`. Las dos opciones honestas son una tabla de
zone-targets por mesociclo espejo de la de microciclo, o reutilizar `microcycle_zone_targets` +
`is_manual_override` en todos los microciclos del bloque. **Eso decide si "el reparto del
bloque" es un objeto de primera clase o una edición en masa**, y es suya.

**Paso 5 — Los DOS caminos de siembra.** Hallazgo aparte, y es un bug latente **ya hoy**:
`orchestrate_meso_commit` / `orchestrate_macro_materialize`
(`supabase/migrations/20260812150000_...sql:367-391`) **re-implementan la siembra en PL/pgSQL**
leyendo `methodology_zone_templates` en crudo — **sin `applyBlockMode`, sin `applyZoneEmphasis`,
sin sesgo de limitador, sin diales, e ignorando `distance_band` por completo**
(con `on conflict do nothing`, si la metodología tiene plantillas por banda gana una
arbitrariamente). Los planes creados por el pipeline de IA reciben la plantilla cruda; los
creados por `createPeriodization` pasan por el camino TS modulado. **Ya divergen.** Cualquier
intención por bloque añadida al camino TS será invisible para los planes materializados por IA.

**Paso 6 — Re-apuntar el cumplimiento.** Comparar contra la plantilla de la metodología para
esa fase, no contra `microcycle_zone_targets` (§4.1). Sin esto, la divergencia es inmedible y
el aviso del nivel (2) no puede existir.

**Paso 7 — Quitar los dos gestos de "sin metodología"** (§5.1): el 400 duro y el fallback
silencioso a `polarized_80_20`.

### 6.1 Qué depende de que la metodología sea constante

**La buena noticia primero: menos de lo que parece, porque `microcycle_zone_targets` ya es
per-microciclo y todo lo que lee de ahí ya es block-safe.** No se rompen `compliance.ts`,
`MethodologyCompliancePanel`, `fetchMicrocycleZoneTargets`, **ni ninguna exportación**
(`lib/export/` no menciona la metodología ni lee zone targets: `.zwo`, CSV, TrainingPeaks e
intervals.icu exportan sesiones, no doctrina).

Lo que sí depende, por orden de gravedad:

1. **`microcycle_zone_targets` no tiene procedencia.** Solo guarda
   `(microcycle_id, zone_code, target_pct, is_manual_override)`. **No se puede saber de qué
   metodología salió una fila.** Sin una columna de procedencia, el aviso de divergencia (§4.1)
   es inconstruible y cualquier re-siembra pisa los números del coach sin poder distinguirlos.
   **Es el prerrequisito de datos de todo el paso 4.**

2. **`reseedPlanZoneTargets` BORRA los overrides manuales.** El `DELETE` de
   `reseed-zone-targets.ts:216` no filtra por `is_manual_override`, y el propio módulo lo
   documenta (`:44-47`). Hoy es tolerable; **con reparto por bloque, cualquier re-siembra le
   borra el trabajo.** Punto de rotura más probable del paso 4.

3. **`recomputeZoneTargetsForDials` es la ruta caliente.** `coach-dial-recompute.ts:143`
   iza el `methodology_id` **fuera** del bucle por mesociclo, aunque el bucle ya es consciente
   del mesociclo para `coach_block_mode` y `coach_limiter_discipline`. Se invoca desde
   `dial-actions.ts:128,234,304` y `mesocycle-mode-actions.ts:293,424,897`: es decir,
   **cada vez que el coach toca el modo de un bloque, el reparto del plan entero se rehace.**
   Si el reparto por bloque no se lee aquí, se aplana en el siguiente clic.

4. **`plan-quality-score.ts:75, 518`** compara contra **un** `methodology_target_distribution`
   para toda la propuesta. Con reparto por bloque pasa a ser una media de doctrinas distintas —
   la dimensión de zona deja de significar nada y hay que acotarla por bloque o desactivarla.

5. **Bug preexistente en `micro-pipeline.ts:225-234`**, independiente de este trabajo:
   consulta `methodology_zone_templates` **sin filtrar por `phase_code` ni por `distance_band`**,
   así que base/build/peak/race colapsan en un solo mapa por `zone_code` y **gana la última
   fila**. Ese mapa alimenta el prompt del LLM (`:493`) y el scorer de calidad (`:673-674`).
   Ya está mal hoy, con metodología constante.

6. **`periodizations.methodology_id` es un escalar por plan** (`20260603150000:179`), copiado
   igual por `plan_templates` (`20260803120000:73`). **Recomendación: no tocarlo.** Ver §3.1 —
   la metodología crea los bloques, así que no puede vivir dentro de uno. Lo que varía por
   bloque es el reparto. Cambiar esta cardinalidad sería resolver el problema equivocado y
   arrastraría ~9 frentes (los dos RPC, `methodology-context.ts`, el gate, y toda la
   propagación de props `methodologyId` por el timeline).

---

## 7. Resumen ejecutivo

1. **La intención por bloque ya está cableada** — al eje que casi no mueve. Y de sus dos
   controles, `quality_band` **no puede** tocar el 69 % aeróbico: es imposible por
   construcción, no improbable.
2. **Las 0 filas no significan nada: no hay ni un plan en la BD.** Este es el momento más
   barato posible para cambiar el modelo. Cero migración, cero backfill. La ventana se cierra
   con el primer plan real.
3. **El punto de enganche no es donde llega la intención, sino dos funciones por debajo**:
   `qualitySessionCount` (`foto-fill.ts:496`) y la rama aeróbica de `allocateSessionsByZone`
   (`:651`). Enchufar por encima sin arreglarlas es trabajo invisible.
4. **La metodología se queda con: el defecto, la estructura de fases, la ondulación, el taper y
   las sesiones de calidad por fase.** Lo último ya está escrito y diferenciado en la BD y solo
   le falta el punto de llamada; lo de la estructura de fases ya lo hace
   (`propose-structure.ts:425`).
5. **Cuando chocan, manda él, y se avisa con el número.** Nunca se rechaza. Pero el aviso exige
   procedencia en `microcycle_zone_targets` y re-apuntar el cumplimiento — sin eso la
   divergencia es invisible por construcción.
6. **"Sin metodología" = sin juez, no sin números.** El `compliance-gate` ya se comporta así,
   pero hay que quitar antes el 400 duro y el fallback silencioso a `polarized_80_20`.
7. **El patrón a romper, y aparece tres veces**: `quality_sessions_per_week` sembrado y no
   leído · `hoursMultiplier` calculado y no consumido (con la UI prometiendo que sí) ·
   `quality_band` persistido y matemáticamente inerte. **No son tres bugs: es una forma de
   fallar.** Antes de añadir un cuarto control, cerrar los tres — o el reparto por bloque será
   el siguiente de la lista.
