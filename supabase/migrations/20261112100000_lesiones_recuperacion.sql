-- =============================================================================
-- LESIONES — la RECUPERACIÓN: el atleta dice «Me he recuperado» y el
-- entrenador lo confirma (decisión del dueño, 12-nov-2026)
-- =============================================================================
--
-- Diseño: docs/specs/lesiones/REVISION.md §3.1.
--
-- QUÉ (ADITIVA: el código desplegado hoy sigue funcionando con ella)
--   1. `athlete_injuries.recuperacion_pedida_en` (cuándo dijo «Me he
--      recuperado»; NULL = no lo ha dicho o el entrenador dijo «Aún no») y
--      `athlete_injuries.recuperacion_rechazada_en` (el último «Aún no»).
--      Un estado de LA lesión, no una tabla aparte (un concepto, un sitio).
--   2. `fn_me_he_recuperado(p_injury_id, p_si)` (SECURITY DEFINER): el atleta
--      lo marca o lo deshace en SU lesión abierta (patrón fn_mis_atletas_ids).
--      Es su ÚNICA escritura en `athlete_injuries`.
--   3. Trigger: solo el atleta pone la fecha de la petición; el entrenador
--      solo puede borrarla («Aún no»); un alta nueva nace sin petición.
--   4. `fn_mis_lesiones()` devuelve además las dos fechas (drop + create, como
--      20261024190000: cambia el tipo de lo que devuelve).
--
-- LO QUE NO HACE: no cierra la lesión ni toca el plan. Confirmar es el «Dar el
-- alta» de siempre (lib/athletes/lesiones/lesiones-escritura.ts); lo adaptado
-- se devuelve a mano («Devolver», injury_adjustments).
--
-- PRIVACIDAD: dato de salud. Sale en «Descargar mis datos» con la fila de
-- athlete_injuries (rgpd_mis_datos_privados, to_jsonb) y se borra en cascada
-- con el atleta. No va a ninguna IA.
--
-- IDEMPOTENTE: `if not exists`, `create or replace`, `drop ... if exists` de
-- la función que se recrea en la misma transacción.
--
-- CÓMO REVERTIR (a mano):
--   drop trigger trg_athlete_injuries_recuperacion on public.athlete_injuries;
--   drop function public.fn_athlete_injuries_recuperacion();
--   drop function public.fn_me_he_recuperado(uuid, boolean);
--   recrear fn_mis_lesiones() como en 20261024190000;
--   alter table public.athlete_injuries drop column recuperacion_pedida_en,
--     drop column recuperacion_rechazada_en;
-- =============================================================================

begin;

-- 1) Las dos fechas -----------------------------------------------------------

alter table public.athlete_injuries
  add column if not exists recuperacion_pedida_en timestamptz,
  add column if not exists recuperacion_rechazada_en timestamptz;

comment on column public.athlete_injuries.recuperacion_pedida_en is
  'Cuando el ATLETA dijo «Me he recuperado» (fn_me_he_recuperado). NULL = no lo ha dicho, o el entrenador dijo «Aun no». No cierra nada: la lesion sigue abierta hasta que el entrenador da el alta. Solo la pone el atleta (trigger trg_athlete_injuries_recuperacion).';
comment on column public.athlete_injuries.recuperacion_rechazada_en is
  'El ultimo «Aun no» del entrenador a una peticion de recuperacion. La borra el atleta al volver a pedirlo.';

-- 2) Quién escribe cada cosa ---------------------------------------------------

create or replace function public.fn_athlete_injuries_recuperacion()
returns trigger language plpgsql security definer set search_path = public as $fn$
declare
  v_es_el_atleta boolean;
  v_es_su_entrenador boolean;
begin
  if tg_op = 'INSERT' then
    -- Un alta nueva nace sin petición (la crea el entrenador o el cuestionario).
    new.recuperacion_pedida_en := null;
    new.recuperacion_rechazada_en := null;
    return new;
  end if;
  if new.recuperacion_pedida_en is not distinct from old.recuperacion_pedida_en
     and new.recuperacion_rechazada_en is not distinct from old.recuperacion_rechazada_en then
    return new;
  end if;
  v_es_el_atleta := new.athlete_id = any (public.fn_mis_atletas_ids());
  v_es_su_entrenador := public.fn_athlete_managed_by_coach(new.athlete_id);
  -- Solo el atleta PONE la petición; los demás solo pueden borrarla («Aún no»).
  if not v_es_el_atleta and new.recuperacion_pedida_en is not null
     and new.recuperacion_pedida_en is distinct from old.recuperacion_pedida_en then
    new.recuperacion_pedida_en := old.recuperacion_pedida_en;
  end if;
  -- Solo su entrenador PONE el «Aún no»; el atleta solo lo borra al volver a pedirlo.
  if not v_es_su_entrenador and new.recuperacion_rechazada_en is not null
     and new.recuperacion_rechazada_en is distinct from old.recuperacion_rechazada_en then
    new.recuperacion_rechazada_en := old.recuperacion_rechazada_en;
  end if;
  return new;
end;
$fn$;

revoke execute on function public.fn_athlete_injuries_recuperacion() from anon, public;

drop trigger if exists trg_athlete_injuries_recuperacion on public.athlete_injuries;
create trigger trg_athlete_injuries_recuperacion
  before insert or update on public.athlete_injuries
  for each row execute function public.fn_athlete_injuries_recuperacion();

-- 3) La escritura del atleta -----------------------------------------------------

create or replace function public.fn_me_he_recuperado(p_injury_id uuid, p_si boolean default true)
returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  v_fecha timestamptz;
begin
  if (select auth.uid()) is null then
    raise exception 'sin sesión' using errcode = '42501';
  end if;
  update public.athlete_injuries i
     set recuperacion_pedida_en = case when p_si then coalesce(i.recuperacion_pedida_en, now()) else null end,
         recuperacion_rechazada_en = case when p_si then null else i.recuperacion_rechazada_en end
   where i.id = p_injury_id
     and i.athlete_id = any (public.fn_mis_atletas_ids())
     and i.status <> 'historica'
  returning i.recuperacion_pedida_en into v_fecha;
  if not found then
    raise exception 'lesión no encontrada, no es tuya o ya está cerrada' using errcode = 'P0002';
  end if;
  return v_fecha;
end;
$$;

comment on function public.fn_me_he_recuperado(uuid, boolean) is
  '«Me he recuperado» (p_si = true) o «Deshacer» (false) del ATLETA sobre SU lesion abierta (athlete_id en fn_mis_atletas_ids). No cierra la lesion: el entrenador la confirma con «Dar el alta». Devuelve la fecha de la peticion (NULL al deshacer). docs/specs/lesiones/REVISION.md §3.1.';

revoke execute on function public.fn_me_he_recuperado(uuid, boolean) from anon, public;
grant execute on function public.fn_me_he_recuperado(uuid, boolean) to authenticated;

-- 4) Lo que lee el atleta, con las dos fechas -------------------------------------

drop function if exists public.fn_mis_lesiones();

create function public.fn_mis_lesiones()
returns table (
  id                         uuid,
  athlete_id                 uuid,
  body_zone                  text,
  side                       text,
  status                     text,
  severity                   text,
  tejido                     text,
  started_on                 date,
  resolved_on                date,
  alta_prevista              date,
  etapa_actual_id            uuid,
  nota_para_atleta           text,
  title                      text,
  recuperacion_pedida_en     timestamptz,
  recuperacion_rechazada_en  timestamptz
)
language sql stable security definer set search_path = public as $$
  select i.id, i.athlete_id, i.body_zone, i.side, i.status, i.severity, i.tejido,
         i.started_on, i.resolved_on, i.alta_prevista, i.etapa_actual_id, i.nota_para_atleta, i.title,
         i.recuperacion_pedida_en, i.recuperacion_rechazada_en
  from public.athlete_injuries i
  where i.athlete_id = any (public.fn_mis_atletas_ids())
  order by i.started_on desc nulls last, i.created_at desc;
$$;

comment on function public.fn_mis_lesiones() is
  'La UNICA lectura de sus lesiones desde la app del atleta: zona, lado, estado, tejido, fechas, etapa actual, titulo, nota_para_atleta y su recuperacion (pedida / «aun no», 20261112100000). NUNCA notes (del entrenador). SECURITY DEFINER filtrada por fn_mis_atletas_ids().';

revoke execute on function public.fn_mis_lesiones() from anon, public;
grant execute on function public.fn_mis_lesiones() to authenticated;

commit;
