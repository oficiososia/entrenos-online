-- «Descargar mis datos» (RGPD art. 15 y 20): lo que el ATLETA escribió en la
-- sección social del grupo. Las tablas grupo_aplausos y grupo_comentarios no
-- tienen lectura directa (todo pasa por RPC), así que la descarga necesita
-- estas dos, que devuelven SOLO lo propio de quien llama:
--   · grupo_mis_aplausos(): los aplausos que dio con cualquiera de sus fichas.
--   · grupo_mis_comentarios(): los comentarios que escribió (los borrados
--     salen con el texto vacío, que es lo único que se guarda de ellos).
-- Las usa `lib/rgpd/mis-datos.ts` de entrenos-atleta. Idempotente.

create or replace function public.grupo_mis_aplausos()
returns table (
  item_tipo        text,
  item_id          text,
  dueno_athlete_id uuid,
  group_id         uuid,
  creado_en        timestamptz
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select ap.item_tipo, ap.item_id, ap.dueno_athlete_id, ap.group_id, ap.creado_en
  from public.grupo_aplausos ap
  join public.athletes a on a.id = ap.autor_athlete_id
  where a.user_id = auth.uid()
  order by ap.creado_en;
$$;

comment on function public.grupo_mis_aplausos() is
  'RGPD (descargar mis datos): los aplausos que dio el usuario que llama, con cualquiera de sus fichas de atleta. Solo lo propio.';

create or replace function public.grupo_mis_comentarios()
returns table (
  id         uuid,
  item_tipo  text,
  item_id    text,
  group_id   uuid,
  cuerpo     text,
  creado_en  timestamptz,
  borrado_en timestamptz
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select c.id, c.item_tipo, c.item_id, c.group_id, c.cuerpo, c.creado_en, c.borrado_en
  from public.grupo_comentarios c
  where c.autor_user_id = auth.uid()
  order by c.creado_en;
$$;

comment on function public.grupo_mis_comentarios() is
  'RGPD (descargar mis datos): los comentarios que escribió el usuario que llama en la sección social del grupo (los borrados, con el texto vacío). Solo lo propio.';

revoke all on function public.grupo_mis_aplausos() from public, anon;
grant execute on function public.grupo_mis_aplausos() to authenticated;
revoke all on function public.grupo_mis_comentarios() from public, anon;
grant execute on function public.grupo_mis_comentarios() to authenticated;
