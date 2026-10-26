-- =============================================================================
-- TRAMOS POR ZONA, CALCULADOS BAJO DEMANDA (26-oct-2026). ADITIVA: crea una
-- tabla y dos funciones; no toca nada existente.
--
-- Por qué: «Dónde entrenar» de la app del atleta propone tramos para las series
-- (largos, rectos, sin cruces, con el desnivel del MDT05 del IGN). Coserlos
-- exige traerse la red viaria entera de Overpass, que tarda 30-80 s o da 504,
-- así que no se puede hacer delante del atleta. Hasta hoy solo existía Madrid
-- centro, precalculado a mano en un JSON del repo. Ahora cada ZONA (una celda
-- de ~3,9 km de la rejilla de `lib/rutas/osm/celdas.ts`) se calcula la primera
-- vez que alguien la pide, en segundo plano (`after()` de Next, hasta 300 s), y
-- se guarda aquí. A partir de ahí la lectura es instantánea para todos.
--
-- Decisiones del dueño (26-oct): la tabla va en producción y SOLO España (la
-- altura sale del MDT05, que solo cubre España); fuera, la zona queda como
-- `sin-cobertura`.
--
-- No hay clave de servicio en el runtime (ver `lib/supabase/server.ts`): la
-- tabla es de solo lectura para quien tenga sesión y se escribe SOLO por las
-- dos funciones de abajo, que validan forma y tamaño. Lo que se guarda no es de
-- nadie: son calles de OpenStreetMap medidas, no ubicaciones de atletas — la
-- ubicación del atleta nunca llega aquí, solo la celda que le cubre.
--
-- Lo llaman `lib/rutas/osm/zonas-queries.ts` (app del atleta).
-- =============================================================================

create table if not exists public.tramos_zonas (
  -- Celda de la rejilla: `z<fila>_<columna>` (ver `celdas.ts`).
  clave text primary key check (clave ~ '^z-?[0-9]{1,5}_-?[0-9]{1,5}$'),
  centro_lat double precision not null check (centro_lat between -90 and 90),
  centro_lon double precision not null check (centro_lon between -180 and 180),
  radio_m integer not null check (radio_m between 500 and 5000),
  -- `calculando`: alguien la ha reclamado y la está midiendo.
  -- `lista`: medida; `tramos` es lo que hay.
  -- `fallida`: Overpass o el IGN no respondieron; se reintenta pasados 30 min.
  -- `sin-cobertura`: fuera de España (sin MDT05); no se reintenta.
  estado text not null default 'calculando'
    check (estado in ('calculando', 'lista', 'fallida', 'sin-cobertura')),
  tramos jsonb not null default '[]'::jsonb check (jsonb_typeof(tramos) = 'array'),
  motivo text,
  empezada_en timestamptz not null default now(),
  calculada_en timestamptz,
  intentos integer not null default 1
);

comment on table public.tramos_zonas is
  'Tramos para series por celda (~3,9 km), calculados bajo demanda desde OSM + MDT05. Solo se escribe por tramos_zona_reclamar / tramos_zona_guardar.';

alter table public.tramos_zonas enable row level security;

create policy tramos_zonas_lectura on public.tramos_zonas
  for select to authenticated using (true);

revoke insert, update, delete on public.tramos_zonas from anon, authenticated;

-- Quién puede pedir o guardar una zona: cualquiera con ficha en la app (atleta
-- con cuenta o entrenador con atletas). Un anónimo, nunca.
create or replace function private.tramos_zona_puede_escribir()
returns boolean
language sql
stable security definer
set search_path to 'public', 'pg_catalog'
as $function$
  select exists (
    select 1 from public.athletes a
     where a.user_id = (select auth.uid()) or a.coach_id = (select auth.uid())
  );
$function$;

-- Reclama una zona para calcularla. Devuelve `calcula` si le toca al que llama
-- (la zona no existía, o su cálculo anterior se colgó o falló hace rato) y si
-- no, el estado que tiene (`calculando`, `lista`, `fallida`, `sin-cobertura`).
-- Atómica: dos atletas que piden la misma zona a la vez no la calculan dos
-- veces.
create or replace function public.tramos_zona_reclamar(
  p_clave text, p_lat double precision, p_lon double precision, p_radio_m integer
)
returns text
language plpgsql
security definer
set search_path to 'public', 'pg_catalog'
as $function$
declare
  v_estado text;
begin
  if not private.tramos_zona_puede_escribir() then
    raise exception 'tramos_zona_reclamar: sin permiso' using errcode = '42501';
  end if;

  insert into public.tramos_zonas (clave, centro_lat, centro_lon, radio_m)
  values (p_clave, p_lat, p_lon, p_radio_m)
  on conflict (clave) do nothing;
  if found then
    return 'calcula';
  end if;

  -- Un cálculo «colgado» (la función murió sin guardar) se libera a los 6 min:
  -- el tope de una función de Vercel son 5. Uno fallido, a los 30.
  update public.tramos_zonas
     set estado = 'calculando', empezada_en = now(), intentos = intentos + 1, motivo = null
   where clave = p_clave
     and ((estado = 'calculando' and empezada_en < now() - interval '6 minutes')
       or (estado = 'fallida' and empezada_en < now() - interval '30 minutes'));
  if found then
    return 'calcula';
  end if;

  select estado into v_estado from public.tramos_zonas where clave = p_clave;
  return v_estado;
end;
$function$;

-- Guarda el resultado de un cálculo. Solo sobre una zona `calculando` (lo que
-- ya está `lista` no se pisa) y con un tope de tamaño: 162 tramos de Madrid
-- centro pesan 87 KB; 3.000 tramos o 3 MB es imposible de buena fe.
create or replace function public.tramos_zona_guardar(
  p_clave text, p_estado text, p_tramos jsonb, p_motivo text
)
returns boolean
language plpgsql
security definer
set search_path to 'public', 'pg_catalog'
as $function$
begin
  if not private.tramos_zona_puede_escribir() then
    raise exception 'tramos_zona_guardar: sin permiso' using errcode = '42501';
  end if;
  if p_estado not in ('lista', 'fallida', 'sin-cobertura') then
    raise exception 'tramos_zona_guardar: estado no válido' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_tramos, '[]'::jsonb)) <> 'array'
     or jsonb_array_length(coalesce(p_tramos, '[]'::jsonb)) > 3000
     or pg_column_size(p_tramos) > 3000000 then
    raise exception 'tramos_zona_guardar: tramos no válidos' using errcode = '22023';
  end if;

  update public.tramos_zonas
     set estado = p_estado,
         tramos = coalesce(p_tramos, '[]'::jsonb),
         motivo = left(p_motivo, 300),
         calculada_en = now()
   where clave = p_clave and estado = 'calculando';
  return found;
end;
$function$;

revoke all on function public.tramos_zona_reclamar(text, double precision, double precision, integer) from public, anon;
revoke all on function public.tramos_zona_guardar(text, text, jsonb, text) from public, anon;
revoke all on function private.tramos_zona_puede_escribir() from public, anon;
grant execute on function public.tramos_zona_reclamar(text, double precision, double precision, integer) to authenticated;
grant execute on function public.tramos_zona_guardar(text, text, jsonb, text) to authenticated;
-- `private.tramos_zona_puede_escribir` no se concede a nadie: solo la llaman las
-- dos de arriba, que corren como su dueño.
