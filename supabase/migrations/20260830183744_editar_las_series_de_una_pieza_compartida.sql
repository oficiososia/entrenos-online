-- ============================================================================
-- PODER EDITAR LAS SERIES DE UNA PIEZA DEL CATÁLOGO COMPARTIDO — y solo eso.
--
-- Decisión suya (2026-08-30), literal: *«Este de solo lectura, quítalo.»*
-- El cartel «DEL SISTEMA (SOLO LECTURA)» de `/library/piezas/[sessionId]` decía
-- la verdad, así que quitarlo NO es esconderlo: es abrir la escritura. Esconder
-- el mensaje dejando la puerta cerrada produciría un editor que falla en
-- silencio — el mismo fallo del «Listo: 116» del 2026-08-29.
--
-- ── QUÉ LO BLOQUEA HOY (medido en lo VIVO, no leído del repo) ───────────────
-- NO es un GRANT. Son las políticas, y son DOS tablas, no una:
--
--   workout_sessions_owner_update · UPDATE · to authenticated
--     using / with check (owner_user_id = (select auth.uid()))
--   session_segments_owner_write  · ALL    · to authenticated
--     using / with check (fn_session_owned_by_user(session_id))
--
-- Una pieza compartida lleva `owner_user_id IS NULL`, y `NULL = auth.uid()` no
-- es TRUE. Postgres no da error al negar la escritura: deja la sentencia en
-- CERO FILAS y PostgREST responde 200. Medido hoy impersonando al entrenador
-- real (9388b85d-…) sobre una pieza canónica, dentro de una transacción que se
-- deshizo:
--   update public.workout_sessions  -> 0 filas
--   update public.session_segments  -> 0 filas
--   delete public.session_segments  -> 0 filas  (las 3 series seguían ahí)
--
-- ── POR QUÉ UNA FUNCIÓN Y NO UNA POLÍTICA NUEVA ────────────────────────────
-- Porque **RLS es por FILA, no por columna**: una política de UPDATE no puede
-- mirar QUÉ columna cambia. Un `or owner_user_id is null` en el `using` de
-- `workout_sessions_owner_update` dejaría cambiarle a esa fila **cualquier
-- cosa** —`piece_kind`, `discipline_id`, `owner_user_id`, `level_min/max`—, y
-- como `workout_sessions_read` es deliberadamente ancha, el mismo hueco habría
-- que cerrárselo aparte al atleta.
--
-- Así que **no se toca ninguna política**. Se abre UNA puerta, de una sola
-- habitación, con el patrón exacto de las dos que ya existen:
--   · 20260829082524_renombrar_pieza_de_calentamiento  (solo `name`)
--   · 20260829180205_colgar_piezas_en_bloque_canonico  (solo los dos punteros)
-- Lo que esta migración NO hace es tan importante como lo que hace:
--   · no crea, ni altera, ni borra ninguna policy;
--   · no toca ningún GRANT de tabla ni de columna;
--   · no cambia `workout_sessions_owner_update` ni `session_segments_owner_write`.
--
-- ── LO QUE LA FUNCIÓN NO PUEDE HACER, QUE ES EL PUNTO ENTERO ───────────────
-- De `workout_sessions` escribe TRES columnas y ninguna más:
--   name, notes, total_duration_estimate_s
-- Ni `owner_user_id` (la pieza sigue siendo del catálogo compartido: editarla
-- no es apropiársela), ni `piece_kind`, ni `kind`, ni `discipline_id`, ni
-- `level_id`, ni `level_min`/`level_max`, ni `size_band`, ni `historical_uses`
-- —el contador de cuántas veces él escribió esa pieza, que es un dato medido de
-- su histórico y no una opinión editable—.
-- De `session_segments` reemplaza el conjunto entero de UNA pieza, y solo de
-- esa (`where session_id = v_id`).
--
-- ── POR QUÉ EL BORRAR-Y-REINSERTAR VIVE AQUÍ Y NO EN LA APP ────────────────
-- `UNIQUE (session_id, position)` impide reordenar actualizando en sitio
-- (mover la 2 a la 1 choca con la 1 que aún existe), y supabase-js no tiene
-- transacciones: la acción de servidor borraba, insertaba, y si el INSERT
-- fallaba reinsertaba una foto guardada en memoria de Node. Dentro de la
-- función el DELETE + INSERT es UNA transacción de verdad: si algo falla, no
-- queda a medias y no hace falta ninguna foto.
--
-- ── LA SEGUNDA CERRADURA: A CUÁNTOS BLOQUES AFECTA ─────────────────────────
-- Medido hoy sobre los 502 bloques y las 112 piezas (todo por páginas de 1.000
-- contrastadas con `count: exact`):
--   · 84 piezas NO cuelgan de ningún bloque — editarlas no cambia nada;
--   · 26 cuelgan de entre 1 y 20 (mediana 7);
--   · y DOS cuelgan de 309 y 310 bloques: «Calentamiento bici/carrera · rampa
--     progresiva 15'» y «Vuelta a la calma bici/carrera · 10' Z1 suave».
-- O sea que la misma pantalla, con el mismo botón, puede cambiar cero bloques o
-- 310. Por eso la función exige `p_bloques_esperados`: el número que la pantalla
-- le ENSEÑÓ al entrenador antes de guardar. Si no coincide con el real, la
-- llamada se rechaza. Avisar de a cuántos afecta deja de ser una promesa
-- pintada y pasa a ser una condición que comprueba la base de datos.
--
-- ── LAS GUARDAS ────────────────────────────────────────────────────────────
-- La migración aborta si el mundo no es el que se midió: si `profiles.role` no
-- existe, si las políticas de las dos tablas no son las medidas, si las piezas
-- compartidas no son 111, o si al terminar el cuerpo de la función escribe algo
-- que no sean esas tres columnas.
-- ============================================================================

-- ── Guarda previa: que el mundo sea el que se midió ────────────────────────
do $$
declare v_n int;
begin
  select count(*) into v_n from information_schema.columns
   where table_schema='public' and table_name='profiles' and column_name='role';
  if v_n <> 1 then
    raise exception 'ABORTA: se esperaba public.profiles.role, no está';
  end if;

  select count(*) into v_n from pg_policies
   where schemaname='public' and tablename='workout_sessions' and cmd='UPDATE';
  if v_n <> 1 then
    raise exception 'ABORTA: se esperaba 1 politica UPDATE en workout_sessions, hay %', v_n;
  end if;

  select count(*) into v_n from pg_policies
   where schemaname='public' and tablename='session_segments'
     and policyname='session_segments_owner_write';
  if v_n <> 1 then
    raise exception 'ABORTA: falta session_segments_owner_write';
  end if;

  select count(*) into v_n from public.workout_sessions
   where owner_user_id is null
     and piece_kind in ('warmup','preparation','activation','cooldown');
  if v_n <> 111 then
    raise exception 'ABORTA: se esperaban 111 piezas compartidas, hay %', v_n;
  end if;

  select count(*) into v_n from pg_constraint
   where conrelid='public.session_segments'::regclass
     and conname='session_segments_session_id_position_key';
  if v_n <> 1 then
    raise exception 'ABORTA: falta UNIQUE (session_id, position)';
  end if;
end $$;

-- ── La puerta, de una sola habitación ──────────────────────────────────────
--
-- `p_series` es un array JSON de objetos con estas claves y ninguna otra útil:
--   texto            text     (obligatorio, 1..4000)
--   segment_kind     text     ('warmup'|'main'|'cooldown'|'transition'|'free')
--   duration_seconds int|null (>0)
--   volume_meters    int|null (>0)
--   swim_role        text|null ('warmup'|'drill'|'preset'|'main'|'pull'|'kick'|'cooldown')
-- El orden del array ES el orden de las series: `position` = índice + 1.
create or replace function public.guardar_series_de_pieza_compartida(
  p_session_id        uuid,
  p_nombre            text,
  p_notas             text,
  p_series            jsonb,
  p_bloques_esperados integer
) returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_id       uuid;
  v_nombre   text := btrim(p_nombre);
  v_n        int;
  v_bloques  int;
  v_dur      int;
  v_dur_prev int;
  v_previas  jsonb;
begin
  -- 1. SOLO EL ENTRENADOR. El atleta no tiene fila en `profiles`, así que esto
  --    lo rechaza por partida doble: ni es coach ni consta.
  if not exists (
    select 1 from public.profiles p
     where p.id = (select auth.uid()) and p.role = 'coach'
  ) then
    raise exception 'Solo el entrenador puede editar piezas del catálogo compartido';
  end if;

  -- 2. El nombre, con las mismas cotas que la otra puerta y que el formulario.
  if v_nombre is null or char_length(v_nombre) < 3 or char_length(v_nombre) > 160 then
    raise exception 'El nombre tiene que medir entre 3 y 160 caracteres';
  end if;

  -- 3. SOLO piezas del catálogo COMPARTIDO, y solo de los cuatro tipos que son
  --    piezas de verdad. Un entreno suyo, o la sesión de otro, no entran por
  --    aquí: para lo propio ya está la política de siempre, que no se ha tocado.
  select s.id, s.total_duration_estimate_s into v_id, v_dur_prev
    from public.workout_sessions s
   where s.id = p_session_id
     and s.owner_user_id is null
     and s.piece_kind in ('warmup','preparation','activation','cooldown');
  if v_id is null then
    return null;  -- no existe, o no es una pieza compartida: no se toca nada
  end if;

  -- 4. A CUÁNTOS BLOQUES AFECTA. El entrenador ha visto un número en pantalla
  --    antes de pulsar; si el real es otro, quien guarda no sabe lo que está
  --    cambiando. Ver la cabecera: hay piezas de las que cuelgan 310 bloques.
  select count(*) into v_bloques
    from public.workout_blocks b
   where b.default_warmup_session_id = v_id
      or b.default_cooldown_session_id = v_id;
  if p_bloques_esperados is null or p_bloques_esperados <> v_bloques then
    raise exception
      'Esta pieza la usan ahora % bloques (la pantalla decía %): vuelve a abrirla antes de guardar',
      v_bloques, coalesce(p_bloques_esperados::text, 'nada');
  end if;

  -- 5. LAS SERIES. Una pieza sin series no es una pieza, y veinte ya es una
  --    sesión: las mismas cotas que el formulario.
  if p_series is null or jsonb_typeof(p_series) <> 'array' then
    raise exception 'Las series tienen que venir en una lista';
  end if;
  v_n := jsonb_array_length(p_series);
  if v_n < 1 or v_n > 20 then
    raise exception 'Una pieza lleva entre 1 y 20 series (han llegado %)', v_n;
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_series) e
     where coalesce(btrim(e->>'texto'), '') = ''
        or char_length(e->>'texto') > 4000
  ) then
    raise exception 'Hay una serie vacía o demasiado larga';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_series) e
     where coalesce(e->>'segment_kind', 'main')
             not in ('warmup','main','cooldown','transition','free')
  ) then
    raise exception 'Tipo de tramo desconocido en alguna serie';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_series) e
     where e->>'swim_role' is not null
       and e->>'swim_role' not in ('warmup','drill','preset','main','pull','kick','cooldown')
  ) then
    raise exception 'Papel de natación desconocido en alguna serie';
  end if;

  -- 6. LO QUE EL FORMULARIO NO SABE ENVIAR SE CONSERVA, NO SE PIERDE.
  --    El editor maneja cinco campos; la fila tiene tres más que él nunca manda
  --    (`workout_id`, el `notes` de la serie y `discipline_id` del tramo de otra
  --    disciplina en un brick). Reinsertarlos como NULL los borraría en el
  --    primer guardado aunque solo cambiara una coma. Se casan por POSICIÓN,
  --    que es la identidad estable de una serie a ojos del editor.
  --
  --    Se guardan en una variable y no en una tabla temporal a propósito: una
  --    temporal `on commit drop` reventaría si esta función se llamase dos veces
  --    dentro de la misma transacción.
  select coalesce(
           jsonb_object_agg(
             position::text,
             jsonb_build_object('workout_id', workout_id, 'notes', notes,
                                'discipline_id', discipline_id)),
           '{}'::jsonb)
    into v_previas
    from public.session_segments where session_id = v_id;

  -- 7. REEMPLAZO ATÓMICO. `UNIQUE (session_id, position)` impide actualizar en
  --    sitio; aquí el borrar-y-reinsertar es UNA transacción de verdad.
  delete from public.session_segments where session_id = v_id;

  insert into public.session_segments (
    session_id, position, segment_kind, workout_id, custom_description,
    duration_seconds, volume_meters, notes, swim_role, discipline_id
  )
  select
    v_id,
    (e.ord)::smallint,
    coalesce(e.val->>'segment_kind', 'main'),
    (v_previas -> (e.ord)::text ->> 'workout_id')::int,
    btrim(e.val->>'texto'),
    nullif(e.val->>'duration_seconds', '')::int,
    nullif(e.val->>'volume_meters', '')::int,
    v_previas -> (e.ord)::text ->> 'notes',
    nullif(e.val->>'swim_role', ''),
    (v_previas -> (e.ord)::text ->> 'discipline_id')::bigint
  from jsonb_array_elements(p_series) with ordinality as e(val, ord);

  -- 8. LA CABECERA — TRES COLUMNAS. La duración total solo se recalcula si
  --    alguna serie la declara: en natación el volumen va en metros y la
  --    duración es NULL, y machacarla con un 0 borraría el estimado que hubiera.
  select nullif(sum(coalesce(duration_seconds, 0)), 0) into v_dur
    from public.session_segments where session_id = v_id;

  update public.workout_sessions
     set name = v_nombre,
         notes = nullif(btrim(coalesce(p_notas, '')), ''),
         total_duration_estimate_s = coalesce(v_dur, v_dur_prev)
   where id = v_id;

  return v_n;
end
$fn$;

comment on function public.guardar_series_de_pieza_compartida(uuid, text, text, jsonb, integer) is
  'Reemplaza —y solo reemplaza— las series de una pieza del catálogo compartido, más su nombre, sus notas y su duración estimada. Ninguna otra columna de workout_sessions. Solo entrenador, y solo si el nº de bloques que la usan coincide con el que se le enseñó. Decidido por él el 2026-08-30.';

-- Nadie más que un usuario autenticado puede ni llamarla; dentro, la función
-- comprueba que sea el entrenador.
revoke all on function public.guardar_series_de_pieza_compartida(uuid, text, text, jsonb, integer) from public;
revoke all on function public.guardar_series_de_pieza_compartida(uuid, text, text, jsonb, integer) from anon;
grant execute on function public.guardar_series_de_pieza_compartida(uuid, text, text, jsonb, integer) to authenticated;

-- ── Guarda final: que no se haya abierto nada más ──────────────────────────
do $$
declare v_n int; v_qual text; v_def text;
begin
  select count(*) into v_n from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname='public' and p.proname='guardar_series_de_pieza_compartida';
  if v_n <> 1 then
    raise exception 'ABORTA: la funcion no quedo creada (hay %)', v_n;
  end if;

  select count(*) into v_n from pg_policies
   where schemaname='public' and tablename='workout_sessions' and cmd='UPDATE';
  if v_n <> 1 then
    raise exception 'ABORTA: la politica UPDATE ya no es unica (hay %)', v_n;
  end if;

  select qual into v_qual from pg_policies
   where schemaname='public' and tablename='workout_sessions'
     and policyname='workout_sessions_owner_update';
  if v_qual is null or v_qual not like '%owner_user_id%' or v_qual like '%IS NULL%' then
    raise exception 'ABORTA: workout_sessions_owner_update ha cambiado: %', v_qual;
  end if;

  select qual into v_qual from pg_policies
   where schemaname='public' and tablename='session_segments'
     and policyname='session_segments_owner_write';
  if v_qual is null or v_qual not like '%fn_session_owned_by_user%' then
    raise exception 'ABORTA: session_segments_owner_write ha cambiado: %', v_qual;
  end if;

  -- La comprobación que de verdad importa: que el cuerpo no escriba una cuarta
  -- columna de la cabecera. Si alguien mete un `set piece_kind =` aquí, la
  -- migración no pasa.
  select pg_get_functiondef(p.oid) into v_def from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname='public' and p.proname='guardar_series_de_pieza_compartida';
  if (select count(*) from regexp_matches(v_def, 'update public\.workout_sessions', 'g')) <> 1 then
    raise exception 'ABORTA: la funcion tiene mas de un UPDATE sobre workout_sessions';
  end if;
  if v_def !~ 'set name = v_nombre' or v_def !~ 'notes = nullif' or v_def !~ 'total_duration_estimate_s = coalesce' then
    raise exception 'ABORTA: el UPDATE no escribe las tres columnas esperadas';
  end if;
  if v_def ~* '(owner_user_id|piece_kind|kind|discipline_id|level_id|level_min|level_max|size_band|historical_uses)\s*=\s*(p_|v_nombre|v_dur)' then
    raise exception 'ABORTA: la funcion escribe una columna que no le toca';
  end if;
  -- Y que no borre series de ninguna otra pieza.
  if (select count(*) from regexp_matches(v_def, 'delete from public\.session_segments', 'g')) <> 1
     or v_def !~ 'delete from public\.session_segments where session_id = v_id' then
    raise exception 'ABORTA: el DELETE de session_segments no esta acotado a la pieza';
  end if;

  select count(*) into v_n from public.workout_sessions
   where owner_user_id is null
     and piece_kind in ('warmup','preparation','activation','cooldown');
  if v_n <> 111 then
    raise exception 'ABORTA: las piezas compartidas ya no son 111, son %', v_n;
  end if;
end $$;
