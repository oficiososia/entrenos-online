# Qué recibe hoy el planificador de la semana (y qué le falta para elegir calentamiento)

> [!NOTE]
> **Repasado el 2026-08-24: su núcleo sigue siendo verdad.** La fatiga (CTL/ATL/TSB) se
> calcula bien y **sigue sin llegar a ningún planificador**; `warmup_associations` sigue sin
> existir —y ya no va a existir, ver
> [`../../docs/specs/calentamientos-coach/plan.md`](../../docs/specs/calentamientos-coach/plan.md)—;
> y el filtro de nivel de `sessions-helper` sigue muerto.
>
> **Sus citas de línea son la parte frágil**: §6.3 y §6.4 apuntan a `warmup-doctrine.ts` y
> `warmup-picker.ts` **un día antes** de que `5bb54a3` y `f71ac0c` los reescribieran. Fíate
> del diagnóstico, no del número de línea.
>
> El propio informe ya avisa de que sus cifras de cobertura son del 14 y el 17 de agosto y no
> se re-midieron. Ese aviso sigue vigente.

Investigación de **solo lectura**, hecha el 2026-08-19 sobre la rama actual.
Todo lo que se afirma abajo está leído en el código; donde no se ha podido
confirmar, se dice.

---

## Resumen en tres frases

1. **El calentamiento no se planifica hoy**: ningún motor lo ve. Es una herencia
   fija del bloque que aparece al abrir el día.
2. **Para poder elegir falta una cosa de esquema** (dónde viven los tres
   candidatos de un bloque) **y una de tuberías** (que la fatiga, que ya se
   calcula y se guarda, llegue al que planifica — hoy no llega a ninguno de los
   tres motores).
3. **La mitad del trabajo ya está hecha y desconectada**: hay un generador de
   2-3 calentamientos por bloque, un elector por tamaño (corto/medio/largo) que
   solo vive en el chat, y una doctrina de bandas calibrada que ya sabe juzgar
   si una pieza le pega a un bloque.

---

## 1. Quién planifica la semana

Hay **tres caminos**, no uno. Dos son deterministas y uno usa IA para elegir.
Los tres acaban escribiendo entrenos en días.

### Camino A — El motor de producción (determinista). Es el que corre casi siempre

`lib/periodization/foto-fill-core.ts` → `fillFotoGridCore` llama a
`lib/periodization/assign-catalog-workouts.ts` → `assignCatalogWorkouts`
(`foto-fill-core.ts:925`).

Coge la foto del plan (cuántas sesiones de cada disciplina y zona lleva cada
semana), **coloca cada sesión en su día** con el repartidor real
(`build-week-schedule.ts` → `session-scheduler.ts`, llamado en
`assign-catalog-workouts.ts:1457`), y después **busca el entreno de verdad** para
cada sesión (`resolveOrGenerate`, `:1547`). Si no hay entreno para esa casilla,
adapta el de la zona vecina y lo marca como provisional.

Se dispara al tocar un dial, un objetivo de periodo, el modo de un mesociclo, o
al pulsar «Rellenar»/«Regenerar»: `dial-actions.ts:272`,
`period-objective-actions.ts:204`, `mesocycle-mode-actions.ts:459` y `:933`,
`foto-actions.ts:577` y `:700`.

### Camino B — El motor compartido de selección (determinista), con IA de relleno

`lib/planning/workout-selector.ts` → `selectWorkoutsForMicrocycle`.

Lo usan dos botones, con el mismo motor:
- **«Generar semana»** de periodización → `app/api/ai/generate-week-v2/route.ts:416`
  (botones en `generate-week-button.tsx:58` y `generate-meso-weeks-button.tsx`).
- **El copiloto de chat**, herramienta `propose_microcycle_plan` → `lib/ai/tools.ts:1485`.

La **elección del entreno es determinista**. La IA solo entra cuando el catálogo
no tiene candidato para un hueco (`route.ts:447`, generación en `:557`).

### Camino C — El asistente por IA que elige de verdad

`lib/orchestrator/micro-pipeline.ts` + `lib/orchestrator/prompts/micro.ts`,
expuesto en `app/api/ai/orchestrate/route.ts`, disparado desde
`components/periodization/ai-phase-wizard.tsx:971`.

Aquí sí hay un modelo eligiendo: se le pasa una lista de candidatos y decide
cuáles van y qué día (`prompts/micro.ts:60-119`; llamada en
`micro-pipeline.ts:485-503`).

> **Éste (C) es «el agente que elige los entrenos de cada semana»** en sentido
> literal. Pero si se quiere que la elección de calentamiento salga en **todos**
> los planes, el que hay que tocar es sobre todo el **A**, que es el que produce
> el calendario real.

---

## 2. Qué recibe hoy sobre el calentamiento

**Nada. Ninguno de los tres caminos ve el calentamiento del bloque.**

- `default_warmup_session_id` **no aparece** en el índice de catálogo que carga
  el motor A. El SELECT es explícito y cerrado: `assign-catalog-workouts.ts:820-831`
  (`CATALOG_SELECT_BASE`, `_HARDNESS`, `_SEMANTICS`). Trae disciplina, zona,
  objetivo, nivel, carga estimada, familia, dureza y semántica de progresión.
  **No trae calentamiento.**
- Tampoco está en la estructura que el motor manipula:
  `resolve-catalog-workout.ts:47-109` (`CatalogBlockRow`).
- Camino B: `workout-selector.ts:37-95` (entrada) y `:109-128` (`SelectedSlot`) —
  ni un campo de calentamiento.
- Camino C: la ficha que ve la IA de cada candidato es de **seis campos** —
  `prompts/micro.ts:126-133`, construcción en `micro-pipeline.ts:438-445`: id,
  nombre, disciplina, zona, carga estimada, nivel. **El modelo no sabe que
  existe un calentamiento.**

Dónde sí aparece `default_warmup_session_id`: **después**, al pintar y al copiar.
`warmup-cooldown-resolver.ts:94-121` (precedencia: lo que puso el entrenador a
mano en el día > el del bloque > ninguno), consumido por
`assignment-warmup-cooldown-override.tsx:50`,
`app/(app)/library/blocks/[blockId]/page.tsx:477` y
`copiar-sesion-actions.ts:203`. La consulta que lo baja a pantalla es
`lib/periodization/queries.ts:1068` y `:1093`, que corre al **abrir** la
periodización, no al generarla.

Lo dice el propio diseño escrito: `docs/specs/calentamientos-coach/plan.md:65` —
*«Auto-asignación mains · `assign-catalog-workouts.ts` · Crea assignments con
`workout_id`; **no toca warmup**»*.

---

## 3. Qué sabe hoy el planificador del contexto del atleta

| Dato | Motor A (producción) | Motor B (botón/chat) | IA (asistente de fases) |
|---|---|---|---|
| **Fase** | **Sí** — `assign-catalog-workouts.ts:1421` | **Sí** — `route.ts:278` y `:418`; `tools.ts:1493` | **No llega**. Recibe el tipo de semana, no la fase (`prompts/micro.ts:135-157`) |
| **Tipo de semana / descarga** | **Sí** — `:1420` (`isDeloadWeek`) | **Sí** — `route.ts:412`, `tools.ts:1482` | **Sí** — `prompts/micro.ts:143` |
| **Nivel del atleta** | **Sí, y por disciplina** — `:1034-1048` (nado N9 / carrera N6 por separado) | **Sí, un solo número** — `workout-selector.ts:66`; media en chat (`tools.ts:1468`), mínimo en el botón (`route.ts:1404`) | **Sí, un solo número** (el mínimo) — `resolve-athlete-context.ts:57-102` |
| **Disciplina** | Sí, sesión a sesión | Sí | Sí |
| **Día de la semana** | **Sí, y antes de elegir el entreno** (`:1457` coloca, `:1547` resuelve) | Sí — `workout-selector.ts:111` | Sí, pero la fecha la pone el modelo (`prompts/micro.ts:22`) |
| **Fatiga / carga (CTL, ATL, TSB)** | **Existe en la base, pero NO llega** | **No llega** — ni un campo en `WorkoutSelectorInput` | **Solo el CTL**, suelto: `prompts/micro.ts:137` y `:231`. Sin ATL ni TSB |
| **Horas, días, modalidad, gimnasio, lesiones** | Sí (`:1026-1072`) | Sí (`workout-selector.ts:62-94`) | Parcial |

### El detalle de la fatiga

- **Existe y está bien calculada.** `lib/planning/pmc.ts` calcula CTL/ATL/TSB y
  ritmo de rampa, por disciplina y global, con las fórmulas de Friel/Coggan
  (`pmc.ts:12-16`). Se guarda en `athlete_performance_history`
  (`database.types.ts:771-783`: `ctl`, `atl`, `tsb`, `ramp_rate_7d`, por día y
  por disciplina).
- **Quién la calcula:** `app/(app)/athletes/[id]/pmc-actions.ts:30` — el único
  llamante de `pmc.ts` en todo el repo.
- **Quién la lee:** el panel de atletas (`roster-queries.ts:283`), el borrador de
  mensajes (`lib/ai/messages/draft.ts:160`) y el servidor de datos del chat
  (`lib/mcp/athletes.ts:137`). **Ningún planificador.**
- El único roce del motor A con la carga es `foto-fill-core.ts:343`, que lee
  `athletes.current_ctl` y lo usa **solo para escribir un aviso** de «no sé el
  CTL de este atleta» (`:434` → `plan-warnings.ts:289`). No cambia ni un entreno.

**Traducido:** el planificador sabe en qué fase está, de qué nivel es, qué
disciplina toca y qué día es. **No sabe si el atleta llega fresco o reventado.**

---

## 4. El hueco exacto

### 4.1. Los candidatos (lo que hoy no existe en su mesa)

Por cada entreno necesita **la lista de sus calentamientos**, no un puntero. Como
mínimo, por candidato: `id`, `tamaño` (metros en nado, segundos en bici/carrera),
`banda` (corto/medio/largo) y si trae activación.

- **De dónde sale:** `workout_sessions` ya guarda `size_band` con exactamente los
  valores `corto`/`medio`/`largo` (restricción de base en
  `20260805154637_split_warmup_into_preparation_and_activation.sql:89-92`) y
  `piece_kind` para distinguir preparación de activación.
- **Por dónde viaja:** ampliando el SELECT del catálogo
  (`assign-catalog-workouts.ts:820-831`) y `CatalogBlockRow`
  (`resolve-catalog-workout.ts:47-109`). Es el mismo sitio, y el mismo patrón,
  por el que ya entraron la familia, la dureza y la semántica de progresión.

### 4.2. La fatiga (lo que existe y no llega)

- **Origen:** `athlete_performance_history` (ctl / atl / tsb / ramp_rate_7d por
  fecha y por disciplina).
- **Motor A:** `foto-fill-core.ts` ya resuelve el atleta y lee `current_ctl`
  (`:343`); ahí mismo se leería la foto de carga y se pasaría por
  `AssignCatalogOptions` (`assign-catalog-workouts.ts:1026`), que es la puerta
  por la que ya entraron el nivel por disciplina y las lesiones.
- **Motor B:** campo nuevo en `WorkoutSelectorInput` (`workout-selector.ts:37`),
  rellenado en sus dos llamantes.
- **IA:** ya hay medio hueco abierto — el prompt pinta el CTL
  (`prompts/micro.ts:231`); faltaría TSB, la rampa y la fase.

**Aviso honesto:** la fatiga de una semana futura (la 14 de un plan) **no existe
todavía**; solo se conoce la de hoy. Para el motor A, que siembra el plan entero
de golpe, lo único real es «la carga con la que arranca el plan» más lo
planificado. Eso es una decisión del entrenador, no un dato de la base. Queda
señalado, no resuelto.

### 4.3. Lo que ya tiene y solo hay que dejarle mirar

Fase, tipo de semana, nivel por disciplina, disciplina y día ya están **dentro
del bucle** donde se elige el entreno (`assign-catalog-workouts.ts:1413-1560`).
En cuanto los tres calentamientos estén en el índice, la regla de elección se
puede escribir **sin mover una sola tubería más**.

---

## 5. La forma del dato: ¿hay sitio para tres?

**Comprobado en `lib/database.types.ts`. No. Hace falta esquema nuevo.**

- `workout_blocks` (`:2814-2841`): **una sola** columna
  `default_warmup_session_id` (y una `default_cooldown_session_id`), con clave
  foránea a `workout_sessions` (`:2899-2913`). Un bloque, un calentamiento.
- `workout_assignments` (`:2709-2731`): `override_warmup_session_id` — una
  excepción por día, escrita a mano. No es un catálogo de candidatos.
- `workout_sessions` (`:3059-3075`): aquí sí hay material — `piece_kind`,
  `size_band` (`corto`/`medio`/`largo`), `total_duration_estimate_s`,
  `level_min`/`level_max`, `historical_uses`. **La pieza sabe de qué tamaño es.
  Lo que no sabe es a qué bloques sirve.**
- `session_segments` (`:2117-2130`): son las series **dentro** de una pieza. Son
  las partes de una, no las variantes.
- `workout_variations` (`:3192-3202`): variantes de un **bloque** por nivel y
  semana. Nada que ver.
- **No existe ninguna tabla de unión** bloque↔calentamiento (revisada la lista
  completa de tablas, `database.types.ts:35-3412`).

Lo que se documentó como salida y **nunca se construyó**:
`docs/specs/calentamientos-coach/plan.md:96-115` propone la tabla
`warmup_associations` (calentamiento × disciplina × zona × objetivo × rango de
nivel, con prioridad), con SQL completo, índice de unicidad y regla de resolución
determinista (`:126-137`). Es «Fase 2» y **no hay ninguna migración con ese
nombre** en `supabase/migrations/`.

Y la consecuencia que él ya ha visto de frente, escrita en el código:

> `app/(app)/library/warmup-save-actions.ts:43-49` — *«Un bloque solo tiene UN
> `default_warmup_session_id`. Si el coach acepta varias propuestas y pidió
> asociarlas a un bloque, se asocia la PRIMERA y **el resto se quedan GUARDADAS
> en la biblioteca**…»*

O sea: **hoy ya se pueden generar dos o tres calentamientos para un bloque, y dos
quedan huérfanos**, sin vínculo con el bloque para el que se hicieron. Ése es
exactamente el agujero.

**Recomendación mínima** (no decidida): tabla de unión bloque↔pieza con el papel
de cada una, en vez de tres columnas nuevas en `workout_blocks`. Motivo, el que
ya dice el propio plan (`:117-120`): una misma pieza sirve a muchos bloques, y
meter la coordenada dentro de la pieza obliga a duplicarla.

---

## 6. Lo que ya existe y no está enchufado

### 6.1. Un elector de calentamiento por tamaño que YA funciona — pero solo en el chat

`lib/ai/sessions-helper.ts:128-132` tiene `sizeBandForSession`: **corto ≤ 45 min,
medio ≤ 75 min, largo por encima**. Y `pickTemplateForSegment` (`:158-200`) elige
la pieza filtrando por disciplina, papel (preparación / activación / vuelta),
**banda de tamaño** (`:194-200`) y **nivel** (`:181-189`).

- **Enchufado solo al chat**: `lib/ai/tools.ts:984`, `:1615` y `:1832`.
- **El motor de producción no lo llama nunca.**
- **No lee el calentamiento del bloque**: se salta `default_warmup_session_id` y
  va al catálogo general (reconocido en `plan.md:172-175`).
- **Su filtro de nivel está muerto**: `levelN` existe y está documentado
  (`sessions-helper.ts:37-43`) y **ninguno de los tres llamantes lo pasa**. Hoy
  el ajuste por nivel del calentamiento no se aplica en ningún sitio de producción.

### 6.2. Un generador de dos o tres calentamientos por bloque, ya terminado

`lib/library/warmup-proposal-for-block.ts` — «de la COORDENADA de un bloque a 1-3
propuestas». `:189` (`count`, 2-3) y `:325`
(`Math.max(2, Math.min(3, count ?? 2))`). Funciona en las tres disciplinas.
Enchufado a la biblioteca (`warmup-proposal-actions.ts:65`,
`warmup-agent-panel.tsx`). **Genera exactamente lo que él pide y no tiene dónde
guardar los tres.**

### 6.3. La doctrina de tamaños, calibrada y escrita

- `lib/library/warmup-doctrine.ts` — suelo de 400 m en natación (`:97`), techo
  como fracción del total (`:114`), banda por zona en bici y carrera
  (`configDelPeldano`, `:443`), banda absoluta en natación (1.300-2.100, obj. 1.600).
- `lib/library/warmup-checks.ts:155` — `bandaDelPeldano`: dada la coordenada del
  bloque, **devuelve el tamaño que le toca**. Ya deduce la banda sola.
- `lib/library/warmup-picker.ts:115` — `valorarPiezas`: dice cuáles encajan, a
  cuánto queda cada una del objetivo y qué avisos tiene.
- `lib/library/reparto-calentamientos.ts` — el reparto masivo.

**Todo eso ya sabe juzgar si un calentamiento le pega a un bloque.** Lo que falta
no es el criterio: es que el criterio esté disponible al planificar la semana.

### 6.4. Aviso importante sobre esta doctrina

`warmup-picker.ts:14-21` dice, literalmente, que **no elige «el mejor» a
propósito**: el foco técnico no ordena (correlación −0,109 con el tamaño,
p=0,341), y una máquina que eligiese estaría inventando un criterio que el
entrenador no tiene. Y `reparto-calentamientos.ts:21-26` añade que, con la banda
absoluta de natación, elegir por cercanía al objetivo devolvería **la misma pieza
en los 162 bloques**.

Esto choca de frente con «que el agente elija entre tres». No es un bloqueo, pero
sí una pregunta previa:

> Hoy la doctrina dice que **cada bloque tiene UN tamaño de calentamiento
> correcto** (por zona en bici/carrera, absoluto en natación). Tener tres tamaños
> por bloque y que el sistema elija según fatiga y fase **es doctrina nueva**, no
> un enchufe pendiente. Hay que decidir si el corto/medio/largo lo manda la
> sesión, la fatiga, o los dos — y qué gana cuando se contradicen.

*(Las cifras de cobertura citadas —52 piezas de nado, 5 punteros para 432
bloques, 340 bloques de bici/carrera compartiendo una pieza— vienen de los
comentarios de `reparto-calentamientos.ts:5-9` y `warmup-picker.ts:6-12`,
fechados el 2026-08-14 y el 2026-08-17. **No se han vuelto a medir contra la base
en esta sesión**: son mediciones anteriores, no verificadas hoy.)*
