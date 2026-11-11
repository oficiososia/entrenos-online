-- =============================================================================
-- EL CHAT DEL GRUPO (11-nov-2026) · la base
-- =============================================================================
--
-- Spec: docs/specs/grupo-chat/DISENO.md (decisiones del dueño del 11-nov).
-- SIN APLICAR al escribirla: la pega el dueño en el editor de Supabase. Copia
-- idéntica en docs/entregables/aplicar-en-supabase/15-grupo-chat.sql.
-- Probada sobre PGlite: lib/grupo-chat/migracion-grupo-chat.test.ts.
--
-- QUÉ
--   · fn_mis_grupos_ids() / fn_mis_grupos_gestionados_ids(): la RLS rápida
--     (hermanas de fn_mis_atletas_ids), evaluadas UNA vez por consulta.
--   · Tablas (RLS; SIN escritura directa: todo por las RPC):
--       grupo_chat_mensajes  — el chat (texto o aviso del sistema)
--       grupo_chat_lecturas  — hasta dónde leyó cada uno (no leídos, «leído por»)
--       grupo_citas          — horario fijo y quedadas (UN concepto)
--       grupo_citas_excepciones — «el jueves 14 no hay piscina» sin tocar la regla
--       private.grupo_fotos_por_quitar — fotos del chat que hay que quitar de Storage
--   · Columnas: athlete_group_members.chat_silenciado_{hasta,por,desde} (el
--     silencio que pone el ENTRENADOR) y grupo_social_ajustes.chat_avisos (la
--     preferencia del ATLETA: todo · entrenador · nada).
--   · grupo_avisos_enviados.motivo admite 'chat' (el agrupado de 30 min).
--   · Storage `grupo-adjuntos`: un miembro sube a <group_id>/chat/…; las fotos
--     en la cola de quitar las puede quitar el cron (rol anon) — solo esas.
--   · Realtime: grupo_chat_mensajes entra en la publicación supabase_realtime.
--   · EL TABLÓN SE FUNDE (D1): cada entrada pasa a ser un mensaje del entrenador
--     (fijada si lo estaba, como mucho 3 por grupo; la foto conserva su ruta) y
--     se RETIRAN grupo_tablon, grupo_tablon_{leer,publicar,fijar,borrar} y
--     grupo_push_destinos_grupo (solo los usaba el tablón). Esos drop son a
--     propósito y solo de objetos del tablón. El tablón no tenía aplausos ni
--     comentarios (grupo_aplausos/grupo_comentarios solo admiten sesión,
--     actividad o insignia): no hay nada más que migrar.
--
-- DECISIONES DEL DUEÑO (11-nov) QUE FIJA LA BASE
--   · Menores de 16 (private.grupo_es_menor): leen y reciben avisos, NO escriben.
--   · Push de compañeros agrupado: como mucho uno cada 30 min por grupo y
--     destinatario, y solo a quien tiene chat_avisos = 'todo'.
--   · Conservación (la ejecuta el cron RGPD con su secreto `rgpd_purga`,
--     fechas de corte desde lib/rgpd/plazos.ts): mensajes 12 meses, fotos
--     90 días, avisos del sistema 90 días, grupo_avisos_enviados 90 días.
--
-- PRIVACIDAD: el chat solo nombra con private.grupo_nombre_visible («Ana G.»).
-- Ni email, ni teléfono, ni foto de perfil, ni datos de salud. Un logro solo
-- entra si su dueño comparte insignias y no es menor (lo comprueba la base).
--
-- DEPENDE DE (en producción): 20261101160000_grupo_social (grupo_social_ajustes,
-- grupo_avisos_enviados, grupo_tablon, bucket grupo-adjuntos, private.grupo_*),
-- 20261108160000 (fn_mis_atletas_ids), 20261109130000 (CHECK de motivos),
-- private.assert_webhook_secret con los secretos grupo_cron y rgpd_purga.
--
-- VUELTA ATRÁS (a mano): quitar las funciones grupo_chat_*, grupo_citas_*,
-- grupo_push_destinos_chat, fn_mis_grupos_ids, fn_mis_grupos_gestionados_ids,
-- fn_grupo_foto_por_quitar; las tablas de arriba; las columnas chat_*; las dos
-- policies nuevas de storage. El tablón se recupera re-pegando su sección de
-- 20261101160000 (las filas viven ya como mensajes fijados).
-- =============================================================================

begin;

create schema if not exists private;

-- ---------------------------------------------------------------------------
-- 1) La RLS rápida
-- ---------------------------------------------------------------------------

create or replace function public.fn_mis_grupos_ids()
returns uuid[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(array_agg(m.group_id), '{}'::uuid[])
    from athlete_group_members m
    join athletes a on a.id = m.athlete_id
   where a.user_id = (select auth.uid());
$$;

create or replace function public.fn_mis_grupos_gestionados_ids()
returns uuid[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(array_agg(g.id), '{}'::uuid[])
    from athlete_groups g
   where g.coach_id = (select auth.uid());
$$;

revoke all on function public.fn_mis_grupos_ids() from public, anon;
revoke all on function public.fn_mis_grupos_gestionados_ids() from public, anon;
grant execute on function public.fn_mis_grupos_ids() to authenticated, service_role;
grant execute on function public.fn_mis_grupos_gestionados_ids() to authenticated, service_role;

comment on function public.fn_mis_grupos_ids() is
  'Los grupos del atleta con sesión, en un array (una vez por consulta en una policy: group_id = any ((select fn_mis_grupos_ids())::uuid[])).';
comment on function public.fn_mis_grupos_gestionados_ids() is
  'Los grupos del entrenador con sesión, en un array (patrón de fn_mis_atletas_gestionados_ids).';

-- ---------------------------------------------------------------------------
-- 2) Columnas en tablas que ya existen (sin conceptos nuevos)
-- ---------------------------------------------------------------------------

alter table public.athlete_group_members add column if not exists chat_silenciado_hasta timestamptz;
alter table public.athlete_group_members add column if not exists chat_silenciado_desde timestamptz;
alter table public.athlete_group_members add column if not exists chat_silenciado_por uuid;

comment on column public.athlete_group_members.chat_silenciado_hasta is
  'El ENTRENADOR pausa los mensajes de este miembro en el chat del grupo hasta esta fecha (''infinity'' = hasta que lo quite; NULL = puede escribir). Lo escribe grupo_chat_silenciar.';

alter table public.grupo_social_ajustes add column if not exists chat_avisos text not null default 'todo';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'grupo_social_ajustes_chat_avisos_valido') then
    alter table public.grupo_social_ajustes add constraint grupo_social_ajustes_chat_avisos_valido
      check (chat_avisos in ('todo', 'entrenador', 'nada'));
  end if;
end;
$$;

comment on column public.grupo_social_ajustes.chat_avisos is
  'Avisos push del chat del grupo que quiere el ATLETA: todo (también compañeros, agrupados) · entrenador (sus mensajes y los avisos del sistema) · nada. Sin fila = todo. Lo escribe grupo_chat_guardar_avisos.';

alter table public.grupo_avisos_enviados drop constraint if exists grupo_avisos_enviados_motivo_check;
alter table public.grupo_avisos_enviados add constraint grupo_avisos_enviados_motivo_check
  check (motivo in ('aplauso', 'comentario', 'meta_mes', 'record_grupo', 'empujon_mes', 'cierre_mes', 'chat'));

create index if not exists grupo_avisos_enviados_enviado on public.grupo_avisos_enviados (enviado_en);

-- ---------------------------------------------------------------------------
-- 3) Tablas
-- ---------------------------------------------------------------------------

create table if not exists public.grupo_citas (
  id              uuid primary key default gen_random_uuid(),
  group_id        uuid not null references public.athlete_groups(id) on delete cascade,
  creado_por      uuid references auth.users(id) on delete set null,
  tipo            text not null check (tipo in ('horario', 'quedada')),
  titulo          text not null check (char_length(btrim(titulo)) between 1 and 80),
  deporte         text not null check (deporte in ('natacion', 'ciclismo', 'carrera', 'aguas_abiertas', 'fuerza', 'otro')),
  dias_semana     smallint[],
  fecha           date,
  hora            time not null,
  duracion_min    smallint not null default 60 check (duracion_min between 10 and 600),
  vigente_desde   date,
  vigente_hasta   date,
  lugar_nombre    text not null default '' check (char_length(lugar_nombre) <= 120),
  lugar_lat       numeric(5, 2) check (lugar_lat is null or lugar_lat between -90 and 90),
  lugar_lon       numeric(5, 2) check (lugar_lon is null or lugar_lon between -180 and 180),
  al_aire_libre   boolean not null default false,
  nota            text not null default '' check (char_length(nota) <= 500),
  recordar        text not null default 'vispera' check (recordar in ('vispera', 'no')),
  cancelada_en    timestamptz,
  creada_en       timestamptz not null default now(),
  actualizada_en  timestamptz not null default now(),
  check ((lugar_lat is null) = (lugar_lon is null)),
  check (
    (tipo = 'horario' and fecha is null and dias_semana is not null
       and array_length(dias_semana, 1) between 1 and 7 and dias_semana <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[]
       and (vigente_hasta is null or vigente_desde is null or vigente_hasta >= vigente_desde))
    or (tipo = 'quedada' and fecha is not null and dias_semana is null and vigente_desde is null and vigente_hasta is null)
  )
);

comment on table public.grupo_citas is
  'Cuándo y dónde se ve el grupo: el HORARIO fijo (dias_semana ISO 1=lunes, hora de Madrid, vigencia) y las QUEDADAS puntuales (fecha). Social: NO alimenta la disponibilidad del motor (decisión D6 del 11-nov). La lee el grupo; la escribe su entrenador por grupo_citas_guardar / _cancelar / _mover, que publican a la vez su aviso en el chat. Coordenadas redondeadas a 2 decimales (~1 km).';

create index if not exists grupo_citas_grupo on public.grupo_citas (group_id) where cancelada_en is null;

create table if not exists public.grupo_citas_excepciones (
  cita_id         uuid not null references public.grupo_citas(id) on delete cascade,
  fecha           date not null,
  estado          text not null check (estado in ('cancelada', 'movida')),
  nueva_hora      time,
  nuevo_lugar     text check (nuevo_lugar is null or char_length(nuevo_lugar) <= 120),
  nota            text not null default '' check (char_length(nota) <= 300),
  creada_en       timestamptz not null default now(),
  primary key (cita_id, fecha),
  check (estado = 'cancelada' or nueva_hora is not null or nuevo_lugar is not null)
);

comment on table public.grupo_citas_excepciones is
  'Una ocurrencia de un horario (o la quedada) cancelada o movida sin tocar la regla. La escriben grupo_citas_cancelar / grupo_citas_mover.';

create table if not exists public.grupo_chat_mensajes (
  id               uuid primary key default gen_random_uuid(),
  group_id         uuid not null references public.athlete_groups(id) on delete cascade,
  tipo             text not null check (tipo in ('texto', 'sistema')),
  autor_user_id    uuid references auth.users(id) on delete cascade,
  autor_athlete_id uuid references public.athletes(id) on delete cascade,
  cuerpo           text not null default '',
  sistema_clave    text check (sistema_clave is null or sistema_clave in (
                     'recordatorio', 'cita_nueva', 'cita_cambiada', 'cita_cancelada',
                     'tiempo_adverso', 'logro_insignia', 'logro_meta', 'silencio')),
  sistema_datos    jsonb not null default '{}'::jsonb check (octet_length(sistema_datos::text) <= 1000),
  solo_para_athlete_id uuid references public.athletes(id) on delete cascade,
  cita_id          uuid references public.grupo_citas(id) on delete set null,
  respuesta_a      uuid references public.grupo_chat_mensajes(id) on delete set null,
  adjunto_path     text,
  adjunto_mime     text,
  adjunto_bytes    integer,
  foto_caducada    boolean not null default false,
  fijado_en        timestamptz,
  fijado_por       uuid,
  creado_en        timestamptz not null default now(),
  borrado_en       timestamptz,
  borrado_por      uuid,
  avisado_en       timestamptz,
  clave_unica      text unique check (clave_unica is null or char_length(clave_unica) <= 200),
  check (
    (adjunto_path is null and adjunto_mime is null and adjunto_bytes is null)
    or (
      adjunto_path is not null and adjunto_mime in ('image/jpeg', 'image/png', 'image/webp')
      and adjunto_bytes between 1 and 2097152
      and split_part(adjunto_path, '/', 1) = group_id::text
      and char_length(adjunto_path) <= 200
    )
  ),
  check (
    (tipo = 'texto' and sistema_clave is null and autor_user_id is not null
       and (
         (borrado_en is not null and cuerpo = '' and adjunto_path is null)
         or (borrado_en is null and char_length(cuerpo) <= 2000
             and (char_length(btrim(cuerpo)) >= 1 or adjunto_path is not null or foto_caducada))
       ))
    or (tipo = 'sistema' and sistema_clave is not null and autor_user_id is null and autor_athlete_id is null
        and char_length(cuerpo) between 1 and 500 and adjunto_path is null)
  )
);

comment on table public.grupo_chat_mensajes is
  'El chat del grupo (spec docs/specs/grupo-chat/DISENO.md). tipo texto: lo escribe un miembro (autor_athlete_id) o su entrenador (autor_athlete_id NULL); tipo sistema: avisos (recordatorio, cambios de cita, tiempo adverso, logros, silencio) con su clave_unica para que el cron no duplique. solo_para_athlete_id: un aviso que solo ven ese atleta y el entrenador (el silencio). Borrado LÓGICO (texto vaciado y foto a la cola): Realtime lo entrega como UPDATE. Fijados (anuncios, el tablón fundido): como mucho 3 por grupo. Se escribe SOLO por las RPC grupo_chat_*. Conservación: lib/rgpd/plazos.ts.';

create index if not exists grupo_chat_mensajes_pagina on public.grupo_chat_mensajes (group_id, creado_en desc, id desc);
create index if not exists grupo_chat_mensajes_fijados on public.grupo_chat_mensajes (group_id) where fijado_en is not null;
create index if not exists grupo_chat_mensajes_autor on public.grupo_chat_mensajes (autor_athlete_id) where autor_athlete_id is not null;
create index if not exists grupo_chat_mensajes_fotos on public.grupo_chat_mensajes (creado_en) where adjunto_path is not null;
create index if not exists grupo_chat_mensajes_creado on public.grupo_chat_mensajes (creado_en);

create table if not exists public.grupo_chat_lecturas (
  group_id    uuid not null references public.athlete_groups(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  leido_hasta timestamptz not null default now(),
  primary key (group_id, user_id)
);

comment on table public.grupo_chat_lecturas is
  'Hasta dónde leyó cada persona el chat de un grupo: no leídos y «leído por N de M» (solo lo ve el entrenador, sin nombres). Lo escribe grupo_chat_marcar_leido.';

create table if not exists private.grupo_fotos_por_quitar (
  path        text primary key,
  encolada_en timestamptz not null default now()
);

revoke all on private.grupo_fotos_por_quitar from public, anon, authenticated;

comment on table private.grupo_fotos_por_quitar is
  'Fotos del chat del grupo (bucket grupo-adjuntos) que ya no tienen mensaje: borrado, foto caducada a los 90 días, mensaje purgado o atleta borrado. Las encola un disparador; las quita el cron RGPD por la API de Storage (policy de abajo) y la fila se va sola cuando el objeto ya no está.';

-- La cola se llena SOLA: cualquier camino que suelte una foto (RPC, purga,
-- cascada de un atleta o de un grupo) pasa por aquí.
create or replace function private.grupo_chat_encolar_foto()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if old.adjunto_path is not null
     and (tg_op = 'DELETE' or new.adjunto_path is distinct from old.adjunto_path) then
    insert into private.grupo_fotos_por_quitar (path) values (old.adjunto_path)
    on conflict (path) do nothing;
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists grupo_chat_mensajes_foto on public.grupo_chat_mensajes;
create trigger grupo_chat_mensajes_foto
  after update of adjunto_path or delete on public.grupo_chat_mensajes
  for each row execute function private.grupo_chat_encolar_foto();

-- ---------------------------------------------------------------------------
-- 4) RLS: se LEE directamente (Realtime la necesita); NO se escribe
-- ---------------------------------------------------------------------------

alter table public.grupo_chat_mensajes enable row level security;
alter table public.grupo_chat_lecturas enable row level security;
alter table public.grupo_citas enable row level security;
alter table public.grupo_citas_excepciones enable row level security;

revoke all on table public.grupo_chat_mensajes from anon, authenticated;
revoke all on table public.grupo_chat_lecturas from anon, authenticated;
revoke all on table public.grupo_citas from anon, authenticated;
revoke all on table public.grupo_citas_excepciones from anon, authenticated;

grant select on table public.grupo_chat_mensajes to authenticated;
grant select on table public.grupo_chat_lecturas to authenticated;
grant select on table public.grupo_citas to authenticated;
grant select on table public.grupo_citas_excepciones to authenticated;

drop policy if exists grupo_chat_mensajes_leer on public.grupo_chat_mensajes;
create policy grupo_chat_mensajes_leer on public.grupo_chat_mensajes
  for select to authenticated
  using (
    group_id = any ((select public.fn_mis_grupos_gestionados_ids())::uuid[])
    or (
      group_id = any ((select public.fn_mis_grupos_ids())::uuid[])
      and (solo_para_athlete_id is null or solo_para_athlete_id = any ((select public.fn_mis_atletas_ids())::uuid[]))
    )
  );

drop policy if exists grupo_chat_lecturas_leer on public.grupo_chat_lecturas;
create policy grupo_chat_lecturas_leer on public.grupo_chat_lecturas
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists grupo_citas_leer on public.grupo_citas;
create policy grupo_citas_leer on public.grupo_citas
  for select to authenticated
  using (
    group_id = any ((select public.fn_mis_grupos_gestionados_ids())::uuid[])
    or group_id = any ((select public.fn_mis_grupos_ids())::uuid[])
  );

drop policy if exists grupo_citas_excepciones_leer on public.grupo_citas_excepciones;
create policy grupo_citas_excepciones_leer on public.grupo_citas_excepciones
  for select to authenticated
  using (
    exists (
      select 1 from public.grupo_citas c
       where c.id = cita_id
         and (c.group_id = any ((select public.fn_mis_grupos_gestionados_ids())::uuid[])
              or c.group_id = any ((select public.fn_mis_grupos_ids())::uuid[]))
    )
  );

-- ---------------------------------------------------------------------------
-- 5) Storage: el miembro sube a <group_id>/chat/; el cron quita la cola
-- ---------------------------------------------------------------------------

create or replace function public.fn_grupo_foto_por_quitar(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from private.grupo_fotos_por_quitar q where q.path = p_name);
$$;

comment on function public.fn_grupo_foto_por_quitar(text) is
  'true si la foto del chat está en la cola de quitar (ya no la enseña ningún mensaje). Para las policies de storage: el cron la quita con la clave anon y nadie más la puede pedir por otra vía.';

revoke all on function public.fn_grupo_foto_por_quitar(text) from public;
grant execute on function public.fn_grupo_foto_por_quitar(text) to anon, authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'grupo_adjuntos_insert_miembro') then
    create policy grupo_adjuntos_insert_miembro on storage.objects
      for insert to authenticated
      with check (
        bucket_id = 'grupo-adjuntos'
        and public.fn_grupo_path_group(name) = any ((select public.fn_mis_grupos_ids())::uuid[])
        and (storage.foldername(name))[2] = 'chat'
      );
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'grupo_adjuntos_quitar_cola') then
    create policy grupo_adjuntos_quitar_cola on storage.objects
      for delete to anon, authenticated
      using (bucket_id = 'grupo-adjuntos' and public.fn_grupo_foto_por_quitar(name));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'grupo_adjuntos_ver_cola') then
    create policy grupo_adjuntos_ver_cola on storage.objects
      for select to anon
      using (bucket_id = 'grupo-adjuntos' and public.fn_grupo_foto_por_quitar(name));
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6) Ayudantes privados
-- ---------------------------------------------------------------------------

-- QUIÉN ESCRIBE O LEE: el entrenador del grupo pedido, o un atleta miembro
-- (su grupo, o el pedido si es el suyo). Lanza 42501 si no es ninguno.
create or replace function private.grupo_chat_quien(p_group_id uuid)
returns table (
  group_id       uuid,
  es_entrenador  boolean,
  athlete_id     uuid,
  es_menor       boolean,
  silenciado_hasta timestamptz
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
#variable_conflict use_column
begin
  if auth.uid() is null then
    raise exception 'grupo_chat: sin_sesion' using errcode = '42501';
  end if;
  if p_group_id is not null and p_group_id = any (public.fn_mis_grupos_gestionados_ids()) then
    return query select p_group_id, true, null::uuid, false, null::timestamptz;
    return;
  end if;
  return query
    select m.group_id, false, a.id, private.grupo_es_menor(a.birthdate),
           case when m.chat_silenciado_hasta > now() then m.chat_silenciado_hasta end
      from public.athletes a
      join public.athlete_group_members m on m.athlete_id = a.id
     where a.user_id = auth.uid()
       and a.is_active
       and (p_group_id is null or m.group_id = p_group_id)
     order by m.added_at, a.id
     limit 1;
  if not found then
    raise exception 'grupo_chat: sin_grupo' using errcode = '42501';
  end if;
end;
$$;

-- Primera línea recortada de un texto, para citar una respuesta.
create or replace function private.grupo_chat_extracto(p_texto text)
returns text
language sql
immutable
set search_path = pg_catalog
as $$
  select case when char_length(t) > 90 then left(t, 89) || '…' else t end
    from (select btrim(regexp_replace(coalesce(p_texto, ''), '\s+', ' ', 'g')) as t) s;
$$;

-- El nombre visible del entrenador de un grupo (perfil o «Entrenador»).
create or replace function private.grupo_chat_nombre_entrenador(p_group_id uuid)
returns text
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select coalesce(nullif(btrim(pr.display_name), ''), 'Entrenador')
    from public.athlete_groups g
    left join public.profiles pr on pr.id = g.coach_id
   where g.id = p_group_id;
$$;

-- ---------------------------------------------------------------------------
-- 7) EL TABLÓN SE FUNDE EN EL CHAT (D1)
-- ---------------------------------------------------------------------------
-- Cada entrada del tablón pasa a ser un mensaje del entrenador con su fecha y
-- su foto (misma ruta del bucket: no se mueve ningún fichero). Fijadas: las 3
-- más recientes de cada grupo (el tope del chat). Idempotente: la clave_unica
-- `tablon:<id>` evita duplicar si se pega dos veces. Luego se retira el tablón.

do $$
begin
  if to_regclass('public.grupo_tablon') is not null then
    execute $mig$
      insert into public.grupo_chat_mensajes
        (group_id, tipo, autor_user_id, autor_athlete_id, cuerpo, adjunto_path, adjunto_mime, adjunto_bytes,
         fijado_en, fijado_por, creado_en, clave_unica)
      select t.group_id, 'texto', t.coach_id, null, t.cuerpo,
             case when t.adjunto_mime in ('image/jpeg', 'image/png', 'image/webp') and t.adjunto_bytes <= 2097152 then t.adjunto_path end,
             case when t.adjunto_mime in ('image/jpeg', 'image/png', 'image/webp') and t.adjunto_bytes <= 2097152 then t.adjunto_mime end,
             case when t.adjunto_mime in ('image/jpeg', 'image/png', 'image/webp') and t.adjunto_bytes <= 2097152 then t.adjunto_bytes end,
             case when t.fijado and t.puesto <= 3 then t.creado_en end,
             case when t.fijado and t.puesto <= 3 then t.coach_id end,
             t.creado_en, 'tablon:' || t.id::text
        from (
          select x.*, row_number() over (partition by x.group_id, x.fijado order by x.creado_en desc) as puesto
            from public.grupo_tablon x
        ) t
       where char_length(btrim(t.cuerpo)) >= 1
          or (t.adjunto_mime in ('image/jpeg', 'image/png', 'image/webp') and t.adjunto_bytes <= 2097152)
      on conflict (clave_unica) do nothing
    $mig$;
  end if;
end;
$$;

drop function if exists public.grupo_tablon_leer(uuid, integer);
drop function if exists public.grupo_tablon_publicar(uuid, text, text, text, integer, boolean);
drop function if exists public.grupo_tablon_fijar(uuid, boolean);
drop function if exists public.grupo_tablon_borrar(uuid);
drop function if exists public.grupo_push_destinos_grupo(uuid);
drop table if exists public.grupo_tablon;

-- ---------------------------------------------------------------------------
-- 8) RPC · el chat
-- ---------------------------------------------------------------------------

create or replace function public.grupo_chat_contexto(p_group_id uuid default null)
returns table (
  group_id          uuid,
  nombre            text,
  es_entrenador     boolean,
  athlete_id        uuid,
  es_menor          boolean,
  silenciado_hasta  timestamptz,
  chat_avisos       text,
  miembros          integer,
  entrenador_nombre text
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
#variable_conflict use_column
declare
  v record;
begin
  select * into v from private.grupo_chat_quien(p_group_id);
  return query
    select v.group_id, g.name, v.es_entrenador, v.athlete_id, v.es_menor, v.silenciado_hasta,
           case when v.athlete_id is null then null
                else coalesce((select s.chat_avisos from public.grupo_social_ajustes s where s.athlete_id = v.athlete_id), 'todo') end,
           (select count(*)::integer from public.athlete_group_members m join public.athletes a on a.id = m.athlete_id
             where m.group_id = v.group_id and a.is_active),
           private.grupo_chat_nombre_entrenador(v.group_id)
      from public.athlete_groups g
     where g.id = v.group_id;
end;
$$;

comment on function public.grupo_chat_contexto(uuid) is
  'Quién mira el chat y desde qué grupo: nombre del grupo, si es su entrenador, si es menor (solo lee), si está silenciado y hasta cuándo, sus avisos, cuántos miembros y el nombre del entrenador. Atleta: p_group_id NULL = el suyo. Lanza 42501 sin_sesion / sin_grupo.';

create or replace function public.grupo_chat_leer(
  p_group_id uuid default null,
  p_antes    timestamptz default null,
  p_limite   integer default 50
)
returns table (
  id               uuid,
  group_id         uuid,
  tipo             text,
  autor_athlete_id uuid,
  autor_nombre     text,
  autor_es_entrenador boolean,
  es_mio           boolean,
  cuerpo           text,
  sistema_clave    text,
  sistema_datos    jsonb,
  cita_id          uuid,
  respuesta_a      uuid,
  respuesta_autor  text,
  respuesta_extracto text,
  adjunto_path     text,
  adjunto_mime     text,
  foto_caducada    boolean,
  fijado_en        timestamptz,
  creado_en        timestamptz,
  borrado_en       timestamptz,
  borrado_por_entrenador boolean
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
#variable_conflict use_column
declare
  v record;
  v_coach uuid;
  v_mis uuid[] := public.fn_mis_atletas_ids();
begin
  select * into v from private.grupo_chat_quien(p_group_id);
  select g.coach_id into v_coach from public.athlete_groups g where g.id = v.group_id;
  return query
    select m.id, m.group_id, m.tipo, m.autor_athlete_id,
           case when m.tipo = 'sistema' then null
                when m.autor_athlete_id is null then private.grupo_chat_nombre_entrenador(m.group_id)
                else private.grupo_nombre_visible(a.first_name, a.last_name) end,
           (m.tipo = 'texto' and m.autor_athlete_id is null),
           (m.autor_user_id = auth.uid()),
           m.cuerpo, m.sistema_clave, m.sistema_datos, m.cita_id, m.respuesta_a,
           case when r.id is null then null
                when r.autor_athlete_id is null then private.grupo_chat_nombre_entrenador(r.group_id)
                else private.grupo_nombre_visible(ra.first_name, ra.last_name) end,
           case when r.id is null then null
                when r.borrado_en is not null then ''
                else private.grupo_chat_extracto(r.cuerpo) end,
           m.adjunto_path, m.adjunto_mime, m.foto_caducada, m.fijado_en, m.creado_en, m.borrado_en,
           (m.borrado_en is not null and m.borrado_por = v_coach and m.autor_user_id is distinct from v_coach)
      from public.grupo_chat_mensajes m
      left join public.athletes a on a.id = m.autor_athlete_id
      left join public.grupo_chat_mensajes r on r.id = m.respuesta_a
      left join public.athletes ra on ra.id = r.autor_athlete_id
     where m.group_id = v.group_id
       and (v.es_entrenador or m.solo_para_athlete_id is null or m.solo_para_athlete_id = any (v_mis))
       and (p_antes is null or m.creado_en < p_antes)
     order by m.creado_en desc, m.id desc
     limit least(greatest(coalesce(p_limite, 50), 1), 100);
end;
$$;

comment on function public.grupo_chat_leer(uuid, timestamptz, integer) is
  'Una página del chat del grupo, de lo último hacia atrás (p_antes = creado_en del más antiguo que ya tiene). Nombres con grupo_nombre_visible; un borrado sale con cuerpo vacío y si lo borró el entrenador. Miembro o su entrenador.';

create or replace function public.grupo_chat_fijados(p_group_id uuid default null)
returns table (id uuid, cuerpo text, adjunto_path text, adjunto_mime text, fijado_en timestamptz, creado_en timestamptz, autor_nombre text)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
#variable_conflict use_column
declare
  v record;
begin
  select * into v from private.grupo_chat_quien(p_group_id);
  return query
    select m.id, m.cuerpo, m.adjunto_path, m.adjunto_mime, m.fijado_en, m.creado_en,
           private.grupo_chat_nombre_entrenador(m.group_id)
      from public.grupo_chat_mensajes m
     where m.group_id = v.group_id and m.fijado_en is not null and m.borrado_en is null
     order by m.fijado_en desc
     limit 3;
end;
$$;

comment on function public.grupo_chat_fijados(uuid) is
  'Los anuncios fijados del chat (lo que era el tablón): como mucho 3, lo último primero. La tarjeta de «Grupo» en Nexo y la pestaña Comunidad los leen de aquí: una sola fila, dos sitios.';

create or replace function public.grupo_chat_enviar(
  p_group_id      uuid,
  p_cuerpo        text,
  p_adjunto_path  text    default null,
  p_adjunto_mime  text    default null,
  p_adjunto_bytes integer default null,
  p_respuesta_a   uuid    default null,
  p_fijar         boolean default false
)
returns uuid
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  v record;
  v_cuerpo text := btrim(coalesce(p_cuerpo, ''));
  v_id uuid;
begin
  select * into v from private.grupo_chat_quien(p_group_id);
  if not v.es_entrenador then
    if v.es_menor then
      raise exception 'grupo_chat: menor_solo_lee' using errcode = '42501';
    end if;
    if v.silenciado_hasta is not null then
      raise exception 'grupo_chat: silenciado' using errcode = '42501';
    end if;
    if coalesce(p_fijar, false) then
      raise exception 'grupo_chat: solo_entrenador' using errcode = '42501';
    end if;
  end if;
  if char_length(v_cuerpo) > 2000 or (char_length(v_cuerpo) < 1 and p_adjunto_path is null) then
    raise exception 'grupo_chat: texto_no_valido' using errcode = '22023';
  end if;
  if (select count(*) from public.grupo_chat_mensajes m
       where m.autor_user_id = auth.uid() and m.creado_en > now() - interval '1 minute') >= 20 then
    raise exception 'grupo_chat: demasiados' using errcode = '54000';
  end if;
  if p_adjunto_path is not null then
    if split_part(p_adjunto_path, '/', 1) <> v.group_id::text
       or split_part(p_adjunto_path, '/', 2) <> 'chat'
       or p_adjunto_mime not in ('image/jpeg', 'image/png', 'image/webp')
       or p_adjunto_bytes is null or p_adjunto_bytes not between 1 and 2097152 then
      raise exception 'grupo_chat: adjunto_no_valido' using errcode = '22023';
    end if;
    if not exists (select 1 from storage.objects o where o.bucket_id = 'grupo-adjuntos' and o.name = p_adjunto_path) then
      raise exception 'grupo_chat: adjunto_no_subido' using errcode = '22023';
    end if;
  end if;
  if p_respuesta_a is not null
     and not exists (select 1 from public.grupo_chat_mensajes r where r.id = p_respuesta_a and r.group_id = v.group_id) then
    raise exception 'grupo_chat: respuesta_no_valida' using errcode = '22023';
  end if;
  if coalesce(p_fijar, false)
     and (select count(*) from public.grupo_chat_mensajes f where f.group_id = v.group_id and f.fijado_en is not null and f.borrado_en is null) >= 3 then
    raise exception 'grupo_chat: demasiados_fijados' using errcode = '22023';
  end if;

  insert into public.grupo_chat_mensajes
    (group_id, tipo, autor_user_id, autor_athlete_id, cuerpo, adjunto_path, adjunto_mime, adjunto_bytes, respuesta_a, fijado_en, fijado_por)
  values (v.group_id, 'texto', auth.uid(), v.athlete_id, v_cuerpo, p_adjunto_path, p_adjunto_mime, p_adjunto_bytes, p_respuesta_a,
          case when coalesce(p_fijar, false) then now() end,
          case when coalesce(p_fijar, false) then auth.uid() end)
  returning id into v_id;

  -- Quien escribe ha leído hasta aquí.
  insert into public.grupo_chat_lecturas (group_id, user_id, leido_hasta) values (v.group_id, auth.uid(), now())
  on conflict (group_id, user_id) do update set leido_hasta = greatest(grupo_chat_lecturas.leido_hasta, excluded.leido_hasta);
  return v_id;
end;
$$;

comment on function public.grupo_chat_enviar(uuid, text, text, text, integer, uuid, boolean) is
  'Escribe en el chat del grupo: un miembro (no menor, no silenciado) o su entrenador (que además puede fijarlo como anuncio, 3 como mucho). Texto 0..2000 (vacío solo con foto, ya subida a grupo-adjuntos/<group_id>/chat/…, ≤ 2 MB). Tope: 20 mensajes por minuto. Devuelve el id; después la app pide los destinos push con grupo_push_destinos_chat.';

create or replace function public.grupo_chat_borrar(p_id uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  n integer;
begin
  update public.grupo_chat_mensajes m
     set cuerpo = '', adjunto_path = null, adjunto_mime = null, adjunto_bytes = null,
         fijado_en = null, fijado_por = null, borrado_en = now(), borrado_por = auth.uid()
   where m.id = p_id
     and m.tipo = 'texto'
     and m.borrado_en is null
     and (m.autor_user_id = auth.uid() or m.group_id = any (public.fn_mis_grupos_gestionados_ids()));
  get diagnostics n = row_count;
  if n = 0 then
    -- El entrenador también puede quitar un aviso del sistema (p. ej. uno equivocado).
    delete from public.grupo_chat_mensajes m
     where m.id = p_id and m.tipo = 'sistema' and m.group_id = any (public.fn_mis_grupos_gestionados_ids());
    get diagnostics n = row_count;
  end if;
  if n = 0 then
    raise exception 'grupo_chat: no_se_puede_borrar' using errcode = '42501';
  end if;
  return true;
end;
$$;

comment on function public.grupo_chat_borrar(uuid) is
  'Borra un mensaje: su autor o el entrenador del grupo (moderación). Borrado lógico (texto vaciado; la foto pasa a la cola de quitar por su disparador). Un aviso del sistema solo lo quita el entrenador, y se borra de verdad.';

create or replace function public.grupo_chat_fijar(p_id uuid, p_fijado boolean)
returns boolean
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  v_group uuid;
begin
  select m.group_id into v_group from public.grupo_chat_mensajes m
   where m.id = p_id and m.tipo = 'texto' and m.borrado_en is null
     and m.group_id = any (public.fn_mis_grupos_gestionados_ids());
  if v_group is null then
    raise exception 'grupo_chat: solo_entrenador' using errcode = '42501';
  end if;
  if coalesce(p_fijado, false)
     and (select count(*) from public.grupo_chat_mensajes f
           where f.group_id = v_group and f.fijado_en is not null and f.borrado_en is null and f.id <> p_id) >= 3 then
    raise exception 'grupo_chat: demasiados_fijados' using errcode = '22023';
  end if;
  update public.grupo_chat_mensajes m
     set fijado_en = case when coalesce(p_fijado, false) then coalesce(m.fijado_en, now()) end,
         fijado_por = case when coalesce(p_fijado, false) then auth.uid() end
   where m.id = p_id;
  return true;
end;
$$;

comment on function public.grupo_chat_fijar(uuid, boolean) is 'ENTRENADOR del grupo. Fija (anuncio, 3 como mucho) o suelta un mensaje.';

create or replace function public.grupo_chat_silenciar(p_athlete_id uuid, p_hasta timestamptz)
returns boolean
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  v_group uuid;
begin
  select m.group_id into v_group from public.athlete_group_members m
   where m.athlete_id = p_athlete_id and m.group_id = any (public.fn_mis_grupos_gestionados_ids());
  if v_group is null then
    raise exception 'grupo_chat: solo_entrenador' using errcode = '42501';
  end if;
  if p_hasta is not null and p_hasta <= now() then
    raise exception 'grupo_chat: fecha_no_valida' using errcode = '22023';
  end if;
  update public.athlete_group_members m
     set chat_silenciado_hasta = p_hasta,
         chat_silenciado_desde = case when p_hasta is null then null else now() end,
         chat_silenciado_por = case when p_hasta is null then null else auth.uid() end
   where m.athlete_id = p_athlete_id;
  -- Un aviso que solo ven él y el entrenador.
  insert into public.grupo_chat_mensajes (group_id, tipo, cuerpo, sistema_clave, sistema_datos, solo_para_athlete_id)
  values (v_group, 'sistema',
          case when p_hasta is null then 'El entrenador ha vuelto a abrir tus mensajes.'
               when p_hasta = 'infinity'::timestamptz then 'El entrenador ha pausado tus mensajes hasta que lo quite.'
               else 'El entrenador ha pausado tus mensajes.' end,
          'silencio',
          jsonb_build_object('hasta', case when p_hasta is null or p_hasta = 'infinity'::timestamptz then null else p_hasta end,
                             'indefinido', p_hasta = 'infinity'::timestamptz),
          p_athlete_id);
  return true;
end;
$$;

comment on function public.grupo_chat_silenciar(uuid, timestamptz) is
  'ENTRENADOR del grupo. Pausa los mensajes de un miembro hasta p_hasta (''infinity'' = hasta que lo quite; NULL = quitar). Deja un aviso que solo ven ese atleta y el entrenador.';

create or replace function public.grupo_chat_marcar_leido(p_group_id uuid default null)
returns void
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  v record;
begin
  select * into v from private.grupo_chat_quien(p_group_id);
  insert into public.grupo_chat_lecturas (group_id, user_id, leido_hasta) values (v.group_id, auth.uid(), now())
  on conflict (group_id, user_id) do update set leido_hasta = greatest(grupo_chat_lecturas.leido_hasta, excluded.leido_hasta);
end;
$$;

comment on function public.grupo_chat_marcar_leido(uuid) is 'Quien mira ha leído el chat hasta ahora (miembro o su entrenador).';

create or replace function public.grupo_chat_no_leidos()
returns table (group_id uuid, no_leidos integer)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  with mios as (
    select unnest(public.fn_mis_grupos_gestionados_ids()) as gid, true as coach
    union
    select unnest(public.fn_mis_grupos_ids()), false
  )
  select g.gid,
         (select count(*)::integer from public.grupo_chat_mensajes m
           where m.group_id = g.gid
             and m.creado_en > coalesce(l.leido_hasta, '-infinity'::timestamptz)
             and m.autor_user_id is distinct from auth.uid()
             and m.borrado_en is null
             and (g.coach or m.solo_para_athlete_id is null or m.solo_para_athlete_id = any (public.fn_mis_atletas_ids())))
    from mios g
    left join public.grupo_chat_lecturas l on l.group_id = g.gid and l.user_id = auth.uid();
$$;

comment on function public.grupo_chat_no_leidos() is
  'No leídos por grupo de quien pregunta (el atleta: el suyo; el entrenador: los suyos). Para el punto de la barra de Nexo y la bandeja /mensajes.';

create or replace function public.grupo_chat_leido_por(p_group_id uuid, p_ids uuid[])
returns table (mensaje_id uuid, leidos integer, total integer)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
#variable_conflict use_column
begin
  if not (p_group_id = any (public.fn_mis_grupos_gestionados_ids())) then
    raise exception 'grupo_chat: solo_entrenador' using errcode = '42501';
  end if;
  return query
    with miembros as (
      select a.user_id from public.athlete_group_members m join public.athletes a on a.id = m.athlete_id
       where m.group_id = p_group_id and a.is_active and a.user_id is not null
    )
    select x.id,
           (select count(*)::integer from miembros mi join public.grupo_chat_lecturas l
              on l.user_id = mi.user_id and l.group_id = p_group_id and l.leido_hasta >= x.creado_en),
           (select count(*)::integer from miembros)
      from public.grupo_chat_mensajes x
     where x.group_id = p_group_id and x.id = any (coalesce(p_ids, '{}'::uuid[]));
end;
$$;

comment on function public.grupo_chat_leido_por(uuid, uuid[]) is
  'ENTRENADOR del grupo: cuántos miembros con cuenta han leído cada mensaje (sin nombres). Los atletas no ven lecturas de nadie.';

create or replace function public.grupo_chat_guardar_avisos(p_avisos text)
returns text
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  v_aid uuid;
begin
  if p_avisos is null or p_avisos not in ('todo', 'entrenador', 'nada') then
    raise exception 'grupo_chat: avisos_no_validos' using errcode = '22023';
  end if;
  select a.id into v_aid from public.athletes a
    join public.athlete_group_members m on m.athlete_id = a.id
   where a.user_id = auth.uid() order by m.added_at limit 1;
  if v_aid is null then
    raise exception 'grupo_chat: sin_grupo' using errcode = '42501';
  end if;
  insert into public.grupo_social_ajustes (athlete_id, chat_avisos) values (v_aid, p_avisos)
  on conflict (athlete_id) do update set chat_avisos = excluded.chat_avisos, actualizado_en = now();
  return p_avisos;
end;
$$;

comment on function public.grupo_chat_guardar_avisos(text) is
  'El ATLETA elige qué avisos push le manda el chat de su grupo: todo · entrenador · nada. No es un consentimiento (no toca el historial).';

-- ---------------------------------------------------------------------------
-- 9) RPC · las citas (horario y quedadas)
-- ---------------------------------------------------------------------------

create or replace function public.grupo_citas_leer(p_group_id uuid default null)
returns table (
  id uuid, group_id uuid, tipo text, titulo text, deporte text, dias_semana smallint[], fecha date, hora time,
  duracion_min smallint, vigente_desde date, vigente_hasta date, lugar_nombre text, lugar_lat numeric, lugar_lon numeric,
  al_aire_libre boolean, nota text, recordar text, excepciones jsonb
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
#variable_conflict use_column
declare
  v record;
begin
  select * into v from private.grupo_chat_quien(p_group_id);
  return query
    select c.id, c.group_id, c.tipo, c.titulo, c.deporte, c.dias_semana, c.fecha, c.hora, c.duracion_min,
           c.vigente_desde, c.vigente_hasta, c.lugar_nombre, c.lugar_lat, c.lugar_lon, c.al_aire_libre, c.nota, c.recordar,
           coalesce((
             select jsonb_agg(jsonb_build_object('fecha', e.fecha, 'estado', e.estado, 'nueva_hora', e.nueva_hora,
                                                 'nuevo_lugar', e.nuevo_lugar, 'nota', e.nota) order by e.fecha)
               from public.grupo_citas_excepciones e
              where e.cita_id = c.id and e.fecha >= (now() at time zone 'Europe/Madrid')::date - 1
           ), '[]'::jsonb)
      from public.grupo_citas c
     where c.group_id = v.group_id
       and c.cancelada_en is null
       and (c.tipo = 'horario' and (c.vigente_hasta is null or c.vigente_hasta >= (now() at time zone 'Europe/Madrid')::date)
            or c.tipo = 'quedada' and c.fecha >= (now() at time zone 'Europe/Madrid')::date - 1)
     order by c.tipo, c.fecha nulls first, c.hora;
end;
$$;

comment on function public.grupo_citas_leer(uuid) is
  'El horario fijo vigente y las quedadas desde ayer, con las excepciones que vienen. Miembro o su entrenador. La expansión en días (la próxima, las de mañana) es PURA: lib/grupo-chat/agenda.ts.';

-- El texto de un aviso de cita (corto; la pastilla del chat pone el resto).
create or replace function private.grupo_cita_resumen(c public.grupo_citas)
returns text
language sql
immutable
set search_path = pg_catalog
as $$
  select c.titulo || ' · '
         || case when c.tipo = 'quedada' then to_char(c.fecha, 'DD/MM')
                 else (select string_agg((array['L','M','X','J','V','S','D'])[d], ' ' order by d) from unnest(c.dias_semana) d) end
         || ' · ' || to_char(c.hora, 'HH24:MI')
         || case when c.lugar_nombre <> '' then ' · ' || c.lugar_nombre else '' end;
$$;

create or replace function public.grupo_citas_guardar(
  p_id            uuid,
  p_group_id      uuid,
  p_tipo          text,
  p_titulo        text,
  p_deporte       text,
  p_dias_semana   smallint[],
  p_fecha         date,
  p_hora          time,
  p_duracion_min  smallint,
  p_vigente_desde date,
  p_vigente_hasta date,
  p_lugar_nombre  text,
  p_lugar_lat     numeric,
  p_lugar_lon     numeric,
  p_al_aire_libre boolean,
  p_nota          text,
  p_recordar      text
)
returns table (cita_id uuid, mensaje_id uuid)
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
#variable_conflict use_column
declare
  v_cita public.grupo_citas;
  v_nueva boolean := p_id is null;
  v_msg uuid;
begin
  if not (p_group_id = any (public.fn_mis_grupos_gestionados_ids())) then
    raise exception 'grupo_chat: solo_entrenador' using errcode = '42501';
  end if;
  if v_nueva then
    insert into public.grupo_citas (group_id, creado_por, tipo, titulo, deporte, dias_semana, fecha, hora, duracion_min,
                                    vigente_desde, vigente_hasta, lugar_nombre, lugar_lat, lugar_lon, al_aire_libre, nota, recordar)
    values (p_group_id, auth.uid(), p_tipo, btrim(coalesce(p_titulo, '')), p_deporte, p_dias_semana, p_fecha, p_hora,
            coalesce(p_duracion_min, 60), p_vigente_desde, p_vigente_hasta, btrim(coalesce(p_lugar_nombre, '')),
            round(p_lugar_lat, 2), round(p_lugar_lon, 2), coalesce(p_al_aire_libre, false), btrim(coalesce(p_nota, '')),
            coalesce(p_recordar, 'vispera'))
    returning * into v_cita;
  else
    update public.grupo_citas c
       set titulo = btrim(coalesce(p_titulo, '')), deporte = p_deporte, dias_semana = p_dias_semana, fecha = p_fecha,
           hora = p_hora, duracion_min = coalesce(p_duracion_min, 60), vigente_desde = p_vigente_desde,
           vigente_hasta = p_vigente_hasta, lugar_nombre = btrim(coalesce(p_lugar_nombre, '')),
           lugar_lat = round(p_lugar_lat, 2), lugar_lon = round(p_lugar_lon, 2),
           al_aire_libre = coalesce(p_al_aire_libre, false), nota = btrim(coalesce(p_nota, '')),
           recordar = coalesce(p_recordar, 'vispera'), actualizada_en = now()
     where c.id = p_id and c.group_id = p_group_id and c.cancelada_en is null and c.tipo = p_tipo
    returning * into v_cita;
    if v_cita.id is null then
      raise exception 'grupo_chat: cita_no_encontrada' using errcode = '22023';
    end if;
  end if;

  insert into public.grupo_chat_mensajes (group_id, tipo, cuerpo, sistema_clave, sistema_datos, cita_id)
  values (p_group_id, 'sistema',
          case when v_nueva then
                 case when v_cita.tipo = 'horario' then 'Nuevo horario: ' else 'Nueva quedada: ' end
               else 'Cambio: ' end || private.grupo_cita_resumen(v_cita),
          case when v_nueva then 'cita_nueva' else 'cita_cambiada' end,
          jsonb_build_object('tipo', v_cita.tipo, 'fecha', v_cita.fecha, 'hora', to_char(v_cita.hora, 'HH24:MI')),
          v_cita.id)
  returning id into v_msg;
  return query select v_cita.id, v_msg;
end;
$$;

comment on function public.grupo_citas_guardar(uuid, uuid, text, text, text, smallint[], date, time, smallint, date, date, text, numeric, numeric, boolean, text, text) is
  'ENTRENADOR del grupo. Crea (p_id NULL) o cambia un horario o una quedada y publica a la vez su aviso en el chat (cita_nueva / cita_cambiada). Devuelve la cita y el mensaje (para el push).';

create or replace function public.grupo_citas_cancelar(p_id uuid, p_fecha date default null, p_nota text default '')
returns uuid
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  v_cita public.grupo_citas;
  v_msg uuid;
  v_nota text := btrim(coalesce(p_nota, ''));
begin
  select * into v_cita from public.grupo_citas c
   where c.id = p_id and c.cancelada_en is null and c.group_id = any (public.fn_mis_grupos_gestionados_ids());
  if v_cita.id is null then
    raise exception 'grupo_chat: solo_entrenador' using errcode = '42501';
  end if;
  if char_length(v_nota) > 300 then
    raise exception 'grupo_chat: texto_no_valido' using errcode = '22023';
  end if;
  if p_fecha is null or v_cita.tipo = 'quedada' then
    update public.grupo_citas c set cancelada_en = now(), actualizada_en = now() where c.id = p_id;
  else
    insert into public.grupo_citas_excepciones (cita_id, fecha, estado, nota)
    values (p_id, p_fecha, 'cancelada', v_nota)
    on conflict (cita_id, fecha) do update set estado = 'cancelada', nueva_hora = null, nuevo_lugar = null, nota = excluded.nota;
  end if;
  insert into public.grupo_chat_mensajes (group_id, tipo, cuerpo, sistema_clave, sistema_datos, cita_id)
  values (v_cita.group_id, 'sistema',
          left(case when p_fecha is not null and v_cita.tipo = 'horario'
                    then 'Cancelada ' || v_cita.titulo || ' del ' || to_char(p_fecha, 'DD/MM') || ' · ' || to_char(v_cita.hora, 'HH24:MI')
                    when v_cita.tipo = 'horario' then 'Se quita el horario: ' || private.grupo_cita_resumen(v_cita)
                    else 'Cancelada la quedada: ' || private.grupo_cita_resumen(v_cita) end
               || case when v_nota <> '' then '. ' || v_nota else '' end, 500),
          'cita_cancelada',
          jsonb_build_object('tipo', v_cita.tipo, 'fecha', coalesce(p_fecha, v_cita.fecha), 'hora', to_char(v_cita.hora, 'HH24:MI'),
                             'toda', p_fecha is null or v_cita.tipo = 'quedada'),
          v_cita.id)
  returning id into v_msg;
  return v_msg;
end;
$$;

comment on function public.grupo_citas_cancelar(uuid, date, text) is
  'ENTRENADOR del grupo. Sin fecha (o una quedada): cancela la cita entera. Con fecha en un horario: solo ese día (excepción). Publica el aviso cita_cancelada y devuelve su id (para el push).';

create or replace function public.grupo_citas_mover(p_id uuid, p_fecha date, p_nueva_hora time, p_nuevo_lugar text, p_nota text default '')
returns uuid
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  v_cita public.grupo_citas;
  v_msg uuid;
  v_lugar text := nullif(btrim(coalesce(p_nuevo_lugar, '')), '');
begin
  select * into v_cita from public.grupo_citas c
   where c.id = p_id and c.cancelada_en is null and c.tipo = 'horario' and c.group_id = any (public.fn_mis_grupos_gestionados_ids());
  if v_cita.id is null then
    raise exception 'grupo_chat: solo_entrenador' using errcode = '42501';
  end if;
  if p_fecha is null or (p_nueva_hora is null and v_lugar is null) then
    raise exception 'grupo_chat: cambio_no_valido' using errcode = '22023';
  end if;
  insert into public.grupo_citas_excepciones (cita_id, fecha, estado, nueva_hora, nuevo_lugar, nota)
  values (p_id, p_fecha, 'movida', p_nueva_hora, v_lugar, btrim(coalesce(p_nota, '')))
  on conflict (cita_id, fecha) do update
    set estado = 'movida', nueva_hora = excluded.nueva_hora, nuevo_lugar = excluded.nuevo_lugar, nota = excluded.nota;
  insert into public.grupo_chat_mensajes (group_id, tipo, cuerpo, sistema_clave, sistema_datos, cita_id)
  values (v_cita.group_id, 'sistema',
          left('Cambio solo el ' || to_char(p_fecha, 'DD/MM') || ': ' || v_cita.titulo
               || ' a las ' || to_char(coalesce(p_nueva_hora, v_cita.hora), 'HH24:MI')
               || case when v_lugar is not null then ' en ' || v_lugar else '' end, 500),
          'cita_cambiada',
          jsonb_build_object('tipo', 'horario', 'fecha', p_fecha, 'hora', to_char(coalesce(p_nueva_hora, v_cita.hora), 'HH24:MI'), 'solo_ese_dia', true),
          v_cita.id)
  returning id into v_msg;
  return v_msg;
end;
$$;

comment on function public.grupo_citas_mover(uuid, date, time, text, text) is
  'ENTRENADOR del grupo. Mueve SOLO un día de un horario (otra hora y/o lugar) sin tocar la regla. Publica cita_cambiada y devuelve su id.';

-- ---------------------------------------------------------------------------
-- 10) RPC · el cron (secreto grupo_cron)
-- ---------------------------------------------------------------------------

create or replace function public.grupo_chat_cron_citas(p_secreto text)
returns table (
  id uuid, group_id uuid, grupo_nombre text, tipo text, titulo text, deporte text, dias_semana smallint[], fecha date,
  hora time, duracion_min smallint, vigente_desde date, vigente_hasta date, lugar_nombre text, lugar_lat numeric,
  lugar_lon numeric, al_aire_libre boolean, nota text, recordar text, excepciones jsonb
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
#variable_conflict use_column
begin
  perform private.assert_webhook_secret('grupo_cron', p_secreto);
  return query
    select c.id, c.group_id, g.name, c.tipo, c.titulo, c.deporte, c.dias_semana, c.fecha, c.hora, c.duracion_min,
           c.vigente_desde, c.vigente_hasta, c.lugar_nombre, c.lugar_lat, c.lugar_lon, c.al_aire_libre, c.nota, c.recordar,
           coalesce((select jsonb_agg(jsonb_build_object('fecha', e.fecha, 'estado', e.estado, 'nueva_hora', e.nueva_hora,
                                                         'nuevo_lugar', e.nuevo_lugar, 'nota', e.nota))
                       from public.grupo_citas_excepciones e
                      where e.cita_id = c.id and e.fecha >= (now() at time zone 'Europe/Madrid')::date), '[]'::jsonb)
      from public.grupo_citas c
      join public.athlete_groups g on g.id = c.group_id
     where c.cancelada_en is null
       and (c.tipo = 'horario' and (c.vigente_hasta is null or c.vigente_hasta >= (now() at time zone 'Europe/Madrid')::date)
            or c.tipo = 'quedada' and c.fecha between (now() at time zone 'Europe/Madrid')::date
                                             and (now() at time zone 'Europe/Madrid')::date + 2);
end;
$$;

comment on function public.grupo_chat_cron_citas(text) is
  'CRON con secreto grupo_cron: las citas vivas de todos los grupos (horarios y quedadas de hoy a pasado mañana) con sus excepciones. La pasada de la víspera y la de las 06:00 eligen en TypeScript (lib/grupo-chat/agenda.ts).';

create or replace function public.grupo_chat_sistema(p_secreto text, p_mensajes jsonb)
returns table (id uuid, group_id uuid, sistema_clave text, clave_unica text)
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
#variable_conflict use_column
begin
  perform private.assert_webhook_secret('grupo_cron', p_secreto);
  return query
    with crudo as (
      select nullif(x->>'group_id', '')::uuid as gid0,
             x->>'clave' as clave,
             btrim(coalesce(x->>'cuerpo', '')) as cuerpo0,
             coalesce(x->'datos', '{}'::jsonb) as datos,
             nullif(x->>'cita_id', '')::uuid as cita,
             x->>'clave_unica' as cu,
             nullif(x->>'athlete_id', '')::uuid as aid
        from jsonb_array_elements(coalesce(p_mensajes, '[]'::jsonb)) x
    ),
    -- Un logro llega con el atleta: su grupo y su nombre visible ({nombre}) los pone la base.
    entrada as (
      select coalesce(c.gid0, (select m.group_id from public.athlete_group_members m where m.athlete_id = c.aid)) as gid,
             c.clave,
             left(case when c.aid is null then c.cuerpo0
                       else replace(c.cuerpo0, '{nombre}', coalesce((select private.grupo_nombre_visible(a.first_name, a.last_name)
                                                                      from public.athletes a where a.id = c.aid), '')) end, 500) as cuerpo,
             c.datos, c.cita, c.cu, c.aid
        from crudo c
    ),
    -- {grupo} en la clave_unica: un aviso por grupo aunque lo propongan varios de sus atletas.
    entrada2 as (
      select e.gid, e.clave, e.cuerpo, e.datos, e.cita, replace(e.cu, '{grupo}', coalesce(e.gid::text, '')) as cu, e.aid
        from entrada e
    ),
    validos as (
      select e.* from entrada2 e
       where e.clave in ('recordatorio', 'tiempo_adverso', 'logro_insignia', 'logro_meta')
         and e.cu is not null and char_length(e.cuerpo) between 1 and 500
         and exists (select 1 from public.athlete_groups g where g.id = e.gid)
         -- Un logro con nombre: solo si su dueño es del grupo, comparte insignias y no es menor.
         and (e.clave <> 'logro_insignia' or exists (
               select 1 from public.athlete_group_members m
                 join public.athletes a on a.id = m.athlete_id
                 join public.grupo_social_ajustes s on s.athlete_id = a.id
                where m.athlete_id = e.aid and m.group_id = e.gid and a.is_active
                  and s.comparte_insignias and not private.grupo_es_menor(a.birthdate)))
         and (e.cita is null or exists (select 1 from public.grupo_citas c where c.id = e.cita and c.group_id = e.gid))
    ),
    puestos as (
      insert into public.grupo_chat_mensajes (group_id, tipo, cuerpo, sistema_clave, sistema_datos, cita_id, clave_unica)
      select v.gid, 'sistema', v.cuerpo, v.clave, v.datos, v.cita, v.cu from validos v
      on conflict (clave_unica) do nothing
      returning grupo_chat_mensajes.id, grupo_chat_mensajes.group_id, grupo_chat_mensajes.sistema_clave, grupo_chat_mensajes.clave_unica
    )
    select * from puestos;
end;
$$;

comment on function public.grupo_chat_sistema(text, jsonb) is
  'CRON con secreto grupo_cron. Publica avisos del sistema [{group_id, clave (recordatorio|tiempo_adverso|logro_insignia|logro_meta), cuerpo, datos, cita_id, clave_unica, athlete_id (logro)}]. Con athlete_id, el grupo sale de su pertenencia si no viene y {nombre} en el cuerpo se cambia por su nombre visible; {grupo} en la clave_unica, por el grupo (un aviso por grupo). La clave_unica impide duplicar al repetir la pasada. Un logro con nombre solo entra si su dueño comparte insignias y no es menor. Devuelve SOLO los nuevos (para el push).';

-- ---------------------------------------------------------------------------
-- 11) Los destinos push de un mensaje (agrupado y según cada atleta)
-- ---------------------------------------------------------------------------

create or replace function public.grupo_push_destinos_chat(p_mensaje_id uuid, p_secreto text default null, p_autor_user_id uuid default null)
returns table (athlete_id uuid, endpoint text, p256dh text, auth text, grupo_nombre text, autor_nombre text, cuerpo text, con_foto boolean, es_sistema boolean)
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
#variable_conflict use_column
declare
  m public.grupo_chat_mensajes;
  v_nivel text;
  v_grupo text;
  v_autor text;
  v_ventana interval := interval '30 minutes';
begin
  -- Tres caminos: el cron (grupo_cron), el servidor de Nexo (SU secreto
  -- grupo_push + quién escribió, que tiene que ser el autor) o el entrenador
  -- del grupo con su sesión.
  if p_secreto is not null and p_autor_user_id is null then
    perform private.assert_webhook_secret('grupo_cron', p_secreto);
  elsif p_secreto is not null then
    perform private.assert_webhook_secret('grupo_push', p_secreto);
  end if;
  select * into m from public.grupo_chat_mensajes x where x.id = p_mensaje_id;
  if m.id is null then
    return;
  end if;
  if p_secreto is null and not (m.group_id = any (public.fn_mis_grupos_gestionados_ids())) then
    raise exception 'grupo_chat: solo_entrenador' using errcode = '42501';
  end if;
  if p_autor_user_id is not null and m.autor_user_id is distinct from p_autor_user_id then
    raise exception 'grupo_chat: no_es_suyo' using errcode = '42501';
  end if;
  -- Solo lo reciente, sin borrar y UNA vez.
  if m.borrado_en is not null or m.avisado_en is not null or m.creado_en < now() - interval '10 minutes' then
    return;
  end if;
  update public.grupo_chat_mensajes x set avisado_en = now() where x.id = m.id;

  if m.tipo = 'sistema' then
    if m.sistema_clave not in ('recordatorio', 'cita_nueva', 'cita_cambiada', 'cita_cancelada', 'tiempo_adverso') then
      return; -- logros y silencio: sin push
    end if;
    v_nivel := 'entrenador';
  elsif m.autor_athlete_id is null then
    v_nivel := 'entrenador';
  else
    v_nivel := 'todo';
  end if;

  select g.name into v_grupo from public.athlete_groups g where g.id = m.group_id;
  v_autor := case when m.tipo = 'sistema' then null
                  when m.autor_athlete_id is null then private.grupo_chat_nombre_entrenador(m.group_id)
                  else (select private.grupo_nombre_visible(a.first_name, a.last_name) from public.athletes a where a.id = m.autor_athlete_id) end;

  return query
    with destinatarios as (
      select a.id as aid
        from public.athlete_group_members gm
        join public.athletes a on a.id = gm.athlete_id
        left join public.grupo_social_ajustes s on s.athlete_id = a.id
       where gm.group_id = m.group_id
         and a.is_active
         and a.id is distinct from m.autor_athlete_id
         and (a.user_id is null or a.user_id is distinct from m.autor_user_id)
         and case coalesce(s.chat_avisos, 'todo')
               when 'todo' then true
               when 'entrenador' then v_nivel = 'entrenador'
               else false end
         -- Compañeros: como mucho uno cada 30 min por destinatario y grupo.
         and (v_nivel = 'entrenador' or not exists (
               select 1 from public.grupo_avisos_enviados e
                where e.destinatario_athlete_id = a.id and e.motivo = 'chat'
                  and e.item_id = m.group_id::text and e.enviado_en > now() - v_ventana))
    ),
    apuntados as (
      insert into public.grupo_avisos_enviados (destinatario_athlete_id, motivo, item_tipo, item_id, autor_user_id)
      select d.aid, 'chat', 'grupo_chat', m.group_id::text, m.autor_user_id from destinatarios d
       where v_nivel = 'todo'
      returning destinatario_athlete_id
    )
    select s.athlete_id, s.endpoint, s.p256dh, s.auth, v_grupo, v_autor, m.cuerpo, m.adjunto_path is not null, m.tipo = 'sistema'
      from public.push_subscriptions s
     where s.athlete_id in (select d.aid from destinatarios d);
end;
$$;

comment on function public.grupo_push_destinos_chat(uuid, text, uuid) is
  'Los destinos Web Push de un mensaje del chat, UNA vez y en los 10 min siguientes. TRES caminos: el ENTRENADOR del grupo con su sesión (sus mensajes y los avisos de sus citas); el CRON con p_secreto = grupo_cron (sus avisos); el SERVIDOR de Nexo con p_secreto = grupo_push (GRUPO_PUSH_DB_SECRET, el de los aplausos) y p_autor_user_id = quien escribió, que tiene que ser el autor del mensaje. Un atleta con su JWT y sin secreto: 42501 (los endpoints de un compañero nunca llegan a su navegador). Entrenador y avisos de cita → quien tenga chat_avisos todo o entrenador; compañeros → solo todo, y como mucho uno cada 30 min (grupo_avisos_enviados, motivo chat). Logros y silencio: sin push. Nunca al autor.';

-- ---------------------------------------------------------------------------
-- 12) La conservación (cron RGPD, secreto rgpd_purga)
-- ---------------------------------------------------------------------------

create or replace function public.grupo_chat_purgar(
  p_secreto        text,
  p_mensajes_antes timestamptz,
  p_fotos_antes    timestamptz,
  p_sistema_antes  timestamptz,
  p_avisos_antes   timestamptz
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  v_mensajes integer;
  v_fotos    integer;
  v_sistema  integer;
  v_avisos   integer;
begin
  perform private.assert_webhook_secret('rgpd_purga', p_secreto);
  if p_mensajes_antes is null or p_fotos_antes is null or p_sistema_antes is null or p_avisos_antes is null
     or greatest(p_mensajes_antes, p_fotos_antes, p_sistema_antes, p_avisos_antes) > now() - interval '1 day' then
    raise exception 'grupo_chat_purgar: fechas de corte fuera de rango' using errcode = '22023';
  end if;

  -- La cola: fuera lo que Storage ya quitó.
  delete from private.grupo_fotos_por_quitar q
   where not exists (select 1 from storage.objects o where o.bucket_id = 'grupo-adjuntos' and o.name = q.path);

  delete from public.grupo_chat_mensajes m where m.creado_en < p_mensajes_antes;
  get diagnostics v_mensajes = row_count;

  update public.grupo_chat_mensajes m
     set adjunto_path = null, adjunto_mime = null, adjunto_bytes = null, foto_caducada = true
   where m.adjunto_path is not null and m.creado_en < p_fotos_antes;
  get diagnostics v_fotos = row_count;

  delete from public.grupo_chat_mensajes m where m.tipo = 'sistema' and m.creado_en < p_sistema_antes;
  get diagnostics v_sistema = row_count;

  delete from public.grupo_avisos_enviados e where e.enviado_en < p_avisos_antes;
  get diagnostics v_avisos = row_count;

  return jsonb_build_object(
    'mensajes', v_mensajes, 'fotos', v_fotos, 'sistema', v_sistema, 'avisos', v_avisos,
    'por_quitar', coalesce((select jsonb_agg(q.path order by q.path) from private.grupo_fotos_por_quitar q), '[]'::jsonb)
  );
end;
$$;

comment on function public.grupo_chat_purgar(text, timestamptz, timestamptz, timestamptz, timestamptz) is
  'El cron RGPD (secreto rgpd_purga) con las fechas de corte de lib/rgpd/plazos.ts: borra los mensajes del chat de más de 12 meses, deja sin foto (foto_caducada) los de más de 90 días, borra los avisos del sistema de más de 90 días y grupo_avisos_enviados de más de 90 días. Devuelve las fotos de la cola para que el cron las quite por la API de Storage (policy grupo_adjuntos_quitar_cola).';

-- ---------------------------------------------------------------------------
-- 13) Realtime
-- ---------------------------------------------------------------------------

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'grupo_chat_mensajes') then
    alter publication supabase_realtime add table public.grupo_chat_mensajes;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 14) Permisos de las RPC
-- ---------------------------------------------------------------------------

revoke all on function private.grupo_chat_quien(uuid) from public, anon, authenticated;
revoke all on function private.grupo_chat_nombre_entrenador(uuid) from public, anon, authenticated;
revoke all on function private.grupo_chat_encolar_foto() from public, anon, authenticated;

revoke all on function public.grupo_chat_contexto(uuid) from public, anon;
revoke all on function public.grupo_chat_leer(uuid, timestamptz, integer) from public, anon;
revoke all on function public.grupo_chat_fijados(uuid) from public, anon;
revoke all on function public.grupo_chat_enviar(uuid, text, text, text, integer, uuid, boolean) from public, anon;
revoke all on function public.grupo_chat_borrar(uuid) from public, anon;
revoke all on function public.grupo_chat_fijar(uuid, boolean) from public, anon;
revoke all on function public.grupo_chat_silenciar(uuid, timestamptz) from public, anon;
revoke all on function public.grupo_chat_marcar_leido(uuid) from public, anon;
revoke all on function public.grupo_chat_no_leidos() from public, anon;
revoke all on function public.grupo_chat_leido_por(uuid, uuid[]) from public, anon;
revoke all on function public.grupo_chat_guardar_avisos(text) from public, anon;
revoke all on function public.grupo_citas_leer(uuid) from public, anon;
revoke all on function public.grupo_citas_guardar(uuid, uuid, text, text, text, smallint[], date, time, smallint, date, date, text, numeric, numeric, boolean, text, text) from public, anon;
revoke all on function public.grupo_citas_cancelar(uuid, date, text) from public, anon;
revoke all on function public.grupo_citas_mover(uuid, date, time, text, text) from public, anon;
revoke all on function public.grupo_push_destinos_chat(uuid, text, uuid) from public;
revoke all on function public.grupo_chat_cron_citas(text) from public;
revoke all on function public.grupo_chat_sistema(text, jsonb) from public;
revoke all on function public.grupo_chat_purgar(text, timestamptz, timestamptz, timestamptz, timestamptz) from public, authenticated;

grant execute on function public.grupo_chat_contexto(uuid) to authenticated;
grant execute on function public.grupo_chat_leer(uuid, timestamptz, integer) to authenticated;
grant execute on function public.grupo_chat_fijados(uuid) to authenticated;
grant execute on function public.grupo_chat_enviar(uuid, text, text, text, integer, uuid, boolean) to authenticated;
grant execute on function public.grupo_chat_borrar(uuid) to authenticated;
grant execute on function public.grupo_chat_fijar(uuid, boolean) to authenticated;
grant execute on function public.grupo_chat_silenciar(uuid, timestamptz) to authenticated;
grant execute on function public.grupo_chat_marcar_leido(uuid) to authenticated;
grant execute on function public.grupo_chat_no_leidos() to authenticated;
grant execute on function public.grupo_chat_leido_por(uuid, uuid[]) to authenticated;
grant execute on function public.grupo_chat_guardar_avisos(text) to authenticated;
grant execute on function public.grupo_citas_leer(uuid) to authenticated;
grant execute on function public.grupo_citas_guardar(uuid, uuid, text, text, text, smallint[], date, time, smallint, date, date, text, numeric, numeric, boolean, text, text) to authenticated;
grant execute on function public.grupo_citas_cancelar(uuid, date, text) to authenticated;
grant execute on function public.grupo_citas_mover(uuid, date, time, text, text) to authenticated;
-- Con secreto: el cron no tiene sesión (anon); Nexo llama con la sesión del atleta (authenticated).
grant execute on function public.grupo_push_destinos_chat(uuid, text, uuid) to anon, authenticated;
grant execute on function public.grupo_chat_cron_citas(text) to anon, authenticated;
grant execute on function public.grupo_chat_sistema(text, jsonb) to anon, authenticated;
grant execute on function public.grupo_chat_purgar(text, timestamptz, timestamptz, timestamptz, timestamptz) to anon;

commit;
