-- =============================================================================
-- 58 · PREPARAR CARRERA — LAS VISITAS POR ORIGEN (6-dic-2026).
--
-- Para la campaña de Instagram de la Media de Sevilla: cuántas veces se abre la
-- guía pública (`/preparar/guia/<dirección>/<carrera>`) y el formulario
-- (`/preparar/<dirección>/<carrera>`) desde cada enlace marcado con `?o=`:
--   ig = el enlace de la bio · wa = WhatsApp · dm = el mensaje de ManyChat.
-- Cualquier otro `?o=` (o ninguno) no cuenta.
--
-- SOLO TOTALES: una fila por (página, dirección, carrera, origen, día) con su
-- cuenta. NI IP, NI user-agent, NI cookie, NI identificador de nadie: no hay
-- dato personal (no entra en el registro de actividades). El día es el de
-- Madrid.
--
-- Lo suma el PROXY de Nexo (`lib/preparacion-carrera/visitas.ts`), en segundo
-- plano y sin esperar, con el secreto `preparar_carrera` (como el resto de las
-- RPC de la página pública). Si esta migración no está pegada, la RPC no existe
-- y Nexo lo ignora: la página sale igual.
--
-- Para no llenarla de basura (`?o=ig` con cualquier carrera): el formulario
-- cuenta solo con su dirección ENCENDIDA (la regla de la 49) y la guía solo si
-- la dirección existe y la carrera está en el catálogo.
--
-- Leerla: el SQL Editor (o el MCP), p. ej.
--   select dia, pagina, origen, cuenta from private.preparar_visitas
--    where entrenador = 'borja' and carrera = 'media-sevilla' order by dia, pagina, origen;
--
-- SOLO CREA (sin `drop` ni `delete`): vale por el MCP; se puede pegar dos veces.
-- VA DESPUÉS DE LA 49 (usa `private.formulario_publico_coach` y
-- `public.formularios_publicos`). Copia idéntica:
-- docs/entregables/aplicar-en-supabase/58-visitas-por-origen.sql.
--
-- CÓMO REVERTIR (a mano en el SQL Editor): quitar la función
-- `public.preparar_contar_visita(text, text, text, text, text)` y la tabla
-- `private.preparar_visitas`.
-- =============================================================================

begin;

create table if not exists private.preparar_visitas (
  pagina text not null check (pagina in ('guia', 'formulario')),
  -- La dirección del entrenador y la clave de la carrera, tal cual la ruta (sus formas de la 49).
  entrenador text not null check (entrenador ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
  carrera text not null check (carrera ~ '^[a-z0-9-]{3,80}$'),
  origen text not null check (origen in ('ig', 'wa', 'dm')),
  dia date not null,
  cuenta integer not null default 0 check (cuenta >= 0),
  primary key (pagina, entrenador, carrera, origen, dia)
);
comment on table private.preparar_visitas is
  '(58) Visitas a la guía pública y al formulario de «Preparar carrera» por origen del enlace (?o=ig|wa|dm) y día de Madrid. SOLO totales: sin IP, user-agent, cookie ni identificador. Suma: public.preparar_contar_visita (el proxy de Nexo).';
alter table private.preparar_visitas enable row level security;
revoke all on private.preparar_visitas from public, anon, authenticated;

create or replace function public.preparar_contar_visita(
  p_secreto text,
  p_pagina text,
  p_entrenador text,
  p_carrera text,
  p_origen text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.assert_webhook_secret('preparar_carrera', p_secreto);
  if p_pagina is null or p_pagina not in ('guia', 'formulario')
     or p_origen is null or p_origen not in ('ig', 'wa', 'dm')
     or p_entrenador is null or p_entrenador !~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'
     or p_carrera is null or p_carrera !~ '^[a-z0-9-]{3,80}$' then
    return false;
  end if;
  if p_pagina = 'formulario' then
    if private.formulario_publico_coach(p_entrenador) is null then
      return false;
    end if;
  elsif not exists (select 1 from public.formularios_publicos f where f.slug = p_entrenador)
     or not exists (select 1 from public.carreras_catalogo c where c.clave = p_carrera) then
    return false;
  end if;
  insert into private.preparar_visitas as v (pagina, entrenador, carrera, origen, dia, cuenta)
  values (p_pagina, p_entrenador, p_carrera, p_origen, (now() at time zone 'Europe/Madrid')::date, 1)
  on conflict (pagina, entrenador, carrera, origen, dia) do update set cuenta = v.cuenta + 1;
  return true;
end $$;
comment on function public.preparar_contar_visita(text, text, text, text, text) is
  '(58) Servidor de Nexo (el proxy), secreto preparar_carrera: suma 1 a las visitas de (página, dirección, carrera, origen, hoy en Madrid). false = no contaba (forma, origen o dirección/carrera que no valen). Sin datos de nadie.';
revoke all on function public.preparar_contar_visita(text, text, text, text, text) from public;
grant execute on function public.preparar_contar_visita(text, text, text, text, text) to anon, authenticated, service_role;

commit;
