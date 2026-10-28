-- =============================================================================
-- PROPUESTA NO APLICADA — RECASAR EN BLOQUE LAS ACTIVIDADES YA GUARDADAS SIN CASAR
--
-- Va DESPUÉS de 20261028120000_casar_actividades_con_libres.sql (usa sus
-- funciones: la misma regla que el trigger, nada distinto). Lo pega el dueño
-- en el SQL Editor de Supabase, por pasos:
--
--   [PASO 1] Vista previa (solo lee): qué actividad casaría con qué sesión.
--            Cada fila se mira SOLA; si dos actividades sueltas eligen la
--            misma sesión, `compite` lo dice, y en el paso 2 la segunda (por
--            hora) se queda con la siguiente mejor o con ninguna.
--   [PASO 2] El recasado: guarda en `private.recasado_20261028` qué tocó y
--            pasa cada actividad suelta (no manual), por orden de hora, por
--            `auto_match_intervals_activity` — el mismo camino que el trigger.
--            El «hecho» (status, TSS) lo rehace la base.
--   [PASO 3] Deshacer: suelta otra vez SOLO las que casó el paso 2 (y que
--            siguen casadas con la misma sesión). La base retira lo que puso
--            el emparejado: vuelve a «planificada» lo que solo estaba hecho por
--            la actividad; lo marcado por el atleta o el entrenador sigue
--            marcado, sin el TSS de la actividad. Luego se puede borrar la
--            tabla de respaldo.
--
-- Lo prueba lib/actividades/migracion-casar-libres.test.ts (PGlite).
-- =============================================================================

-- [PASO 1] Vista previa
select ia.id                                         as actividad,
       private.asignacion_para_actividad(ia.id)      as sesion,
       ia.athlete_id,
       (ia.start_date_local at time zone 'UTC')::date as dia,
       ia.type,
       ia.moving_time_s,
       count(*) over (partition by private.asignacion_para_actividad(ia.id)) > 1 as compite
  from public.intervals_activities ia
 where ia.matched_assignment_id is null
   and not coalesce(ia.manual_pair, false)
   and private.asignacion_para_actividad(ia.id) is not null
 order by ia.start_date_local, ia.id;

-- [PASO 2] Recasar
create table if not exists private.recasado_20261028 (
  actividad text primary key,
  sesion    uuid not null,
  hecho_en  timestamptz not null default now()
);

do $recasar$
declare
  r record;
  v uuid;
begin
  for r in
    select ia.id
      from public.intervals_activities ia
     where ia.matched_assignment_id is null
       and not coalesce(ia.manual_pair, false)
     order by ia.start_date_local, ia.id
  loop
    perform private.auto_match_intervals_activity(r.id);
    select matched_assignment_id into v from public.intervals_activities where id = r.id;
    if v is not null then
      insert into private.recasado_20261028 (actividad, sesion) values (r.id, v)
      on conflict (actividad) do nothing;
    end if;
  end loop;
end
$recasar$;

select count(*) as casadas from private.recasado_20261028;

-- [PASO 3] Deshacer
update public.intervals_activities ia
   set matched_assignment_id = null
  from private.recasado_20261028 r
 where ia.id = r.actividad
   and ia.matched_assignment_id = r.sesion
   and not coalesce(ia.manual_pair, false);
-- y, cuando ya no haga falta:  drop table private.recasado_20261028;
