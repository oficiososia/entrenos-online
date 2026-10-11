-- =============================================================================
-- Funciona-2 · 1/3 — El umbral tiene UNA fuente: athlete_thresholds
-- =============================================================================
--
-- QUÉ
--   1. El atleta puede LEER su `athlete_thresholds` y su
--      `athlete_discipline_levels` (solo SELECT, solo lo suyo). Con eso su app
--      resuelve las zonas con la MISMA cascada que el entrenador
--      (umbral → nivel → retoques; `lib/athletes/zones-cascade.ts`, copiada
--      literal en entrenos-atleta). `level_thresholds`, `zone_definitions` y
--      `athlete_zone_overrides` ya eran legibles por él.
--   2. El atleta deja de poder ESCRIBIR ritmo umbral, CSS o FTP en
--      `athlete_physiology`. Esa fila es el espejo de un solo sentido de
--      `athlete_thresholds` para el TSS (`buildPhysiologyMirror`); el atleta
--      PROPONE (`athlete_propose_threshold`) y el entrenador decide. Sus FC
--      (umbral y máxima) siguen siendo suyas: no tienen contraparte en
--      `athlete_thresholds`.
--   3. Datos: las cifras que el atleta escribió en physiology y el entrenador
--      nunca vio se convierten en PROPUESTAS PENDIENTES. No se corrige ningún
--      umbral: decide el entrenador (ver «QUÉ VALOR GANA» abajo).
--
-- POR QUÉ (medido con SELECT el 2026-10-11)
--   Atleta real f9c80290: `athlete_thresholds` solo tiene natación (70 s/100 m);
--   `athlete_physiology` (escrita por el propio atleta el 2026-08-29) lleva
--   FTP 193 W, carrera 220 s/km y CSS 70. Su nivel es N8 en las tres
--   (`level_thresholds`: bici 5,20 W/kg, carrera 200 s/km). Resultado:
--     · el entrenador pintaba bici a 5,20 W/kg × 72,5 kg ≈ 377 W y carrera a
--       3:20/km (nivel), y el TSS y la app del atleta usaban 193 W y 3:40/km;
--     · `athlete_threshold_proposals` tiene 0 filas: el entrenador nunca supo
--       de esos 193 W ni de esos 3:40. La app del atleta solo proponía lo que
--       cambiaba respecto a SU PROPIA fila de physiology —no respecto al
--       umbral del entrenador— y tragaba cualquier fallo de la RPC con un
--       `console.warn`. Un valor que entró antes de que existieran las
--       propuestas (20260720) o que se volvió a guardar igual no se proponía
--       nunca.
--
-- QUÉ VALOR GANA, Y POR QUÉ NO SE CORRIGE NADA AQUÍ
--   Gana `athlete_thresholds` (la del entrenador; manda el entrenador, decisión
--   ya tomada en 20260720120000). Pero en f9c80290 NO hay forma de saber desde
--   la base cuál es el umbral correcto de bici y carrera: el del nivel N8 es un
--   ancla de catálogo, no una medición, y el del atleta es una medición que el
--   entrenador nunca validó. Por eso esta migración no escribe ni
--   `athlete_thresholds` ni `athlete_physiology`: deja la propuesta PENDIENTE
--   y el entrenador la adopta (pasa a ser su umbral y el TSS se recalcula) o la
--   descarta (physiology vuelve a su umbral y el TSS se recalcula,
--   `discardThresholdProposal`). Mientras tanto el TSS sigue saliendo de los
--   193 W / 3:40 que hay hoy en physiology: no se toca la carga de nadie sin
--   que lo decida él.
--
-- QUÉ FILAS SE CONVIERTEN EN PROPUESTA
--   Solo las de physiology que escribió el ATLETA (`updated_by = athletes.user_id`)
--   y cuyo valor difiere del umbral del entrenador (o el entrenador no tiene).
--   Una fila escrita por el entrenador puede llevar un FTP en vatios tecleado a
--   mano que no es W/kg × peso: eso no es una divergencia, es su decisión.
--   Ciclismo necesita peso para pasar a W/kg; sin peso no se propone.
--   Medido hoy: 2 propuestas (f9c80290 bici 2,66 W/kg y carrera 220 s/km); la
--   natación coincide (70 = 70) y no se propone.
--
-- IDEMPOTENTE
--   Policies con `drop policy if exists`; función y trigger con
--   `create or replace` / `drop trigger if exists`; las propuestas con
--   `on conflict do nothing` (la PK es (athlete_id, discipline_id)): si el
--   atleta ya tiene una propuesta —pendiente o resuelta— para esa disciplina,
--   no se reabre.
--
-- ORDEN DE DESPLIEGUE
--   Aplicar ANTES de desplegar la rama funciona-2 de entrenos-atleta: su /zonas
--   lee `athlete_thresholds` y `athlete_discipline_levels` con la sesión del
--   atleta (sin el punto 1 vería cero filas = zonas del nivel sin el umbral
--   propio). La app del atleta desplegada hoy sigue funcionando con esto
--   aplicado salvo en un caso: si intenta cambiar FTP/ritmo/CSS en physiology,
--   la base lo rechaza con un error que se le enseña (punto 2).
--
-- CÓMO REVERTIR
--   drop trigger athlete_physiology_umbral_es_espejo on public.athlete_physiology;
--   drop function private.athlete_physiology_umbral_es_espejo();
--   drop policy athlete_thresholds_athlete_read on public.athlete_thresholds;
--   drop policy adl_athlete_read on public.athlete_discipline_levels;
--   delete from public.athlete_threshold_proposals
--    where source = 'physiology_sin_proponer' and status = 'pending';
-- =============================================================================

-- 1. Lectura del atleta ------------------------------------------------------
drop policy if exists athlete_thresholds_athlete_read on public.athlete_thresholds;
create policy athlete_thresholds_athlete_read
  on public.athlete_thresholds
  for select
  to authenticated
  using (public.fn_athlete_is_self(athlete_id));

drop policy if exists adl_athlete_read on public.athlete_discipline_levels;
create policy adl_athlete_read
  on public.athlete_discipline_levels
  for select
  to authenticated
  using (public.fn_athlete_is_self(athlete_id));

-- 2. physiology: el umbral solo entra por el espejo ---------------------------
create schema if not exists private;

create or replace function private.athlete_physiology_umbral_es_espejo()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_es_el_atleta boolean;
begin
  -- Sin usuario (service_role, SQL de mantenimiento) no se juzga.
  if v_uid is null then
    return new;
  end if;

  -- ¿Escribe el propio atleta (y no es a la vez su entrenador)?
  select exists (
    select 1 from public.athletes a
     where a.id = new.athlete_id
       and a.user_id = v_uid
       and a.coach_id is distinct from v_uid
  ) into v_es_el_atleta;

  if not v_es_el_atleta then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.ftp_watts is not null
       or new.threshold_pace_s_per_km is not null
       or new.css_swim_s_per_100m is not null then
      raise exception 'el umbral (FTP, ritmo, CSS) lo fija tu entrenador: envíalo como propuesta'
        using errcode = '42501';
    end if;
  elsif new.ftp_watts is distinct from old.ftp_watts
     or new.threshold_pace_s_per_km is distinct from old.threshold_pace_s_per_km
     or new.css_swim_s_per_100m is distinct from old.css_swim_s_per_100m then
    raise exception 'el umbral (FTP, ritmo, CSS) lo fija tu entrenador: envíalo como propuesta'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke all on function private.athlete_physiology_umbral_es_espejo() from public, anon, authenticated;

drop trigger if exists athlete_physiology_umbral_es_espejo on public.athlete_physiology;
create trigger athlete_physiology_umbral_es_espejo
  before insert or update on public.athlete_physiology
  for each row execute function private.athlete_physiology_umbral_es_espejo();

-- 3. Lo que el atleta escribió y el entrenador nunca vio → propuesta -----------
insert into public.athlete_threshold_proposals (
  athlete_id, discipline_id, proposed_pace_seconds, proposed_cycling_decimal,
  proposed_at, status, source
)
select c.athlete_id, c.discipline_id, c.pace, c.wkg, c.cuando, 'pending', 'physiology_sin_proponer'
  from (
    -- natación: CSS
    select p.athlete_id, 1::smallint as discipline_id,
           p.css_swim_s_per_100m as pace, null::numeric as wkg, p.updated_at as cuando
      from public.athlete_physiology p
      join public.athletes a on a.id = p.athlete_id and p.updated_by = a.user_id
      left join public.athlete_thresholds t on t.athlete_id = p.athlete_id and t.discipline_id = 1
     where p.css_swim_s_per_100m is not null
       and t.threshold_pace_seconds is distinct from p.css_swim_s_per_100m
    union all
    -- carrera: ritmo umbral
    select p.athlete_id, 3::smallint,
           p.threshold_pace_s_per_km, null::numeric, p.updated_at
      from public.athlete_physiology p
      join public.athletes a on a.id = p.athlete_id and p.updated_by = a.user_id
      left join public.athlete_thresholds t on t.athlete_id = p.athlete_id and t.discipline_id = 3
     where p.threshold_pace_s_per_km is not null
       and t.threshold_pace_seconds is distinct from p.threshold_pace_s_per_km
    union all
    -- ciclismo: FTP en vatios → W/kg (2 decimales, como `deriveCyclingWkg`)
    select p.athlete_id, 2::smallint,
           null::integer, round(p.ftp_watts / a.body_weight_kg, 2), p.updated_at
      from public.athlete_physiology p
      join public.athletes a on a.id = p.athlete_id and p.updated_by = a.user_id
      left join public.athlete_thresholds t on t.athlete_id = p.athlete_id and t.discipline_id = 2
     where p.ftp_watts is not null
       and a.body_weight_kg > 0
       and t.threshold_cycling_decimal is distinct from round(p.ftp_watts / a.body_weight_kg, 2)
  ) c
on conflict (athlete_id, discipline_id) do nothing;
