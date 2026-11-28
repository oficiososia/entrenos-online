-- =============================================================================
-- 20261128120000 · «PREGÚNTALE A TU CARRERA» — el chat de Nexo sobre la
-- carrera de un informe (28-nov-2026).
--
-- SIN APLICAR. SOLO CREA (ni un borrado de objetos ni de filas): vale por el
-- MCP de Supabase. Se puede pegar dos veces. VA DESPUÉS DE 20261127100000
-- (necesita `informes_carrera`, `private.informes_parametros` y
-- `private.assert_webhook_secret`). La PURGA a los 30 días lleva un `delete`
-- y va aparte, en 20261128130000_chat_carrera_a_mano.sql (la pega el dueño).
-- Copias idénticas: docs/entregables/aplicar-en-supabase/27-chat-carrera.sql y
-- 27b-chat-carrera-a-mano.sql. Diseño: docs/specs/preparar-carrera/
-- DISENO-chatbot-y-entorno.md §2, §5 y §7.3. Probada en PGlite:
-- lib/preparacion-carrera/migracion-chat-carrera.test.ts.
--
-- QUÉ CREA
--   1. `chat_carrera_mensajes`: cada pregunta del atleta y cada respuesta del
--      asistente sobre UN informe suyo, con las citas (ficha, OSM, regla) y las
--      herramientas que usó la respuesta (nombre, entrada y la tabla que pinta
--      Nexo), el modelo y su coste. Se borra con su informe (cascada) y, en
--      todo caso, a los 30 días (`chat_carrera_purgar`, la «a mano»).
--   2. El TOPE: `max_chat_por_atleta_dia` = 20 en `private.informes_parametros`
--      (decisión P2 del dueño): 20 preguntas del atleta en las últimas 24 h,
--      contadas en esta tabla (ventana móvil, no por día natural). Cuenta la
--      PERSONA (`athletes.user_id = auth.uid()`), no la ficha: quien tiene dos
--      fichas de atleta (dos entrenadores) tiene 20, no 40.
--   3. Las RPC:
--      · `chat_carrera_preguntar(p_informe_id, p_texto)` — EL ATLETA, con su
--        sesión: comprueba que el informe es suyo y está listo, aplica el tope,
--        guarda la pregunta y devuelve el historial corto (o el motivo).
--      · `chat_carrera_responder(p_secreto, …)` — EL SERVIDOR DE NEXO, con el
--        secreto `preparar_carrera` (el de PREPARAR_CARRERA_DB_SECRET): guarda
--        UNA respuesta por pregunta.
--
-- PERMISOS (RLS): el atleta LEE los suyos; nadie escribe con sesión (ni
-- `insert` ni `update` ni `delete`: sin policies de escritura ni permisos).
-- El ENTRENADOR NO los ve (decisión P5 del dueño, «hasta que diga lo
-- contrario»): no hay policy para él. `anon`, nada.
--
-- LO QUE NO SE GUARDA: la identidad del atleta no entra en la conversación (el
-- modelo recibe lo mismo que `entradas_ia`); aquí solo está su `athlete_id`
-- para la RLS y el tope (que suma las de todas sus fichas).
--
-- NECESITA (ya en producción): `athletes`, `fn_mis_atletas_ids`.
--
-- CÓMO REVERTIR (a mano en el SQL Editor; aquí no se escribe la orden): quitar
-- las dos RPC, la tabla `chat_carrera_mensajes` y la fila
-- `max_chat_por_atleta_dia` de `private.informes_parametros`.
-- =============================================================================

begin;

-- ── 1. Los mensajes ─────────────────────────────────────────────────────────

create table if not exists public.chat_carrera_mensajes (
  id uuid primary key default gen_random_uuid(),
  informe_id uuid not null references public.informes_carrera(id) on delete cascade,
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  rol text not null check (rol in ('atleta', 'asistente')),
  texto text not null check (char_length(btrim(texto)) between 1 and 4000),
  -- La pregunta que contesta (solo el asistente). Una respuesta por pregunta.
  responde_a uuid references public.chat_carrera_mensajes(id) on delete cascade,
  -- [{ tipo: 'ficha'|'osm'|'regla', texto, url }]: las fuentes de la respuesta.
  citas jsonb not null default '[]'::jsonb
    check (jsonb_typeof(citas) = 'array' and jsonb_array_length(citas) <= 20 and octet_length(citas::text) <= 8192),
  -- [{ nombre, entrada, tabla }]: lo que llamó la respuesta, de la lista
  -- blanca (dato_de_la_prueba, cerca_de, cifra_del_informe, logistica).
  herramientas jsonb not null default '[]'::jsonb
    check (jsonb_typeof(herramientas) = 'array' and jsonb_array_length(herramientas) <= 12 and octet_length(herramientas::text) <= 32768),
  -- Si el validador cambió la respuesta por «eso no lo tengo»: por qué
  -- (`cifra_sin_fuente`, `frase_prohibida`, `sin_herramientas`, `error`…).
  rechazo text check (rechazo is null or rechazo ~ '^[a-z_]{1,40}$'),
  modelo text check (modelo is null or char_length(modelo) <= 80),
  coste_usd numeric(10, 6) check (coste_usd is null or coste_usd >= 0),
  created_at timestamptz not null default now(),
  constraint chat_carrera_mensajes_forma check (
    case rol
      when 'atleta' then responde_a is null and citas = '[]'::jsonb and herramientas = '[]'::jsonb
                         and rechazo is null and modelo is null and coste_usd is null
                         and char_length(btrim(texto)) <= 500
      else responde_a is not null
    end
  )
);

comment on table public.chat_carrera_mensajes is
  '«Pregúntale a tu carrera» (Nexo): preguntas del atleta y respuestas del asistente sobre UN informe suyo, con citas, herramientas, modelo y coste. Lee: solo el atleta los suyos (el entrenador no, decisión P5). Escribe: solo chat_carrera_preguntar (sesión) y chat_carrera_responder (secreto). Se borra con el informe y a los 30 días (chat_carrera_purgar, lib/rgpd/plazos.ts).';

create unique index if not exists chat_carrera_mensajes_una_respuesta_uq
  on public.chat_carrera_mensajes (responde_a) where responde_a is not null;
create index if not exists chat_carrera_mensajes_informe_idx
  on public.chat_carrera_mensajes (informe_id, created_at);
-- El tope: las preguntas del atleta en las últimas 24 h (de cada una de sus fichas).
create index if not exists chat_carrera_mensajes_tope_idx
  on public.chat_carrera_mensajes (athlete_id, created_at) where rol = 'atleta';
-- La purga (y la cascada de `responde_a`).
create index if not exists chat_carrera_mensajes_fecha_idx
  on public.chat_carrera_mensajes (created_at);

alter table public.chat_carrera_mensajes enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'chat_carrera_mensajes'
                  and policyname = 'chat_carrera_mensajes_atleta_select') then
    create policy chat_carrera_mensajes_atleta_select on public.chat_carrera_mensajes
      for select to authenticated
      using (athlete_id = any ((select public.fn_mis_atletas_ids())::uuid[]));
  end if;
end $$;

revoke all on public.chat_carrera_mensajes from public, anon, authenticated;
grant select on public.chat_carrera_mensajes to authenticated;
grant all on public.chat_carrera_mensajes to service_role;

-- ── 2. El tope ──────────────────────────────────────────────────────────────

-- Para cambiarlo: update private.informes_parametros set valor = 30 where clave = 'max_chat_por_atleta_dia';
insert into private.informes_parametros (clave, valor, que) values
  ('max_chat_por_atleta_dia', 20, 'Preguntas al chat «Pregúntale a tu carrera» por atleta en las últimas 24 h (decisión P2 del dueño, 28-nov-2026).')
on conflict (clave) do nothing;

-- ── 3. Las RPC ──────────────────────────────────────────────────────────────

-- EL ATLETA, con su sesión. Devuelve { resultado, … }:
--   · ok               → pregunta_id, restantes (tras esta) e historial: los
--                        últimos mensajes de ESTE informe antes de la
--                        pregunta, del más antiguo al más nuevo [{ rol, texto }];
--   · tope             → vuelve_a (cuándo queda una libre); el tope es de la
--                        PERSONA: suma las preguntas de todas sus fichas;
--   · no_es_tuyo       → el informe no existe o no es suyo (no se distingue);
--   · informe_no_listo → aún no hay informe hecho;
--   · texto_no_valido  → vacío o de más de 500 caracteres.
-- La pregunta cuenta aunque luego la respuesta falle: así el tope frena
-- también a quien insiste. No lanza por datos malos.
create or replace function public.chat_carrera_preguntar(p_informe_id uuid, p_texto text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_informe public.informes_carrera%rowtype;
  v_uid uuid := (select auth.uid());
  -- Todas sus fichas de atleta (una por entrenador): el tope es de la persona.
  v_fichas uuid[];
  v_texto text := btrim(coalesce(p_texto, ''));
  v_max integer := coalesce(private.informes_parametro('max_chat_por_atleta_dia'), 20)::integer;
  v_hechas integer;
  v_libre_en timestamptz;
  v_id uuid;
  v_historial jsonb;
begin
  select coalesce(array_agg(a.id), '{}'::uuid[]) into v_fichas from public.athletes a where v_uid is not null and a.user_id = v_uid;
  select * into v_informe from public.informes_carrera i
   where i.id = p_informe_id and i.athlete_id is not null
     and i.athlete_id = any (v_fichas);
  if not found then
    return jsonb_build_object('resultado', 'no_es_tuyo');
  end if;
  if v_informe.estado <> 'listo' then
    return jsonb_build_object('resultado', 'informe_no_listo');
  end if;
  if char_length(v_texto) not between 1 and 500 then
    return jsonb_build_object('resultado', 'texto_no_valido');
  end if;

  -- Dos preguntas a la vez de la misma persona (aunque sea desde dos fichas) no se cuelan las dos en la última plaza.
  perform pg_advisory_xact_lock(hashtextextended('chat_carrera:' || v_uid::text, 0));

  select count(*) into v_hechas from public.chat_carrera_mensajes m
   where m.athlete_id = any (v_fichas) and m.rol = 'atleta' and m.created_at > now() - interval '24 hours';
  if v_hechas >= v_max then
    -- Queda una libre cuando la más antigua de las que cuentan cumpla 24 h.
    select m.created_at + interval '24 hours' into v_libre_en from public.chat_carrera_mensajes m
     where m.athlete_id = any (v_fichas) and m.rol = 'atleta' and m.created_at > now() - interval '24 hours'
     order by m.created_at desc offset greatest(v_max - 1, 0) limit 1;
    return jsonb_build_object('resultado', 'tope', 'vuelve_a', v_libre_en);
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('rol', h.rol, 'texto', h.texto) order by h.created_at, h.id), '[]'::jsonb)
    into v_historial
    from (select m.rol, m.texto, m.created_at, m.id from public.chat_carrera_mensajes m
           where m.informe_id = v_informe.id
           order by m.created_at desc, m.id desc limit 6) h;

  insert into public.chat_carrera_mensajes (informe_id, athlete_id, rol, texto)
  values (v_informe.id, v_informe.athlete_id, 'atleta', v_texto)
  returning id into v_id;

  return jsonb_build_object('resultado', 'ok', 'pregunta_id', v_id,
                            'restantes', greatest(v_max - v_hechas - 1, 0), 'historial', v_historial);
end $$;

revoke all on function public.chat_carrera_preguntar(uuid, text) from public, anon;
grant execute on function public.chat_carrera_preguntar(uuid, text) to authenticated, service_role;

-- EL SERVIDOR DE NEXO, con el secreto: la respuesta a UNA pregunta (la que
-- devolvió `chat_carrera_preguntar`). Devuelve su id, o null si la pregunta no
-- existe o ya tenía respuesta (no escribe nada). El informe y el atleta salen
-- de la pregunta, no de quien llama.
create or replace function public.chat_carrera_responder(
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
  v_p public.chat_carrera_mensajes%rowtype;
  v_id uuid;
begin
  perform private.assert_webhook_secret('preparar_carrera', p_secreto);
  select * into v_p from public.chat_carrera_mensajes m where m.id = p_pregunta_id and m.rol = 'atleta';
  if not found then
    return null;
  end if;
  insert into public.chat_carrera_mensajes
    (informe_id, athlete_id, rol, texto, responde_a, citas, herramientas, rechazo, modelo, coste_usd)
  values (v_p.informe_id, v_p.athlete_id, 'asistente', p_texto, v_p.id,
          coalesce(p_citas, '[]'::jsonb), coalesce(p_herramientas, '[]'::jsonb),
          p_rechazo, p_modelo, p_coste_usd)
  on conflict (responde_a) where responde_a is not null do nothing
  returning id into v_id;
  return v_id;
end $$;

revoke all on function public.chat_carrera_responder(text, uuid, text, jsonb, jsonb, text, text, numeric) from public;
grant execute on function public.chat_carrera_responder(text, uuid, text, jsonb, jsonb, text, text, numeric) to anon, authenticated, service_role;

commit;
