-- =============================================================================
-- 20261128150000 · EL CHAT DE LA CARRERA POR FICHA, SIN APP (28-nov-2026):
-- la base para «Pregúntale a tu carrera» desde el enlace personal de una
-- petición pública (sin cuenta). PREPARADA Y APAGADA (`chat_ficha_activo = 0`).
--
-- SIN APLICAR. SOLO CREA (ni un `drop` ni un `delete`): vale por el MCP de
-- Supabase. Se puede pegar dos veces. VA DESPUÉS DE 20261127100000 (24):
-- necesita `peticiones_informe`, `informes_carrera`, `private.informes_parametros`
-- y `private.assert_webhook_secret`. No necesita la del chat de Nexo (27).
-- Copia idéntica: docs/entregables/aplicar-en-supabase/29-chat-por-ficha.sql.
-- Probada en PGlite: lib/preparacion-carrera/migracion-chat-carrera.test.ts
-- («el chat por FICHA»). Por qué así: docs/specs/preparar-carrera/
-- SEGURIDAD-FORMULARIO.md S-19 y la decisión D6 del dueño (10 en 24 h, más un
-- tope global y uno de gasto; coincide con D15 de FEDERACIONES.md).
--
-- QUÉ CREA
--   1. `chat_ficha_mensajes`: las preguntas de la persona y las respuestas del
--      asistente sobre el informe de SU petición. Aparte de
--      `chat_carrera_mensajes` (la de Nexo, por atleta y con RLS): aquí no hay
--      sesión, así que NADIE la lee ni la escribe con sesión ni como `anon`;
--      todo va por las RPC con el secreto `preparar_carrera`. Se va con su
--      petición y con su informe (cascada): la purga de la petición (30 días
--      tras la carrera, nunca más de 12 meses) se la lleva.
--   2. Los TOPES en `private.informes_parametros` (A CALIBRAR):
--      `chat_ficha_activo` = 0 (el interruptor, APAGADO);
--      `max_chat_ficha_por_peticion_dia` = 10 (últimas 24 h, por petición);
--      `max_chat_ficha_global_dia` = 200 (todas las fichas, últimas 24 h);
--      `max_chat_ficha_gasto_usd_dia` = 2 (suma de `coste_usd` de las
--      respuestas en las últimas 24 h). Lo que pase de un tope global responde
--      `tope_global` a todos hasta que baje.
--   3. Las RPC (servidor de Nexo, secreto `preparar_carrera`; la FICHA viaja en
--      el cuerpo de la petición, nunca en la URL):
--      · `chat_ficha_preguntar(p_secreto, p_ficha, p_texto)` → { resultado:
--        ok (pregunta_id, informe_id, restantes, historial) · apagado · no_vale
--        · informe_no_listo · texto_no_valido · tope (vuelve_a) · tope_global };
--      · `chat_ficha_responder(p_secreto, p_pregunta_id, …)` → id o null (una
--        respuesta por pregunta; la petición y el informe salen de la pregunta);
--      · `chat_ficha_historial(p_secreto, p_ficha)` → la conversación de esa
--        ficha (para pintarla), o null si la ficha no vale.
--
-- PENDIENTE ANTES DE ENCENDERLO: la ruta de Nexo (con BotID), los textos de la
-- política (§14) y, si el dueño quiere un plazo propio de 30 días como el del
-- chat de Nexo, una purga «a mano» (lleva un `delete`, va aparte).
--
-- CÓMO REVERTIR (a mano en el SQL Editor; aquí no se escribe la orden): quitar
-- las tres RPC, la tabla `chat_ficha_mensajes` y las cuatro filas `chat_ficha*`
-- / `max_chat_ficha*` de `private.informes_parametros`.
-- =============================================================================

begin;

-- ── 1. Los mensajes ─────────────────────────────────────────────────────────

create table if not exists public.chat_ficha_mensajes (
  id uuid primary key default gen_random_uuid(),
  peticion_id uuid not null references public.peticiones_informe(id) on delete cascade,
  informe_id uuid not null references public.informes_carrera(id) on delete cascade,
  rol text not null check (rol in ('persona', 'asistente')),
  texto text not null check (char_length(btrim(texto)) between 1 and 4000),
  responde_a uuid references public.chat_ficha_mensajes(id) on delete cascade,
  citas jsonb not null default '[]'::jsonb
    check (jsonb_typeof(citas) = 'array' and jsonb_array_length(citas) <= 20 and octet_length(citas::text) <= 8192),
  herramientas jsonb not null default '[]'::jsonb
    check (jsonb_typeof(herramientas) = 'array' and jsonb_array_length(herramientas) <= 12 and octet_length(herramientas::text) <= 32768),
  rechazo text check (rechazo is null or rechazo ~ '^[a-z_]{1,40}$'),
  modelo text check (modelo is null or char_length(modelo) <= 80),
  coste_usd numeric(10, 6) check (coste_usd is null or coste_usd >= 0),
  created_at timestamptz not null default now(),
  constraint chat_ficha_mensajes_forma check (
    case rol
      when 'persona' then responde_a is null and citas = '[]'::jsonb and herramientas = '[]'::jsonb
                          and rechazo is null and modelo is null and coste_usd is null
                          and char_length(btrim(texto)) <= 500
      else responde_a is not null
    end
  )
);

comment on table public.chat_ficha_mensajes is
  '«Pregúntale a tu carrera» SIN APP, desde el enlace personal de una petición pública: preguntas de la persona y respuestas del asistente, con citas, herramientas, modelo y coste. Nadie la lee ni la escribe con sesión ni como anon: solo las RPC chat_ficha_* con el secreto preparar_carrera. Se va con su petición (cascada). APAGADO: chat_ficha_activo = 0. SEGURIDAD-FORMULARIO.md S-19.';

create unique index if not exists chat_ficha_mensajes_una_respuesta_uq
  on public.chat_ficha_mensajes (responde_a) where responde_a is not null;
create index if not exists chat_ficha_mensajes_peticion_idx
  on public.chat_ficha_mensajes (peticion_id, created_at);
-- Los topes globales (preguntas y gasto de las últimas 24 h).
create index if not exists chat_ficha_mensajes_fecha_idx
  on public.chat_ficha_mensajes (created_at);

alter table public.chat_ficha_mensajes enable row level security;
revoke all on public.chat_ficha_mensajes from public, anon, authenticated;
grant all on public.chat_ficha_mensajes to service_role;

-- ── 2. El interruptor y los topes ───────────────────────────────────────────

insert into private.informes_parametros (clave, valor, que) values
  ('chat_ficha_activo', 0, '1 = el chat por ficha (sin app) acepta preguntas. APAGADO (0) hasta que el dueño lo encienda.'),
  ('max_chat_ficha_por_peticion_dia', 10, 'Preguntas al chat por ficha por petición en las últimas 24 h (decisión D6 del dueño, 28-nov-2026).'),
  ('max_chat_ficha_global_dia', 200, 'Preguntas al chat por ficha de TODAS las peticiones en las últimas 24 h (freno de emergencia, D6).'),
  ('max_chat_ficha_gasto_usd_dia', 2, 'Gasto de IA del chat por ficha (suma de coste_usd) en las últimas 24 h, en dólares (tope de gasto, D6).')
on conflict (clave) do nothing;

-- ── 3. Las RPC ──────────────────────────────────────────────────────────────

-- La petición CONFIRMADA de una ficha del enlace personal, o nada.
create or replace function private.chat_ficha_peticion(p_ficha text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select pi.id from public.peticiones_informe pi
   where p_ficha ~ '^[0-9a-f]{64}$'
     and pi.derechos_hash = private.preparar_huella(p_ficha)
     and pi.confirmado_at is not null;
$$;
revoke all on function private.chat_ficha_peticion(text) from public, anon, authenticated;

-- PREGUNTAR. La pregunta cuenta aunque luego la respuesta falle (el tope frena
-- también a quien insiste). No lanza por datos malos.
create or replace function public.chat_ficha_preguntar(p_secreto text, p_ficha text, p_texto text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_peticion uuid;
  v_informe public.informes_carrera%rowtype;
  v_texto text := btrim(coalesce(p_texto, ''));
  v_max integer := coalesce(private.informes_parametro('max_chat_ficha_por_peticion_dia'), 10)::integer;
  v_max_global integer := coalesce(private.informes_parametro('max_chat_ficha_global_dia'), 200)::integer;
  v_max_gasto numeric := coalesce(private.informes_parametro('max_chat_ficha_gasto_usd_dia'), 2);
  v_hechas integer;
  v_libre_en timestamptz;
  v_id uuid;
  v_historial jsonb;
begin
  perform private.assert_webhook_secret('preparar_carrera', p_secreto);
  if coalesce(private.informes_parametro('chat_ficha_activo'), 0) <> 1 then
    return jsonb_build_object('resultado', 'apagado');
  end if;
  v_peticion := private.chat_ficha_peticion(p_ficha);
  if v_peticion is null then
    return jsonb_build_object('resultado', 'no_vale');
  end if;
  select * into v_informe from public.informes_carrera i where i.peticion_id = v_peticion;
  if not found or v_informe.estado <> 'listo' then
    return jsonb_build_object('resultado', 'informe_no_listo');
  end if;
  if char_length(v_texto) not between 1 and 500 then
    return jsonb_build_object('resultado', 'texto_no_valido');
  end if;

  -- Los topes globales se cuentan de uno en uno (dos preguntas a la vez no se
  -- cuelan las dos en la última plaza).
  perform pg_advisory_xact_lock(hashtextextended('chat_ficha', 0));

  select count(*) into v_hechas from public.chat_ficha_mensajes m
   where m.peticion_id = v_peticion and m.rol = 'persona' and m.created_at > now() - interval '24 hours';
  if v_hechas >= v_max then
    -- Queda una libre cuando la más antigua de las que cuentan cumpla 24 h.
    select m.created_at + interval '24 hours' into v_libre_en from public.chat_ficha_mensajes m
     where m.peticion_id = v_peticion and m.rol = 'persona' and m.created_at > now() - interval '24 hours'
     order by m.created_at desc offset greatest(v_max - 1, 0) limit 1;
    return jsonb_build_object('resultado', 'tope', 'vuelve_a', v_libre_en);
  end if;
  if (select count(*) from public.chat_ficha_mensajes m
       where m.rol = 'persona' and m.created_at > now() - interval '24 hours') >= v_max_global
     or (select coalesce(sum(m.coste_usd), 0) from public.chat_ficha_mensajes m
          where m.created_at > now() - interval '24 hours') >= v_max_gasto then
    return jsonb_build_object('resultado', 'tope_global');
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('rol', h.rol, 'texto', h.texto) order by h.created_at, h.id), '[]'::jsonb)
    into v_historial
    from (select m.rol, m.texto, m.created_at, m.id from public.chat_ficha_mensajes m
           where m.peticion_id = v_peticion
           order by m.created_at desc, m.id desc limit 6) h;

  insert into public.chat_ficha_mensajes (peticion_id, informe_id, rol, texto)
  values (v_peticion, v_informe.id, 'persona', v_texto)
  returning id into v_id;

  return jsonb_build_object('resultado', 'ok', 'pregunta_id', v_id, 'informe_id', v_informe.id,
                            'restantes', greatest(v_max - v_hechas - 1, 0), 'historial', v_historial);
end $$;

revoke all on function public.chat_ficha_preguntar(text, text, text) from public;
grant execute on function public.chat_ficha_preguntar(text, text, text) to anon, authenticated, service_role;

-- RESPONDER: UNA respuesta por pregunta; la petición y el informe salen de la
-- pregunta, no de quien llama. Devuelve su id, o null (no escribe nada).
create or replace function public.chat_ficha_responder(
  p_secreto text,
  p_pregunta_id uuid,
  p_texto text,
  p_citas jsonb,
  p_herramientas jsonb,
  p_rechazo text,
  p_modelo text,
  p_coste_usd numeric
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.chat_ficha_mensajes%rowtype;
  v_id uuid;
begin
  perform private.assert_webhook_secret('preparar_carrera', p_secreto);
  select * into v_p from public.chat_ficha_mensajes m where m.id = p_pregunta_id and m.rol = 'persona';
  if not found then
    return null;
  end if;
  insert into public.chat_ficha_mensajes
    (peticion_id, informe_id, rol, texto, responde_a, citas, herramientas, rechazo, modelo, coste_usd)
  values (v_p.peticion_id, v_p.informe_id, 'asistente', p_texto, v_p.id,
          coalesce(p_citas, '[]'::jsonb), coalesce(p_herramientas, '[]'::jsonb),
          p_rechazo, p_modelo, p_coste_usd)
  on conflict (responde_a) where responde_a is not null do nothing
  returning id into v_id;
  return v_id;
end $$;

revoke all on function public.chat_ficha_responder(text, uuid, text, jsonb, jsonb, text, text, numeric) from public;
grant execute on function public.chat_ficha_responder(text, uuid, text, jsonb, jsonb, text, text, numeric) to anon, authenticated, service_role;

-- LA CONVERSACIÓN de una ficha (para pintarla), de la más antigua a la más
-- nueva, sin el coste ni el modelo. null = ficha que no vale.
create or replace function public.chat_ficha_historial(p_secreto text, p_ficha text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_peticion uuid;
begin
  perform private.assert_webhook_secret('preparar_carrera', p_secreto);
  v_peticion := private.chat_ficha_peticion(p_ficha);
  if v_peticion is null then
    return null;
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
                     'id', m.id, 'rol', m.rol, 'texto', m.texto, 'responde_a', m.responde_a,
                     'citas', m.citas, 'herramientas', m.herramientas, 'rechazo', m.rechazo,
                     'created_at', m.created_at) order by m.created_at, m.id)
                    from public.chat_ficha_mensajes m where m.peticion_id = v_peticion), '[]'::jsonb);
end $$;

revoke all on function public.chat_ficha_historial(text, text) from public;
grant execute on function public.chat_ficha_historial(text, text) to anon, authenticated, service_role;

commit;
