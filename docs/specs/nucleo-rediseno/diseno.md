# Rediseño del núcleo de periodización

> **Estado**: diseño aprobado en alcance, pendiente de las respuestas del coach
> (§9). Ninguna línea de código escrita todavía.
> **Fecha**: 2026-08-20.
> **Origen**: auditoría de cuatro frentes sobre `docs/` y sobre las 38.434
> líneas de `lib/periodization/` + `lib/orchestrator/` + `lib/planning/`.

## 1. Qué decide este documento

El entrenador fijó cuatro exigencias para el núcleo:

| | Exigencia | Estado al auditar |
|---|---|---|
| **R1** | Individualización completa | Parcial, y una parte miente |
| **R2** | Los entrenos se ponen con 1-2 semanas de antelación | No existe |
| **R3** | La progresión se adapta si el atleta no es capaz | No existe |
| **R4** | Mover días respetando los descansos | Existe pero miente |

Y una decisión de alcance: **se rediseña el espinazo, no se reescribe el
motor**. Se conservan la selección por peldaño, el catálogo, la doctrina de
zonas y sus 1701 tests. Se rehace lo que los conecta.

Este documento **no** describe cómo funciona el núcleo hoy. Ese es el documento
canónico que falta (`docs/NUCLEO-PERIODIZACION.md`, pendiente), y es lo que
bloquea archivar los cinco documentos muertos de junio: no se pueden borrar
mientras sean la única lectura disponible.

## 2. El principio rector

Los cuatro diseños convergieron, sin coordinarse, en la misma regla —
y ya estaba escrita en el repo, en `calendar-drift.ts`:

> **PROPONE, NO PISA.**

De ahí salen las tres decisiones estructurales:

1. **Persiste los hechos, deriva los juicios.** Se guarda `materialized_at`
   (un hecho). El estado de una semana se calcula. Un `estado='futura'`
   persistido es verdad el domingo y mentira el lunes, y no hay ningún proceso
   que lo refresque.
2. **La adaptación es una entrada congelada, no una consulta viva.** El motor
   nunca lee RPE ni `status`: lee decisiones ya aceptadas. Así sigue siendo
   determinista.
3. **El coach acepta.** Lo sentenció el propio módulo antes que nosotros
   (`assign-catalog-workouts.ts:95`): *«que un plan continúe la escalera real
   del atleta es una decisión del coach, no algo que colar en silencio»*.

## 3. Pieza 1 · El eje de tiempo (R2)

**El horizonte no es un parámetro nuevo del motor: es una forma de calcular
`calendarMicrocycleIds`**, que ya existe con la semántica exacta («acota solo
el calendario, no la rejilla», `foto-fill-core.ts:100-101`) y que ya tiene
cuatro usuarios en producción.

### Los estados: dos ejes, no tres nodos

|  | Sin entrenos | Con entrenos |
|---|---|---|
| **Futura** | `sembrada` | `materializada` |
| **En curso** | `hueco_en_curso` ⚠️ | `en_curso` |
| **Pasada** | `hueco_vivido` ⚠️ | `vivida` |

Las dos casillas marcadas son **anomalías que hoy no pueden existir y con
horizonte sí**. Nombrarlas antes de construir es lo que evita descubrirlas en
producción. Los estados se **derivan** en `plan-temporal-state.ts` (ampliar,
no crear). Solo se persiste el sello `microcycles.materialized_at`.

### El horizonte es un suelo, no un techo

Cascada de tres niveles, copiando el patrón ya verificado de
`recovery_cycle_weeks`: **doctrina → atleta → plan**, con el origen siempre
visible.

Que sea un suelo resuelve los dos casos límite sin añadir nada:

- **El atleta que se va de viaje** y quiere ver cuatro semanas: es una acción
  puntual («materializar hasta aquí»), no un cambio de horizonte.
- **El cliente nuevo al que se le enseña el plan entero**: ya está resuelto —
  la Foto pinta las 38 semanas **sin necesitar una sola sesión escrita**. El
  plan largo sigue siendo visible y creíble.

### La guarda que faltaba

`.eq("status","planned")` **no basta**, y la razón cabe en una frase:

> `status` responde «¿lo hizo el atleta?». `week_start` responde «¿pasó la
> semana?». No son la misma pregunta.

El atleta que desaparece dos semanas deja sesiones `planned` intactas que
«Regenerar» reescribe — borrando justo el histórico que R3 necesita. Se añade
una **guarda dura sin opt-out**: nada escribe una semana ya vivida.

### Por qué es seguro trocear

`weekIndexByMicro` (`assign-catalog-workouts.ts:1199-1200`) es global sobre
todo el plan **a propósito**. La rejilla no lo es (`foto-fill.ts:1149` usa la
posición en el array). El calendario ya estaba construido para esto; la rejilla
no se trocea.

### Lo que esta pieza NO hace

**El horizonte no es R3.** Materializar la semana 20 en la 18 da exactamente el
mismo entreno, porque `RungSelectionInput` no tiene un solo campo del atleta.
Compra el hueco donde R3 se enchufa. Nada más.

## 4. Pieza 2 · La progresión adaptativa (R3)

### El hallazgo que reordena el arco

Antes de diseñar se contó la señal. En producción:

| Señal | Filas con dato |
|---|---|
| `workout_assignments` (total) | **8**, las 8 `planned` |
| Completadas / saltadas | **0 / 0** |
| RPE · sensación · feedback | **0 · 0 · 0** |
| `completed_at` · `actual_tss` · `planned_tss` | **0 · 0 · 0** |

**No hay ni una sesión completada en la vida del producto.** Y no es
casualidad: **está incomunicada**. De 15 atletas, **uno tiene `user_id`**, y
`athlete_log_assignment` autoriza por `athletes.user_id = auth.uid()`
(`20260720120000_athlete_threshold_proposals.sql:184`). Los otros catorce no
pueden registrar aunque quieran.

Lo único con datos es Strava: 84 actividades de un atleta, con tiempo y
distancia completos pero **pulso medio y máximo a cero**. Se puede medir
**dosis ejecutada, jamás intensidad**: «no aguantó la Z4» es hoy inobservable.

> **La ruta crítica de R3 es desplegar la app del atleta, no tocar el motor.**
> El motor adaptativo se puede construir, pero no se puede calibrar ni validar
> con cero observaciones.

### Las tres gradas de señal

El detector debe **declarar** con qué grada trabaja:

- **G0 · Strava / dosis** — existe ya (84 filas, 1 atleta). Solo volumen.
- **G1 · Marcado del coach** — el código existe y nadie lo usa
  (`pmc-actions.ts:430`).
- **G2 · RPE del atleta** — bloqueada fuera del repo (despliegue + `user_id`).

### La regla no hay que inventarla

Ya está medida en la doctrina del propio entrenador
(`docs/specs/autoria-directa-entrenador/doctrina-escalera.md`): la escalera
**termina con freno el 82 %** de las veces (§2.6), y en Z4 **sube el 43 % y
recorta el 46 %** (§3).

Las acciones del motor son las suyas: **MANTENER · RECORTAR · REINICIAR**,
sobre el eje **dosis** (peldaño-semana), no sobre el de consolidación.

Estructura: alcance (atleta × disciplina) × ventana (2 semanas, excluyendo REC,
mínimo 3 sesiones) × índice de cumplimiento × magnitud escalonada.
**Todos los números van a configuración, marcados «a calibrar por el coach»** —
el entrenador tiene documentado que los parámetros de doctrina los calibra él.
Primera reacción propuesta: **no subir**, antes que bajar.

### Cómo se rompe la idempotencia sin romper la confianza

Determinismo **no** es inmovilidad. El contrato real es *«mismas entradas,
mismas salidas»*. Así que la adaptación entra como **cuarta entrada
congelada**: filas de `plan_adaptations` **ya aceptadas**. El motor no consulta
RPE ni `status` en ningún momento.

Esto conserva los tres motivos declarados en `assign-catalog-workouts.ts:77-96`
y da **veto y deshacer** exactos. La forma se calca de `ai_plan_proposals`
(`input_snapshot` / `coach_decision` / `coach_feedback`).

**Y resuelve una tensión con la pieza 1**: la idempotencia es lo que hace
segura la materialización troceada. Romperla a lo bruto habría roto R2. Como
entrada congelada, el troceado sigue siendo seguro.

### Quién decide

**El coach acepta.** Con G0, «no registró» y «se saltó» son **indistinguibles**:
un falso positivo desentrenaría a quien entrenó sin reloj. Se contempla un
`auto_accept` por atleta, apagado por defecto y **solo para MANTENER**.

## 5. Pieza 3 · Los días y los descansos (R4)

### La auditora existe, y además está ciega al borde de semana

`countPlacementBreaches` es pura y testeada, pero **está atada a la semana, no
a la fecha** (`session-scheduler.ts:150,238-247`): `day` es 1..7. Un Z5 el
domingo y otro el lunes siguiente dan **cero infracciones**. Reusarla tal cual
en el validador de movimiento repetiría la mentira en un sitio nuevo.

### Mover: nunca bloquear

Avisar + proponer alternativa + persistir. El agujero real no es que el coach
rompa su propia regla a sabiendas — es que **hoy el producto le certifica que
todo va bien** (`toast.success` y un aviso `calendario_ajustado` que es una
foto congelada del pasado).

### El `is_manual_override` y el error que se vuelve permanente

No se debilita `isEngineSeededAssignment` (su docblock lo declara innegociable,
y el error es asimétrico). Se añaden **dos columnas**: `placement_breaches` y
`placement_ack_at`.

> «A propósito» lo da el **ack**, no la infracción.

Así se distingue *el coach lo puso ahí sabiendo lo que hacía* de *esto quedó mal
y nadie lo vio*.

### Cambiar los días disponibles: propuesta, nunca automático

Razón concreta: **`available_days` lo cambia también el atleta desde
`/perfil`**. Automatizar la reprogramación sería el atleta reescribiendo el plan
del coach.

### Reglas configurables, con un solo resolutor

Cascada código → coach → plan, con **un único resolutor que alimente al
generador y al auditor**. Si los dos leyeran reglas distintas, el producto se
contradiría solo.

## 6. Pieza 4 · Individualización honesta (R1)

### No son campos muertos: son dos motores que individualizan distinto

`min_weekly_hours` y `athletes.modality` **sí están cableados** — pero solo en
el motor LLM (`lib/ai/tools.ts:1500-1502` → `workout-selector.ts:185,197`). El
determinista los ignora. Eso es peor que un campo muerto, y refuerza la
decisión de colapsar los motores a uno.

Añadido: hay **dos vocabularios de modalidad incompatibles** — la ficha usa
`triathlon|running_only|cycling_only|swimming_only` (`lib/schemas.ts:173`, **sin
duatlón**) y el motor usa `triathlon|running|cycling|swimming|duathlon`.

Y `periodizations.recovery_cycle_weeks_override` **se pinta, se lee, y no tiene
escritor ni migración**: un campo que ni siquiera se puede rellenar.

### Los 44 defaults silenciosos, en tres cubos

- **11 · PREGUNTAR** — cambian el plan de verdad. Van a una pantalla de
  confirmación al crear el plan.
- **19 · DECLARAR** — se quedan como default, pero visible: hoja de doctrina y
  una línea agregada.
- **10 · CALLAR** — ruido interno, no merecen molestar a nadie.

**Cero avisos individuales nuevos.**

### El anti-patrón, corregido en la raíz

`lib/athletes/queries.ts:317,499` aplica el default **al leer**, con lo que la
ficha nunca puede mostrar «sin declarar». La regla general pasa a ser: **el
default se aplica al usar, nunca al leer, y el origen del dato viaja con él.**
(`lib/periodization/queries.ts:1242` ya lo hace bien: hay precedente en casa.)

La solución estructural es un **libro de suposiciones** por pasada que
`computePlanWarnings` consume. Arregla los 44 y el bug del «N5» de una vez, en
vez de parchear uno a uno.

### Qué se hace con cada campo que miente

| Campo | Decisión |
|---|---|
| `recovery_cycle_weeks` | **Cablear** (vía `loading_pattern`, que es el mismo cable) |
| `min_weekly_hours` | **Cablear** en el determinista |
| `athletes.modality` | **Cablear**, y unificar los dos vocabularios |
| `current_fitness_level` | **Quitar** — es un segundo sistema de niveles solapado |
| `athlete_physiology` | **Fuera de este arco** — pertenece a prescripción, no a periodización |

## 7. La retirada y el colapso

### Fase 0: el agujero de seguridad

Las cuatro RPC `orchestrate_*` tienen **`authenticated=X`** en su ACL:
cualquier sesión de navegador puede llamar hoy a `orchestrate_macro_materialize`
—que borra mesociclos y arrastra la Foto por CASCADE— **directamente por
PostgREST**, saltándose la guarda fail-closed, que vive en TypeScript.

**Retirar el componente de la interfaz no cierra esto.** La fase 0 es una
migración `REVOKE EXECUTE`: reversible, conserva `service_role` (no rompe las
evals) y da el beneficio completo. **No se hace `DROP`**: es irreversible y la
definición está repartida en diez migraciones.

### Nada que migrar

Planes divergentes en producción: **cero**. Hay **una sola periodización** en la
base de datos y la tabla de propuestas del wizard está vacía — nunca materializó
nada. Contraste que descarta un error de entorno: 15 atletas, 3.419 workouts,
502 bloques. **La retirada es puramente de código.**

El bug, cuantificado: la RPC siembra los porcentajes sin filtrar
`distance_band`; cada par (metodología, fase) tiene 24 filas —8 zonas × 3
bandas— y con `on conflict do nothing` gana siempre `all`. **Un Ironman
recibiría Z5=3 % y Z6=2 %** cuando la doctrina dice cero en ambas. Arma cargada
que no llegó a dispararse.

### Duplicación vs capacidad única

- **Motor 2 (`generate-week-v2`) tiene capacidad única**: **genera** un entreno
  nuevo con LLM cuando el catálogo no tiene la coordenada; el de la Foto solo
  **adapta el vecino**. Se preserva.
- **Motor 3 (`micro-pipeline`) es duplicación pura** y arrastra dos bugs: se
  retira entero.

Y un remate: **el colapso y el módulo huérfano son el mismo problema.**
`resolveOrGenerateAsync` (`resolve-catalog-workout.ts:481`) — el
`swim-generate-hook` que nadie llama — es exactamente ese camino de generación,
ya construido y testeado, sin cablear. Colapsar bien es **enchufarlo**, no
borrarlo.

### Lo que NO desaparece

- **`lib/orchestrator/`** conserva 5 módulos con llamantes vivos:
  `resolve-athlete-context` (Capa 1), `peldano-selection` (el selector),
  `orchestrate_meso_commit` + `db-helpers` (materialización de mesociclos).
- **`ai_workout_proposals`** no es «la tabla del motor 2»: es la bandeja
  compartida de todas las propuestas de IA (el chat la usa en 18 sitios, y el
  servidor MCP también).

### La batería de evals

Tiene **cero apariciones** de `createPeriodization`, `buildMesocycleStructure`,
`taperWeeksForEvent`, `proposeBlockObjectives` y `mesocycle_discipline_intent`.
**El paso `/objetivos` entero nunca se ha evaluado**: el 94,5/100 no juzga el
camino de producción. El mecanismo del reemplazo ya existe
(`scripts/eval/shims/` + `tsconfig.matriz3d.json` (archivo 2026-10-11-scripts-versionados)).

## 8. Orden de construcción

| | Paso | Requiere respuesta del coach |
|---|---|---|
| 0 | `REVOKE EXECUTE` de las RPC `orchestrate_*` | No |
| 1 | Retirar el wizard y el motor 3 (16 módulos, ~7.286 líneas) | No |
| 2 | Enchufar `resolveOrGenerateAsync` (preservar la capacidad del motor 2) | No |
| 3 | Guarda dura del pasado + estados derivados | No |
| 4 | Horizonte de materialización | **Sí** (§9.1) |
| 5 | Escribir `docs/NUCLEO-PERIODIZACION.md` y archivar los 5 muertos | No |
| 6 | Auditora de colocación al mover + las dos columnas nuevas | **Sí** (§9.2) |
| 7 | Libro de suposiciones y los tres cubos de defaults | **Sí** (§9.3) |
| 8 | `plan_adaptations` con grada G0/G1 declarada | **Sí** (§9.4) |
| 9 | Sustituir la batería de evals por el camino de producción | No |

Los pasos 0 a 3 se despliegan **sin que el coach note nada**, y el 3 arregla un
fallo que ya existe hoy.

## 9. Preguntas al coach

### 9.1 · El horizonte

- ¿Cuántas semanas? *Recomendación: 2 (la de hoy y la siguiente).*
- ¿Materialización manual o automática? *Recomendación: manual con banner,
  copiando `CalendarDriftBanner`.*
- ¿Qué se hace con los planes de 52 semanas ya escritas? *Recomendación: sellar
  y dejar. Desmaterializar en SQL es peligroso — el criterio de propiedad tiene
  nueve condiciones y cada arrastre marca `is_manual_override`.*
- ¿Cómo se llama en pantalla una semana `sembrada`? *Propuesta: «Prevista».
  La palabra es suya.*

### 9.2 · Los días

- Al mover un entreno que rompe una regla: ¿avisar y dejar pasar, o proponer
  alternativa? *Recomendación: avisar + proponer + persistir la infracción.
  Nunca bloquear.*
- ¿Las reglas de descanso se editan por coach, por plan, o las dos?

### 9.3 · La individualización

- **BLOQUEANTE**: ¿qué significa exactamente «ciclo de recuperación 3» para el
  coach? Sin esa respuesta, `recovery_cycle_weeks` se cablea mal.
- ¿Se confirma quitar `current_fitness_level` de la interfaz?
- Los dos vocabularios de modalidad: ¿la ficha gana o el motor gana? ¿Entra
  duatlón?

### 9.4 · La adaptación

- ¿Se empieza con G0 (Strava, solo dosis) o se espera a tener G1/G2?
- Los cortes del índice de cumplimiento y la magnitud del recorte: son suyos.

## 10. Riesgos y lo que este diseño NO resuelve

1. **R3 no se desbloquea con código.** Sin app del atleta desplegada no hay
   señal que adaptar. El motor se puede construir; calibrarlo, no.
2. **El horizonte cambia un problema por otro**: de «demasiado, demasiado
   pronto» a «nada, demasiado tarde». La guarda contra `hueco_en_curso` es lo
   que lo contiene.
3. **Con G0, «no registró» y «se saltó» son indistinguibles.** De ahí que la
   adaptación se proponga y no se aplique sola.
4. **No se mide intensidad**: el pulso viene a cero de Strava.
5. **El casado actividad ↔ sesión planificada es heurístico.**
6. **Los otros motores no adaptan**: el colapso a uno es requisito previo, no
   una mejora paralela.
