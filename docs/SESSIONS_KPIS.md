# KPIs — Feature de sesiones compuestas

KPIs documentados de la feature G1–G6 (sesiones compuestas: warmup + main + cooldown).
Solo documentación de cómo medirlos; no se implementa dashboard aquí.

---

## KPI 1 — Tiempo medio de creación de una sesión

**Qué mide**: cuánto tarda el coach desde que abre `/sessions/new` hasta que pulsa "Guardar sesión" (o "Guardar y asignar").

**Cómo medirlo (opción A, instrumentación cliente)**:
Emitir dos eventos al logger del cliente (`lib/logger.ts`) — actualmente no se instrumenta tiempo de UI, sería un follow-up:

```ts
// On mount of components/sessions/session-builder.tsx
logEvent({ event: "sessions.builder.opened", user_id, ts: Date.now() })
// On successful submit
logEvent({ event: "sessions.builder.saved", user_id, duration_ms, segments_count })
```

**Cómo medirlo (opción B, server-side)**:
Calcular `workout_sessions.created_at - ai_conversations.updated_at` no es válido porque
la creación parte de UI. Lo más limpio es la opción A.

**Threshold objetivo**: mediana < 90s (sesión rápida; 3 slots con drag&drop).

---

## KPI 2 — % de `workout_assignments` con `session_id` not null

**Qué mide**: adopción del modelo de sesión completa frente a la asignación legacy
de bloque suelto.

**SQL** (rango: últimos 30 días):

```sql
select
  count(*) filter (where session_id is not null) * 100.0 / nullif(count(*), 0)
  as pct_with_session,
  count(*) filter (where session_id is not null) as sessions_count,
  count(*) filter (where session_id is null and workout_id is not null) as blocks_count,
  count(*) as total
from workout_assignments
where scheduled_date >= current_date - interval '30 days';
```

**Threshold objetivo (primer mes)**: > 60% (mayoría de asignaciones nuevas vía sesión completa).

---

## KPI 3 — % de propuestas IA aceptadas que son sesiones

**Qué mide**: del total de propuestas que el coach acepta desde el chat / FAB de voz,
qué porcentaje son sesiones completas (`session_id` not null) frente a bloques sueltos.

**SQL** (rango: últimos 30 días):

```sql
select
  count(*) filter (where session_id is not null) * 100.0 / nullif(count(*), 0)
  as pct_accepted_as_session,
  count(*) filter (where session_id is not null) as accepted_sessions,
  count(*) filter (where session_id is null and workout_id is not null) as accepted_blocks,
  count(*) as accepted_total
from ai_workout_proposals
where status = 'accepted'
  and decided_at >= now() - interval '30 days';
```

**Threshold objetivo**: > 70%. Con `wrap_in_session=true` por defecto en
`propose_assignment` / `propose_session` / `propose_microcycle_plan`, este número
debería ser alto desde el principio.

---

## KPI 4 — Nº de warmup / cooldown custom creados por el coach en el primer mes

**Qué mide**: si el coach personaliza calentamientos / vueltas a la calma o se
queda con las 15 plantillas del sistema.

Las plantillas del sistema son `workout_sessions.kind='template'` con
`owner_user_id IS NULL`. Las custom del coach son sesiones de un solo segmento
con `kind='template'` y `owner_user_id = <coach>`.

**SQL** (todo el histórico del coach):

```sql
select
  ss.segment_kind,
  count(*) as custom_templates
from workout_sessions ws
join session_segments ss on ss.session_id = ws.id
where ws.kind = 'template'
  and ws.owner_user_id is not null
  and ss.segment_kind in ('warmup', 'cooldown')
group by ss.segment_kind;
```

**Threshold objetivo (primer mes)**: indicativo, no duro. Si el coach crea
> 5 custom templates → fricción con las del sistema (revisar catálogo seed).

---

## Notas de instrumentación

- Actualmente no hay log event para "sesión creada via UI". Si se quisiera dashboards
  reales habría que añadir `logEvent({ event: "sessions.created", ... })` dentro de
  `app/(app)/sessions/actions.ts::createSession` (server) tras el insert OK, y
  `event: "sessions.assigned"` en `createAndAssignSession`.
- `ai_usage.kind` no incluye `'session'` actualmente — `propose_session` no añade
  tokens propios (solo DB ops dentro de `createSessionFromMain`). Si en el futuro
  se introduce una pasada de LLM para auto-elegir plantilla, habría que ampliar el
  check constraint:

  ```sql
  alter table ai_usage drop constraint ai_usage_kind_check;
  alter table ai_usage add constraint ai_usage_kind_check
    check (kind = any (array['chat','plan','voice','session']));
  ```

  Por ahora es un TODO documentado.
