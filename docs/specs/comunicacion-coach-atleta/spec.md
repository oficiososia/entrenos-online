# Comunicación bidireccional coach↔atleta — spec v2

> **Fecha:** 2026-08-02. **Estado:** spec v2 de diseño — **sustituye íntegramente a la v1**
> (2026-07-19). Solo documento: sin código, sin migraciones aplicadas.
> **Prioridad:** gap **#1** de `docs/_archivo/specs/autoria-directa-entrenador/mapa-procesos-entrenador.md`
> (§7.2) · candidato **#5** de `review-2-backlog.md` (§2/§4) · **#1 de la cola
> restante** de `review-3-en-vivo-y-mcp.md` (§3) — el único item del TOP 5 de la
> Review 2.0 que sigue sin hacer.
>
> **Por qué una v2.** La v1 se construyó sobre dos premisas que
> `docs/specs/app-atleta/mapa-y-divergencias.md` (2026-07-20) demostró falsas:
> 1. *"`athlete_feedback`/`athlete_rpe` son schema muerto"* — falso: la app
>    hermana `entrenos-atleta` los escribe desde finales de mayo de 2026 vía la
>    RPC `athlete_log_assignment`, y el coach ya los pinta hoy
>    (`AthleteFeedbackSection`, `components/periodization/assignment-detail-sheet.tsx:408-439`).
> 2. *"`/perfil` es LA superficie del atleta"* — matiz: `/perfil` (este repo) es
>    UNA superficie real del atleta autenticado, pero su día a día vive en la
>    app hermana (repo `entrenos-atleta`, **misma BD Supabase**
>    `nlxoxzvtykvjuzbwkubs`, corre en :3001), que ya tiene agenda, calendario y
>    tarjeta de asignación rica. La v1 diseñaba todo asumiendo un solo repo.
>
> La v2 conserva lo que de la v1 sigue siendo válido (hilo append-only, índice
> parcial de no-leídos, estrechamiento por GRANT, `role` capturado en la fila) y
> rediseña el modelo de datos, la RLS y las superficies asumiendo **dos apps,
> una BD, un contrato**.

---

## 1. Problema y jobs

### 1.1 Qué funciona ya (media conversación)

La mitad atleta→coach **ya existe y está viva** — no hay que construirla:

| Pieza | Dónde | Evidencia |
|---|---|---|
| El atleta reporta estado + RPE 0-10 + sensación (5 emojis) + nota libre por sesión | App hermana: formulario en `entrenos-atleta/components/assignment-card.tsx:431-503`, action `saveAssignmentFeedback` → RPC `athlete_log_assignment` | Migraciones (repo atleta) `20260529120000_athlete_self_service.sql` y `20260530193219_athlete_rpe_feeling.sql`: CHECK 0-10, CHECK enum feeling, RPC SECURITY DEFINER con verificación de vínculo |
| El coach lo ve por sesión | `AthleteFeedbackSection` en `assignment-detail-sheet.tsx:408-439` (RPE + feeling + nota) + `FeedbackDot` en `components/periodization/assignment-card.tsx:355,375-383` | Formateadores `formatAthleteRpe`/`formatAthleteFeeling` en `lib/periodization/utils.ts:160-211` |

### 1.2 Qué NO existe (el gap real)

El canal es **half-duplex**: el atleta habla, el coach escucha… y no puede
contestar dentro del producto. Verificado hoy contra `main`:

- **D3 (mapa §1):** cero caminos para que el coach responda sobre una sesión.
  `coach_notes` es explícitamente privado (`athletes.coach_notes`, migración
  `20260603140000_athlete_coach_notes.sql`: *"Nunca se muestran al atleta"*).
- **D2:** el feedback es un campo plano por asignación (el atleta EDITA su nota,
  no conversa; el coach no puede replicar). No hay hilo.
- **D8:** cero mensajería directa persona-a-persona. `/chat` y `ai_messages`
  son coach↔IA. Todo lo que en TrainingPeaks es "Notes"/"comment-jump" hoy
  ocurre por WhatsApp fuera de la app.
- **Sin estados de lectura:** aunque el feedback llega, nada dice al coach
  "tienes 3 atletas con feedback nuevo" ni al atleta "tu coach te contestó".

### 1.3 Jobs que cubre esta spec

1. **Responder al feedback de una sesión** (D3): el coach lee "me costó
   muchísimo, RPE 9" y contesta "normal, venías de la tirada larga; mañana
   suave" — y el atleta lo ve donde reportó.
2. **Hilo por sesión** (D2→conversación): la asignación tiene una conversación
   cronológica de ida y vuelta, no un campo editable.
3. **Mensaje directo suelto** (D8): "esta semana viajo, solo tengo hotel con
   piscina de 20m" — info no ligada a una sesión concreta (F2).
4. **Señal, no solo texto** (candidato #6): el sRPE ya capturado se convierte
   en señal de divergencia subjetivo-vs-objetivo junto al hilo (F1).

### 1.4 Qué NO cubre (fuera de alcance explícito)

- **Email/push saliente y recordatorios automáticos** — candidato #13 del
  backlog; comparte causa raíz (cero infraestructura de salida: `vercel.json`
  sin `crons`, sin proveedor de email) pero es **spec aparte**. Este diseño
  deja los datos listos (no-leídos consultables) para que ese futuro canal
  tenga qué notificar.
- Edición/borrado de mensajes, adjuntos, hilos anidados, menciones, grupos de
  atletas, moderación/reporte (canal 1:1 dentro de una relación de coaching ya
  consentida — misma superficie de abuso que el `athlete_feedback` actual).
- Digest del copiloto vía tool-calling ("¿quién me ha escrito?") — apuntado
  como V2 natural una vez exista el MCP de dominio (`review-3` §4.3 F1), no se
  diseña aquí.

---

## 2. Modelo de datos

### 2.1 Alternativas evaluadas

**(a) Hilo anclado a la asignación — `assignment_comments`** (el diseño v1):
tabla hija de `workout_assignments`, `assignment_id NOT NULL`.

- ✅ Integridad por construcción: un comentario no puede existir sin sesión ni
  apuntar a un atleta distinto del de su asignación.
- ✅ Modela exactamente D2/D3 (el job nº 1).
- ❌ **No cubre D8**: el mensaje suelto exigiría una SEGUNDA tabla después, con
  su propia RLS, badges y superficie — dos pipelines para el mismo concepto.
- ❌ RLS cara: el vínculo se resuelve por la cadena de 4 saltos
  `assignment → microcycle → mesocycle → periodization → athlete`, que obliga a
  crear 2 helpers SECURITY DEFINER nuevos (v1 §4.3).
- ❌ Agregado de no-leídos del roster caro: mapear `assignment_id → athlete_id`
  requiere 2-3 queries planas extra (v1 §4.7 lo documentaba como workaround
  del bug PGRST de rutas anidadas).

**(b) Hilo genérico coach↔atleta con ancla opcional — `coach_athlete_messages`**:
tabla keyed por `athlete_id` (el canal), con `assignment_id` NULLABLE (el ancla).

- ✅ **Un solo modelo para D2/D3/D8**: hilo por sesión = filtro por ancla;
  mensaje suelto = ancla NULL. F2 es relajar una validación, no otra tabla.
- ✅ **RLS más simple y más barata**: `athlete_id` en la fila permite reusar
  los helpers athlete-scoped **que ya existen** —
  `fn_athlete_managed_by_coach(athlete_id)` / `fn_athlete_is_self(athlete_id)`
  (migración `20260720120000_athlete_threshold_proposals.sql:52-76`, creados
  "deliberadamente genéricos… cualquier tabla futura con `athlete_id` puede
  reusarlos"). **Cero SQL de helpers nuevo.**
- ✅ Badges baratos: no-leídos por atleta es UN `group by athlete_id` sobre un
  índice parcial — sin mapeos intermedios.
- ✅ El canal es 1:1 por construcción (el coach del atleta es
  `athletes.coach_id`): no hace falta tabla `conversations`.
- ❌ Par denormalizado `(athlete_id, assignment_id)` puede divergir (mensaje del
  atleta A anclado a sesión del atleta B). **Mitigación en BD**: trigger de
  coherencia de ancla (§2.3) + la RPC del atleta revalida — no queda como
  convención de aplicación.
- ❌ Riesgo de producto: "todo acaba siendo un chat" y se diluye el job por
  sesión. **Mitigación**: la UI entra SIEMPRE por la sesión (sheet/tarjeta); el
  hilo suelto no existe en F0 (la RPC lo rechaza hasta F2).

### 2.2 Recomendación: **(b) `coach_athlete_messages`**

Los dos contras de (b) tienen mitigación estructural (trigger + fase); los
contras de (a) son estructurales sin mitigación (segunda tabla futura, helpers
nuevos, agregación cara). Además (b) alinea con los DOS patrones más recientes
del repo: helpers athlete-scoped reutilizables y escritura del atleta por RPC
(ambos de `20260720120000`). El job D8 no es hipotético: está en el gap #1 del
mapa (§7.2: *"todo lo que en TP es 'Notes'…"* — Notes es precisamente el canal
no ligado a un entreno).

### 2.3 Esquema completo

```sql
-- Migración en ESTE repo (entrenos-online). Ver §3.5 sobre gobernanza.

create table public.coach_athlete_messages (
  id             uuid primary key default gen_random_uuid(),
  -- El CANAL: la pareja coach↔atleta queda determinada por el atleta
  -- (athletes.coach_id es el otro extremo). No hace falta tabla de
  -- conversaciones: la relación es 1:1 por construcción.
  athlete_id     uuid not null references public.athletes(id) on delete cascade,
  -- El ANCLA (opcional): NULL = mensaje suelto (F2). ON DELETE SET NULL, no
  -- CASCADE: borrar una asignación NO debe borrar historia de conversación —
  -- el mensaje sobrevive como suelto. (Cambio deliberado vs v1, que usaba
  -- CASCADE y necesitaba avisar en el diálogo de borrado.)
  assignment_id  uuid references public.workout_assignments(id) on delete set null,
  -- Traza de quién escribió, NO lógica (mismo criterio que
  -- athlete_threshold_proposals.source). SET NULL: borrar la cuenta no borra
  -- la historia del canal.
  sender_user_id uuid references auth.users(id) on delete set null,
  -- "Con qué sombrero" se escribió — capturado al escribir, NUNCA derivado de
  -- profiles.role (flag global de cuenta; una misma persona podría ser coach
  -- de unos y atleta de otro). Decide qué badge alimenta cada fila.
  sender_role    text not null check (sender_role in ('coach', 'athlete')),
  body           text not null check (char_length(body) between 1 and 2000),
  created_at     timestamptz not null default now(),
  -- Estado de lectura: NULL = el DESTINATARIO (la otra parte, nunca el autor)
  -- aún no lo leyó. Con exactamente 2 partes por canal, una columna basta:
  --   sender_role='athlete' ∧ read_at NULL → cuenta para el badge del COACH
  --   sender_role='coach'   ∧ read_at NULL → cuenta para el badge del ATLETA
  read_at        timestamptz
);

comment on table public.coach_athlete_messages is
  'Canal 1:1 coach<->atleta. assignment_id = ancla opcional (hilo por sesion); NULL = mensaje suelto. Append-only: sin UPDATE de body ni DELETE. El atleta escribe SOLO via RPC athlete_post_message.';
comment on column public.coach_athlete_messages.read_at is
  'NULL = no leido por el destinatario. Lo marca la parte contraria al sender_role (coach marca filas athlete y viceversa). Alimenta los badges de ambos lados.';
comment on column public.coach_athlete_messages.assignment_id is
  'Ancla al hilo de una sesion. ON DELETE SET NULL: la conversacion sobrevive al borrado de la asignacion como mensajes sueltos.';
comment on column public.coach_athlete_messages.sender_role is
  'Rol con el que se escribio, capturado en el momento (no derivado de profiles.role). Determina que policy de INSERT aplica y que badge alimenta.';
```

**Índices desde el día 1** (lección literal de
`20260718120000_perf_indexes_57014.sql`):

```sql
-- Línea de tiempo del canal (historial completo, hilo suelto F2, /perfil).
create index cam_channel_idx
  on public.coach_athlete_messages (athlete_id, created_at);

-- Hilo de una sesión (query más frecuente: abrir el sheet / la tarjeta).
create index cam_thread_idx
  on public.coach_athlete_messages (assignment_id, created_at)
  where assignment_id is not null;

-- No-leídos: índice PARCIAL (mismo idioma que
-- ai_workout_proposals_microcycle_pending_idx). Cubre AMBAS direcciones:
--   prefijo (athlete_id, sender_role) → badge del roster (coach) y del atleta.
-- El mapa por-asignación de un plan NO necesita índice propio: se piden las
-- filas no-leídas del atleta (acotadas por definición, decrecientes) y se
-- agrupan por assignment_id en memoria.
create index cam_unread_idx
  on public.coach_athlete_messages (athlete_id, sender_role)
  where read_at is null;
```

**Trigger de coherencia de ancla** (cierra el contra #1 de la alternativa (b)
en la BD, no por convención — protege también el camino del coach):

```sql
create or replace function public.fn_cam_check_anchor()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.assignment_id is not null then
    if not exists (
      select 1
      from workout_assignments wa
        join microcycles mc on mc.id = wa.microcycle_id
        join mesocycles m on m.id = mc.mesocycle_id
        join periodizations p on p.id = m.periodization_id
      where wa.id = new.assignment_id and p.athlete_id = new.athlete_id
    ) then
      raise exception 'ancla incoherente: la asignacion no pertenece al atleta del canal';
    end if;
  end if;
  return new;
end;
$$;

create trigger cam_check_anchor
  before insert on public.coach_athlete_messages
  for each row execute function public.fn_cam_check_anchor();
```

### 2.4 Estados de lectura y contadores para badges

| Consumidor | Pregunta | Query (índice `cam_unread_idx`) |
|---|---|---|
| Roster/dashboard del coach | "¿qué atletas me han escrito?" | `select athlete_id, count(*) … where athlete_id in (…) and sender_role='athlete' and read_at is null group by 1` — **una** query batch |
| Sheet/tarjeta del coach (por plan) | "¿qué asignaciones tienen mensajes nuevos?" | filas no-leídas del atleta del plan (`athlete_id = X and sender_role='athlete' and read_at is null`), agrupadas por `assignment_id` en memoria — acotado por el nº de no-leídos, no por el histórico |
| App atleta / `/perfil` | "¿me contestó el coach?" | `count(*) … where athlete_id = self and sender_role='coach' and read_at is null` |

Marcar leído = `update … set read_at = now()` sobre las filas del hilo cuyo
`sender_role` es el contrario al lector (políticas §3.2 / RPC §3.3). Sucede al
**abrir** el hilo (sheet del coach; tarjeta/día de la app atleta), no requiere
clic explícito.

---

## 3. RLS exacta

### 3.1 Principios heredados (con sus migraciones de origen)

1. **Helpers SECURITY DEFINER, nunca `EXISTS` inline en policies** — un
   `EXISTS` sobre tablas también protegidas por RLS expande políticas en
   cascada (162 subplans documentados) → timeouts 57014
   (`20260629110000_rls_security_definer_helpers_fix_plan_explosion.sql:1-6`).
   Aquí se **reusan sin crear nada**: `fn_athlete_managed_by_coach` y
   `fn_athlete_is_self` (`20260720120000_athlete_threshold_proposals.sql:52-76`).
2. **`(select auth.uid())` siempre** (initplan, no por-fila) —
   `20260629100000_optimize_rls_auth_uid_initplan.sql`. Los helpers ya lo hacen.
3. **La escritura del atleta entra por RPC SECURITY DEFINER, no por policy de
   INSERT** — patrón establecido dos veces: `athlete_log_assignment` (repo
   atleta, `20260529120000`) y `athlete_propose_threshold`
   (`20260720120000:20-31`, que lista los 3 motivos: precedente, superficie más
   estrecha, no alimentar la cascada RLS).
4. **Estrechamiento por GRANT además de RLS** ("la RLS no sabe de columnas") —
   `20260720120000:171-178`: `revoke all` + grants mínimos por columna.
5. **Contraste deliberado con `coach_notes`**: aquello es privado del coach
   (`20260603140000`); esto es visible por las dos partes del vínculo — es la
   razón de ser de la feature.

### 3.2 Políticas (lado coach: policies; lado atleta: solo SELECT)

```sql
alter table public.coach_athlete_messages enable row level security;

-- LECTURA — ambas partes del vínculo ven el canal completo.
create policy cam_coach_read on public.coach_athlete_messages
  for select to authenticated
  using (public.fn_athlete_managed_by_coach(athlete_id));

create policy cam_athlete_read on public.coach_athlete_messages
  for select to authenticated
  using (public.fn_athlete_is_self(athlete_id));

-- INSERT — SOLO el coach por policy (el atleta escribe vía RPC, §3.3).
-- El sender_role queda fijado al sombrero real: un coach no puede falsear
-- role='athlete' y contaminar el badge del otro lado.
create policy cam_coach_insert on public.coach_athlete_messages
  for insert to authenticated
  with check (
    sender_role = 'coach'
    and sender_user_id = (select auth.uid())
    and public.fn_athlete_managed_by_coach(athlete_id)
  );

-- MARCAR LEÍDO — el coach solo puede tocar filas DEL ATLETA (nunca las suyas:
-- nadie "confirma lectura" de su propio mensaje ni manipula el badge ajeno).
create policy cam_coach_mark_read on public.coach_athlete_messages
  for update to authenticated
  using (
    sender_role = 'athlete'
    and public.fn_athlete_managed_by_coach(athlete_id)
  )
  with check (
    sender_role = 'athlete'
    and public.fn_athlete_managed_by_coach(athlete_id)
  );

-- Sin policy de DELETE para nadie: canal append-only.

-- Estrechamiento por GRANT (defensa en profundidad; Supabase concede todo
-- por defecto sobre tablas nuevas de public — revocar explícitamente, mismo
-- movimiento que 20260720120000:171-178):
revoke all on public.coach_athlete_messages from anon, authenticated;
grant select on public.coach_athlete_messages to authenticated;
grant insert (athlete_id, assignment_id, sender_user_id, sender_role, body)
  on public.coach_athlete_messages to authenticated;
-- UPDATE solo de read_at: reescribir body es imposible A NIVEL DE BD aunque
-- apareciera un cliente browser directo.
grant update (read_at) on public.coach_athlete_messages to authenticated;
```

Nota: `id`, `created_at` y `read_at` quedan fuera del GRANT de INSERT — los
fija la BD (`default`) o el flujo de lectura, nunca el cliente.

### 3.3 RPCs del atleta (la única superficie de escritura del atleta — y el contrato con la app hermana)

Mismo esqueleto que `athlete_propose_threshold` (`20260720120000:191-277`):
verificación de identidad con `athletes.user_id = auth.uid()`, validación del
payload, `revoke … from anon, public` + `grant … to authenticated`.

```sql
create or replace function public.athlete_post_message(
  p_athlete_id    uuid,
  p_body          text,
  p_assignment_id uuid default null
) returns uuid
language plpgsql security definer set search_path = public, pg_catalog as $$
declare
  v_id uuid;
begin
  -- 1) Identidad: el llamante ES ese atleta.
  if not exists (
    select 1 from public.athletes a
    where a.id = p_athlete_id and a.user_id = auth.uid()
  ) then
    raise exception 'atleta no encontrado o sin permiso';
  end if;

  -- 2) Payload.
  if p_body is null or char_length(btrim(p_body)) < 1 or char_length(p_body) > 2000 then
    raise exception 'mensaje vacio o demasiado largo';
  end if;

  -- 3) F0: el ancla es OBLIGATORIA (el hilo suelto llega en F2 relajando
  --    exactamente esta línea — la tabla no cambia).
  if p_assignment_id is null then
    raise exception 'mensaje sin sesion todavia no soportado';
  end if;

  -- 4) Insert (el trigger de coherencia de ancla revalida el par).
  insert into public.coach_athlete_messages
    (athlete_id, assignment_id, sender_user_id, sender_role, body)
  values
    (p_athlete_id, p_assignment_id, auth.uid(), 'athlete', btrim(p_body))
  returning id into v_id;

  return v_id;
end;
$$;

-- p_assignment_id NULL = el hilo SUELTO (no "todo el canal": marcar todo leído
-- de golpe no es ningún job — se lee hilo a hilo).
create or replace function public.athlete_mark_thread_read(
  p_athlete_id    uuid,
  p_assignment_id uuid default null
) returns int
language plpgsql security definer set search_path = public, pg_catalog as $$
declare
  v_count int;
begin
  if not exists (
    select 1 from public.athletes a
    where a.id = p_athlete_id and a.user_id = auth.uid()
  ) then
    raise exception 'atleta no encontrado o sin permiso';
  end if;

  update public.coach_athlete_messages
     set read_at = now()
   where athlete_id = p_athlete_id
     and sender_role = 'coach'
     and read_at is null
     and assignment_id is not distinct from p_assignment_id;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke execute on function public.athlete_post_message(uuid, text, uuid) from anon, public;
grant execute on function public.athlete_post_message(uuid, text, uuid) to authenticated;
revoke execute on function public.athlete_mark_thread_read(uuid, uuid) from anon, public;
grant execute on function public.athlete_mark_thread_read(uuid, uuid) to authenticated;
```

### 3.4 Matriz de acceso resultante

| Actor | SELECT | INSERT | UPDATE (`read_at`) | DELETE |
|---|---|---|---|---|
| Coach dueño (`athletes.coach_id = auth.uid()`) | ✅ policy `cam_coach_read` | ✅ policy `cam_coach_insert` (solo `sender_role='coach'`) | ✅ policy `cam_coach_mark_read` (solo filas `sender_role='athlete'`) | ❌ nadie |
| Atleta vinculado (`athletes.user_id = auth.uid()`) | ✅ policy `cam_athlete_read` | ✅ **solo** RPC `athlete_post_message` | ✅ **solo** RPC `athlete_mark_thread_read` | ❌ nadie |
| Otro coach / otro atleta / anon | ❌ (helpers devuelven false; `revoke` a anon) | ❌ | ❌ | ❌ |

Test de seguridad obligatorio en implementación: mismo patrón que
`lib/athletes/field-actions.security.test.ts` — verificar que un atleta B no
lee/escribe el canal del atleta A **del mismo coach**, y que un coach no puede
insertar con `sender_role='athlete'`.

### 3.5 Gobernanza de migraciones (lección del hallazgo P1 #4 de `mapa-y-divergencias.md`)

Las migraciones del autoservicio del atleta viven hoy SOLO en el repo hermano
(aplicadas a la misma BD) — un replay de un solo repo produce esquema
incompleto. **Esta feature no repite eso**: tabla, trigger, policies y las DOS
RPCs del atleta se versionan **aquí** (entrenos-online), aunque su consumidor
principal sea la app hermana. El repo atleta solo regenera tipos y llama RPCs
(§5.4) — cero migraciones nuevas allí.

---

## 4. sRPE de rebote

### 4.1 Corrección de premisa (importante para no re-construir lo construido)

El backlog (candidato #6) decía *"columna muerta, cero uso"* y estimaba **M**
asumiendo diseñar la captura. `mapa-y-divergencias.md` §4.1 lo corrigió: la
captura **ya está en producción** (formulario 0-10 + 5 sensaciones + nota en
la app hermana, RPC con validación, CHECKs en BD desde mayo-junio 2026), y el
coach **ya la pinta** desde julio (`AthleteFeedbackSection`). El punto de
captura natural que pedía el diseño — *"la misma superficie donde comenta"* —
**es exactamente donde ya está**: el `<details>` de feedback de
`entrenos-atleta/components/assignment-card.tsx:431-503`, que en F0 pasa a
convivir con el hilo (§5.3). No se toca la captura; no se migra nada.

### 4.2 Escala: CR-10 de Foster, anclas documentadas

La escala vigente (select 0-10 entero, CHECK `workout_assignments_rpe_chk`,
repo atleta `20260530193219:8-11`) **coincide con la CR-10 de session-RPE de
Foster** (Foster et al. 2001, validez del método; Saw et al. 2016, lo
subjetivo es MÁS sensible que lo objetivo — ambas ya citadas en
`review-2-backlog.md` #6). **No se cambia la escala** (invalidaría el
histórico ya capturado); lo que falta es documentar las anclas para que coach
y atleta hablen el mismo idioma:

| RPE | Ancla (CR-10) |
|---|---|
| 0 | Reposo |
| 1-2 | Muy suave |
| 3-4 | Suave-moderado |
| 5-6 | Duro |
| 7-8 | Muy duro |
| 9-10 | Máximo / casi máximo |

Dónde se documenta: tooltip del select en la app hermana + tooltip del badge
`RPE n/10` del coach (`formatAthleteRpe` ya renderiza `"{n}/10"`). Validación:
la ya existente (CHECK BD + validación de la RPC + select cerrado en UI) — no
se añade ninguna.

### 4.3 Carga sesión-RPE y divergencia sRPE-vs-ECO (la señal nueva de F1)

**Definiciones** (funciones puras, testadas, sin BD):

- `srpe_load = athlete_rpe × duración_min` (Foster: carga subjetiva de sesión,
  en unidades arbitrarias). Duración: real de Strava si hay actividad
  emparejada (`strava_activities.matched_assignment_id`); si no,
  `planned_duration_s / 60`.
- Carga objetiva planificada: **ECO de la sesión** (moneda ancla del motor,
  memoria `project_cejuela_metodologia_z1`): `ecoLoad` sobre `structure`
  escalada a `planned_duration_s` — exactamente las primitivas de
  `lib/planning/eco-load.ts` / `zone-distribution.ts`. Fallback cuando no hay
  estructura parseable: `planned_tss`.
- **Calibración por atleta, no ratio universal**: sRPE (AU) y ECO no comparten
  escala — un cociente crudo no está centrado en 1. Se calcula la mediana
  móvil del cociente `srpe_load / eco_planeado` de las últimas `N_CAL`
  sesiones completadas con RPE del propio atleta; la señal compara cada sesión
  contra SU mediana (mismo criterio que el backlog #2b exige para TSB: rango
  propio del atleta, no corte universal).

**Regla de señal (defaults, TODOS configurables — ver nota abajo):**

> Divergencia sostenida = en las últimas `VENTANA=14` días, al menos `K=3`
> sesiones completadas con RPE cuyo cociente calibrado se desvía más de
> `±DELTA=30%` de la mediana propia. Dirección alta ("le cuesta más de lo que
> el plan dice") y baja ("le cuesta menos") se reportan por separado.
> Cold-start: con menos de `N_MIN=5` muestras calibradas, no hay señal.

**Naturaleza: señal, nunca score ni bloqueo** — certeza moderada-alta del
brief de monitorización (`review-2-backlog.md` #6: *"como señal, no como score
automático de bloqueo"*). Se implementa como una señal más del motor de
`lib/coaching/principles.ts` (mismo patrón que `session_spike`, que ya está en
producción — `review-3` §1).

**Parámetros = valores de doctrina configurables, no constantes** (memoria
`feedback_parametros_doctrina_configurables`): `VENTANA`, `K`, `DELTA`,
`N_CAL`, `N_MIN` viven donde el resto de diales del motor, no hardcodeados en
la función.

**Dónde lo ve el coach:** chip junto al hilo en el sheet (§5.1) — el contexto
de la conversación es exactamente donde la divergencia se decide ("me dices
RPE 9 en una sesión Z2 tercera vez esta semana: ¿bajamos?"). Subirla al
roster/RiskRibbon queda explícitamente para después de validarla con datos
reales (decisión abierta #3).

---

## 5. Superficies

### 5.1 Lado coach — `AssignmentDetailSheet` (el hogar del hilo)

Sección nueva **debajo** de `AthleteFeedbackSection` (que se conserva tal
cual: el RPE/sensación/nota estructurados NO se convierten en mensajes — son
el reporte; el hilo es la conversación sobre el reporte):

```
┌─ Sheet: Sesión · mar 4 ago ────────────────────────┐
│ [natación] [Z3] [N5]              [Completado]     │
│ …descripcion / segmentos…                          │
│ ── Feedback del atleta ──────────────────────────  │
│ [RPE 9/10] [😖 Muy mal]                            │
│ "el 3x800 se me hizo eterno"                       │
│ [⚠ sRPE muy por encima del plan — 3ª vez en 14d]  │   ← F1
│ ── Conversación ────────────────────────────────   │
│    atleta · ayer 19:02                             │
│    ┌──────────────────────────────────┐            │
│    │ el 3x800 se me hizo eterno…      │            │
│    └──────────────────────────────────┘            │
│                     coach · hoy 08:15              │
│            ┌──────────────────────────────────┐    │
│            │ Normal, venías de la tirada      │    │
│            │ larga. Mañana Z1 corto.          │    │
│            └──────────────────────────────────┘    │
│ ┌────────────────────────────────┐ [Enviar]        │
│ │ Escribe una respuesta…         │                 │
│ └────────────────────────────────┘                 │
└────────────────────────────────────────────────────┘
```

- Componente compartido `components/messages/coach-athlete-thread.tsx`
  (dominio nuevo `components/messages/` espejo de `lib/messages/`, canon
  `docs/ESTRUCTURA.md`): props `{ athleteId, assignmentId, messages,
  viewerRole, onSubmit }`. Compositor = patrón `coach-notes-card.tsx`
  (Textarea + pending + toast); lista = burbujas alineadas por
  `sender_role === viewerRole`. Sin librería de chat.
- Al abrir el sheet con no-leídos → `markThreadReadAsCoach(assignmentId)`
  (efecto al montar, sin clic).
- Acciones finas `app/(app)/periodization/messages-actions.ts`
  (`"use server"`): `postMessageAsCoach`, `markThreadReadAsCoach` — INSERT/
  UPDATE directos bajo policies (§3.2), delegando en `lib/messages/mutations.ts`;
  revalidación con el mismo patrón de `updateAssignment` (resolver
  `periodization_id` y `revalidatePath`).

### 5.2 Lado coach — badge en tarjeta y agregado en roster

- **`AssignmentCard`** (calendario del plan): el hueco del `FeedbackDot`
  (`assignment-card.tsx:355,375-383`) gana un segundo estado — **mensajes sin
  leer** pinta ámbar y manda sobre el azul de "hay feedback"; ambos estados van
  al `aria-label` del card (*"… · 2 mensajes sin leer"*). Datos: el mapa
  no-leídos-por-asignación de §2.4 (una query por plan, en memoria).
- **Roster/dashboard** (jornada 1 del guion, "1 vista, sin clics"):
  - `fetchCoachRoster` (`lib/athletes/roster-queries.ts:711-740`) pasa de 6 a
    **7 batch queries** en su `Promise.all`: `batchUnreadMessages(supabase,
    athleteIds)` → `Map<athleteId, count>` (una query, índice `cam_unread_idx`).
  - `AthleteRosterRow` gana `unreadMessages: number` (sorteable en
    `AthleteRosterTable`).
  - `RiskRibbon` (`components/dashboard/risk-ribbon.tsx:13`) extiende
    `RiskCondition` con `"unread-messages"` y añade el 4º pill, mismo patrón
    que los otros tres (botón + icono + contador + `onFilter`):

```
[⚠ 2 atletas con fatiga elevada] [📶 1 sin sync Strava] [💬 3 con mensajes sin leer]
```

  Se cuenta en **no-leídos** (backlog acumulado), no "desde ayer": mismo
  lenguaje que los otros pills y robusto si el coach no entra a diario.

### 5.3 Lado atleta — app hermana (`entrenos-atleta`, superficie principal)

El ancla rica ya existe (`mapa-y-divergencias.md` §4.2): la tarjeta de
asignación con su `<details>` de feedback. El hilo se cuelga **al lado** de
ese formulario:

```
┌─ AssignmentCard (app atleta, /calendario/dia/…) ──┐
│ Natación · 3x800 Z3 · 45min      [Completado ✓]   │
│ [Marcar hecho] [Saltar]                           │
│ ▸ Editar feedback        (RPE / feeling / nota)   │
│ ▾ Conversación con tu entrenador  (1 nueva)       │
│     tú · ayer 19:02  "el 3x800 se me hizo…"       │
│     coach · hoy 08:15 "Normal, venías de…"        │
│   [ Escribe…                        ] [Enviar]    │
└───────────────────────────────────────────────────┘
```

- Escribir → `supabase.rpc("athlete_post_message", { p_athlete_id,
  p_assignment_id, p_body })`. Abrir el desplegable con no-leídos →
  `athlete_mark_thread_read`.
- Chip global de no-leídos en la home/agenda: `count` bajo la policy
  `cam_athlete_read` (§2.4, tercera fila).
- **Este repo NO implementa esta superficie** — la habilita vía contrato
  (§5.4). El trabajo en el repo hermano es suyo, con este spec como referencia.

### 5.4 El contrato con la app hermana (SQL-only, cero acoplamiento)

La app atleta consume la feature **sin importar nada de este repo**:

| Pieza del contrato | Qué es | Estabilidad |
|---|---|---|
| Policy `cam_athlete_read` | SELECT de sus propias filas (`fn_athlete_is_self`) | Estable desde F0 |
| RPC `athlete_post_message(p_athlete_id, p_body, p_assignment_id)` → `uuid` | Única escritura de mensajes del atleta | Firma estable; F2 SOLO relaja el rechazo de ancla NULL (aditivo, no breaking) |
| RPC `athlete_mark_thread_read(p_athlete_id, p_assignment_id)` → `int` | Marca leído un hilo (`NULL` = hilo suelto) | Estable desde F0 |
| Semántica de badges | `sender_role='coach' ∧ read_at NULL` = "para ti"; el receptor marca, nunca el autor | Estable |
| Tipos | Regenerar `database.types.ts` del repo atleta tras aplicar la migración — está congelado ~66 migraciones atrás (`docs/specs/app-atleta/f1-contrato/README.md` §5); hasta regenerar, las RPCs se llaman sin tipado | Operativa, una vez |

Es exactamente la relación que ya funciona en `athlete_threshold_proposals`
(el atleta propone por RPC, el coach resuelve en su app) y en
`athlete_log_assignment` (a la inversa) — ningún concepto nuevo para el repo
hermano.

### 5.5 Lado atleta — `/perfil` de ESTE repo (consumidor-testigo del contrato)

`/perfil` (`app/(app)/perfil/page.tsx`) es superficie real del atleta
autenticado en este repo (form de perfil + PMC), sin vista de asignaciones.
Gana una card "Mensajes con tu entrenador" que consume **el mismo contrato
que la app hermana** (SELECT bajo `cam_athlete_read` + las dos RPCs — NO las
policies/actions del coach):

```
┌─ /perfil ──────────────────────────────────────────┐
│ Tu perfil            │  Mensajes con tu entrenador │
│ [form campos]        │  ── mar 4 ago · Natación ── │
│                      │  tú: "el 3x800 se me…"      │
│ Tu PMC (90d)         │  coach: "Normal, venías…"   │
│ [gráfica]            │  ── (sueltos) ── (F2)       │
│                      │  [ Escribe… ] [Enviar]      │
└──────────────────────┴─────────────────────────────┘
```

- `app/(app)/perfil/fetch-self-messages.ts` (colocado, patrón
  `fetch-self-pmc.ts`): últimos ~30 días de mensajes del canal agrupados por
  ancla (con fecha/disciplina de la asignación para el rótulo del grupo).
- Doble función: (1) honra que `/perfil` ya es superficie del atleta aquí;
  (2) **prueba viva del contrato** — si `/perfil` funciona solo con
  SELECT+RPCs, la app hermana también podrá (dogfooding del contrato en el
  mismo repo donde vive la migración, sin esperar al repo hermano).
- No se construye calendario en `/perfil` (sobre-alcance descartado ya en v1):
  la card lista mensajes agrupados, no asignaciones.

### 5.6 Capa de datos común (este repo)

```
lib/messages/
  types.ts        CoachAthleteMessage (fila) + UnreadByAthlete + ThreadKey
  queries.ts      server-only: fetchThread(athleteId, assignmentId|null),
                  fetchUnreadByAthlete(athleteIds)  ← batch roster,
                  fetchUnreadMapForPlan(athleteId), fetchChannelWindow(athleteId, days)
  queries.test.ts
  mutations.ts    server-only (sin "use server"): insertMessageAsCoach,
                  markThreadReadAsCoach  — el lado atleta NO pasa por aquí (RPCs)
  mutations.test.ts
  rpe-divergence.ts        F1: puras (srpeLoad, calibración, señal) + test
components/messages/
  coach-athlete-thread.tsx  compartido coach (sheet) / atleta (/perfil)
  unread-dot.tsx            estado del FeedbackDot ampliado
```

Zod en `lib/schemas.ts`: `coachMessageCreateSchema` (`athlete_id` uuid,
`assignment_id` uuid nullable, `body` trim 1..2000 — mismo tope que el CHECK).

---

## 6. Fases

| Fase | Contenido | Esfuerzo | Depende de |
|---|---|---|---|
| **F0 — hilo por asignación + badges** | Migración (§2.3 + §3: tabla, trigger, 3 índices, 4 policies, grants, 2 RPCs) + regenerar tipos AQUÍ · `lib/messages/` + schema + actions coach · hilo en `AssignmentDetailSheet` · dot ámbar en `AssignmentCard` · 7ª batch query + columna roster + 4º pill `RiskRibbon` · card de `/perfil` vía contrato · aviso al repo hermano (regenerar tipos + anclar hilo en su `AssignmentCard`) | **M-L** total: migración **S**, coach UI **M**, `/perfil` **S** (el trabajo del repo hermano no computa aquí) | — |
| **F1 — sRPE + divergencia como señal** | `rpe-divergence.ts` (puras + tests) · señal en `lib/coaching/principles.ts` (patrón `session_spike`) · chip junto al hilo en el sheet · anclas CR-10 en tooltips (ambos repos) · parámetros como valores configurables | **S-M** (la captura YA existe — la v1/backlog estimaban M asumiendo construirla) | F0 (el chip vive junto al hilo) — la función pura puede empezar antes |
| **F2 — mensajes sueltos** | Relajar el rechazo de ancla NULL en `athlete_post_message` (una línea + tests) · hilo suelto en sheet del coach (pestaña/sección "General" por atleta, misma `coach-athlete-thread`) · sección "sueltos" en `/perfil` · inbox/chip en app hermana | **M** (la tabla, RLS, índices y badges ya lo soportan desde F0 por diseño) | F0 |

Paralelización: dentro de F0, la migración bloquea todo; coach-UI y
`/perfil` avanzan en paralelo una vez fijada la interfaz de
`coach-athlete-thread.tsx`. F1-puras puede solaparse con F0-UI.

Riesgo de coordinación (heredado de v1 §7.4, sigue vigente): F0 toca
`roster-queries.ts` / `risk-ribbon.tsx` / `athlete-roster-table.tsx`, ficheros
calientes de otros carriles — diseñar el pill/columna como add-on aditivo y
verificar `main` antes de tocar.

---

## 7. Decisiones abiertas para el coach (máx. 5)

1. **Borrar una asignación con conversación: ¿conservar o borrar el hilo?**
   Diseñado: `ON DELETE SET NULL` — los mensajes sobreviven como sueltos
   (historia de la relación > ciclo de vida del plan). Alternativa: CASCADE
   (muere con la sesión, como la v1). **Recomiendo SET NULL** ✅.
2. **¿Mensajes append-only o con edición/borrado propio?** Diseñado:
   append-only en F0-F2 (sin policies de UPDATE de body ni DELETE; typo → se
   escribe otro mensaje). **Recomiendo append-only** ✅ — reduce superficie de
   RLS y de "reescribir historia"; si duele de verdad, V3 con `edited_at`.
3. **Divergencia sRPE-vs-ECO: ¿solo en el sheet o también al roster?**
   Diseñado: F1 solo chip en el sheet; defaults `±30% · 3 sesiones · 14d`
   sobre mediana propia, todo configurable. **Recomiendo validar en sheet con
   datos reales 2-4 semanas antes de subirla al roster** ✅ — una señal ruidosa
   en la jornada-1 quema la confianza en todas las demás.
4. **Marcar-leído del coach: ¿al abrir el sheet o con clic explícito?**
   Diseñado: automático al abrir el sheet (patrón v1). Matiz: abrir el sheet
   por otra razón (editar warmup) también marca leído. **Recomiendo
   automático** ✅ — el coste de un "leído" de más es menor que el de badges
   que nunca se apagan.
5. **`/perfil` (este repo): ¿mantener su card de mensajes cuando la app
   hermana tenga la suya?** **Recomiendo mantenerla** ✅ como
   consumidor-testigo del contrato (§5.5) mientras sea una card barata;
   retirarla solo si diverge o confunde. Decisión reversible sin tocar BD.

---

## 8. Referencias

- `docs/_archivo/specs/autoria-directa-entrenador/mapa-procesos-entrenador.md` — D2/D3/D8 (§1), gap #1 (§7.2), jornadas 2 y 8 (§7.1).
- `docs/specs/autoria-directa-entrenador/review-2-backlog.md` — candidatos #5 y #6; #2b (rango propio del atleta).
- `docs/specs/autoria-directa-entrenador/review-3-en-vivo-y-mcp.md` — §3 (#1: *"merece diseño propio — arrancarlo como spec"*), §2.3, §4.3.
- `docs/specs/app-atleta/mapa-y-divergencias.md` — §3 (quién escribe qué), §4.1-4.3 (correcciones a la v1), §5 (P1 #3 y #4).
- `docs/specs/app-atleta/f1-contrato/README.md` — patrón contrato-primero con el repo hermano; tipos congelados.
- Migraciones patrón (este repo): `20260720120000_athlete_threshold_proposals.sql` (helpers athlete-scoped + escritura por RPC + GRANT narrowing), `20260629110000_rls_security_definer_helpers_fix_plan_explosion.sql` (57014), `20260629100000_optimize_rls_auth_uid_initplan.sql` (initplan), `20260718120000_perf_indexes_57014.sql` (índices día 1), `20260603140000_athlete_coach_notes.sql` (contraste privado).
- Migraciones patrón (repo atleta): `20260529120000_athlete_self_service.sql` (cadena de lectura del atleta + `athlete_log_assignment`), `20260530193219_athlete_rpe_feeling.sql` (CHECKs RPE/feeling + RPC v2).
- Código citado: `components/periodization/assignment-detail-sheet.tsx`, `components/periodization/assignment-card.tsx`, `entrenos-atleta/components/assignment-card.tsx`, `lib/periodization/utils.ts`, `lib/periodization/queries.ts:107-135`, `lib/athletes/roster-queries.ts`, `components/dashboard/risk-ribbon.tsx`, `lib/planning/eco-load.ts`, `app/(app)/perfil/*`, `lib/athletes/current-athlete.ts`.
- Evidencia sRPE: Foster et al. 2001 (session-RPE, validez); Saw et al. 2016 (revisión: lo subjetivo más sensible que lo objetivo) — vía `review-2-backlog.md` #6 y `docs/metodologias/monitorizacion-carga-dia-a-dia.md`.
