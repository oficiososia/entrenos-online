# Gym / fuerza v3 — los BORDES: coach-atleta

> Estado: **diseño, pendiente de aprobación del entrenador**. No se codifica hasta el visto bueno.
> v2 (`spec-v2-catalogo.md`) metió el ejercicio en el modelo: catálogo, motor, migración y siembra —
> todo verificado y en `main` (commit `3eaffac`). Lo que queda son los dos BORDES por los que el
> modelo toca a las personas: el coach que lo edita y el atleta cuyo material lo condiciona.

## 1. Contexto — el motor está cerrado, faltan dos bordes

El núcleo de v2 está completo y en producción:

- `lib/strength/catalog.ts` — 39 ejercicios (code, pattern, priority, equipment, regimen, phases[], note).
- `lib/strength/session-plan.ts` — `buildStrengthSession(fase, opts)`: fase → ejercicios concretos.
  El principal toma la escalera MEDIDA de %1RM (`STRENGTH_LADDER`), los accesorios la banda
  DOCTRINAL de la fase. Ya acepta `availableEquipment` para filtrar el catálogo.
- `lib/periodization/assign-strength-sessions.ts` — escribe los ítems en `strength_session_items`
  (cuelgan de `workout_assignments`; reps XOR duration_s; pct_1rm solo en régimen `carga`). Fail-soft.
- Migración `supabase/migrations/20260807065810_strength_exercise_catalog.sql` — tablas
  `strength_exercises` y `strength_session_items` con RLS espejo de `workout_assignments`.

Los dos huecos que marca la §7 de v2 como 🔲 son de BORDE, no de motor:

| Borde | Hueco verificado en código |
|---|---|
| **P0 — Coach VE/EDITA los ítems** | El motor los ESCRIBE, pero en el repo del coach `strength_session_items` **no se lee en ningún sitio**: `grep` solo lo encuentra en `assign-strength-sessions.ts` (escritura) y en el test. `AssignmentDetailSheet` no conoce la fuerza: una asignación de fuerza (`workout_id: null`, `session_id: null`, `custom_description` = título de dosis) cae en la rama `isCustom` y se pinta como **«Entrenamiento libre»**, con el cuerpo entero siendo el `custom_description` (`4 x 5 (10) ~80% 1RM. R:2m30`). Los ejercicios que el motor guardó en BD son invisibles para el coach. |
| **P1 — Material de gym del atleta** | `EQUIPMENT_FLAGS` (`lib/athletes/injuries.ts:183-194`) tiene 6 flags, **todos de resistencia** (rodillo, bici_exterior, potenciometro, pulsometro, cinta, entorno_cuestas). Cero material de gimnasio. Sin él, `assignStrengthSessions` nunca pasa `availableEquipment`, así que `buildStrengthSession` asume gimnasio completo y elige siempre barra (sentadilla trasera, peso muerto). El catálogo declara 10 valores de `equipment` que nadie mapea todavía. |

Ambos bordes son independientes del motor y entre sí. El orden y las dependencias van en la §4.

---

## 2. P0 — UI del coach para ver/editar `strength_session_items`

### 2.1 Dónde vive

En **`components/periodization/assignment-detail-sheet.tsx`**, el sheet que ya abre el coach al pinchar
una asignación en el calendario. Hoy tiene tres cuerpos según el tipo:

- `hasSession` (session_id) → `SessionBody` (segmentos calentamiento/principal/vuelta a la calma).
- `assignment.workout` (workout_id) → `WorkoutBody` (descripción + bloque con targets).
- resto → `isCustom = true`: cae en `WorkoutBody` con `desc = custom_description` y sin bloque.
  **Aquí es donde cae hoy la fuerza**, mal etiquetada como «Libre».

Se añade una CUARTA rama **antes** del `isCustom`, detectada por el mismo criterio que ya usa el motor
para la idempotencia: `isStrengthDoseTitle(custom_description)` (`lib/periodization/strength-volume.ts`)
Y/O la presencia de `strength_items` en la fila. Cuando es fuerza:

- El badge de cabecera pasa de «Libre» a **«Fuerza»** (badge nuevo, `Dumbbell` de lucide o similar).
- El título del sheet pasa de «Entrenamiento libre» a **«Fuerza — {label de la fase}»** cuando se
  conoce la fase (ver 2.2), o simplemente «Fuerza» si no.
- El cuerpo lo pinta un componente nuevo **`StrengthBody`** (en el mismo fichero, junto a
  `SessionBody`/`WorkoutBody`), no `WorkoutBody`.

### 2.2 Contrato de datos — lo que llega al sheet

Hoy `AssignmentRow` (`lib/periodization/queries.ts:114`) NO trae los ítems. Se amplía con un campo
OPCIONAL (mismo patrón que `override_warmup_session?` y `generated_status?`, que son opcionales para no
romper las construcciones parciales en tests/factories):

```ts
// lib/periodization/queries.ts — AssignmentRow
/**
 * Ítems de una sesión de fuerza (strength_session_items), ordenados por `ord`.
 * OPCIONAL: solo lo rellena fetchPeriodizationById; `undefined` = la consulta no
 * los pidió (pre-deploy o fila no-fuerza). `[]` = fuerza sin ítems (backfill
 * pendiente — §6 decisión D). Ver spec-v3.
 */
strength_items?: StrengthAssignmentItem[];
```

```ts
export interface StrengthAssignmentItem {
  id: number;                 // strength_session_items.id (clave para editar/borrar)
  ord: number;                // 1-based
  exercise_id: number;        // strength_exercises.id
  exercise_code: string;      // join al catálogo, para el linaje/depuración
  name: string;               // strength_exercises.name — listo para pintar
  pattern: string;            // para badge de patrón (opcional en la UI)
  regimen: "carga" | "reps" | "tiempo" | "contactos";
  sets: number;
  reps: number | null;        // null en régimen `tiempo`
  duration_s: number | null;  // solo `tiempo`
  pct_1rm: number | null;     // solo `carga`
  rest_s: number;
  principal: boolean;
  note: string | null;        // nota específica del coach para esta prescripción
  catalog_note: string | null;// strength_exercises.note (aviso genérico de ejecución)
}
```

Este tipo es el ESPEJO de `StrengthSessionItem` de `session-plan.ts` más el `id` de BD y el
`catalog_note`. Reutiliza el vocabulario ya definido; no introduce régimen ni columna nueva.

### 2.3 Lectura (RLS ya resuelta)

La RLS de lectura del coach ya existe: `strength_items_coach_all` (FOR ALL) vía
`fn_microcycle_managed_by_coach(wa.microcycle_id)`. El catálogo se lee con
`strength_exercises_read_authenticated` (cualquier autenticado). **No hace falta ninguna policy nueva
para leer.**

La query vive en **`fetchPeriodizationById`** (`lib/periodization/queries.ts`, donde ya se cargan
`workout_assignments` y sus embeds). Dos opciones, ambas válidas:

- **Embed PostgREST** en el `select` de assignments:
  `strength_session_items ( id, ord, exercise_id, sets, reps, duration_s, pct_1rm, rest_s, principal, note, strength_exercises ( code, name, pattern ) )`
  — una sola query, ordenado por `ord` en el mapeo.
- **Query aparte** por lote de `assignment_id` si el embed complica el tipado (el fichero ya hace
  varias queries encadenadas). El diseño no ata la elección; el resultado es el mismo `strength_items`.

**Fail-soft obligatorio**: si `strength_session_items` no está desplegada (error `42P01`), el embed/query
degrada a `strength_items: undefined` y el sheet cae a la rama de texto (`custom_description`), igual que
el resto de la cadena. Nunca tumba la carga del plan. Usar el patrón `isFichaNotDeployedError` /
try-catch que ya existe.

### 2.4 Render — `StrengthBody`

Lista ordenada por `ord`. Cada línea muestra, según el régimen (misma lógica de `formatStrengthItem`):

- `carga`: `{name} — {sets} × {reps} · ~{pct_1rm}% 1RM · R {rest}`  + badge PRINCIPAL si `principal`.
- `reps`: `{name} — {sets} × {reps} · R {rest}`.
- `tiempo`: `{name} — {sets} × {duration_s}s · R {rest}`.
- `contactos`: `{name} — {sets} × {reps} saltos · R {rest}`.
- La `note`/`catalog_note` como pie de línea tenue (mismo estilo que las notas de segmento).

Encima de la lista, el resumen que ya existe (`custom_description`, la dosis del principal) como
subtítulo, para no perder la información que hoy ya se ve. Estado vacío (`[]`): «Sesión de fuerza sin
ejercicios detallados» + botón para añadir (o el aviso de backfill, decisión D).

### 2.5 Escritura — acciones nuevas y policies

La RLS de escritura del coach **ya existe** (`strength_items_coach_all` es `FOR ALL` con `with check`),
y el `grant insert, update, delete` a `authenticated` ya está en la migración. **No hace falta migración
nueva para escribir.** Solo faltan las server actions.

Nuevas acciones en un fichero propio **`app/(app)/periodization/strength-actions.ts`** (para no engordar
`actions.ts`, que ya es grande), con el mismo patrón que `injuries-actions.ts` y `updateAssignment`:
validación zod, RLS manda + ownership como defensa en profundidad, `revalidatePath` de la
periodización, errores en español, y guardia `isFichaNotDeployedError`/`42P01`.

```ts
// Cada ítem: reps XOR duration_s, pct_1rm solo si carga — el CHECK de BD lo impone,
// pero se valida en zod para dar un mensaje de coach en vez de un 23514 críptico.
updateStrengthItem(itemId: number, patch: {
  sets?; reps?; duration_s?; pct_1rm?; rest_s?; note?; principal?;
}): ActionResult

addStrengthItem(assignmentId: string, input: {
  exercise_id: number; ord?: number; sets; reps?|duration_s?; pct_1rm?; rest_s; note?; principal?;
}): ActionResult   // ord por defecto = max(ord)+1

deleteStrengthItem(itemId: number): ActionResult

reorderStrengthItems(assignmentId: string, orderedIds: number[]): ActionResult
  // reescribe `ord`. Cuidado con el unique(assignment_id, ord): reasignar en dos
  // pasadas o con ord temporales negativos para no chocar con el índice único.
```

**Regla de doctrina que las acciones deben respetar** (viene del motor): `pct_1rm` solo tiene sentido en
régimen `carga`. Al editar, el régimen no se cambia (es del ejercicio del catálogo, no del ítem); si el
coach cambia el EJERCICIO de una línea, el régimen y sus campos válidos cambian con él — por eso `addStrengthItem`
toma `exercise_id` y la UI deriva de él qué campos pedir (igual que `buildStrengthSession` hace por régimen).

**Selector de ejercicio** (para añadir/cambiar): lee el catálogo (`strength_exercises`, lectura libre),
filtrable por `pattern`. Aquí el coach SÍ puede meter P3 a mano — es exactamente el caso que v2 reservó
(«catálogo amplio, prescripción estrecha»: el motor tira de P1/P2, el coach añade P3 desde la UI).

### 2.6 Encaje con `assignment-detail-sheet`

- El `StrengthBody` va donde hoy va `WorkoutBody`, dentro del mismo `<div>` scrollable. Debajo siguen
  intactas las secciones que ya funcionan: feedback del atleta, conversación, export.
- **Export**: una sesión de fuerza no tiene `.zwo` ni estructura de zonas. `ExportSection` debe seguir
  ofreciendo «Copiar» (texto plano de las líneas, vía `formatStrengthItem`) y omitir `.zwo`/CSV de
  segmentos con el aviso honesto que ya usa para natación. No es alcance duro de P0 pero conviene no
  romperlo (hoy la fuerza cae en el camino de texto libre, que ya copia el `custom_description`).
- El botón «Editar sesión» actual (copy-on-write de estructura de resistencia) NO aplica a fuerza:
  la edición de fuerza es in-place sobre `strength_session_items`, no copy-on-write. Se mantiene
  oculto para fuerza (su guard `editableWorkout` ya exige `assignment.workout`, que la fuerza no tiene).

---

## 3. P1 — Material de gimnasio en la ficha, cableado al motor

### 3.1 Los valores de `equipment` del catálogo (fuente de verdad)

`STRENGTH_EQUIPMENT` en `catalog.ts:93` y el CHECK de BD declaran **10** valores. `ninguno` está
siempre disponible (peso corporal), así que no es un flag. Los otros 9 son el material a declarar:

| `equipment` del catálogo | Ejercicios que lo piden (muestra) |
|---|---|
| `ninguno` | CMJ, flexiones, plancha, dead bug, puente… (siempre disponible, NO es flag) |
| `barra` | sentadilla trasera, peso muerto, PM rumano, hip thrust, press banca, remo con barra, elev. talones |
| `mancuernas` | goblet, búlgara, zancada, PM a 1 pierna, press mancuernas, remo mancuerna, pull-over |
| `maquina` | prensa de piernas, elev. talones sentado |
| `polea` | jalón al pecho, pallof press |
| `gomas` | tirón de nado, rotación externa de hombro |
| `cajon` | salto al cajón, drop jump |
| `comba` | salto a la comba |
| `barra_fija` | dominada |
| `rueda` | rueda abdominal |

### 3.2 Qué flags añadir a `EQUIPMENT_FLAGS`

Hay dos formas y hay que ELEGIR (decisión de doctrina, ver §6-E). La **recomendada** es un flag por
cada uno de los 9 valores no-`ninguno`, porque es el único mapeo 1:1 con `StrengthEquipment` y no obliga
a inventar reglas de «qué implica tener rack». El coach marca lo que el atleta tiene y el motor filtra.

Se añade una lista SEPARADA `GYM_EQUIPMENT_FLAGS` (no se mezcla con la de resistencia, que tiene
semántica distinta), y las claves entran en `EquipmentProfile` y en el `parseEquipmentProfile`:

```ts
// lib/athletes/injuries.ts — nuevas claves booleanas de EquipmentProfile
barra?: boolean;
mancuernas?: boolean;
maquina?: boolean;      // máquinas guiadas (prensa, gemelo sentado)
polea?: boolean;
gomas?: boolean;        // bandas elásticas
cajon?: boolean;        // cajón pliométrico
comba?: boolean;
barra_fija?: boolean;   // barra de dominadas
rueda?: boolean;        // rueda abdominal

export const GYM_EQUIPMENT_FLAGS: ReadonlyArray<{ key: StrengthEquipment; label; hint }> = [
  { key: "barra",       label: "Barra + discos",   hint: "Sentadilla, peso muerto, press con barra." },
  { key: "mancuernas",  label: "Mancuernas",       hint: "Goblet, búlgara, remo, press con mancuernas." },
  { key: "maquina",     label: "Máquinas",         hint: "Prensa de piernas, gemelo sentado." },
  { key: "polea",       label: "Poleas",           hint: "Jalón al pecho, pallof." },
  { key: "gomas",       label: "Gomas / bandas",   hint: "Trabajo de nado en seco, prevención de hombro." },
  { key: "cajon",       label: "Cajón",            hint: "Pliometría: salto al cajón, drop jump." },
  { key: "comba",       label: "Comba",            hint: "Pliometría de tobillo, carga baja." },
  { key: "barra_fija",  label: "Barra de dominadas", hint: "Dominadas (lastrables)." },
  { key: "rueda",       label: "Rueda abdominal",  hint: "Core en régimen de reps." },
];
```

**Consecuencia semántica CLAVE**: el motor solo prescribe un patrón si hay material para él, y si NADA
del patrón principal está disponible ese patrón se salta (`pickForPattern` devuelve `undefined` y
`buildStrengthSession` sigue). Con perfil VACÍO hay dos lecturas posibles — es la decisión C de §6:
«perfil vacío = gimnasio completo» (comportamiento actual, no romper las 149) o «perfil vacío = solo
peso corporal». La recomendación es **vacío = gimnasio completo** para no vaciar de golpe los planes
existentes; el atleta sin material declarado se comporta hoy exactamente así.

### 3.3 Dónde se declara — la ficha del atleta

Mismo sitio y mismo componente que ya edita el material: **`AthleteEquipmentCard`**
(`components/athletes/athlete-equipment-card.tsx`), sección «Material». Hoy pinta `EQUIPMENT_FLAGS` como
checkboxes; se añade un bloque «Material de gimnasio» que pinta `GYM_EQUIPMENT_FLAGS` con el mismo patrón
de checkbox. Se persiste por el mismo camino: `saveAthleteEquipmentProfile` →
`athletes.equipment_profile` (JSONB) → `upsertAthleteField` (auditado) con fallback a UPDATE directo.

La server action `saveAthleteEquipmentProfile` y su `EquipmentPayload` (zod, en
`injuries-actions.ts:282`) se amplían con los 9 booleanos nuevos. `parseEquipmentProfile` ya itera
`EQUIPMENT_FLAGS`; hay que hacerle iterar también `GYM_EQUIPMENT_FLAGS`, y `describeFichaForPrompt`
(que también itera `EQUIPMENT_FLAGS` para los copilotos) igual — así el material de gym viaja al prompt
del Adaptador/copiloto gratis.

Ya existe además `equipment_profile.gym_dias` (días de gimnasio) y `athletes.includes_gym`: son
ORTOGONALES (cuándo/si hay gym), no QUÉ material. El material nuevo convive con ellos.

### 3.4 Cableado al motor

El motor ya está preparado: `buildStrengthSession` y `strengthExercisesForPhase` aceptan
`availableEquipment?: readonly StrengthEquipment[]`. Falta pasárselo desde
`assignStrengthSessions` (`assign-strength-sessions.ts`), que hoy NO lo hace.

En `assignStrengthSessions`, donde ya se lee el atleta para `available_days` (bloque §4, líneas
~157-177), se lee TAMBIÉN `equipment_profile`, se parsea con `parseEquipmentProfile`, y se deriva la
lista de `StrengthEquipment` disponibles:

```ts
// Deriva la lista de material de gym a partir del perfil. `ninguno` siempre entra.
function availableGymEquipment(profile: EquipmentProfile): StrengthEquipment[] | undefined {
  const flags = GYM_EQUIPMENT_FLAGS.filter(({ key }) => profile[key] === true).map(f => f.key);
  if (flags.length === 0) return undefined;   // vacío = sin restricción (decisión C)
  return ["ninguno", ...flags];
}
```

Ese `availableEquipment` se guarda en `planByKey` (junto a `phase/step/sessionIdx`) y se pasa a
`buildStrengthSession` dentro de `insertStrengthItems`. Es el ÚNICO punto de cableado; el resto de la
cadena ya está.

**Filtro duro `sin_fuerza`**: cuidado con no duplicar. La restricción `sin_fuerza` de la ficha ya está
prevista (`EngineConstraints.noStrength`) y su enforcement es F1 de la ficha, no de esta spec. El
material de gym solo AFINA qué ejercicios; apagar la fuerza entera sigue siendo `noStrength` /
`includes_gym` / intención por bloque. No confundir «no tiene barra» (afina) con «no hace fuerza»
(apaga).

### 3.5 El enganche de intención-por-bloque (P1 relacionado)

`strength-volume.ts:~107` tiene el punto de enganche COMENTADO, listo pero sin cablear:
`strengthSessionsForWeek(metaPhase, microcycleType, gymEmphasis)`. Depende de la tabla
`mesocycle_discipline_intent (mesocycle_id, discipline_code, quality_emphasis)` de la fase 2a, que
todavía no existe. Cuando exista:

- La fila `gimnasio` de esa tabla SOBRESCRIBE `GYM_SESSIONS_BY_PHASE` con el mapeo ya diseñado
  (`quality_emphasis` −2→0 sesiones … +2→3), y `includes_gym` pasa a ser solo el default del plan.
- Es el ÚNICO sitio que cambia: `seed-plan-volume-core → microcycle_plan_volume →
  assignStrengthSessions → calendario` ya lee de ahí.

Se documenta aquí como **P1 relacionado y BLOQUEADO** por la migración de fase 2a. NO entra en el
alcance codificable de esta spec hasta que la tabla exista; cablearlo antes obligaría a un try/catch
`42P01` en el camino caliente, que la cabecera de `strength-volume.ts` prohíbe explícitamente.

---

## 4. Orden recomendado y dependencias

**P0 y P1 son independientes** (distintos ficheros, distintas tablas, sin solape). Pueden ir en
paralelo o en cualquier orden. Recomendación:

1. **P1 primero** (más pequeño y de menor riesgo): flags + ficha + cableado. No toca la UI del sheet ni
   añade queries al plan. Su efecto es que las NUEVAS generaciones ya respetan el material — inmediato y
   verificable con un atleta de prueba sin barra.
2. **P0 después**: lectura + `StrengthBody` + acciones CRUD. Es más superficie (query, tipo, componente,
   4 acciones) pero cero riesgo sobre el motor. Su valor sube si P1 ya existe, porque entonces los ítems
   que el coach ve reflejan el material real del atleta.

Dependencias externas:
- **Intención por bloque** (§3.5) depende de la migración `mesocycle_discipline_intent` (fase 2a) → NO
  se toca hasta que exista.
- **Backfill** (decisión D) es ortogonal a ambos: es un script, no bloquea ni a P0 ni a P1, pero decide
  si las 149 asignaciones YA existentes muestran algo en `StrengthBody` o solo el estado vacío.

---

## 5. Riesgos y tests

### Riesgos

- **`unique(assignment_id, ord)` al reordenar/insertar** (P0): reasignar `ord` en una sola pasada choca
  con el índice único. Mitigación: dos pasadas, u `ord` temporales fuera de rango. Test que reordena 3
  ítems y verifica que no viola el unique.
- **Pre-deploy silencioso** (P0): si `strength_session_items` no está en la BD del entorno, la query
  debe degradar a texto sin romper el plan. Test/guard `42P01` → `strength_items: undefined`.
- **Perfil vacío cambia planes existentes** (P1): si se elige «vacío = solo peso corporal» (decisión C)
  las 149 asignaciones cambiarían de golpe al regenerar. La recomendación «vacío = gimnasio completo»
  evita esto. Documentar en la decisión.
- **Régimen incoherente al editar** (P0): un ítem con `pct_1rm` en régimen `reps` viola el CHECK. La
  action valida en zod ANTES del insert para dar mensaje de coach. Test del XOR reps/duration y del
  pct_1rm-solo-en-carga.
- **`principal` doble o ausente** (P0): la UI no debe permitir dos principales; si el coach los pone, no
  rompe BD (no hay CHECK) pero la escalera medida se aplicaría dos veces conceptualmente. Aviso suave en
  la UI, no error.

### Tests

- P0 acciones: unit de cada action (validación, ownership, XOR, pct_1rm, reorder sin violar unique).
- P0 query: `fetchPeriodizationById` trae `strength_items` ordenados por `ord`; degrada a `undefined`
  ante `42P01` (mock).
- P0 render: `StrengthBody` pinta cada régimen con su formato; estado vacío; badge PRINCIPAL.
- P1 injuries: `parseEquipmentProfile` acepta y normaliza los 9 flags nuevos; `describeFichaForPrompt`
  los lista. Ampliar `injuries.test.ts`.
- P1 motor: `availableGymEquipment({})` → `undefined`; con `{barra:true}` → `["ninguno","barra"]`;
  `assignStrengthSessions` con un atleta sin barra no prescribe sentadilla trasera (test de integración
  con el mock de Supabase que ya usa `assign-strength-sessions.test.ts`).
- Verificación manual (regla del coach «MIRARLO en pantalla»): abrir el sheet de una asignación de
  fuerza real y ver la lista; declarar «solo mancuernas» en un atleta y regenerar, comprobar que sale
  goblet en vez de sentadilla trasera. Claro y oscuro, sin desbordamiento.

---

## 6. Decisiones abiertas para el entrenador

Las cuatro primeras son los juicios de doctrina heredados de la **§8 de v2** — son decisiones de
CONTENIDO/DOCTRINA, no de código. Las dos últimas son propias de v3.

**A. Contenido y fases del catálogo (v2 §8.1).** ¿Faltan o sobran movimientos entre los 39? ¿Las fases
de cada ejercicio (`phases[]`) son las suyas? Son interpretación de la doctrina, no medición: el
histórico solo guardó la dosis, no qué ejercicio hizo en cada fase. Afecta a `catalog.ts` + seed.

**B. Conversión se queda sin core (v2 §8.2).** Ningún ejercicio de core tiene `conversion` en sus
`phases`, así que las sesiones de conversión salen de 3 ejercicios SIN core. ¿Correcto (el core es de
base y mantenimiento, no de conversión), o el core debería ser de TODAS las fases? Si es lo segundo, se
añade `conversion` a plancha frontal/lateral y pallof en `catalog.ts`.

**C. Material por defecto — perfil vacío (v2 §8.3 + P1).** Sin material declarado, ¿el motor asume
gimnasio COMPLETO (elige barra, comportamiento actual, no cambia las 149) o solo PESO CORPORAL (más
conservador, pero vacía de golpe los planes existentes al regenerar)? La spec recomienda **gimnasio
completo**; decide el coach. Determina el `return undefined` de `availableGymEquipment`.

**D. Backfill de las 149 asignaciones (v2 §8.4).** Las 149 asignaciones de fuerza que ya existen NO
tienen ítems (se sembraron antes del catálogo). Opciones: (1) no tocar — muestran el estado vacío en
`StrengthBody` y solo se rellenan al regenerar el plan; (2) script de backfill que llama a
`buildStrengthSession` por cada una y escribe sus ítems — cambia planes ya ENTREGADOS al atleta. El
coach decide si un plan entregado se puede reescribir por debajo.

**E. Granularidad de los flags de gym (nueva en v3).** ¿9 flags 1:1 con `StrengthEquipment` (recomendado,
mapeo directo, el coach marca lo que hay) o menos flags AGRUPADOS (p.ej. «gimnasio equipado» = barra +
máquinas + poleas, «casa» = mancuernas + gomas + comba)? Agrupar es menos clics para el coach pero obliga
a inventar qué implica cada grupo y a mantener ese mapeo aparte del catálogo. La spec recomienda 9 flags.

**F. Editar la dosis medida vs la doctrinal (nueva en v3).** Cuando el coach edita a mano el %1RM del
ejercicio PRINCIPAL en el sheet (P0), está sobreescribiendo la escalera MEDIDA (P12, su propio dato de 2
años). ¿Se permite sin fricción, se avisa («estás cambiando tu dosis medida»), o se bloquea el principal
y solo se editan accesorios? La recomendación es **permitir con aviso suave**: es SU dato y SU plan, pero
conviene que sepa que toca la fuente medida, no la doctrinal.
