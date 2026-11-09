-- ============================================================================
-- 20261109100000 · «Mandar una mejora» (TEMPORAL): fallos e ideas de los atletas
--
-- SIN APLICAR (la aplica Claude o el dueño, a mano en el SQL Editor;
-- idempotente). Copia idéntica: docs/entregables/aplicar-en-supabase/10-sugerencias.sql.
-- QUITARLA: docs/entregables/aplicar-en-supabase/10-sugerencias-QUITAR.sql y la
-- lista de ficheros de QUITAR-SUGERENCIAS.md (en este repo y en entrenos-atleta).
--
-- QUÉ: una tabla `nexo_sugerencias` donde el atleta, desde Nexo (Ajustes →
-- «Mandar una mejora»), deja un fallo o una idea: tipo, texto (1..1000), la
-- pantalla desde la que escribe (≤200) y su navegador (≤300, opcional). El
-- entrenador las lee en /sugerencias de su app.
--
-- SEGURIDAD:
--  · RLS. SELECT: el atleta SOLO las suyas, el entrenador las de sus atletas,
--    con `athlete_id = any ((select fn_mis_atletas_*())::uuid[])` (una vez por
--    consulta). Las dos funciones YA existen en producción (8-rendimiento).
--  · INSERT: solo el atleta, a una ficha suya, y solo por las columnas de su
--    contenido (GRANT por columnas): `user_id` y `created_at` los pone el
--    trigger (auth.uid() y now()), no se pueden falsear.
--  · Sin UPDATE ni DELETE para nadie con sesión.
--  · Límite antispam EN LA BASE: como mucho 10 por atleta y día (día de
--    Madrid). El trigger serializa por atleta (advisory lock de la
--    transacción), así que dos envíos a la vez no se cuelan los dos.
--  · RGPD: athlete_id con ON DELETE CASCADE (se borran con su cuenta, por
--    `rgpd_borrar_atleta`), y user_id con ON DELETE CASCADE contra auth.users.
-- ============================================================================

begin;

create table if not exists public.nexo_sugerencias (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  tipo text not null check (tipo in ('fallo', 'idea')),
  texto text not null check (char_length(texto) between 1 and 1000),
  pantalla text check (pantalla is null or char_length(pantalla) <= 200),
  user_agent text check (user_agent is null or char_length(user_agent) <= 300),
  created_at timestamptz not null default now()
);

create index if not exists nexo_sugerencias_athlete_created_idx
  on public.nexo_sugerencias (athlete_id, created_at desc);
create index if not exists nexo_sugerencias_created_idx
  on public.nexo_sugerencias (created_at desc);

alter table public.nexo_sugerencias enable row level security;

-- Quién la manda y cuándo los pone la base; y el límite de 10 al día.
create or replace function public.fn_nexo_sugerencias_antes_de_insertar()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  inicio_del_dia timestamptz;
  enviadas int;
begin
  new.user_id := coalesce((select auth.uid()), new.user_id);
  if new.user_id is null then
    raise exception 'nexo_sugerencias_sin_usuario' using errcode = '42501';
  end if;
  new.created_at := now();
  new.texto := btrim(new.texto);

  -- Un envío a la vez por atleta (hasta el final de la transacción).
  perform pg_advisory_xact_lock(hashtext('nexo_sugerencias:' || new.athlete_id::text));

  inicio_del_dia := (date_trunc('day', now() at time zone 'Europe/Madrid')) at time zone 'Europe/Madrid';
  select count(*) into enviadas
    from public.nexo_sugerencias s
   where s.athlete_id = new.athlete_id
     and s.created_at >= inicio_del_dia;
  if enviadas >= 10 then
    raise exception 'nexo_sugerencias_limite_diario' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke all on function public.fn_nexo_sugerencias_antes_de_insertar() from public, anon, authenticated;

drop trigger if exists nexo_sugerencias_antes_de_insertar on public.nexo_sugerencias;
create trigger nexo_sugerencias_antes_de_insertar
  before insert on public.nexo_sugerencias
  for each row execute function public.fn_nexo_sugerencias_antes_de_insertar();

-- Permisos: nada por defecto; leer y escribir SOLO las columnas de contenido.
revoke all on public.nexo_sugerencias from public, anon, authenticated;
grant select on public.nexo_sugerencias to authenticated;
grant insert (athlete_id, tipo, texto, pantalla, user_agent) on public.nexo_sugerencias to authenticated;
grant all on public.nexo_sugerencias to service_role;

drop policy if exists nexo_sugerencias_atleta_select on public.nexo_sugerencias;
create policy nexo_sugerencias_atleta_select on public.nexo_sugerencias
  for select to authenticated
  using (athlete_id = any ((select public.fn_mis_atletas_ids())::uuid[]));

drop policy if exists nexo_sugerencias_atleta_insert on public.nexo_sugerencias;
create policy nexo_sugerencias_atleta_insert on public.nexo_sugerencias
  for insert to authenticated
  with check (athlete_id = any ((select public.fn_mis_atletas_ids())::uuid[]));

drop policy if exists nexo_sugerencias_coach_select on public.nexo_sugerencias;
create policy nexo_sugerencias_coach_select on public.nexo_sugerencias
  for select to authenticated
  using (athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[]));

comment on table public.nexo_sugerencias is
  'TEMPORAL: fallos e ideas que mandan los atletas desde Nexo. Se quita con 10-sugerencias-QUITAR.sql.';

commit;
