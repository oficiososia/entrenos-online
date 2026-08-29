-- ============================================================================
-- PODER RENOMBRAR LAS PIEZAS DEL CATÁLOGO COMPARTIDO — y SOLO renombrarlas.
--
-- Decisión suya (2026-08-28), literal: *«Hay que poder editar el nombre de los
-- calentamientos.»* El diálogo «Ponerle título a estos calentamientos» le decía
-- que 51 de sus piezas no se podían guardar y que desbloquearlas era decisión
-- suya. Ya está decidido.
--
-- ── QUÉ LO BLOQUEA HOY (medido en lo VIVO, no leído del repo) ───────────────
-- NO es un GRANT: `authenticated` tiene UPDATE sobre la tabla y sobre TODAS sus
-- columnas, `name` incluida (`information_schema.role_column_grants`).
-- Es la política de escritura, y solo ella:
--
--   workout_sessions_owner_update · UPDATE · to authenticated
--     using      (owner_user_id = (select auth.uid()))
--     with check (owner_user_id = (select auth.uid()))
--
-- Las piezas del catálogo compartido llevan `owner_user_id IS NULL`, y
-- `NULL = auth.uid()` no es TRUE: la fila se descarta. PostgREST devuelve
-- entonces **200 con cero filas** — el error servido como éxito.
-- Medido antes de aplicar esto, impersonando a los dos usuarios reales:
--   entrenador renombra pieza compartida -> 0 filas
--   atleta     renombra pieza compartida -> 0 filas
--
-- ── POR QUÉ UNA FUNCIÓN Y NO UNA POLÍTICA NUEVA ────────────────────────────
-- Porque una política de UPDATE no puede mirar QUÉ columna cambia: RLS solo ve
-- la fila nueva, nunca la vieja. Un `or owner_user_id is null` en el `using`
-- dejaría al entrenador cambiar de esa fila **cualquier cosa** —la disciplina,
-- el `piece_kind`, el dueño— y no solo el nombre. Y como
-- `workout_sessions_read` es deliberadamente ancha (`owner_user_id IS NULL OR
-- …`), el mismo hueco habría que cerrárselo aparte al atleta.
--
-- Así que **no se toca ninguna política**. Se abre UNA puerta, de una sola
-- habitación: una función que solo sabe escribir `name`, solo en piezas de
-- calentamiento del catálogo compartido, y solo si quien llama es entrenador.
-- Lo que esta migración NO hace es tan importante como lo que hace:
--   · no crea, ni altera, ni borra ninguna policy;
--   · no toca ningún GRANT de tabla ni de columna;
--   · no cambia `workout_sessions_owner_update`, que sigue igual de cerrada.
--
-- ── LAS GUARDAS ────────────────────────────────────────────────────────────
-- Aborta si el mundo no es el que se midió: si `profiles.role` no existe, si
-- había más de una política de UPDATE, o si al terminar no hay exactamente una
-- política de UPDATE y las 111 piezas compartidas siguen siendo 111.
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

  select count(*) into v_n from public.workout_sessions
   where owner_user_id is null
     and piece_kind in ('warmup','preparation','activation','cooldown');
  if v_n <> 111 then
    raise exception 'ABORTA: se esperaban 111 piezas compartidas, hay %', v_n;
  end if;
end $$;

-- ── La puerta, de una sola habitación ──────────────────────────────────────
create or replace function public.renombrar_pieza_de_calentamiento(
  p_session_id uuid,
  p_nombre     text
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_id     uuid;
  v_nombre text := btrim(p_nombre);
begin
  -- 1. SOLO EL ENTRENADOR. El atleta no tiene fila en `profiles`, así que esto
  --    lo rechaza por partida doble: ni es coach ni consta.
  if not exists (
    select 1 from public.profiles p
     where p.id = (select auth.uid()) and p.role = 'coach'
  ) then
    raise exception 'Solo el entrenador puede renombrar piezas del catálogo compartido';
  end if;

  -- 2. El nombre, con las mismas cotas que pide la app (3..120).
  if v_nombre is null or char_length(v_nombre) < 3 or char_length(v_nombre) > 120 then
    raise exception 'El nombre tiene que medir entre 3 y 120 caracteres';
  end if;

  -- 3. SOLO piezas de calentamiento del catálogo COMPARTIDO. Un entreno suyo,
  --    o la sesión de otro, no entran por aquí: para lo propio ya está la
  --    política de siempre, que no se ha tocado.
  select s.id into v_id
    from public.workout_sessions s
   where s.id = p_session_id
     and s.owner_user_id is null
     and s.piece_kind in ('warmup','preparation','activation','cooldown');
  if v_id is null then
    return null;  -- no existe o no es una pieza compartida: no se toca nada
  end if;

  -- 4. Y SOLO EL NOMBRE. `workout_sessions` no tiene `updated_at`, así que esta
  --    sentencia escribe exactamente una columna y ninguna más.
  update public.workout_sessions set name = v_nombre where id = v_id;
  return v_id;
end
$fn$;

comment on function public.renombrar_pieza_de_calentamiento(uuid, text) is
  'Renombra —y solo renombra— una pieza de calentamiento del catálogo compartido. Solo entrenador. Decidido por él el 2026-08-28.';

-- Nadie más que un usuario autenticado puede ni llamarla; dentro, la función
-- comprueba que sea el entrenador.
revoke all on function public.renombrar_pieza_de_calentamiento(uuid, text) from public;
revoke all on function public.renombrar_pieza_de_calentamiento(uuid, text) from anon;
grant execute on function public.renombrar_pieza_de_calentamiento(uuid, text) to authenticated;

-- ── Guarda final: que no se haya abierto nada más ──────────────────────────
do $$
declare v_n int; v_qual text;
begin
  select count(*) into v_n from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname='public' and p.proname='renombrar_pieza_de_calentamiento';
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

  select count(*) into v_n from public.workout_sessions
   where owner_user_id is null
     and piece_kind in ('warmup','preparation','activation','cooldown');
  if v_n <> 111 then
    raise exception 'ABORTA: las piezas compartidas ya no son 111, son %', v_n;
  end if;
end $$;
