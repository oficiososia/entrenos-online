-- =============================================================================
-- 20261128100000 · ENTORNO Y LOGÍSTICA de las carreras del catálogo
-- (28-nov-2026; docs/specs/preparar-carrera/DISENO-chatbot-y-entorno.md §4, §5
-- P3, §7.1 y §7.2).
--
-- SIN APLICAR. SOLO CREA (ni un borrado de objetos ni de filas): vale por el
-- MCP de Supabase. Se puede pegar dos veces. VA DESPUÉS DE 20261127100000
-- (necesita `carreras_catalogo` y `public.fn_is_coach_or_admin`). Copia
-- idéntica: docs/entregables/aplicar-en-supabase/26-entorno-y-logistica.sql.
-- Probada en PGlite: lib/preparacion-carrera/migracion-entorno.test.ts.
--
-- QUÉ CREA
--   1. `carreras_catalogo.logistica` (jsonb, opcional): salida y meta (con
--      sus coordenadas, que pone el geocoding), recogida del dorsal, feria,
--      consigna, cierre de cajones y transporte. Forma y validación:
--      lib/preparacion-carrera/logistica.ts. La llena
--      scripts/importar-catalogo-carreras.ts (y `--coordenadas`). Se lee y se
--      escribe con los permisos que ya tiene el catálogo.
--   2. `carreras_entorno`: una fila por sitio de OSM y tipo alrededor de la
--      carrera (hotel · supermercado · atraccion · farmacia · urgencias ·
--      estacion · aparcamiento · fuente · parque), con su distancia en línea
--      recta a la REFERENCIA (`referencia`: la salida oficial si se sabe dónde
--      está; si no, la sede = el centro de la ciudad) y las etiquetas útiles y
--      no personales en `datos` (nunca teléfono ni correo). La llena
--      scripts/importar-entorno-carreras.ts (con `service_role`, upsert por la
--      clave única); la lógica es lib/preparacion-carrera/entorno.ts.
--
-- `referencia` NO va en la clave única, a propósito: un sitio es UNA fila por
-- carrera y tipo. Cuando la salida tenga coordenadas y se recargue, el upsert
-- cambia la distancia y la referencia de esa misma fila en vez de dejar al
-- lado su gemela medida desde la sede.
--
-- QUIÉN LEE Y QUIÉN ESCRIBE `carreras_entorno`
--   · Leer: lo MISMO que su carrera del catálogo. La policy mira si la fila de
--     `carreras_catalogo` es visible PARA QUIEN LEE, y esa consulta pasa por la
--     RLS del catálogo: `anon` y el atleta, solo las de carreras `visible`; el
--     entrenador/administrador, todas. Sin copiar la regla: si cambia la del
--     catálogo, cambia esta.
--   · Escribir: SOLO `service_role` (el importador). Nadie con sesión ni sin
--     ella inserta, cambia ni borra: no hay policies de escritura ni permisos.
--   · El cron de la D-7 y el flujo público corren SIN sesión (clave anon,
--     lib/supabase/sin-sesion.ts; en producción no hay `service_role`): leen
--     esta tabla como `anon`, es decir, lo de las carreras `visible`, igual
--     que el catálogo. No hace falta RPC con secreto: no hay nada privado.
--
-- LICENCIA: datos de OpenStreetMap, ODbL 1.0. Todo lo que los muestre lleva
-- «© OpenStreetMap contributors».
--
-- LO QUE YA NO SALE EN OSM NO SE BORRA AQUÍ: el importador hace upsert y
-- pone `actualizado_at`; una fila que no se refresca en una carga es un sitio
-- que ya no está (o cayó fuera de los N más cercanos). Quien lea, que se quede
-- con las de la última carga de esa carrera (`actualizado_at` y `referencia`).
--
-- CÓMO REVERTIR (a mano en el SQL Editor; aquí no se escribe la orden):
-- quitar la tabla `carreras_entorno` y la columna `carreras_catalogo.logistica`.
-- =============================================================================

begin;

-- ── 1. La logística oficial, en la ficha del catálogo ───────────────────────

alter table public.carreras_catalogo
  add column if not exists logistica jsonb
    check (logistica is null or (jsonb_typeof(logistica) = 'object' and octet_length(logistica::text) <= 16384));

comment on column public.carreras_catalogo.logistica is
  'La logística oficial: { salida: {lugar, lat, lon}, meta: {…}, dorsal: {lugar, direccion, dias: [{fecha, desde, hasta}], url}, feria, consigna: {lugar, cierre, url}, cajones: {cierre, url}, transporte: {nota, url} }. Horas HH:MM locales, fechas YYYY-MM-DD; las URL también en fuentes (logistica.<bloque>). lat/lon de salida y meta los pone el geocoding (importar-catalogo-carreras --coordenadas), nunca el fichero. Forma: lib/preparacion-carrera/logistica.ts.';

-- ── 2. El entorno ────────────────────────────────────────────────────────────

create table if not exists public.carreras_entorno (
  id uuid primary key default gen_random_uuid(),
  carrera_id uuid not null references public.carreras_catalogo(id) on delete cascade,
  tipo text not null check (tipo in ('hotel', 'supermercado', 'atraccion', 'farmacia', 'urgencias', 'estacion', 'aparcamiento', 'fuente', 'parque')),
  -- El objeto de OSM: https://www.openstreetmap.org/<osm_tipo>/<osm_id>.
  osm_tipo text not null check (osm_tipo in ('node', 'way', 'relation')),
  osm_id bigint not null check (osm_id > 0),
  -- El de OSM o, si no tiene (fuentes, farmacias, aparcamientos), uno genérico
  -- marcado con `datos.nombre_generico`.
  nombre text not null check (char_length(btrim(nombre)) between 1 and 200),
  -- El punto (el centro, si en OSM es un polígono).
  lat double precision not null check (lat between -90 and 90),
  lon double precision not null check (lon between -180 and 180),
  -- A la referencia, en LÍNEA RECTA, en metros.
  distancia_m integer not null check (distancia_m between 0 and 50000),
  -- Desde dónde se midió: la salida oficial (`logistica.salida`) o la sede
  -- (`carreras_catalogo.lat/lon`, el centro de la ciudad). El informe lo dice.
  referencia text not null default 'sede' check (referencia in ('salida', 'sede')),
  -- La etiqueta de OSM (hotel, supermarket, museum, pharmacy, hospital,
  -- subway, tram_stop, bus_station, underground, drinking_water, park…).
  -- Forma: `subtipoDe` en lib/preparacion-carrera/entorno.ts.
  subtipo text check (subtipo is null or (char_length(subtipo) <= 40 and subtipo ~ '^[a-z_]+$')),
  -- { estrellas, web, horario, direccion, silla_de_ruedas, wikidata, marca,
  --   plazas, de_pago, nombre_generico }: `DatosDelLugar` en entorno-del-informe.ts.
  datos jsonb not null default '{}'::jsonb
    check (jsonb_typeof(datos) = 'object' and octet_length(datos::text) <= 4096),
  actualizado_at timestamptz not null default now(),
  constraint carreras_entorno_unico unique (carrera_id, osm_tipo, osm_id, tipo)
);

comment on table public.carreras_entorno is
  'EL ENTORNO de cada carrera del catálogo: hoteles, supermercados, atracciones, farmacias, urgencias, estaciones, aparcamientos, fuentes y parques de alrededor, de OpenStreetMap (ODbL: mostrar «© OpenStreetMap contributors»). Una fila por sitio y tipo, con su distancia en línea recta a la referencia (la salida o la sede). Se lee como su carrera del catálogo; solo la escribe service_role (scripts/importar-entorno-carreras.ts). Lógica: lib/preparacion-carrera/entorno.ts.';

-- «Las farmacias más cercanas de esta carrera»: lo que pedirán el chatbot y el informe.
create index if not exists carreras_entorno_cercanos_idx
  on public.carreras_entorno (carrera_id, tipo, distancia_m);

alter table public.carreras_entorno enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'carreras_entorno'
                  and policyname = 'carreras_entorno_leer') then
    create policy carreras_entorno_leer on public.carreras_entorno
      for select to anon, authenticated
      using (exists (select 1 from public.carreras_catalogo cc where cc.id = carrera_id));
  end if;
end $$;

revoke all on public.carreras_entorno from public, anon, authenticated;
grant select on public.carreras_entorno to anon, authenticated;
grant all on public.carreras_entorno to service_role;

commit;
