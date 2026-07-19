# Comunicación coach↔atleta — hilo de comentarios por asignación

> **Fecha:** 2026-07-19. **Estado:** spec v1, lista para cola de implementación.
> **Alcance:** MVP — hilo de comentarios cronológico por asignación (`workout_assignments`), visible en ambas superficies (sheet del coach, `/perfil` del atleta). **Sin** mensajería libre, sin email/push, sin adjuntos.
> **Prioridad:** gap **#1** de `docs/specs/autoria-directa-entrenador/mapa-procesos-entrenador.md` (§7.2) y candidato **#5** del TOP 5 de `docs/specs/autoria-directa-entrenador/review-2-backlog.md` (§4) — item 5 del backlog de la Review 2.0.

## 1. Resumen ejecutivo

Hoy **no existe ningún canal persona-a-persona** entre coach y atleta dentro de la
app. El único dato parecido — `workout_assignments.athlete_feedback` — es en
realidad **schema muerto**: existe en BD, se lee en la UI del coach, pero
**ningún componente lo escribe** (ver §3.2). `coach_notes` es explícitamente
privado (coach-only, nunca visto por el atleta). `/chat` es coach↔IA, no
coach↔atleta.

El riesgo de este proyecto es menor de lo que el mapa de procesos sugiere:
`/perfil` (`app/(app)/perfil/page.tsx`) **ya existe** como vista autenticada del
propio atleta dentro de este mismo repo. Esto es *"añadir un hilo"*, no
*"construir una segunda app"* — pero **sí falta** una pieza no contabilizada en
el backlog original: `/perfil` hoy **no muestra ninguna asignación/calendario**
del atleta (solo edita su perfil y ve su PMC), así que la superficie del
atleta necesita, además del hilo, una vista mínima de sus propias
asignaciones para anclar los comentarios a algo.

El diseño propuesto:
- Tabla nueva `assignment_comments` (1 hilo por `assignment_id`, cronológico,
  ambos roles escriben).
- RLS construida **desde el día 1** sobre el patrón SECURITY DEFINER ya
  validado en este repo (evita repetir el susto de rendimiento 57014 de
  `20260718120000_perf_indexes_57014.sql` / `20260629110000_rls_security_definer_helpers_fix_plan_explosion.sql`).
- Badges de no-leído en ambas direcciones, con coste de query acotado
  reutilizando el patrón de *batch queries* ya probado en
  `lib/athletes/roster-queries.ts`.
- 4 fases (F-A a F-D) — la única dependencia dura es F-A (migración) antes de
  todo lo demás; F-B y F-C se pueden paralelizar.

## 2. Contexto: por qué esto y por qué ahora

`mapa-procesos-entrenador.md` (§1, filas D2/D3/D8) documenta que:
- **D2** — el coach puede *leer* el feedback del atleta, pero es unidireccional.
- **D3** — el coach **no puede responder** a una sesión concreta: *"no hay caja
  de comentario del coach... `coach-notes-card.tsx` es explícitamente
  privado"*.
- **D8** — no existe mensajería directa; `/chat` es copiloto, no persona-a-persona.

`review-2-backlog.md` (§2, candidato 5, líneas 303-329) lo rankea con
**esfuerzo L** pero nota el atajo: *"no hace falta construir una segunda app"*
porque `/perfil` ya existe. La jornada 2 del guion de review espera
literalmente *"clics infinito/imposible"* y la jornada 8 espera *"0 caminos
encontrados"* — este spec cierra ambos.

## 3. Estado actual investigado

### 3.1 `/perfil` — superficie del atleta hoy

`app/(app)/perfil/page.tsx:20-64` — Server Component que:
1. Resuelve el athlete vía `fetchCurrentAthlete()` (`lib/athletes/current-athlete.ts:17-33`),
   que hace `select id from athletes where user_id = auth.uid()` (memoizado con
   `React.cache`). Si no hay vínculo, muestra *"No tienes perfil de atleta
   asociado a tu cuenta"* (líneas 23-34) y no renderiza nada más.
2. Si hay vínculo, en paralelo (`Promise.all`, líneas 40-43):
   - `fetchAthleteWithFieldOrigins({ athleteId })` — datos de perfil editables.
   - `fetchSelfPmcCurrent(athlete.id, fromDate, toDate)` — PMC de 90 días,
     query colocada en `app/(app)/perfil/fetch-self-pmc.ts` (mismo patrón de
     fichero-junto-a-la-ruta que se debe replicar para la lista de
     asignaciones, ver §4.10).
3. Renderiza solo dos piezas: `<ProfileForm>` (`components/profile/profile-form.tsx`)
   y `<ProfilePmcCard>` (`components/profile/profile-pmc-card.tsx`).

**Gotcha importante:** `/perfil` **no tiene ninguna vista de calendario ni de
asignaciones**. `components/profile/` solo tiene esos dos ficheros (confirmado
por glob). Esto significa que el hilo de comentarios no puede simplemente
"añadirse a una vista existente de entrenos" del atleta — esa vista no existe
y hay que construir una mínima (ver §4.10). El test `app/(app)/perfil/page.test.ts`
confirma el contrato exacto de orquestación (qué se llama y con qué args)
que cualquier cambio a `page.tsx` debe seguir respetando.

Autenticación: `requireUser()` (`lib/auth.ts:58-62`) redirige a `/login` si no
hay sesión; el vínculo atleta-usuario es `athletes.user_id = auth.uid()`
(no hay rol explícito por sesión — el rol coach/atleta se **deriva
relacionalmente**, ver §3.5 y el aviso de diseño en §4.3).

### 3.2 `athlete_feedback` — el dato "fantasma"

`workout_assignments.athlete_feedback` (columna original en
`supabase/migrations/20260524190000_periodization_schema.sql:65`) es:
- **Leído** de solo-lectura en `components/periodization/assignment-detail-sheet.tsx:262-274`
  (bloque "Feedback del atleta", solo se muestra si `assignment.athlete_feedback`
  es truthy).
- **Aceptado** como campo opcional en el payload de `updateAssignment`
  (`app/(app)/periodization/actions.ts:568-589`, validado por
  `assignmentUpdateSchema` en `lib/schemas.ts:779-785`).
- Pero **grep dirigido confirma cero llamadas** que construyan ese payload con
  un valor real: los dos únicos call-sites de `updateAssignment` en
  componentes (`assignment-warmup-cooldown-override.tsx:66,85` y
  `assignment-card.tsx:77`) solo tocan `status` o los overrides de
  warmup/cooldown. **Ninguna UI, ni de coach ni de atleta, escribe este
  campo hoy.**

Es exactamente la misma situación que `athlete_rpe`
(documentada en `review-2-backlog.md` candidato #6, líneas 332-359): columna
sembrada en BD, cero uso real. La narrativa de "feedback unidireccional
atleta→coach" del mapa de procesos describe el **contrato de datos**, no un
flujo que un atleta pueda ejecutar hoy desde la UI — no hay ningún formulario,
en ninguna superficie, que permita a un atleta escribir en
`athlete_feedback`. Este spec **no reutiliza esta columna**: la deja intacta
como legado de solo lectura y construye el hilo nuevo al lado (razón en §4.9).

### 3.3 `coach_notes` — el precedente de "privado" (contraste deliberado)

`athletes.coach_notes` (`supabase/migrations/20260603140000_athlete_coach_notes.sql`,
comentario de columna: *"Notas privadas del coach... Nunca se muestran al
atleta"*). Patrón de implementación de referencia (simple, sin capa `lib/`
intermedia porque la lógica es trivial):
- `components/athletes/coach-notes-card.tsx:1-60` — `<Textarea>` + botón
  guardar, client component con `useFormStatus`.
- `app/(app)/athletes/[id]/coach-notes-actions.ts:1-27` — action `"use server"`
  que hace `update athletes set coach_notes = ... where id = X and coach_id =
  auth.uid()` directo (el `.eq("coach_id", user.id)` hace de guarda además de
  la RLS).

El hilo de comentarios es **lo opuesto** de este patrón: mientras `coach_notes`
es coach-only por diseño, `assignment_comments` debe ser **visible por
ambas partes** — esto cambia la política RLS de lectura (§4.4) pero puede
reusar el patrón de acción fina + textarea para la UI de escritura.

### 3.4 `AssignmentDetailSheet` — superficie del coach

`components/periodization/assignment-detail-sheet.tsx` (786 líneas). Puntos de
anclaje relevantes:
- Línea 71-85: props del componente (`assignment`, `periodizationId`,
  `athleteZones`, etc.) — el hilo necesitará además el `athleteId`/vínculo de
  rol si no se puede derivar de `assignment` (hoy `AssignmentRow` no trae
  `athlete_id` directo, solo `microcycle_id`; ver §3.5, cadena de FKs).
- Línea 246-297: cuerpo scrolleable del sheet (`overflow-y-auto`), donde ya
  vive el bloque de feedback de solo lectura (262-274) y la sección de export
  (292-296, delimitada por `<Separator />`). El hilo nuevo se inserta aquí,
  como sección propia, **debajo** del feedback legado (no lo sustituye, ver
  §4.9).
- Línea 136-150 (`setStatus`) y 152-168 (`handleDelete`) — patrón ya
  establecido de `pending` state + `toast` + `router.refresh()` a reusar para
  las acciones de comentar/marcar-leído.
- Línea 354-378 — `AlertDialog` de confirmación de borrado de la asignación.
  **Nota de riesgo:** dado que `assignment_comments.assignment_id` tendrá
  `on delete cascade`, borrar una asignación borra su hilo sin aviso — el
  texto del diálogo (línea 358-360, *"Esta acción no se puede deshacer"*) ya
  es genérico, pero conviene mencionar explícitamente "y sus comentarios" si F-B
  aterriza antes que un coach acumule hilos reales (ver §7.5).

### 3.5 Modelo de datos de asignaciones + cadena de RLS existente

`supabase/migrations/20260524190000_periodization_schema.sql:56-125`:
```
workout_assignments.microcycle_id → microcycles.id
microcycles.mesocycle_id          → mesocycles.id
mesocycles.periodization_id       → periodizations.id
periodizations.athlete_id         → athletes.id
athletes.coach_id                 → profiles.id   (dueño = coach)
athletes.user_id                  → auth.users.id (el propio atleta, añadido después)
```
No hay atajo directo `workout_assignments.athlete_id` — todo acceso de rol pasa
por esta cadena de 4 saltos. La policy original `wa_owner` (líneas 110-125)
**solo** contempla `a.coach_id = auth.uid()` — el atleta no tiene (ni tuvo
nunca, en esta tabla) una policy de lectura directa sobre
`workout_assignments`; su acceso de solo-lectura pasa por
`workout_sessions_athlete_read` (ver `fn_session_visible_to_athlete`, abajo)
cuando la asignación es una sesión, no por la propia tabla de asignaciones.
Esto es relevante porque `assignment_comments` sí necesita que el atleta
**lea y escriba** contra `assignment_id`, así que las funciones helper deben
resolverlo sin depender de que `workout_assignments` tenga su propia policy
de atleta (no la tiene, y esta spec no la añade — evita tocar RLS ya
existente y probada).

`supabase/migrations/20260629110000_rls_security_definer_helpers_fix_plan_explosion.sql:1-19`
documenta el porqué de las funciones SECURITY DEFINER: policies con `EXISTS`
anidado contra tablas *también* protegidas por RLS hacen que el planner
expanda políticas en cascada (162 subplans en el caso documentado) →
`57014` bajo carga. Ya existen, genéricas sobre `microcycle_id`:
- `fn_microcycle_owned_by_athlete(p_mc_id)` (líneas 21-31) — `athletes.user_id = (select auth.uid())`.
- `fn_microcycle_managed_by_coach(p_mc_id)` (líneas 33-43) — `athletes.coach_id = (select auth.uid())`.
- `fn_session_visible_to_athlete(p_session_id)` (líneas 8-19) — mismo patrón, keyed por `session_id`.

`20260629100000_optimize_rls_auth_uid_initplan.sql` confirma la convención
vigente: `auth.uid()` **siempre envuelto** en `(select auth.uid())` (initplan,
no re-evaluado fila a fila) — cualquier policy nueva debe seguir esta forma
desde el día 1, no como parche posterior.

### 3.6 Precedentes de patrón reutilizables

- **Patrón "hilo cronológico"** — `supabase/migrations/20260525180000_ai_conversations_and_messages.sql:1-43`
  (`ai_conversations` + `ai_messages`, RLS por `EXISTS` al padre, índice
  `(conversation_id, created_at)`). `assignment_comments` es estructuralmente
  el mismo patrón con `workout_assignments` como padre en vez de
  `ai_conversations`, y sin necesidad de un `role` de sistema/tool (solo
  `coach`/`athlete`).
- **Patrón "rol dual explícito en la fila"** — `lib/athletes/field-actions.ts:20`
  define `export type UpdatedByRole = "coach" | "athlete"`, usado en la tabla
  de auditoría de qué campo de perfil editó quién
  (`supabase/migrations/20260701090000_athlete_profile_v2.sql` es el vector
  de perfil relacionado; la tabla de audit trail de `field_actions.ts` guarda
  `updated_by_role` en cada fila). **Por qué guardarlo en la fila y no
  derivarlo de `profiles.role` en el momento de leer:** `profiles.role`
  (`lib/database.types.ts:1652`) es un flag global de cuenta: nada impide que
  la misma persona sea coach de unos atletas y (en teoría) atleta vinculado
  de otro coach. Guardar `role` en el momento de escribir el comentario
  captura "con qué sombrero escribió esto", no un dato derivable de forma
  fiable después. `assignment_comments.role` reusa exactamente esta
  decisión — **no** se deriva de `profiles.role` en ninguna policy ni query.

## 4. Diseño del MVP

### 4.1 Alcance y no-alcance

**Sí (MVP):**
- Hilo cronológico de texto plano por `assignment_id`, ambos roles escriben.
- Visible en el sheet del coach y en `/perfil` del atleta.
- Indicador de no-leído en ambas direcciones.
- Integración ligera con roster/dashboard y mención de punto de enganche con
  el copiloto.

**No (V2 explícito, ver §8):** edición/borrado de comentarios, adjuntos,
menciones, hilos anidados/respuestas a un comentario concreto, notificaciones
push/email, mensajería libre no atada a una asignación (el "Notes" genérico
de TrainingPeaks para info no ligada a un entreno), digest en el copiloto vía
tool-calling real.

### 4.2 Modelo de datos: `assignment_comments`

```sql
create table public.assignment_comments (
  id             uuid primary key default gen_random_uuid(),
  assignment_id  uuid not null references public.workout_assignments(id) on delete cascade,
  author_user_id uuid not null references auth.users(id) on delete cascade,
  role           text not null check (role in ('coach', 'athlete')),
  body           text not null check (char_length(body) between 1 and 2000),
  created_at     timestamptz not null default now(),
  read_at        timestamptz
);

comment on table public.assignment_comments is
  'Hilo cronologico de comentarios coach<->atleta por asignacion. MVP: sin edicion/borrado, sin adjuntos, sin hilos anidados.';
comment on column public.assignment_comments.role is
  'Rol de quien escribio, capturado en el momento de escribir (no derivado de profiles.role, que es un flag global de cuenta). Determina que policy de INSERT aplica.';
comment on column public.assignment_comments.read_at is
  'NULL = no leido todavia por el DESTINATARIO (la otra parte, nunca el autor). El coach marca read_at en filas role=athlete; el atleta marca read_at en filas role=coach.';
```

Columnas exactamente las pedidas (`id, assignment_id, author_user_id, role,
body, created_at, read_at`) — una sola columna `read_at` basta porque el
hilo es de exactamente 2 partes: el autor obviamente ya "leyó" lo que
escribió, así que solo hace falta registrar cuándo lo leyó *el otro*.

### 4.3 Funciones SECURITY DEFINER (extienden el patrón ya existente)

En vez de repetir `EXISTS` anidados de 4 saltos dentro de cada policy (la
causa raíz documentada del 57014, §3.5), se añaden dos funciones que
**reusan** las ya existentes por `microcycle_id`, con un salto extra a
`workout_assignments`:

```sql
create or replace function public.fn_assignment_owned_by_athlete(p_assignment_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from workout_assignments wa
    where wa.id = p_assignment_id
      and public.fn_microcycle_owned_by_athlete(wa.microcycle_id)
  );
$$;

create or replace function public.fn_assignment_managed_by_coach(p_assignment_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from workout_assignments wa
    where wa.id = p_assignment_id
      and public.fn_microcycle_managed_by_coach(wa.microcycle_id)
  );
$$;

grant execute on function public.fn_assignment_owned_by_athlete(uuid) to authenticated;
grant execute on function public.fn_assignment_managed_by_coach(uuid) to authenticated;
```

Estas dos funciones son de propósito general (cualquier tabla futura keyed
por `assignment_id` las puede reusar — p.ej. si `athlete_rpe` se activa
algún día, candidato #6 del backlog) y no son específicas de comentarios.

### 4.4 RLS — políticas exactas

```sql
alter table public.assignment_comments enable row level security;

-- LECTURA: a diferencia de coach_notes (coach-only), aquí CUALQUIERA de las
-- dos partes del vinculo ve el hilo completo — es la razón de ser de la
-- feature.
create policy assignment_comments_read on public.assignment_comments
  for select
  using (
    public.fn_assignment_managed_by_coach(assignment_id)
    or public.fn_assignment_owned_by_athlete(assignment_id)
  );

-- INSERT: el autor SOLO puede escribir con su rol real — evita que un coach
-- falsee role='athlete' (o viceversa) y contamine el conteo de no-leidos/la
-- UI del otro lado.
create policy assignment_comments_insert_coach on public.assignment_comments
  for insert
  with check (
    author_user_id = (select auth.uid())
    and role = 'coach'
    and public.fn_assignment_managed_by_coach(assignment_id)
  );

create policy assignment_comments_insert_athlete on public.assignment_comments
  for insert
  with check (
    author_user_id = (select auth.uid())
    and role = 'athlete'
    and public.fn_assignment_owned_by_athlete(assignment_id)
  );

-- MARCAR LEIDO: cada parte solo puede tocar read_at de los mensajes DE LA
-- OTRA parte (nunca de los propios) — evita que alguien "confirme lectura"
-- de su propio mensaje o manipule el badge del otro lado.
create policy assignment_comments_mark_read_by_athlete on public.assignment_comments
  for update
  using (role = 'coach' and public.fn_assignment_owned_by_athlete(assignment_id))
  with check (role = 'coach' and public.fn_assignment_owned_by_athlete(assignment_id));

create policy assignment_comments_mark_read_by_coach on public.assignment_comments
  for update
  using (role = 'athlete' and public.fn_assignment_managed_by_coach(assignment_id))
  with check (role = 'athlete' and public.fn_assignment_managed_by_coach(assignment_id));
```

**Endurecimiento recomendado (barato, defensa en profundidad):** las policies
de `UPDATE` de arriba acotan **qué filas**, no **qué columnas** — por sí
solas no impiden que alguien con acceso de escritura reescriba `body` en vez
de solo `read_at` si algún día se expone un cliente Supabase directo desde el
browser para esta tabla. Mientras el único camino de escritura sea la server
action (§4.8, que solo envía `{ read_at: now() }` en el update), esto no es
explotable — pero para no depender solo de disciplina de aplicación, añadir:
```sql
revoke update on public.assignment_comments from authenticated;
grant update (read_at) on public.assignment_comments to authenticated;
```
Esto hace que la restricción de columna sea un hecho de base de datos, no
una convención de código.

### 4.5 Índices desde el día 1

Aprendiendo literalmente de `20260718120000_perf_indexes_57014.sql` (cuyo
propio texto documenta qué se dejó sin indexar y pagó factura después):

```sql
-- Lectura del hilo completo y ordenado por asignacion — la query mas
-- frecuente (se dispara cada vez que se abre el sheet del coach o la fila
-- del atleta en /perfil).
create index assignment_comments_assignment_created_idx
  on public.assignment_comments(assignment_id, created_at);

-- No-leidos: parcial (mismo idioma que ai_workout_proposals_microcycle_pending_idx
-- en 20260718120000_perf_indexes_57014.sql, linea 74-76) — la tabla de
-- comentarios YA LEIDOS nunca se escanea para calcular ningun badge.
-- (assignment_id, role) cubre AMBAS direcciones con un solo indice:
--   - role='athlete' + read_at is null → badge del coach (roster/sheet)
--   - role='coach'   + read_at is null → badge del atleta (/perfil)
create index assignment_comments_unread_idx
  on public.assignment_comments(assignment_id, role)
  where read_at is null;
```

Sin este segundo índice, la agregación de no-leídos del roster (§4.11, que
ya cruza `periodizations → mesocycles → microcycles → workout_assignments`)
añadiría un `seq scan` de una tabla que solo crece con el tiempo — exactamente
el patrón de fallo que causó el susto original.

### 4.6 Zod schema

Añadir a `lib/schemas.ts` (junto a `assignmentUpdateSchema`, línea 779,
reusando el mismo tope de 2000 caracteres que `optionalString` ya usa en
`lib/schemas.ts:614-618`, pero **requerido** — no opcional, un comentario
vacío no tiene sentido):

```ts
export const assignmentCommentCreateSchema = z.object({
  assignment_id: z.string().uuid(),
  body: z
    .string()
    .trim()
    .min(1, "Escribe un comentario")
    .max(2000, "Máximo 2000 caracteres"),
});

export type AssignmentCommentCreateInput = z.infer<typeof assignmentCommentCreateSchema>;
```

### 4.7 Capa de datos: `lib/comments/`

Nuevo dominio (canon `docs/ESTRUCTURA.md`: *"un dominio nuevo = una carpeta
en `lib/<dominio>` + `components/<dominio>`, espejadas"*) — es transversal a
`periodization/` y `athletes/`, igual que `lib/ai/` lo es para `copilot/`, así
que no debe vivir dentro de ninguno de los dos dominios existentes:

```
lib/comments/
  types.ts        AssignmentComment (id, assignment_id, author_user_id, role, body, created_at, read_at)
  queries.ts       server-only, PURO de lectura:
                     fetchThreadForAssignment(supabase, assignmentId)
                     fetchUnreadCountForAssignment(supabase, assignmentId, viewerRole)
                     fetchUnreadCommentsCountByAthlete(supabase, athleteIds)   — batch, para el roster (§4.11)
                     fetchUnreadCommentsCountForSelf(supabase, athleteId)      — para /perfil (§4.11)
  queries.test.ts
  mutations.ts     server-only (import "server-only", SIN "use server" — no es
                     el limite invocado por el cliente, lo invocan las dos
                     *-actions.ts de abajo):
                     insertAssignmentComment(supabase, { assignmentId, authorUserId, role, body })
                     markThreadRead(supabase, { assignmentId, readerRole })
  mutations.test.ts
```

`fetchUnreadCommentsCountByAthlete` reusa el mismo workaround ya validado en
`lib/athletes/roster-queries.ts:113-124` (comentario explícito sobre por qué
`.in()` sobre una ruta anidada de relación genera SQL roto vía PostgREST,
"column coach_id does not exist"): se resuelve con 2-3 queries planas en vez
de un solo `.in()` anidado de 5 niveles. Concretamente:
1. Reusar (o duplicar, si no se quiere acoplar) el mapa `microcycle_id →
   athlete_id` que `batchCompliance` ya construye en
   `lib/athletes/roster-queries.ts:134-158` — **nota de eficiencia**: si F-D
   toca este fichero de todas formas (§5.1), vale la pena refactorizar para
   construir ese mapa **una sola vez** y pasarlo tanto a `batchCompliance`
   como a la nueva función, en vez de que cada una repita la misma query de
   `periodizations → mesocycles → microcycles`.
2. `workout_assignments` filtrado por `microcycle_id IN (...)`, seleccionando
   `id, microcycle_id` → mapa `assignment_id → athlete_id`.
3. `assignment_comments` filtrado por `assignment_id IN (...) AND role =
   'athlete' AND read_at IS NULL` (usa `assignment_comments_unread_idx`),
   agrupado por `assignment_id` y reasignado a `athlete_id` vía el mapa del
   paso 2.

### 4.8 Server actions (dos rutas, un núcleo compartido)

Siguiendo el canon (*"las server actions locales de una ruta viven junto a
ella pero delegan en `lib/`"*), **dos** ficheros de acciones finas —uno por
ruta, porque cada uno resuelve el rol de forma distinta— que llaman al mismo
núcleo de `lib/comments/mutations.ts`:

```ts
// app/(app)/periodization/comments-actions.ts   ("use server")
export async function postAssignmentCommentAsCoach(assignmentId: string, body: string): Promise<ActionResult>
export async function markAssignmentThreadReadByCoach(assignmentId: string): Promise<ActionResult>
```
```ts
// app/(app)/perfil/comments-actions.ts   ("use server")
export async function postAssignmentCommentAsAthlete(assignmentId: string, body: string): Promise<ActionResult>
export async function markAssignmentThreadReadByAthlete(assignmentId: string): Promise<ActionResult>
```

Cada wrapper: `requireUser()` → resuelve `authorUserId` (coach: `user.id`
directo; atleta: igual `user.id`, el rol lo fija el propio wrapper, no una
tabla) → valida con `assignmentCommentCreateSchema` → llama a
`insertAssignmentComment`/`markThreadRead` de `lib/comments/mutations.ts` →
`revalidatePath`. El patrón de revalidación replica el ya usado en
`updateAssignment` (`app/(app)/periodization/actions.ts:600-619`): un
`.select()` anidado para recuperar `periodization_id` vía
`microcycle_id → mesocycles → periodization_id` y revalidar
`/periodization/${pid}`; el lado de `/perfil` simplemente revalida
`/perfil`.

La RLS (§4.4) es quien realmente impide que `postAssignmentCommentAsCoach`
se use para colarse como atleta o viceversa — los dos ficheros de acciones
son una comodidad de UX/organización, no el límite de seguridad.

### 4.9 Superficie del coach: `AssignmentDetailSheet`

Nuevo componente compartido `components/comments/assignment-comments-thread.tsx`
(dominio nuevo `components/comments/`, espejo de `lib/comments/`, igual que
`components/copilot/` espeja `lib/ai/`):

```ts
interface AssignmentCommentsThreadProps {
  assignmentId: string;
  comments: AssignmentComment[];
  viewerRole: "coach" | "athlete";
  onSubmit: (body: string) => Promise<ActionResult>;
}
```

Reusa el patrón visual ya probado en `coach-notes-card.tsx` (Textarea +
Button + estado `pending`/`saved`/`error`) para el compositor, y una lista
cronológica simple (burbuja alineada según `role === viewerRole`, con
timestamp) para el historial — sin necesidad de una librería nueva de chat.

En `assignment-detail-sheet.tsx`, se inserta **debajo** del bloque de
feedback legado existente (línea 262-274), no en su lugar: el feedback viejo
queda como legado de solo lectura (por si algún día tuvo datos reales — no
verificable desde este spec sin acceso a la BD viva, ver nota en §7.3), y el
hilo nuevo es la vía activa. Se marca leído (`markAssignmentThreadReadByCoach`)
cuando la sección se expande/el sheet se abre con comentarios nuevos —
side-effect en `useEffect` al montar, sin necesidad de un clic explícito
"marcar leído".

### 4.10 Superficie del atleta: `/perfil` (el hueco real)

Como se documentó en §3.1, `/perfil` no tiene ninguna vista de asignaciones
hoy. Piezas nuevas, replicando el patrón exacto ya usado para el PMC propio:

```
app/(app)/perfil/fetch-self-assignments.ts   (colocado, igual que fetch-self-pmc.ts)
  fetchSelfAssignmentsWindow(athleteId, { fromDate, toDate })
    → workout_assignments del propio atleta (via periodizations.athlete_id)
      en una ventana rodante (propuesta: últimos 7 días + próximos 7 días —
      suficiente para anclar comentarios sin construir un calendario completo)
```

```
components/profile/self-assignments-list.tsx   (nuevo)
  Lista compacta (fecha vía formatLongDate de lib/periodization/utils, badge
  de estado, descripción corta) — cada fila expandible en acordeón, mismo
  patrón ya usado en assignment-detail-sheet.tsx:633-699 (SegmentAccordionItem),
  que al abrirse renderiza <AssignmentCommentsThread viewerRole="athlete" />.
```

`page.tsx` gana una tercera pieza en el `Promise.all` (líneas 40-43) y una
tercera card en el render (línea 55-61), sin tocar el contrato que
`page.test.ts` ya verifica para las dos piezas existentes (solo se añade,
no se reemplaza — los tests actuales siguen pasando).

**Por qué una ventana rodante y no un calendario completo:** el objetivo es
"anclar el hilo a algo reconocible", no reconstruir `/periodization/[id]`
del lado atleta — eso sería sobre-alcance para un MVP cuyo problema real es
la comunicación, no la visualización. Si en el futuro se quiere dar al
atleta un calendario propio completo, es una iniciativa aparte.

### 4.11 Indicadores de no-leído — ambas direcciones + coste de query

| Dirección | Dónde se ve | Query | Índice usado |
|---|---|---|---|
| Atleta → Coach | Badge en `AssignmentDetailSheet` (sección de comentarios) + columna/pill en roster (§5.1) | `fetchUnreadCountForAssignment` (1 asignación) / `fetchUnreadCommentsCountByAthlete` (batch, todo el roster) | `assignment_comments_unread_idx` con `role='athlete'` |
| Coach → Atleta | Badge por fila en `self-assignments-list.tsx` en `/perfil` | `fetchUnreadCommentsCountForSelf` (1 atleta, sus propias asignaciones) | `assignment_comments_unread_idx` con `role='coach'` |

Ambos caminos son *count* sobre un índice parcial, no un `SELECT *` — coste
acotado independientemente de cuántos comentarios históricos existan (el
índice solo indexa filas `read_at IS NULL`, que por definición es un
subconjunto pequeño y decreciente en el tiempo, no la tabla completa).

## 5. Integración con el día a día

### 5.1 Roster/dashboard — chip para el coach

**Punto de integración explícito con el otro carril:** en paralelo, otro
carril está añadiendo señales de riesgo reales al roster (candidato **#2**
de `review-2-backlog.md`, líneas 211-244: ACWR/rampa/TSB agregados a
`AthleteRosterTable`/`RiskRibbon`) — **este mismo fichero y el mismo query
central** (`lib/athletes/roster-queries.ts`, función `fetchCoachRoster` en
líneas 486-553) son el punto de enganche para ambos trabajos. Concretamente:

- `AthleteRosterRow` (`lib/athletes/roster-queries.ts:37-49`) gana un campo
  `unreadCommentsFromAthlete: number`, poblado por
  `fetchUnreadCommentsCountByAthlete` (§4.7) añadido al `Promise.all` de
  `fetchCoachRoster` (líneas 501-507), junto a las otras 4 *batch queries* ya
  paralelas.
- `RiskRibbon` (`components/dashboard/risk-ribbon.tsx`) gana un cuarto pill,
  mismo patrón exacto que los otros tres (botón + icono + contador +
  `onFilter`, líneas 35-49 como plantilla): *"N atletas con comentarios sin
  leer"*. Se extiende el union `RiskCondition` (línea 13) con
  `"unread-comments"`.
- `AthleteRosterTable` gana una columna/badge equivalente (mismo lugar que
  las columnas de compliance/TSB ya existentes, líneas 39-42 definen
  `SortKey` — se añade `unreadCommentsFromAthlete` como sorteable).

**Riesgo de coordinación (no solo técnico):** en el momento de escribir este
spec hay **al menos 17 worktrees activos** (`.claude/worktrees/agent-*`)
tocando ficheros de este mismo árbol de `athletes`/`periodization` — quien
implemente F-D debe verificar en vivo si el candidato #2 ya aterrizó en
`main` antes de tocar `risk-ribbon.tsx`/`athlete-roster-table.tsx`, para
evitar un conflicto de merge en el mismo fichero por dos features
distintas simultáneas (ver §7.4).

**Por qué "no leído" y no literalmente "desde ayer":** el enunciado de la
tarea sugiere *"N atletas comentaron desde ayer"*. Se propone deliberadamente
un contador de **no-leídos** (sin ventana de tiempo fija) en vez de un corte
de 24h: es el mismo lenguaje que ya usan los otros tres pills de
`RiskRibbon` (fatiga, sin-sync, perdidas — todos son umbrales/backlogs, no
ventanas de calendario) y es más robusto si el coach no entra a diario — un
comentario de hace 3 días sin leer sigue siendo más urgente que uno de ayer
ya leído.

### 5.2 Copiloto — aviso + resumen (MVP ligero, V2 apuntado)

`lib/coaching/principles.ts` (motor de sugerencias de doctrina —
polarización, sobrecarga, especificidad, descarga) **no es el lugar
correcto**: es explícitamente sobre principios de entrenamiento por
periodización, no un feed de actividad de comentarios. El precedente más
cercano para un aviso agregado a nivel de coach (no por plan) es
`components/dashboard/onboarding-banner.tsx` (patrón: card condicional en
`/dashboard`, sin lógica de negocio, solo lee counts ya calculados).

**MVP:** el propio pill de `RiskRibbon` (§5.1) **es** el aviso — no se
construye un canal separado. El "resumen" mínimo viable es que el pill,
al clicar, filtre el roster (mismo `onFilter` ya existente) a los atletas con
comentarios sin leer — el coach ve de un vistazo *quién*, que ya responde a
"N atletas comentaron" sin construir UI nueva.

**V2 (fuera de esta spec):** conectar el conteo al copiloto de verdad —
i.e., que el coach pueda preguntarle al chat *"¿quién me ha escrito desde
ayer?"* y el agente lo resuelva vía un tool nuevo. Esto requeriría registrar
un tool en la capa de agente (`lib/ai/shared/agent-tools.ts` o equivalente
del dominio de planificación) — deliberadamente no se diseña aquí porque (a)
el MVP no lo necesita para cerrar el gap #1, (b) es una superficie de
"copiloto proactivo" que no tiene precedente en este repo todavía (el
copiloto hoy siempre responde a un turno del coach, nunca inicia un aviso
por su cuenta) y merece su propia spec si se prioriza.

## 6. Fases de implementación

| Fase | Qué | Esfuerzo | Depende de | Paraleliza con |
|---|---|---|---|---|
| **F-A** | Migración: tabla `assignment_comments` + 2 funciones SECURITY DEFINER + 4 policies + 2 índices (§4.2-4.5). Aplicar en Supabase + regenerar `lib/database.types.ts` (mismo recordatorio que `20260701090000_athlete_profile_v2.sql`: *"Regenerar tipos tras aplicar"*). | **S** | Ninguna | — (bloquea todo lo demás) |
| **F-B** | `lib/comments/` (queries+mutations+tests) + zod schema (§4.6-4.7) + las dos `*-actions.ts` (§4.8) + `components/comments/assignment-comments-thread.tsx` + integración en `AssignmentDetailSheet` (§4.9). | **M** | F-A desplegada | F-C (una vez existe el componente compartido) |
| **F-C** | `fetch-self-assignments.ts` + `self-assignments-list.tsx` + integración en `/perfil` (§4.10), reusando `AssignmentCommentsThread` de F-B. | **M** | F-A desplegada; el componente compartido de F-B (puede empezar en paralelo si se acuerda la interfaz de `AssignmentCommentsThread` primero) | F-B |
| **F-D** | Badges de no-leído ambas direcciones (§4.11) + columna/pill en roster (§5.1, coordinar con el otro carril) + digest ligero (§5.2). | **S-M** | F-B y F-C completas | — |

**Qué se puede paralelizar de verdad:** F-B (sheet del coach) y F-C (`/perfil`
del atleta) comparten solo el componente `AssignmentCommentsThread` y el
núcleo `lib/comments/`. Si dos personas/agentes distintos toman F-B y F-C,
conviene fijar primero la interfaz de props de
`AssignmentCommentsThread` (§4.9) como contrato, para que ambos carriles
avancen sin bloquearse mutuamente esperando al otro.

## 7. Riesgos

### 7.1 RLS — fuga de datos entre atletas o hacia notas privadas

Mitigado por diseño (§4.3-4.4): las funciones SECURITY DEFINER reusan
exactamente la cadena `athletes.coach_id`/`athletes.user_id` ya validada en
producción para `microcycle_plan_volume`/`microcycle_tests`/etc. — no se
inventa una nueva forma de resolver "¿este usuario tiene acceso a este
atleta?". El atleta **nunca** puede ver `coach_notes` (tabla distinta, sin
relación) ni comentarios de otros atletas (la policy de lectura exige que
`fn_assignment_owned_by_athlete`/`fn_assignment_managed_by_coach` sea true
para *ese* `assignment_id` concreto, no un acceso genérico "soy atleta de
este coach"). El riesgo real a vigilar en implementación: verificar con test
de integración (mismo patrón que
`lib/athletes/field-actions.security.test.ts`, que ya existe para probar
exactamente este tipo de fuga en el vector de perfil) que un atleta B no
puede leer/escribir en asignaciones de un atleta A del mismo coach.

### 7.2 Moderación mínima

Es un canal 1:1 dentro de una relación de coaching ya existente y consentida
(el vínculo `coach_id`/`user_id` ya lo estableció el coach al crear la
ficha) — la superficie de abuso es la misma que ya existe hoy sin moderación
alguna en `athlete_feedback`/`coach_notes`. Para el MVP:
- Tope de 2000 caracteres (§4.6) — evita spam masivo de texto, no contenido.
- Sin edición ni borrado (§4.1) — un hilo append-only reduce la superficie de
  "reescribir historia", pero también implica que un mensaje erróneo (typo,
  arrepentimiento) no se puede corregir. Se acepta como trade-off de MVP,
  igual que TrainingPeaks/Notes tampoco ofrece edición retroactiva
  significativa.
- **No hay mecanismo de reporte/bloqueo.** Si esto se convierte en un
  problema real (un coach abusivo, o viceversa), es un V2 que probablemente
  necesita también una vía de reporte al propio operador de la app (fuera
  del alcance de "comunicación coach-atleta" per se).

### 7.3 Volumen

Escala esperada: roster tope ya conocido de 30 atletas activos
(`ROSTER_CAP` en `lib/athletes/roster-queries.ts:15`), unas pocas decenas de
asignaciones por atleta por mes, y probablemente 0-5 comentarios por
asignación. Esto es una tabla pequeña — no hace falta partición ni
paginación del hilo en sí (un hilo por asignación es, por construcción,
acotado). Donde sí importa el volumen es la agregación del roster (§4.11),
ya cubierta por el índice parcial (§4.5). Si en producción se confirma que
`athlete_feedback` tiene datos históricos reales (no verificable desde este
spec — requeriría `execute_sql` contra el proyecto Supabase real, fuera del
alcance doc-only de esta tarea), no hay migración de datos: son columnas
independientes, el legado queda como legado (§4.9).

### 7.4 Coordinación con otros carriles activos

Ya señalado en §5.1: F-D toca ficheros (`athlete-roster-table.tsx`,
`risk-ribbon.tsx`, `roster-queries.ts`) que otro carril (candidato #2 del
backlog) probablemente esté tocando en paralelo ahora mismo. Recomendación
operativa: quien tome F-D debe hacer `git log`/revisar `main` antes de
empezar para ver si ese candidato ya aterrizó, y diseñar el nuevo pill/columna
como un **add-on** aditivo (nuevo campo, nuevo pill) en vez de refactorizar
la función/tipo compartido, para minimizar el área de conflicto de merge.

### 7.5 Cascada de borrado

`assignment_comments.assignment_id` usa `on delete cascade` (consistente con
el resto del esquema). Efecto secundario: el botón "Eliminar" ya existente
en `AssignmentDetailSheet` (línea 337-346, confirmado por
`handleDelete`/`deleteAssignment`) borra silenciosamente el hilo de
comentarios de esa asignación junto con la asignación. Se recomienda (parte
de F-B, cambio menor) actualizar el copy del `AlertDialogDescription` en
línea 358-360 para mencionar explícitamente *"y sus comentarios"* cuando la
asignación tenga un hilo con mensajes, para no sorprender al coach.

## 8. Fuera de alcance (V2)

- Edición/borrado de comentarios (requeriría `updated_at`/`deleted_at` y
  policies adicionales).
- Adjuntos (fotos de una lesión, capturas de Strava, etc.).
- Hilos anidados / responder a un comentario concreto (hoy: lista plana
  cronológica).
- Mensajería libre no atada a una asignación — el equivalente al "Notes"
  genérico de TrainingPeaks para info no ligada a un entreno concreto
  (ej. disponibilidad de la semana que viene). Es un canal *distinto*, con
  su propio modelo de datos (sin `assignment_id`), fuera de esta spec.
- Notificaciones push/email — comparte causa raíz con el candidato #13 del
  backlog (recordatorios automáticos): cero infraestructura de salida hoy
  (`vercel.json` sin `crons`, sin proveedor de email en `package.json`).
- Digest real vía copiloto/tool-calling (§5.2) — apuntado como próximo paso
  natural, no diseñado aquí.
- Activar `athlete_rpe` (candidato #6 del backlog) — dato relacionado pero
  independiente; podría eventualmente vivir junto al hilo (un campo
  estructurado al lado del texto libre) pero es una decisión de una spec
  propia, no de esta.

## 9. Referencias

- `docs/specs/autoria-directa-entrenador/mapa-procesos-entrenador.md` — §1
  (D2/D3/D8), §7.2 (gap #1), §7.1 jornadas 2 y 8.
- `docs/specs/autoria-directa-entrenador/review-2-backlog.md` — candidato #5
  (líneas 303-329), candidato #2 (líneas 211-244, punto de integración
  roster), candidato #6 (líneas 332-359, precedente de columna muerta).
- `docs/ESTRUCTURA.md` — convención de dominios `lib/`/`components/`.
- Ficheros de código citados con número de línea a lo largo de este
  documento (no repetidos aquí): `app/(app)/perfil/page.tsx`,
  `app/(app)/perfil/page.test.ts`, `lib/athletes/current-athlete.ts`,
  `lib/periodization/queries.ts`, `app/(app)/periodization/actions.ts`,
  `lib/schemas.ts`, `components/periodization/assignment-detail-sheet.tsx`,
  `components/athletes/coach-notes-card.tsx`,
  `app/(app)/athletes/[id]/coach-notes-actions.ts`,
  `lib/athletes/field-actions.ts`, `lib/athletes/roster-queries.ts`,
  `components/dashboard/{risk-ribbon,athlete-roster-table,onboarding-banner}.tsx`,
  `lib/coaching/principles.ts`, y las migraciones
  `20260524190000_periodization_schema.sql`,
  `20260603140000_athlete_coach_notes.sql`,
  `20260525180000_ai_conversations_and_messages.sql`,
  `20260629100000_optimize_rls_auth_uid_initplan.sql`,
  `20260629110000_rls_security_definer_helpers_fix_plan_explosion.sql`,
  `20260701090000_athlete_profile_v2.sql`,
  `20260718120000_perf_indexes_57014.sql`.
