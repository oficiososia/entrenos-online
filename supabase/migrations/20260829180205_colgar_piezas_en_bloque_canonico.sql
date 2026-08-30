-- ============================================================================
-- LOS DOS PUNTEROS DE CALENTAMIENTO EN LOS BLOQUES CANÓNICOS — y SOLO los dos.
--
-- Decisión suya (2026-08-29), literal: *«Abre solo los dos punteros de
-- calentamiento — una función que puede escribir únicamente el calentamiento y
-- la vuelta a la calma, y nada más del bloque. Lo canónico sigue protegido.»*
--
-- ── QUÉ LO BLOQUEA HOY (medido en lo VIVO, no leído del repo) ───────────────
-- El docblock de `updateBlockWarmupCooldown` afirmaba que existe una policy
-- `workout_blocks_write_coach` que deja al entrenador escribir en filas
-- canónicas. **NO EXISTE.** La única de UPDATE en producción es:
--
--   workout_blocks_update_own · UPDATE · to authenticated
--     using      ((owner_user_id = auth.uid()) and (exists (select 1 from
--                 profiles p where p.id = auth.uid() and p.role = 'coach')))
--     with check  (owner_user_id = auth.uid())
--
-- Un bloque canónico lleva `owner_user_id IS NULL`, y `NULL = auth.uid()` no es
-- TRUE: la fila se descarta. Postgres no da error al negar un UPDATE —deja la
-- sentencia en CERO FILAS—, así que la asociación se contaba como hecha.
-- Medido antes de aplicar esto, impersonando al entrenador real:
--   update workout_blocks set default_warmup_session_id=null where id=604 -> 0 filas
--
-- Consecuencia medida el 2026-08-29: al pulsar el reparto de calentamientos de
-- natación entraron 86 escrituras de 116 y **30 no** —los 30 canónicos, 20 de
-- ellos de natación·Z4— y la pantalla decía «Listo: 116». La mentira ya está
-- arreglada (commit b879105); lo que faltaba era la puerta.
--
-- ── POR QUÉ UNA FUNCIÓN Y NO UNA POLÍTICA NUEVA ────────────────────────────
-- Porque **RLS es por FILA, no por columna**: una política de UPDATE no puede
-- mirar QUÉ columna cambia. Un `or owner_user_id is null` en el `using` dejaría
-- al entrenador cambiarle a esa fila **cualquier cosa** —el nombre, la zona, el
-- nivel, la estructura de peldaños, `is_whole_workout`—, que es exactamente lo
-- que «canónico» protege: el CONTENIDO compartido por toda la familia.
--
-- Así que **no se toca ninguna política**. Se abre UNA puerta, de una sola
-- habitación, igual que el 2026-08-28 con `renombrar_pieza_de_calentamiento`
-- (migración 20260829082524), cuyo patrón se copia aquí sin inventar otro.
-- Lo que esta migración NO hace es tan importante como lo que hace:
--   · no crea, ni altera, ni borra ninguna policy;
--   · no toca ningún GRANT de tabla ni de columna;
--   · no cambia `workout_blocks_update_own`, que sigue igual de cerrada.
--
-- ── LO QUE LA FUNCIÓN NO PUEDE HACER, QUE ES EL PUNTO ENTERO ───────────────
-- Su única sentencia de escritura nombra DOS columnas:
--   update public.workout_blocks
--      set default_warmup_session_id = ..., default_cooldown_session_id = ...
-- Ni el nombre, ni la zona, ni el nivel, ni `structure`, ni las reglas de
-- progresión, ni `is_whole_workout`. `workout_blocks` no tiene `updated_at`, así
-- que no hay ninguna tercera columna escondida.
--
-- `is_whole_workout` queda FUERA a propósito, y por eso la función RECHAZA
-- colgarle una pieza a un bloque marcado como entreno completo en vez de
-- desmarcarlo por su cuenta (la restricción `workout_blocks_entreno_completo_
-- sin_piezas` prohíbe las dos cosas a la vez). Desmarcarlo es cambiar lo que el
-- entrenador ha AFIRMADO de ese bloque; eso no cabe por esta puerta. Hoy no
-- estorba: los 50 canónicos marcados como completos son los de Z1, a los que el
-- reparto no propone nada.
--
-- ── LAS GUARDAS ────────────────────────────────────────────────────────────
-- La migración aborta si el mundo no es el que se midió: si `profiles.role` no
-- existe, si había más de una política de UPDATE en `workout_blocks`, si los
-- canónicos no son 130, o si al terminar algo de eso ha cambiado.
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
   where schemaname='public' and tablename='workout_blocks' and cmd='UPDATE';
  if v_n <> 1 then
    raise exception 'ABORTA: se esperaba 1 politica UPDATE en workout_blocks, hay %', v_n;
  end if;

  select count(*) into v_n from public.workout_blocks where owner_user_id is null;
  if v_n <> 130 then
    raise exception 'ABORTA: se esperaban 130 bloques canonicos, hay %', v_n;
  end if;

  select count(*) into v_n from pg_constraint
   where conrelid='public.workout_blocks'::regclass
     and conname='workout_blocks_entreno_completo_sin_piezas';
  if v_n <> 1 then
    raise exception 'ABORTA: falta la restriccion de entreno completo';
  end if;
end $$;

-- ── La puerta, de una sola habitación ──────────────────────────────────────
--
-- Los dos `p_tocar_*` existen para distinguir «no toques esto» de «pónlo a
-- NULL»: un uuid nulo por sí solo no sabe decir cuál de las dos cosas es, y la
-- pantalla necesita las dos (quitarle la pieza a un bloque es una acción suya).
create or replace function public.colgar_piezas_en_bloque_canonico(
  p_block_id            integer,
  p_tocar_calentamiento boolean,
  p_calentamiento_id    uuid,
  p_tocar_vuelta        boolean,
  p_vuelta_id           uuid
) returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_id       integer;
  v_completo boolean;
begin
  -- 1. SOLO EL ENTRENADOR. El atleta no tiene fila en `profiles`, así que esto
  --    lo rechaza por partida doble: ni es coach ni consta.
  if not exists (
    select 1 from public.profiles p
     where p.id = (select auth.uid()) and p.role = 'coach'
  ) then
    raise exception 'Solo el entrenador puede colgar piezas en un bloque del catálogo compartido';
  end if;

  -- 2. Llamar sin tocar nada es un error del llamante, no un no-op silencioso.
  if coalesce(p_tocar_calentamiento, false) is not true
     and coalesce(p_tocar_vuelta, false) is not true then
    raise exception 'No se ha pedido escribir ninguna de las dos piezas';
  end if;

  -- 3. SOLO BLOQUES CANÓNICOS. Para los suyos ya está la política de siempre,
  --    que no se ha tocado: esta puerta no es un atajo para saltársela.
  select b.id, b.is_whole_workout into v_id, v_completo
    from public.workout_blocks b
   where b.id = p_block_id and b.owner_user_id is null;
  if v_id is null then
    return null;
  end if;

  -- 4. LAS PIEZAS TIENEN QUE SER PIEZAS, y del acto que toca. Sin esto, el
  --    puntero de una fila que TODO EL MUNDO lee podría apuntar a la sesión
  --    privada de cualquiera.
  if coalesce(p_tocar_calentamiento, false) and p_calentamiento_id is not null then
    if not exists (
      select 1 from public.workout_sessions s
       where s.id = p_calentamiento_id
         and s.piece_kind in ('warmup','preparation','activation')
         and (s.owner_user_id is null or s.owner_user_id = (select auth.uid()))
    ) then
      raise exception 'Esa pieza no es un calentamiento del catálogo compartido ni tuyo';
    end if;
  end if;
  if coalesce(p_tocar_vuelta, false) and p_vuelta_id is not null then
    if not exists (
      select 1 from public.workout_sessions s
       where s.id = p_vuelta_id
         and s.piece_kind = 'cooldown'
         and (s.owner_user_id is null or s.owner_user_id = (select auth.uid()))
    ) then
      raise exception 'Esa pieza no es una vuelta a la calma del catálogo compartido ni tuya';
    end if;
  end if;

  -- 5. UN BLOQUE QUE ES EL ENTRENO COMPLETO NO RECIBE PIEZA — y esta puerta no
  --    lo desmarca por su cuenta, porque `is_whole_workout` no es suya.
  if v_completo
     and ((coalesce(p_tocar_calentamiento, false) and p_calentamiento_id is not null)
       or (coalesce(p_tocar_vuelta, false) and p_vuelta_id is not null)) then
    raise exception 'Este bloque está marcado como el entreno completo: no admite calentamiento ni vuelta a la calma';
  end if;

  -- 6. Y SOLO LOS DOS PUNTEROS. Esta es la ÚNICA escritura de la función y
  --    nombra exactamente dos columnas.
  update public.workout_blocks b
     set default_warmup_session_id =
           case when coalesce(p_tocar_calentamiento, false)
                then p_calentamiento_id else b.default_warmup_session_id end,
         default_cooldown_session_id =
           case when coalesce(p_tocar_vuelta, false)
                then p_vuelta_id else b.default_cooldown_session_id end
   where b.id = v_id;

  return v_id;
end
$fn$;

comment on function public.colgar_piezas_en_bloque_canonico(integer, boolean, uuid, boolean, uuid) is
  'Cuelga —y solo cuelga— el calentamiento y/o la vuelta a la calma de un bloque canónico. Escribe exactamente default_warmup_session_id y default_cooldown_session_id: ninguna otra columna. Solo entrenador. Decidido por él el 2026-08-29.';

-- Nadie más que un usuario autenticado puede ni llamarla; dentro, la función
-- comprueba que sea el entrenador.
revoke all on function public.colgar_piezas_en_bloque_canonico(integer, boolean, uuid, boolean, uuid) from public;
revoke all on function public.colgar_piezas_en_bloque_canonico(integer, boolean, uuid, boolean, uuid) from anon;
grant execute on function public.colgar_piezas_en_bloque_canonico(integer, boolean, uuid, boolean, uuid) to authenticated;

-- ── Guarda final: que no se haya abierto nada más ──────────────────────────
do $$
declare v_n int; v_qual text; v_def text;
begin
  select count(*) into v_n from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname='public' and p.proname='colgar_piezas_en_bloque_canonico';
  if v_n <> 1 then
    raise exception 'ABORTA: la funcion no quedo creada (hay %)', v_n;
  end if;

  select count(*) into v_n from pg_policies
   where schemaname='public' and tablename='workout_blocks' and cmd='UPDATE';
  if v_n <> 1 then
    raise exception 'ABORTA: la politica UPDATE ya no es unica (hay %)', v_n;
  end if;

  select qual into v_qual from pg_policies
   where schemaname='public' and tablename='workout_blocks'
     and policyname='workout_blocks_update_own';
  if v_qual is null or v_qual not like '%owner_user_id = auth.uid()%' or v_qual like '%IS NULL%' then
    raise exception 'ABORTA: workout_blocks_update_own ha cambiado: %', v_qual;
  end if;

  -- La comprobación que de verdad importa: que el cuerpo no escriba una tercera
  -- columna. Si alguien mete un `set otra_cosa =` aquí, la migración no pasa.
  select pg_get_functiondef(p.oid) into v_def from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname='public' and p.proname='colgar_piezas_en_bloque_canonico';
  if (select count(*) from regexp_matches(v_def, 'update public\.workout_blocks', 'g')) <> 1 then
    raise exception 'ABORTA: la funcion tiene mas de un UPDATE sobre workout_blocks';
  end if;
  if v_def !~ 'set default_warmup_session_id' or v_def !~ 'default_cooldown_session_id =' then
    raise exception 'ABORTA: el UPDATE no escribe los dos punteros';
  end if;
  if v_def ~* 'is_whole_workout\s*=' or v_def ~* '(name|zone_id|level_id|structure|progression_rules|owner_user_id)\s*=\s*p_' then
    raise exception 'ABORTA: la funcion escribe algo que no son los dos punteros';
  end if;

  select count(*) into v_n from public.workout_blocks where owner_user_id is null;
  if v_n <> 130 then
    raise exception 'ABORTA: los canonicos ya no son 130, son %', v_n;
  end if;
end $$;
