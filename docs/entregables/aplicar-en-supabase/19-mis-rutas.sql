-- =============================================================================
-- «MIS RUTAS» DEL ATLETA (Nexo, 18-nov-2026)
--
-- El atleta guarda sus rutas (subiendo un GPX de Strava, Garmin o Komoot, o
-- diciendo los pueblos por los que pasa) y, para un día, ve la previsión por
-- el camino a la hora a la que pasa por cada tramo: en qué sentido ir, qué
-- ruta le conviene ese día y a qué hora salir. Diseño en
-- `docs/specs/mis-rutas/DISENO.md`.
--
-- UNA tabla, `athlete_routes`, con sus reglas EN LA BASE:
--   · la forma de la ruta: `puntos` (polilínea de Google, precisión 5, ya
--     simplificada en la app a ≤ 2.000 puntos) y `alturas` (metros enteros, a
--     la par de la polilínea; null si el GPX no traía altitud);
--   · `largo_m` y `subida_m` los mide la app en el servidor con los puntos
--     que guarda;
--   · `pueblos`: los pueblos de paso (lista de {nombre, lat, lon}) de una ruta
--     hecha por pueblos; null en una de GPX;
--   · `en_linea_recta`: la ruta por pueblos que BRouter no pudo trazar y va
--     de pueblo a pueblo en recta (la app lo dice en la ruta);
--   · como mucho 50 por atleta (trigger con candado por atleta, como los
--     sitios del tiempo);
--   · `updated_at` lo pone la base al cambiar la fila.
--
-- RLS: el atleta lee, crea, cambia y borra SOLO las suyas, con el patrón de
-- `athlete_weather_places` (20261101140000): la ficha de quien llama por
-- `(select auth.uid())`, que Postgres evalúa UNA vez por consulta. Una policy
-- por operación. El entrenador NO las ve (son del atleta; no hay pantalla
-- suya que las use). `anon`, nada.
--
-- SOLO CREA: ni un `drop` (el MCP de Supabase los rechaza) ni cambios en nada
-- que exista. Se puede pegar dos veces: `if not exists`, `create or replace`
-- (también los triggers) y cada policy solo si aún no está.
--
-- ORDEN DE DESPLIEGUE: da igual. Nexo sin la tabla dice «Aún no se pueden
-- guardar rutas» (PGRST205) y no se rompe; la tabla sin Nexo no la usa nadie.
-- =============================================================================

begin;

create table if not exists public.athlete_routes (
  id             uuid primary key default gen_random_uuid(),
  athlete_id     uuid not null references public.athletes(id) on delete cascade,
  nombre         text not null check (char_length(btrim(nombre)) between 1 and 80),
  deporte        text not null check (deporte in ('bici', 'carrera')),
  origen         text not null check (origen in ('gpx', 'pueblos')),
  puntos         text not null check (char_length(puntos) between 4 and 60000),
  alturas        smallint[] check (alturas is null or cardinality(alturas) between 2 and 2000),
  largo_m        integer not null check (largo_m between 100 and 1000000),
  subida_m       integer not null default 0 check (subida_m between 0 and 50000),
  pueblos        jsonb check (
                   pueblos is null
                   or (jsonb_typeof(pueblos) = 'array' and jsonb_array_length(pueblos) between 2 and 8)
                 ),
  en_linea_recta boolean not null default false,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  -- Una ruta de pueblos lleva sus pueblos; una de GPX, no.
  constraint athlete_routes_pueblos_segun_origen check ((origen = 'pueblos') = (pueblos is not null)),
  -- Solo una ruta de pueblos puede ir en línea recta.
  constraint athlete_routes_recta_solo_pueblos check (not en_linea_recta or origen = 'pueblos')
);

comment on table public.athlete_routes is
  'Rutas guardadas del atleta (Nexo, «Mis rutas»): GPX o pueblos de paso. Forma simplificada '
  '(polilínea precisión 5 + alturas a la par). Como mucho 50 por atleta. Solo las ve y cambia el atleta.';

create index if not exists athlete_routes_por_atleta
  on public.athlete_routes (athlete_id, created_at desc);

-- Como mucho CINCUENTA por atleta. El candado por atleta evita que dos altas a
-- la vez pasen las dos de la 49 a la 51.
create or replace function public.athlete_routes_tope()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(hashtext('athlete_routes:' || new.athlete_id::text));
  if (select count(*) from public.athlete_routes r where r.athlete_id = new.athlete_id) >= 50 then
    raise exception 'Como mucho 50 rutas guardadas' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create or replace trigger athlete_routes_tope
  before insert on public.athlete_routes
  for each row execute function public.athlete_routes_tope();

-- `updated_at` al cambiar la fila (renombrar).
create or replace function public.athlete_routes_actualizada()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create or replace trigger athlete_routes_actualizada
  before update on public.athlete_routes
  for each row execute function public.athlete_routes_actualizada();

-- ───────────────────────────────────────────────────────────────── La RLS

alter table public.athlete_routes enable row level security;

-- La ficha de quien llama, una vez por consulta: `athlete_id in (select …)`.
do $$
declare
  v_suya constant text := 'athlete_id in (select a.id from public.athletes a where a.user_id = (select auth.uid()))';
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'athlete_routes' and policyname = 'athlete_routes_select') then
    execute format('create policy athlete_routes_select on public.athlete_routes for select to authenticated using (%s)', v_suya);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'athlete_routes' and policyname = 'athlete_routes_insert') then
    execute format('create policy athlete_routes_insert on public.athlete_routes for insert to authenticated with check (%s)', v_suya);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'athlete_routes' and policyname = 'athlete_routes_update') then
    execute format('create policy athlete_routes_update on public.athlete_routes for update to authenticated using (%s) with check (%s)', v_suya, v_suya);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'athlete_routes' and policyname = 'athlete_routes_delete') then
    execute format('create policy athlete_routes_delete on public.athlete_routes for delete to authenticated using (%s)', v_suya);
  end if;
end;
$$;

revoke all on public.athlete_routes from anon;
grant select, insert, update, delete on public.athlete_routes to authenticated;
revoke all on function public.athlete_routes_tope() from public, anon;
revoke all on function public.athlete_routes_actualizada() from public, anon;

commit;
