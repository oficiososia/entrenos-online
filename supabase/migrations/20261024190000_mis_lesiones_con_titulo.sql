-- =============================================================================
-- GESTIÓN DE LESIONES — el atleta ve también el TÍTULO de su lesión
-- =============================================================================
--
-- Decisión del entrenador (24-oct-2026, encuesta de L7, pregunta 1): el
-- atleta ve el título de su lesión («Tendinopatía rotuliana») además de zona,
-- lado, etapa y la nota para él. Las `notes` del entrenador siguen OCULTAS.
--
-- QUÉ: `fn_mis_lesiones()` (20261024130000) devuelve además `title`.
--
-- POR QUÉ `drop` + `create` y no solo `create or replace`: Postgres no deja
-- cambiar las columnas que devuelve una función con `create or replace`
-- (42P13). Se rehace en la MISMA transacción, con sus mismos permisos: no hay
-- un instante en que la app del atleta se quede sin ella. Las columnas que ya
-- devolvía siguen igual y en el mismo orden (`title` va al final): la app del
-- atleta desplegada hoy sigue funcionando.
--
-- IDEMPOTENTE: `drop function if exists` + `create`.
-- CÓMO REVERTIR: volver a crear la de 20261024130000.
-- =============================================================================

begin;

drop function if exists public.fn_mis_lesiones();

create function public.fn_mis_lesiones()
returns table (
  id                uuid,
  athlete_id        uuid,
  body_zone         text,
  side              text,
  status            text,
  severity          text,
  tejido            text,
  started_on        date,
  resolved_on       date,
  alta_prevista     date,
  etapa_actual_id   uuid,
  nota_para_atleta  text,
  title             text
)
language sql stable security definer set search_path = public as $$
  select i.id, i.athlete_id, i.body_zone, i.side, i.status, i.severity, i.tejido,
         i.started_on, i.resolved_on, i.alta_prevista, i.etapa_actual_id, i.nota_para_atleta, i.title
  from public.athlete_injuries i
  join public.athletes a on a.id = i.athlete_id
  where a.user_id = (select auth.uid())
  order by i.started_on desc nulls last, i.created_at desc;
$$;

comment on function public.fn_mis_lesiones() is
  'La UNICA lectura de sus lesiones desde la app del atleta: zona, lado, estado, tejido, fechas, etapa actual, titulo (decision del entrenador 24-oct) y nota_para_atleta. NUNCA notes (del entrenador). SECURITY DEFINER filtrada por athletes.user_id = auth.uid(). Propuesta gestion-de-lesiones §8.6.';

revoke execute on function public.fn_mis_lesiones() from anon, public;
grant execute on function public.fn_mis_lesiones() to authenticated;

commit;
