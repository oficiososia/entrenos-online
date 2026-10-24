# Ficha deportiva ampliada + Adaptador IA (L2)

> Revisado 2026-10-11: ya no es «cero código» — lesiones, material y restricciones están
> construidos (migración `20260803165059_athlete_injuries_ficha.sql`). Lo que aquí se llama
> `lib/athletes/constraints.ts` se fusionó en `lib/athletes/injuries.ts`, y el loader
> `constraints-queries.ts` es `lib/athletes/injuries-queries.ts`; el contexto del agente de
> planificación está en `lib/ai/planning-context.ts`, no en `lib/ai/planning/context`.
> Siguen sin existir `lib/strava/last-28d-summary.ts`, la columna `profile_extras` y la RPC
> `athlete_report_injury`.

> Fecha: 2026-08-03. SOLO DISEÑO — cero código, cero migraciones. Origen: el
> coach pregunta si la planificación revisa los históricos del atleta y pide
> "generar algo más en el perfil para saber más cosas de él, como lesiones, y
> ser capaces de adaptar con IA estas planificaciones".
>
> Este documento ATERRIZA el §L2 (Adaptador por modelo) y respeta el §L3
> (guardarraíles) de
> [`autoria-directa-entrenador/diseno-plantilla-adaptador.md`](../autoria-directa-entrenador/diseno-plantilla-adaptador.md) —
> no los reinventa. Subsume el candidato #12 del
> [`review-2-backlog.md`](../autoria-directa-entrenador/review-2-backlog.md)
> (re-periodización tras imprevisto, E5). Verificado contra:
> `docs/bd/DATABASE_SCHEMA.md` (2026-08-02), `lib/periodization/
> assign-catalog-workouts.ts`, `lib/periodization/build-week-schedule.ts`,
> `lib/periodization/resolve-catalog-workout.ts`, `lib/periodization/
> plan-warnings.ts`, `lib/coaching/principles.ts`, `lib/periodization/
> risk-signals.ts`, `lib/athletes/threshold-sync.ts`,
> `app/(app)/periodization/conversational-actions.ts`.
>
> Nota de verificación: el encargo citaba una tabla `athlete_coach_notes`; NO
> existe (es la columna `athletes.coach_notes` + la tabla que propone la spec
> de comunicación, aún sin crear). Todo lo demás del inventario está
> confirmado en BD.

---

## 1. Problema y jobs del coach

**Lo que pasa hoy.** El motor de generación SÍ lee parte del atleta — pero una
parte estrecha y nada de lo que el coach llama "su realidad":

| Dato del atleta | ¿Llega a la generación? | Dónde |
|---|---|---|
| Días disponibles (`athletes.available_days`) | Sí (duro) | `assignCatalogWorkouts` → `scheduleWeek` |
| Nivel N por disciplina (`athlete_discipline_levels`) | Sí (duro) | `resolveDisciplineLevels` → `levelByDiscipline` |
| Umbrales/zonas (`athlete_thresholds`) | Sí (traducción ritmos) | cascada de zonas |
| CTL actual (`athletes.current_ctl`) | Sí (proyección TSB/rampa) | `coach-metrics.ts`, aviso `ctl_desconocido` |
| Horas objetivo (`weekly_hours_target`) | Sí | siembra de volumen |
| Patrón de días del coach (`periodization_day_preferences`) | Sí (duro) | `pinnedDays` → scheduler |
| **Lesiones** | **No existe el dato** | — |
| **Material/entorno** (rodillo, días de piscina, gym más allá de `includes_gym`) | **No existe** (salvo `includes_gym`) | — |
| **Experiencia por disciplina** (solo `years_training` global) | **No** | — |
| Restricciones/preferencias (`athletes.constraints_notes`, texto libre) | Solo al PROMPT del alta conversacional (`conversational-actions.ts:154`) — **jamás al motor determinista** | — |
| Historial real 28d (`strava_activities`, `athlete_performance_history`) | Solo como señales de LECTURA (roster `risk-signals.ts`, ACWR/TSB de la foto) — **nunca como entrada de generación** | — |

El resultado es la pregunta literal del coach: *"¿la planificación revisa los
históricos del atleta?"* — revisa el CTL de partida y para de contar. Un
atleta con la rodilla rota recibe series de carrera; un atleta sin piscina
entre semana recibe nado el miércoles; un parón de 3 semanas no cambia nada
del plan que ya estaba escrito.

**Jobs del coach** (en su lenguaje):

1. **"Saber más de él"** — una ficha donde viva lo que hoy lleva en la cabeza
   o en un texto libre: lesiones y qué prohíben, qué material tiene, cuántos
   años lleva en cada deporte, manías durables ("odia el rodillo largo").
2. **"Que el plan respete SU realidad"** — que lo capturado no sea decorativo:
   si hay lesión de rodilla activa, la semana NO lleva series de carrera, y el
   plan DICE por qué ("sin series de carrera por: lesión rodilla activa").
3. **"Reaccionar a imprevistos"** — lesión nueva, enfermedad, viaje: un acto
   de un clic que proponga el replan del resto del plan (nunca del pasado),
   con diff revisable, siguiendo doctrina (no se recupera lo perdido; parón
   >10-14 días = reestructurar).

**Principios heredados que este diseño NO negocia:**

- **Propone-no-pisa**: la IA escribe propuestas (`ai_plan_proposals`,
  `generated_status`); materializa solo la aceptación del coach.
- **El entrenador manda en la estructura, el código manda en la dosis, el
  modelo manda en la forma** (regla de oro del diseño plantilla-adaptador).
- **Un aviso que siempre salta no informa** (criterio de `principles.ts`):
  las restricciones generan pocos avisos ciertos, no ruido.
- **Valores de doctrina configurables, no hardcodeados** (memoria
  `feedback_parametros_doctrina_configurables`): los días de parón que
  disparan reestructura y las semanas de retroceso son parámetros.

---

## 2. Modelo de datos de la ficha

### 2.1 Decisión: UNA tabla nueva (`athlete_injuries`) + JSONB en `athletes` para lo 1:1

Se evaluaron dos extremos y se elige un punto medio deliberado:

**Opción A — todo JSONB en `athletes` (`profile_extras`).**
- Pros: 1 sola migración; RLS heredada gratis (la fila de `athletes` ya la lee
  el coach y el propio atleta); iteración rápida del esquema.
- Contras (los que la matan para lesiones): una lesión tiene **ciclo de vida**
  (activa → recuperándose → histórica) y necesita **identidad estable** — la
  trazabilidad del §3 ("sin series por: lesión rodilla") referencia una lesión
  concreta, y el trigger del Adaptador (§4) se dispara "al marcar lesión";
  nada de eso funciona con elementos anónimos de un array JSONB. Tampoco hay
  query barata de roster ("¿quién tiene lesión activa?" → chip en
  `risk-signals.ts`), ni CHECKs de vocabulario, ni audit por fila
  (`athlete_field_history` registraría "cambió el blob entero").

**Opción B — todo tablas** (lesiones + material + experiencia + preferencias).
- Pros: máxima consultabilidad y CHECKs.
- Contras: material/entorno y experiencia son **1:1 con el atleta, sin ciclo
  de vida y sin necesidad de query transversal** ("¿quién tiene rodillo?" no
  es un job de nadie). Tres tablas nuevas + tres juegos de policies para datos
  que siempre se leen juntos con la ficha es fricción sin retorno; el proyecto
  ya paga ese precio solo donde hay razón (`athlete_thresholds` vs
  `athlete_physiology` existe por unidades y por RLS distintas, no por gusto).

**Decisión:**

| Pieza | Dónde vive | Por qué |
|---|---|---|
| Lesiones | **Tabla nueva `athlete_injuries`** | ciclo de vida + identidad + query de roster + trigger del Adaptador |
| Material/entorno | **`athletes.equipment_profile` JSONB** (documentado en `docs/bd/JSONB_SCHEMAS.md`, validado con zod) | 1:1, pocas claves, baja rotación, se lee siempre entera |
| Experiencia por disciplina | **columna `years_experience smallint NULL` en `athlete_discipline_levels`** | la tabla ya tiene exactamente la PK correcta (atleta × disciplina); crear otra sería duplicar la clave |
| Preferencias durables (texto) | **`athletes.constraints_notes` (YA EXISTE)** — no se crea nada | ya es editable con audit (`editable-fields.ts`, `athlete_field_history`) y ya llega al prompt del alta; lo que falta no es la columna, es conectarla (§3) |

### 2.2 `athlete_injuries` — esquema completo (borrador F0, NO aplicado)

```sql
-- BORRADOR de diseño. La migración real se escribe en F0.
create table athlete_injuries (
  id            uuid primary key default gen_random_uuid(),
  athlete_id    uuid not null references athletes(id) on delete cascade,
  -- Zona corporal: vocabulario cerrado v1 (validado también en zod).
  body_zone     text not null check (body_zone in (
                  'rodilla','tobillo','pie_fascia','gemelo_soleo','isquios',
                  'cuadriceps','aductor','cadera','espalda_lumbar','cuello',
                  'hombro','codo','muneca','costillas','otra')),
  side          text check (side in ('izq','der','bilateral')), -- NULL = no aplica
  status        text not null default 'activa'
                  check (status in ('activa','recuperandose','historica')),
  severity      text check (severity in ('leve','moderada','grave')),
  title         text,            -- "Tendinopatía rotuliana" (como lo dice el coach)
  notes         text,            -- contexto libre (diagnóstico, fisio, sensaciones)
  -- RESTRICCIONES: array de códigos del vocabulario §2.4. La validación fuerte
  -- vive en zod (server actions); en BD, un CHECK barato de formato. Un CHECK
  -- de pertenencia exigiría función IMMUTABLE — se decide en la migración F0.
  restrictions  text[] not null default '{}',
  started_on    date,
  resolved_on   date,            -- se rellena al pasar a 'historica'
  source        text not null default 'coach' check (source in ('coach','athlete')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index on athlete_injuries (athlete_id) where status = 'activa';
```

**RLS** (mismo patrón que el resto de la cadena — ownership vía
`athletes.coach_id`, helpers `fn_*` SECURITY DEFINER si el planner sufre):

- **coach**: ALL — `exists (select 1 from athletes a where a.id = athlete_id
  and a.coach_id = auth.uid())`.
- **atleta**: SELECT de las suyas — `exists (... a.user_id = auth.uid())`.
  Su app puede MOSTRAR las lesiones (transparencia: el atleta ve por qué su
  plan no lleva series).
- **atleta escribe**: NO directamente. Si se decide que reporte (decisión
  abierta D1), será vía RPC estrecha `athlete_report_injury` — espejo exacto
  de `athlete_propose_threshold`: inserta con `source='athlete'`,
  `restrictions='{}'` (el MAPEO a restricciones lo hace siempre el coach,
  porque las restricciones son filtros duros del motor y "gana el
  entrenador"). El patrón espejo de `athlete_physiology` (edición directa del
  atleta) NO aplica aquí: la fisiología alimenta cálculos informativos; una
  lesión mal marcada RECORTA el plan.

**Ciclo de vida y semántica de estados:**

- `activa` → restricciones EN VIGOR: filtros duros + avisos (§3). Dispara la
  oferta del Adaptador si hay plan en curso (§4).
- `recuperandose` → restricciones degradadas a AVISO (el coach está
  reintroduciendo carga; el motor no prohíbe, recuerda). El paso
  activa→recuperandose también ofrece el Adaptador ("¿reintroducimos
  carrera progresivamente?").
- `historica` → sin efecto en el motor; queda como memoria del atleta y como
  contexto del Adaptador ("historial de gemelo ×2 en 2 años" modula su
  prudencia). `resolved_on` obligatorio al llegar aquí (validación app).

### 2.3 `athletes.equipment_profile` JSONB — claves v1

```jsonc
// docs/bd/JSONB_SCHEMAS.md — athletes.equipment_profile (todas opcionales)
{
  "rodillo": true,              // tiene rodillo/turbo
  "bici_exterior": true,        // puede salir a carretera
  "potenciometro": false,
  "pulsometro": true,
  "cinta": false,               // treadmill
  "pool_days": [2, 4, 6],       // días ISO con acceso a piscina; null/ausente = todos
  "pool_length_m": 25,          // 25 | 33 | 50 — enlaza con el redondeo de piscina del generador de nado
  "entorno_cuestas": false,     // vive en llano (sin cuestas reales disponibles)
  "gym_dias": [1, 3]            // afina includes_gym (que se mantiene como flag)
}
```

- Editable SOLO por el coach en v1, a través del mismo camino que el resto de
  campos del perfil (`lib/athletes/field-actions.ts` + entrada nueva en
  `editable-fields.ts`) → audit en `athlete_field_history` gratis.
- `pool_days` y `pool_length_m` son los dos con efecto MECÁNICO inmediato
  (§3); el resto es contexto para el Adaptador y los copilotos.

### 2.4 Vocabulario de restricciones (la pieza que hace todo esto MAPEABLE)

El error a evitar: capturar "no puede correr" como texto y que ningún código
lo entienda. Cada restricción es un código de una lista CERRADA v1, con
primitivas parametrizables (separador `:`) y efecto declarado. La validación
vive en zod (`lib/athletes/constraints.ts`, puro y testeado); la UI del coach
muestra etiquetas humanas, nunca los códigos.

**Primitivas duras** (se pueden imponer mecánicamente HOY, con las columnas
que ya existen):

| Código | Significado | Efecto mecánico | Palanca existente |
|---|---|---|---|
| `sin:<disc>` | disciplina prohibida (`natacion`\|`ciclismo`\|`carrera`) | la disciplina sale del reparto semanal; sus horas se redistribuyen (D2) | siembra de volumen + selector |
| `tope_zona:<disc>:<Zx>` | nada por encima de Zx en esa disciplina | la distribución de zonas no siembra > Zx; el selector filtra candidatos > Zx | `microcycle_zone_distribution` + índice del catálogo (`zoneCode`) |
| `tope_duracion:<disc>:<min>` | ninguna sesión de la disciplina más larga de N min | recorta el LARGO y filtra candidatos por duración | `resolveLongDurationOverride` + `target_duration_seconds` |
| `tope_bloque:<disc>:<min>` | ningún esfuerzo CONTINUO mayor de N min (p.ej. fascitis: correr sí, pero a intervalos) | filtra por la métrica derivada `workouts.longest_bout` | columnas de dureza (migración 20260802130000) |
| `sin_fuerza` | sin sesiones de gimnasio | `assign-strength-sessions.ts` no asigna | ya existe el asignador |

**Solo-aviso v1** (el catálogo aún no tiene el dato para imponerlas; se
avisan y viajan al Adaptador/copilotos como contexto):

| Código | Por qué no es duro todavía |
|---|---|
| `sin_cuestas` | el catálogo no etiqueta terreno/desnivel |
| `solo_rodillo` | ~~el catálogo no distingue indoor/outdoor~~ — **duro desde el 24-oct-2026**: se impone al publicar («En rodillo», ver gestion-de-lesiones/propuesta.md §13) |
| `evitar:<texto>` | cajón libre del coach; imposible de mecanizar por definición |

**Alias en lenguaje de coach** (la UI ofrece ESTOS; compilan a primitivas):

- "Sin impacto" → `sin:carrera` (v1; cuando gimnasio modele pliometría,
  también la excluirá).
- "Sin series de carrera" → `tope_zona:carrera:Z2`.
- "Sin series largas de carrera" → `tope_bloque:carrera:8` (parámetro
  editable).
- "Solo suave esta semana" NO es una restricción de ficha — eso es un ajuste
  de plan (modo descarga / edición), y empujarlo aquí duplicaría caminos.

**Regla de convivencia con las preferencias por plan.** El texto libre
"Preferencias y restricciones" del alta (`preferences_text`) se sigue
concatenando en `periodizations.notes` (así funciona hoy,
`conversational-periodization.tsx:437,939`) y es PLAN-scoped. La ficha es
DURABLE. Conviven así: (1) el Adaptador y los copilotos reciben ambas, la de
plan gana en conflicto (es más específica y más reciente); (2) el motor
determinista solo obedece la ficha (lo estructurado); (3) en el alta, si el
extractor detecta en `preferences_text` algo que suena durable ("lesión",
"nunca", "no tiene"), la UI ofrece "Guardar en la ficha del atleta" — la
promoción es SIEMPRE un acto explícito del coach, nunca automática (el texto
de un plan de octubre no debe fosilizarse como verdad eterna del atleta).

---

## 3. Inyección en la generación

### 3.1 La pieza nueva: `EngineConstraints` (pura) + un loader

- `lib/athletes/constraints.ts` (puro, test colocado):
  `parseRestrictions(rows: AthleteInjuryRow[], equipment: EquipmentProfile)`
  → `EngineConstraints`:

  ```ts
  interface EngineConstraints {
    excludedDisciplines: Set<string>;             // sin:<disc>
    zoneCapByDiscipline: Map<string, string>;     // tope_zona (el más restrictivo si hay varias lesiones)
    durationCapS: Map<string, number>;            // tope_duracion
    continuousBoutCapS: Map<string, number>;      // tope_bloque
    noStrength: boolean;                          // sin_fuerza
    poolDays: number[] | null;                    // equipment_profile.pool_days
    adviceOnly: { code: string; injuryId: string; label: string }[]; // sin_cuestas, solo_rodillo, evitar:*
    provenance: Map<string, { injuryId: string; label: string }>;    // restricción → lesión (trazabilidad §3.3)
  }
  ```

- Loader server (`lib/athletes/constraints-queries.ts`): lesiones con
  `status='activa'` (duras) + `status='recuperandose'` (degradadas a aviso) +
  `equipment_profile`. UNA query por generación; se pasa por parámetro a las
  funciones puras (mismo patrón que `levelByDiscipline` en
  `AssignCatalogOptions`).

### 3.2 Quién recibe la ficha, y qué es FILTRO vs AVISO

Orden del pipeline real (verificado) y punto de inyección en cada etapa:

| Etapa (fichero) | Qué recibe | Efecto duro | Aviso |
|---|---|---|---|
| **Reparto semanal** — `foto-fill-core.ts` / `seedPlanVolumeCore` | `EngineConstraints` | `sin:<disc>` elimina la disciplina del reparto y redistribuye horas (D2); `tope_zona` re-siembra la distribución de zonas por debajo del tope (el % del tope cae a las zonas permitidas de la MISMA disciplina) | escribe los códigos §3.3 en `plan_warnings` (es el escritor único de avisos hoy — no cambia) |
| **Semana → sesiones** — `buildWeekSchedule` (`BuildWeekInput` + campo nuevo `constraints`) | subset relevante | no marca LARGA en disciplina con `tope_duracion` menor que el largo objetivo (la larga se recorta o pasa a otra disciplina) | — |
| **Colocación en días** — `session-scheduler.scheduleWeek` (`ScheduleConstraints`) | `poolDays` | el nado solo cae en `pool_days ∩ available_days`; si el cruce es vacío → el nado no se coloca y se reporta en `warnings` del scheduler (canal que ya existe y ya se muestra) | conflicto reportado, jamás silenciado |
| **Selector de catálogo** — `assignCatalogWorkouts` → `loadCatalogIndex` | caps | filtro DEFENSIVO del índice: fuera candidatos con `zoneCode` > tope, `target_duration_seconds` > tope, `longest_bout` > tope. Filtrar el ÍNDICE una vez (no cambiar la firma de `resolveCatalogWorkout`, que es puro y estable) | si una coordenada se queda sin candidatos por el filtro → cuenta como `unresolved` con motivo "restricción" (no degradar HACIA ARRIBA jamás) |
| **Degradación/generación** — `resolveOrGenerate` + hooks (`swim-generate-hook.ts`) | caps de su disciplina | `degradeToNeighbor` solo puede degradar a zona ≤ tope; el hook generador recibe los caps como constraint (el generador de nado ya sabe imponer topes de bloque continuo — se le pasan los de la lesión) | — |
| **Fuerza** — `assign-strength-sessions.ts` | `noStrength` | no asigna | — |
| **Copilotos** — prompt del alta (`conversational-actions.ts` profileBlock), contexto del agente de planificación (`lib/ai/planning/context`) | resumen legible de lesiones activas + material | n/a (los agentes proponen; el guardarraíl duro es el de arriba) | el copiloto puede EXPLICAR la restricción al coach |

Dos decisiones de altura deliberadas:

1. **La restricción entra lo más ARRIBA posible** (reparto), no solo en el
   selector. Filtrar solo abajo produce huecos ("8 sesiones de carrera
   planificadas, 0 resolubles"); re-repartir arriba produce un plan coherente
   y el aviso explica el porqué.
2. **El selector filtra IGUALMENTE** (defensa en profundidad): protege los
   caminos que no pasan por la foto (quick-add sugerido, semana generada por
   chat, plantilla L1 instanciada) y a los planes editados a mano después.
   Es la misma restricción evaluada dos veces, no dos fuentes de verdad —
   ambas leen `EngineConstraints`.

### 3.3 Trazabilidad — "esta semana no lleva series de carrera por: lesión rodilla activa"

Canal existente `plan_warnings` (delete+insert idempotente por plan, códigos
estables UNIQUE por plan). Códigos nuevos:

- `restriccion_lesion` — una entrada por LESIÓN activa aplicada. Mensaje
  compuesto por `parseRestrictions` con la procedencia:
  *"Sin series de carrera (tope Z2) por: lesión rodilla activa
  ('Tendinopatía rotuliana', desde 12 jul). Afecta a todas las semanas
  generadas desde hoy."*
- `restriccion_material` — pool_days/entorno aplicados: *"El nado solo se
  coloca martes/jueves/sábado (días de piscina de la ficha)."*
- `restriccion_solo_aviso` — las que el motor NO puede imponer:
  *"'Sin cuestas' no se puede garantizar todavía (el catálogo no etiqueta
  terreno): revisa las salidas de bici largas a mano."* — un motor honesto
  dice lo que NO hace.
- `restriccion_conflicto` — restricción imposible de honrar (pool_days ∩
  available_days = ∅; todas las disciplinas excluidas; tope que deja una
  fase sin contenido): el motor genera lo que puede y LO DICE.

El panel del plan ya pinta `plan_warnings`; no hay UI nueva que inventar en
F0-F1. La trazabilidad por SESIÓN individual (chip "recortada por lesión" en
la celda del calendario) se difiere al diff del Adaptador (§4.4), que es
donde el coach revisa sesión a sesión — añadir un canal nuevo por asignación
en F1 sería una tabla más para un dato que el aviso de plan ya comunica.

Señal de roster (gratis con la tabla): chip "lesión activa" en
`risk-signals.ts`/`AthleteRosterTable` — consulta barata por el índice
parcial `status='activa'`. Entra en F0 porque es lectura pura.

---

## 4. Adaptador L2 aterrizado: el acto "Adaptar plan al atleta"

El §L2 del diseño ya fijó QUÉ es (una llamada grande con TODO el contexto,
salida = plan propuesto con diff y conflictos marcados, propone-no-pisa).
Aquí se fija CÓMO.

### 4.1 Triggers (tres, mismos actos por debajo)

| Trigger | Superficie | Automático? |
|---|---|---|
| **Al aplicar plantilla L1** | tras `instantiate` determinista, paso opcional del wizard: "Adaptar al atleta (IA)" | ofrecido, nunca forzado — L1 sola ya es usable (tesis del diseño) |
| **Bajo demanda** | botón "Adaptar plan al atleta" en la cabecera del plan (junto a "Generar semanas (IA)") | no |
| **Al cambiar una lesión** (crear activa, o activa→recuperandose) con plan en curso | banner en el plan: "Lesión de rodilla marcada activa y quedan 14 semanas de plan — ¿preparo una propuesta de adaptación?" | banner CTA, NO auto-generación (D5): generar sin que nadie lo pida es coste muerto y entrena al coach a ignorar propuestas |
| **Imprevisto E5** ("estuvo parado N días") | diálogo "Registrar parón": desde/hasta/motivo (`enfermedad`\|`lesion`\|`viaje`\|`otro`; si `lesion`, ofrece crearla en la ficha) → lanza el Adaptador con el contexto de interrupción | no |

### 4.2 Entrada exacta (el snapshot que ve el modelo)

Un JSON compacto, persistido tal cual en `ai_plan_proposals.input_snapshot`
(columna que YA existe — el registro del parón E5 es el propio snapshot; no
hace falta tabla de interrupciones en v1):

1. **Ficha**: niveles N por disciplina + años de experiencia; umbrales
   resumidos; `available_days` + horas objetivo/min/max; `equipment_profile`;
   lesiones activas y en recuperación CON sus restricciones y fechas;
   histórico de lesiones (solo zona+fechas, para la prudencia);
   `constraints_notes`; `gender` y `menstrual_cycle_tracking` si están.
2. **Estado real — resumen 28d** (builder nuevo `lib/strava/
   last-28d-summary.ts`, puro sobre filas de `strava_activities` +
   `athlete_performance_history`): por disciplina → nº sesiones, horas, TSS
   total, sesión más larga, días desde la última; global → CTL/ATL/TSB
   actuales y hace 28 días, adherencia real-vs-plan si hay plan
   (`matched_assignment_id` ya empareja). ~30-40 líneas de contexto. Hoy NO
   existe ningún agregado 28d en `lib/strava/` (verificado) — es pieza nueva
   y reutilizable (el roster podría comerla después).
3. **Plan actual, solo HACIA ADELANTE**: semanas desde hoy (o el alcance que
   el coach marque: mesociclo / resto del plan), cada una con sus sesiones
   (fecha, disciplina, zona, duración, nombre del workout, es_larga,
   generated_status). El pasado NUNCA viaja como editable.
4. **Evento**: `athlete_goal_events` del plan (prioridad, distancia, fecha,
   semanas restantes, target_ctl).
5. **Doctrina**: chunks RAG citados de la metodología del plan (mismo camino
   que `compose_mesocycle`); si el trigger es E5, además el brief de
   interrupciones con la doctrina Friel/TP ya en memoria del proyecto: **no
   se recupera lo perdido** (no comprimir lo saltado en las semanas
   siguientes); **parón ≤ ~7 días** = reanudar con descarga suave; **>10-14
   días** = reestructurar fases desde el CTL real, retrocediendo 1-2 semanas
   de progresión; volver a rampar respetando el cap híbrido existente
   (`min(0.30×CTL, 8)`). Los cortes (7/10-14/1-2) son PARÁMETROS de doctrina
   (configurables), no constantes del prompt.
6. **Interrupción** (solo E5): `{from, to, reason, injury_id?}`.

### 4.3 Salida estructurada (contrato zod, valida el server SIEMPRE)

```ts
interface AdaptationProposal {
  summary: string;                       // 3-5 frases de entrenador
  weeks: Array<{
    week_start: string;                  // lunes ISO
    changes: Array<{
      assignment_id: string | null;      // null = sesión NUEVA propuesta
      action: "keep" | "replace" | "move" | "reduce" | "drop" | "add";
      to?: { date?: string; workout_ref?: string; duration_s?: number; zone?: string };
      why: string;                       // el porqué de ESTA desviación
      confidence: "evidencia" | "heuristica";   // misma dicotomía que period_objectives
      conflict: boolean;                 // choca con patrón del coach / available_days → MARCADO, no escondido
    }>;
  }>;
  conflicts: string[];                   // lo que el modelo no pudo cuadrar
}
```

- `keep` explícito importa: el diff enseña también lo que NO cambia (confianza).
- El Adaptador **no puede tocar**: el pasado, el evento, los topes L3, ni las
  restricciones de la ficha (si su salida viola un filtro §3, el validador
  rechaza ESA pieza y se regenera esa pieza — doctrina L3: nunca el plan
  entero).

### 4.4 Canal y aceptación (reusa el propone-no-pisa existente)

- Se persiste como fila de `ai_plan_proposals` con
  `proposed_assignments.mode = "adapt_plan"` (el JSONB ya es polimórfico por
  modo — se documenta la forma nueva en `JSONB_SCHEMAS.md`), `coach_decision
  = 'pending'`, `input_snapshot` = §4.2, `ai_model/ai_cost_usd` como siempre
  (`ai_usage.kind = 'adapt_plan'`).
- UI: panel de diff POR SEMANA (acordeón semana → lista de cambios con su
  porqué y su badge `conflict`), sobre el patrón visual de la cola "Por
  validar" existente. Aceptación por SEMANA + "Aceptar todo" (D4) — los
  retoques finos sesión a sesión ya tienen caminos (drag&drop, editar).
- Aplicar = RPC atómica nueva (F2) que materializa los cambios aceptados
  sobre `workout_assignments` (respetando `isEngineSeededAssignment` — lo
  editado a mano por el coach NO se pisa sin un `conflict` aceptado
  explícitamente) y marca la propuesta `accepted`. Deshacer: mismo patrón de
  ventana de 60 s de las propuestas actuales (`UNDO_WINDOW_SECONDS`).
- Después de aplicar, corren los guardarraíles L3 + una regeneración de
  avisos (`plan_warnings`) — el estado final queda auditado por el mismo
  canal de siempre.

### 4.5 Coste estimado por llamada

Aritmética sobre el plan real de referencia (38 micros / 368 sesiones; una
adaptación típica toca 8-16 semanas hacia adelante):

| Pieza | Tokens aprox. |
|---|---|
| Plan forward 12 sem × ~9 sesiones × ~35 tok | ~3.800 |
| Ficha + resumen 28d + evento | ~1.200 |
| Doctrina RAG (3-5 chunks) + brief E5 | ~2.500 |
| Instrucciones + contrato de salida | ~1.500 |
| **Input total** | **~9-15k** |
| Output (diff 12 sem con porqués) | ~2-6k |

- `gpt-5-mini` (modelo actual del proyecto): **~$0.01-0.05 por adaptación**.
- Modelo frontera (sol): **~$0.30-0.80** — coincide con la estimación del
  diseño L2. Acto puntual, asumible; y es el A/B natural mini-vs-frontera
  con `ai_usage` + juez (F2 del camino de entrega general).
- Plan muy largo (>16 semanas restantes): trocear en una llamada por
  mesociclo (el propio §L2 ya lo contempla) con el resumen de las decisiones
  previas encadenado.

### 4.6 Cómo subsume E5 (review-2 #12)

El candidato #12 pedía "flujo que, dado 'el atleta estuvo N días parado',
recalcule el resto del plan según doctrina". Aquí queda absorbido como el
cuarto trigger (§4.1) con la doctrina como entrada (§4.2.5) y el diff como
salida — más un **fallback determinista sin IA** para el coach que no quiera
propuesta: parón ≤ P1 días → insertar semana de descarga y continuar; parón >
P2 días → retroceder R semanas de progresión y re-rampar desde el CTL real
(reusa `build-default-macro.ts`/`compose-mesocycle.ts`, que ya calculan
fases/tapers con doctrina citada). P1 (7), P2 (10-14) y R (1-2) viven como
parámetros de doctrina configurables. El fallback es también el
comportamiento de referencia contra el que el juez compara la propuesta IA.

---

## 5. Fases y esfuerzo

**F0 — Ficha + captura + avisos (S-M).**
- Migración: `athlete_injuries` + `athletes.equipment_profile` +
  `athlete_discipline_levels.years_experience` + RLS + `COMMENT ON` (línea
  marcada por review-3: toda pieza nueva de BD nace comentada).
- `lib/athletes/constraints.ts` (vocabulario + parse, puro + tests) y
  loader.
- UI en `/athletes/[id]`: card "Lesiones" (lista + alta/edición + estado) y
  card "Material y entorno"; `equipment_profile` entra en
  `editable-fields.ts` (audit gratis). Etiquetas humanas, códigos ocultos.
- Inyección BLANDA: códigos nuevos de `plan_warnings`
  (`restriccion_solo_aviso` para todo en F0) + lesiones activas al prompt del
  alta conversacional y al contexto del agente de planificación + chip
  "lesión activa" en el roster.
- Valor entregable: el coach captura y TODO el sistema ya lo VE (avisa), sin
  tocar el motor.

**F1 — Inyección dura en el motor (M).**
- `EngineConstraints` entra en: reparto (`foto-fill-core`), distribución de
  zonas, `buildWeekSchedule`, `scheduleWeek` (pool_days), filtro del índice
  en `assignCatalogWorkouts`, `degradeToNeighbor` con tope, hook generador
  con caps, `assign-strength-sessions`.
- Códigos duros de trazabilidad (`restriccion_lesion`, `restriccion_material`,
  `restriccion_conflicto`).
- Tests: harness de integración estilo `integration.ts` con atleta lesionado
  (0 sesiones de carrera > Z2 en todo el plan; nado solo en pool_days; largo
  recortado al tope) — el criterio de aceptación ES el test.

**F2 — Adaptador L2 (L).**
- `lib/strava/last-28d-summary.ts` + snapshot §4.2 + prompt + schema zod
  §4.3 + validación L3 post-salida.
- Canal: `mode: "adapt_plan"` en `ai_plan_proposals` + RPC atómica de
  aplicación + UI de diff por semana + deshacer.
- Triggers: botón, paso post-plantilla, banner por lesión, diálogo E5 +
  fallback determinista.
- Medición: `ai_usage.kind='adapt_plan'`, A/B mini vs frontera con el juez.

**Qué NO entra (alcance negativo explícito):**
- Mensajería/comunicación coach↔atleta (spec propia ya en curso:
  `comunicacion-coach-atleta`). Aquí solo se deja el enganche (RPC de reporte
  de lesión, D1).
- Wearables/HRV/sueño/readiness — otra fuente de datos, otro proyecto.
- Editor de vocabulario de restricciones por el coach (v1 lista cerrada;
  `evitar:<texto>` es la válvula de escape).
- Recomendación automática de subir/bajar nivel N (review-2 §1.3: falta
  evidencia; ronda de investigador-científico antes).
- Captura desde la app del atleta (salvo lo que se decida en D1).
- Etiquetado de terreno/indoor del catálogo (prerequisito para endurecer
  `sin_cuestas`/`solo_rodillo`; se hará cuando el catálogo lo lleve).

---

## 6. Decisiones abiertas para el coach (máx. 5, con recomendación)

| # | Pregunta | Opciones | **Recomendación** |
|---|---|---|---|
| **D1** | ¿El atleta puede REPORTAR lesiones desde su app? | (a) no, solo el coach; (b) sí, RPC estrecha crea `source='athlete'` sin restricciones y el coach mapea; (c) edición completa | **(b), pero en la fase de comunicación coach↔atleta, no en F0** — el patrón ya existe (`athlete_propose_threshold`), el mapeo a restricciones queda SIEMPRE en manos del coach; en F0 solo captura el coach para no acoplar las dos specs |
| **D2** | Con `sin:<disc>` activa, ¿las horas de esa disciplina se redistribuyen o se recortan del total? | (a) recortar total; (b) redistribuir a las otras disciplinas dentro de sus bandas de doctrina; (c) preguntar cada vez | **(b) redistribuir DENTRO de banda + aviso** — un lesionado de rodilla que nada y pedalea más es la práctica real del entrenamiento cruzado; el tope de banda evita duplicar la bici por accidente; el aviso (`restriccion_lesion`) deja el reparto a la vista y el coach lo retoca con los caminos de edición existentes |
| **D3** | ¿El Adaptador puede MOVER sesiones de día cuando el patrón del coach choca con la ficha (pool_days, available_days)? (hereda la abierta #2 del diseño L2) | (a) solo marcar conflicto; (b) mover dentro de la semana marcando `conflict`; (c) mover libremente | **(b)** — mover DENTRO de la semana con `conflict: true` visible en el diff: el coach conserva la autoridad (acepta o no), y una propuesta que no propone nada no ahorra tiempo. Nunca cruza semanas ni toca el patrón declarado sin marcarlo |
| **D4** | Granularidad de aceptación del diff del Adaptador (hereda la abierta #3 del diseño L2) | (a) todo-o-nada; (b) por semana + "aceptar todo"; (c) sesión a sesión | **(b) por semana** — sesión a sesión ya existe después (drag&drop/editar); todo-o-nada obliga a rechazar 12 semanas por un martes mal puesto |
| **D5** | Al marcar una lesión activa con plan en curso, ¿el Adaptador se dispara solo o espera al coach? | (a) auto-genera propuesta; (b) banner CTA "¿preparo la propuesta?" | **(b) banner CTA** — propone-no-pisa exige revisión igualmente; auto-generar gasta la llamada aunque el coach no vaya a mirarla y normaliza ignorar propuestas. El banner es un clic: fricción mínima, intención explícita |
