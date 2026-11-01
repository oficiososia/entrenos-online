-- =============================================================================
-- EL GRUPO, SECCIÓN SOCIAL (1-nov-2026) · tanda 1: base de datos
-- =============================================================================
--
-- Spec: docs/specs/grupo-social/PLAN.md (decisiones del dueño del 1-nov).
-- SIN APLICAR al escribirla. ADITIVA e IDEMPOTENTE: crea (tablas, columnas,
-- funciones, bucket y policies) y no toca nada de antes de esta sección; las
-- policies van en bloques `do` que miran `pg_policies`.
--
-- SEGURA ENCIMA DE SU PRIMERA VERSIÓN (la de e75d8465, por si el dueño ya la
-- pegó): columnas con `add column if not exists`, constraints en bloques `do`,
-- y las funciones cuya FIRMA o cuyo tipo de vuelta cambió se quitan antes con
-- `drop function if exists <firma vieja exacta>` (sección 4-bis). Esos drop
-- son a propósito: sin ellos quedaría viva la sobrecarga vieja de
-- grupo_push_destinos_item, la que entregaba endpoints al JWT de un atleta.
-- Son los ÚNICOS drop (más el de la check vieja de grupo_comentarios.cuerpo),
-- y solo de objetos de esta misma sección (lo vigila privacidad.test.ts).
--
-- QUÉ
--   Tablas (todas con RLS y SIN escritura directa: se escribe por las RPC):
--     · grupo_social_ajustes          — el consentimiento de cada atleta
--     · grupo_consentimientos_historial — cada cambio de consentimiento (RGPD 7.1:
--                                        poder demostrar cuándo y qué versión)
--     · grupo_aplausos · grupo_comentarios · grupo_tablon · grupo_insignias
--     · grupo_avisos_enviados          — para agrupar los avisos de aplausos
--     · private.grupo_social_parametros — los umbrales que decide la BASE
--   Columna: athlete_groups.meta_semanal_pct (la meta común, configurable por
--   grupo; NULL = la de los parámetros, 85 %).
--   Bucket PRIVADO `grupo-adjuntos` (la foto del tablón): <group_id>/<uuid>.<ext>;
--   escribe y borra el entrenador del grupo, leen él y los miembros.
--   RPCs SECURITY DEFINER (search_path = pg_catalog, public; sin EXECUTE para
--   public/anon): ver cada `comment on function`.
--
-- LO QUE NUNCA SALE (spec «Restricciones que no se negocian»)
--   Pulso, potencia, ritmo, velocidad, mapa/GPS, hora exacta (solo la franja
--   mañana/tarde/noche), RPE, sensaciones, notas, lesiones, peso. Ninguna RPC
--   que ve otro atleta los devuelve, y el cuerpo de esta migración ni siquiera
--   nombra esas columnas (lo vigila `lib/grupo-social/privacidad.test.ts`).
--   El nombre de una actividad de intervals.icu TAMPOCO sale (puede llevar la
--   ciudad: «Madrid Running»): una actividad suelta se titula con su deporte.
--   STRAVA FUERA: toda fila con source = 'STRAVA' se excluye siempre.
--   Menores de 16 (athletes.birthdate; sin fecha = adulto) fuera del feed y de
--   los rankings, y no pueden activar el compartir.
--
-- RECIPROCIDAD (decisión de la spec: «quien no comparte, no ve»)
--   · grupo_feed exige que quien mira comparta sus entrenos; si no, ERROR
--     42501 «grupo_social: sin_consentimiento» (no un vacío: la pantalla tiene
--     que poder distinguir «nadie comparte» de «tú no compartes»).
--   · grupo_rankings_semana exige estar en los rankings (misma regla).
--   · El tablón y la meta común los ve cualquier miembro, sin consentir.
--   · El entrenador del grupo ve lo mismo que el grupo (solo lo consentido),
--     pasando p_group_id; los rankings, enteros.
--
-- EL CRON (insignias) habla con la base con un secreto PROPIO, `grupo_cron`,
-- comprobado por `private.assert_webhook_secret` (el mecanismo de la traída
-- de intervals.icu: sha256 en private.webhook_secrets). Secreto aparte del de
-- la traída (ICU_TRAIDA_DB_SECRET) para que quien tenga uno no tenga el otro.
-- DESPUÉS DE APLICARLA, el dueño registra el secreto (el MISMO valor que la
-- variable GRUPO_CRON_DB_SECRET del Vercel del entrenador):
--
--   insert into private.webhook_secrets (name, secret_sha256)
--   values ('grupo_cron', extensions.digest('<el secreto>', 'sha256'))
--   on conflict (name) do update set secret_sha256 = excluded.secret_sha256, updated_at = now();
--
-- OTORGAR INSIGNIAS ES SOLO DEL CRON: el atleta puede LEER sus estadísticas
-- (grupo_mis_estadisticas_para_insignias) para ver al momento su progreso,
-- pero no darse insignias: una RPC sin secreto que las inserta sería
-- falsificable desde el navegador. Y su variante NO lleva el agregado del
-- grupo (grupo_planificadas/grupo_hechas a NULL): con él, restando lo suyo,
-- se deduciría lo de quien no consiente.
--
-- LOS AVISOS PUSH de aplausos y comentarios entre atletas los manda el
-- SERVIDOR de Nexo: llama a grupo_push_destinos_item con el secreto
-- grupo_cron (Nexo guarda el mismo valor) y el user_id de quien aplaudió o
-- comentó. Con el JWT de un atleta y sin secreto, 42501: los endpoints de
-- push de un compañero nunca llegan a su navegador. Sin secreto solo la usa
-- el ENTRENADOR del grupo (sus comentarios).
--
-- DEPENDE DE (ya en producción): fn_athlete_is_self, fn_athlete_managed_by_coach,
-- fn_grupo_del_entrenador, fn_mis_grupos, private.assert_webhook_secret,
-- private.disciplina_de_deporte (20261028120000), push_subscriptions,
-- athlete_injuries, la cadena workout_assignments → microcycles → mesocycles →
-- periodizations.athlete_id.
--
-- CÓMO REVERTIR (a mano, en el editor; aquí no se borra nada): quitar las
-- funciones public.grupo_* y private.grupo_*, las tablas grupo_*, el bucket
-- grupo-adjuntos con sus 3 policies, public.fn_grupo_path_group y la columna
-- athlete_groups.meta_semanal_pct.
-- =============================================================================

begin;

create schema if not exists private;

-- ---------------------------------------------------------------------------
-- 0) Los parámetros que decide la base
-- ---------------------------------------------------------------------------
-- Sembrados con los MISMOS valores que lib/grupo-social/parametros.ts
-- (`parametrosParaLaBase`); el test de paridad lee este fichero. Se pueden
-- cambiar en el editor sin desplegar (update … set valor = …). La edad mínima
-- y las franjas viven AQUÍ y no como parámetro de una RPC: un cliente las
-- podría mandar a 0.

create table if not exists private.grupo_social_parametros (
  clave text primary key,
  valor numeric not null,
  nota  text
);

comment on table private.grupo_social_parametros is
  'Umbrales de la sección social que usa la BASE (edad mínima, franjas, semana cumplida, meta por defecto, ventana de avisos). Espejo de lib/grupo-social/parametros.ts; el test de paridad compara la siembra.';

insert into private.grupo_social_parametros (clave, valor, nota) values
  ('semana_cumplida',        0.8,  'fracción de lo planificado hecho para que una semana esté cumplida'),
  ('minimo_sesiones_semana', 2,    'sesiones planificadas mínimas para que una semana cuente'),
  ('meta_del_grupo',         0.85, 'meta común por defecto (athlete_groups.meta_semanal_pct manda si está)'),
  ('ventana_aplausos_horas', 3,    'como mucho un aviso de aplausos por destinatario en esta ventana'),
  ('ventana_comentarios_minutos', 10, 'como mucho un aviso de comentario por autor y destinatario en esta ventana'),
  ('edad_minima',            16,   'menores fuera del feed y de los rankings'),
  ('franja_manana_desde',    5,    'hora local en que empieza la mañana'),
  ('franja_tarde_desde',     14,   'hora local en que empieza la tarde'),
  ('franja_noche_desde',     21,   'hora local en que empieza la noche (hasta la mañana)'),
  ('max_comentario',         500,  'caracteres máximos de un comentario'),
  ('dias_del_feed',          90,   'días hacia atrás que enseña el feed (y en los que se puede aplaudir, comentar y leer comentarios)'),
  ('meta_minimo_participantes', 3, 'con menos miembros con plan, la meta común no enseña cifras (solo si se alcanzó)')
on conflict (clave) do nothing;

create or replace function private.grupo_param(p_clave text)
returns numeric
language plpgsql
stable
set search_path = pg_catalog
as $$
declare
  v numeric;
begin
  select p.valor into v from private.grupo_social_parametros p where p.clave = p_clave;
  if v is null then
    raise exception 'grupo_social: falta el parámetro %', p_clave using errcode = '22023';
  end if;
  return v;
end;
$$;

comment on function private.grupo_param(text) is
  'Un parámetro de private.grupo_social_parametros; lanza si falta (un umbral NULL dejaría pasar todo).';

-- ---------------------------------------------------------------------------
-- 1) La meta común, configurable por grupo
-- ---------------------------------------------------------------------------

alter table public.athlete_groups
  add column if not exists meta_semanal_pct smallint
    check (meta_semanal_pct is null or meta_semanal_pct between 1 and 100);

comment on column public.athlete_groups.meta_semanal_pct is
  'Meta común de la semana del grupo, en % de lo planificado hecho por todos (barra cooperativa de Nexo y la insignia meta_del_grupo). NULL = la de private.grupo_social_parametros (meta_del_grupo, 85 %). La edita el entrenador con su policy de siempre.';

-- ---------------------------------------------------------------------------
-- 2) Tablas
-- ---------------------------------------------------------------------------

create table if not exists public.grupo_social_ajustes (
  athlete_id             uuid primary key references public.athletes(id) on delete cascade,
  comparte_entrenos      boolean not null default false,
  comparte_insignias     boolean not null default false,
  en_rankings            boolean not null default false,
  consentido_en          timestamptz,
  consentimiento_version text check (consentimiento_version is null or char_length(consentimiento_version) between 1 and 40),
  actualizado_en         timestamptz not null default now()
);

comment on table public.grupo_social_ajustes is
  'Consentimiento de la sección social, por atleta. Apagado por defecto (sin fila = todo false), granular (tres interruptores) y revocable igual de fácil. Se escribe SOLO con grupo_guardar_ajustes; lo leen el propio atleta y su entrenador.';
comment on column public.grupo_social_ajustes.comparte_entrenos is
  'Compartir con su grupo los entrenos hechos (deporte, título, duración, distancia, día y franja). Es también la llave para VER el feed de los demás (reciprocidad).';
comment on column public.grupo_social_ajustes.comparte_insignias is
  'Que sus insignias ganadas salgan en el feed del grupo.';
comment on column public.grupo_social_ajustes.en_rankings is
  'Aparecer en los rankings de la semana (y poder verlos).';
comment on column public.grupo_social_ajustes.consentido_en is
  'Cuándo activó por última vez algún interruptor; NULL si los tres están apagados.';
comment on column public.grupo_social_ajustes.consentimiento_version is
  'Versión del texto de consentimiento que aceptó (lib/grupo-social/parametros.ts versionConsentimiento).';

create table if not exists public.grupo_consentimientos_historial (
  id                     uuid primary key default gen_random_uuid(),
  athlete_id             uuid not null references public.athletes(id) on delete cascade,
  comparte_entrenos      boolean not null,
  comparte_insignias     boolean not null,
  en_rankings            boolean not null,
  consentimiento_version text,
  cambiado_en            timestamptz not null default now()
);

comment on table public.grupo_consentimientos_historial is
  'Cada cambio de grupo_social_ajustes (RGPD art. 7.1: demostrar qué consintió, cuándo y con qué versión). Lo escribe grupo_guardar_ajustes; lo leen el atleta y su entrenador.';

create index if not exists grupo_consentimientos_historial_atleta
  on public.grupo_consentimientos_historial (athlete_id, cambiado_en desc);

create table if not exists public.grupo_aplausos (
  item_tipo        text not null check (item_tipo in ('sesion', 'actividad', 'insignia')),
  item_id          text not null check (char_length(item_id) between 1 and 64),
  autor_athlete_id uuid not null references public.athletes(id) on delete cascade,
  dueno_athlete_id uuid not null references public.athletes(id) on delete cascade,
  group_id         uuid not null references public.athlete_groups(id) on delete cascade,
  creado_en        timestamptz not null default now(),
  primary key (item_tipo, item_id, autor_athlete_id),
  check (autor_athlete_id <> dueno_athlete_id)
);

comment on table public.grupo_aplausos is
  'Un aplauso de un atleta a un ítem del feed (sesión hecha, actividad suelta o insignia). Único por autor e ítem. dueno/group se guardan al aplaudir para contar «el que más anima» y agrupar avisos sin recalcular. Se escribe con grupo_aplaudir / grupo_quitar_aplauso.';

create index if not exists grupo_aplausos_autor on public.grupo_aplausos (autor_athlete_id, creado_en);
create index if not exists grupo_aplausos_dueno on public.grupo_aplausos (dueno_athlete_id, creado_en);

create table if not exists public.grupo_comentarios (
  id               uuid primary key default gen_random_uuid(),
  item_tipo        text not null check (item_tipo in ('sesion', 'actividad', 'insignia')),
  item_id          text not null check (char_length(item_id) between 1 and 64),
  dueno_athlete_id uuid not null references public.athletes(id) on delete cascade,
  group_id         uuid not null references public.athlete_groups(id) on delete cascade,
  autor_user_id    uuid not null references auth.users(id) on delete cascade,
  autor_athlete_id uuid references public.athletes(id) on delete cascade,
  cuerpo           text not null,
  creado_en        timestamptz not null default now(),
  borrado_en       timestamptz,
  borrado_por      uuid
);

-- Columnas y check que no tenía la primera versión (seguras encima de ella).
alter table public.grupo_comentarios add column if not exists avisado_en timestamptz;

-- El texto: 1..max_comentario vivo; '' una vez borrado (del borrado solo se
-- guarda que se borró, quién y cuándo). La primera versión tenía la check de
-- columna grupo_comentarios_cuerpo_check (1..500 siempre): se cambia por esta.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'grupo_comentarios_cuerpo_valido') then
    alter table public.grupo_comentarios drop constraint if exists grupo_comentarios_cuerpo_check;
    alter table public.grupo_comentarios add constraint grupo_comentarios_cuerpo_valido check (
      (borrado_en is null and char_length(cuerpo) between 1 and 500)
      or (borrado_en is not null and cuerpo = '')
    );
  end if;
end;
$$;

comment on table public.grupo_comentarios is
  'Comentario a un ítem del feed. autor_athlete_id NULL = lo escribió el entrenador del grupo. Borrado lógico (borrado_en, y el texto se vacía): lo borran su autor o el entrenador del grupo (moderación). Se escribe con grupo_comentar / grupo_borrar_comentario.';
comment on column public.grupo_comentarios.avisado_en is
  'Cuándo pidió ya sus destinos de push (grupo_push_destinos_item): cada comentario avisa UNA vez como mucho.';

create index if not exists grupo_comentarios_item
  on public.grupo_comentarios (item_tipo, item_id) where borrado_en is null;
create index if not exists grupo_comentarios_autor
  on public.grupo_comentarios (autor_athlete_id, creado_en) where autor_athlete_id is not null;
create index if not exists grupo_comentarios_grupo on public.grupo_comentarios (group_id);

create table if not exists public.grupo_tablon (
  id            uuid primary key default gen_random_uuid(),
  group_id      uuid not null references public.athlete_groups(id) on delete cascade,
  coach_id      uuid not null references auth.users(id) on delete cascade,
  cuerpo        text not null default '' check (char_length(cuerpo) <= 2000),
  adjunto_path  text,
  adjunto_mime  text,
  adjunto_bytes integer,
  fijado        boolean not null default false,
  creado_en     timestamptz not null default now(),
  check (char_length(btrim(cuerpo)) >= 1 or adjunto_path is not null),
  check (
    (adjunto_path is null and adjunto_mime is null and adjunto_bytes is null)
    or (
      adjunto_path is not null and adjunto_mime is not null and adjunto_bytes is not null
      and adjunto_mime in ('image/jpeg', 'image/png', 'image/webp', 'image/heic')
      and adjunto_bytes between 1 and 10485760
      and split_part(adjunto_path, '/', 1) = group_id::text
      and char_length(adjunto_path) <= 200
    )
  )
);

comment on table public.grupo_tablon is
  'El tablón del entrenador en su grupo: texto y, si quiere, una foto (bucket privado grupo-adjuntos, carpeta <group_id>). Lo leen los miembros del grupo (sin necesidad de consentir) y el entrenador; publica, fija y borra SOLO el entrenador del grupo (RPC grupo_tablon_*).';

create index if not exists grupo_tablon_grupo on public.grupo_tablon (group_id, fijado desc, creado_en desc);

create table if not exists public.grupo_insignias (
  id         uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  clave      text not null check (clave in (
               'semana_cumplida', 'racha_4', 'racha_8', 'racha_12', 'racha_26',
               'mes_constante', 'vuelta', 'agua_constante', 'meta_del_grupo',
               'primera_distancia', 'mes_record')),
  periodo    text not null check (char_length(periodo) between 1 and 40),
  ganada_en  timestamptz not null default now(),
  detalle    jsonb not null default '{}'::jsonb check (octet_length(detalle::text) <= 1000),
  constraint grupo_insignias_unica unique (athlete_id, clave, periodo)
);

comment on table public.grupo_insignias is
  'Insignias ganadas. periodo: semana ISO «2026-W45», mes «2026-11» o «carrera-21100» (primera_distancia). Las decide lib/grupo-social/insignias.ts y las inserta SOLO el cron con secreto (grupo_otorgar_insignias). Las lee el atleta y su entrenador; en el feed salen si comparte_insignias.';

create index if not exists grupo_insignias_atleta on public.grupo_insignias (athlete_id, ganada_en desc);

create table if not exists public.grupo_avisos_enviados (
  id                      uuid primary key default gen_random_uuid(),
  destinatario_athlete_id uuid not null references public.athletes(id) on delete cascade,
  motivo                  text not null check (motivo in ('aplauso', 'comentario')),
  item_tipo               text,
  item_id                 text,
  autor_user_id           uuid,
  enviado_en              timestamptz not null default now()
);

comment on table public.grupo_avisos_enviados is
  'Registro de avisos push del grupo ya enviados: con él se agrupan los aplausos (como mucho uno por destinatario en ventana_aplausos_horas: «Luis y 2 más te aplauden») y los comentarios (como mucho uno por autor y destinatario en ventana_comentarios_minutos). Lo escribe grupo_push_destinos_item.';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'grupo_avisos_enviados_autor_fk') then
    alter table public.grupo_avisos_enviados
      add constraint grupo_avisos_enviados_autor_fk
      foreign key (autor_user_id) references auth.users(id) on delete set null;
  end if;
end;
$$;

create index if not exists grupo_avisos_enviados_destinatario
  on public.grupo_avisos_enviados (destinatario_athlete_id, motivo, enviado_en desc);
create index if not exists grupo_avisos_enviados_autor
  on public.grupo_avisos_enviados (autor_user_id) where autor_user_id is not null;

-- RLS en todas. Nada de escritura directa: solo lectura de lo propio (y de
-- sus atletas, el entrenador) en ajustes, historial e insignias.
alter table public.grupo_social_ajustes enable row level security;
alter table public.grupo_consentimientos_historial enable row level security;
alter table public.grupo_aplausos enable row level security;
alter table public.grupo_comentarios enable row level security;
alter table public.grupo_tablon enable row level security;
alter table public.grupo_insignias enable row level security;
alter table public.grupo_avisos_enviados enable row level security;
alter table private.grupo_social_parametros enable row level security;

revoke all on table public.grupo_social_ajustes from anon, authenticated;
revoke all on table public.grupo_consentimientos_historial from anon, authenticated;
revoke all on table public.grupo_aplausos from anon, authenticated;
revoke all on table public.grupo_comentarios from anon, authenticated;
revoke all on table public.grupo_tablon from anon, authenticated;
revoke all on table public.grupo_insignias from anon, authenticated;
revoke all on table public.grupo_avisos_enviados from anon, authenticated;
revoke all on table private.grupo_social_parametros from public, anon, authenticated;

grant select on table public.grupo_social_ajustes to authenticated;
grant select on table public.grupo_consentimientos_historial to authenticated;
grant select on table public.grupo_insignias to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'grupo_social_ajustes' and policyname = 'grupo_social_ajustes_leer') then
    create policy grupo_social_ajustes_leer on public.grupo_social_ajustes
      for select to authenticated
      using (public.fn_athlete_is_self(athlete_id) or public.fn_athlete_managed_by_coach(athlete_id));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'grupo_consentimientos_historial' and policyname = 'grupo_consentimientos_historial_leer') then
    create policy grupo_consentimientos_historial_leer on public.grupo_consentimientos_historial
      for select to authenticated
      using (public.fn_athlete_is_self(athlete_id) or public.fn_athlete_managed_by_coach(athlete_id));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'grupo_insignias' and policyname = 'grupo_insignias_leer') then
    create policy grupo_insignias_leer on public.grupo_insignias
      for select to authenticated
      using (public.fn_athlete_is_self(athlete_id) or public.fn_athlete_managed_by_coach(athlete_id));
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3) Bucket privado `grupo-adjuntos` (la foto del tablón)
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('grupo-adjuntos', 'grupo-adjuntos', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do update
  set public             = false,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- La primera carpeta del path como uuid (el group_id), sin lanzar: mismo
-- patrón que fn_chat_path_athlete.
create or replace function public.fn_grupo_path_group(p_name text)
returns uuid
language sql
stable
set search_path = ''
as $$
  select case
    when (storage.foldername(p_name))[1]
         ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then ((storage.foldername(p_name))[1])::uuid
    else null
  end;
$$;

comment on function public.fn_grupo_path_group(text) is
  'Primera carpeta del path de un objeto de grupo-adjuntos como uuid (el group_id), o NULL si no tiene forma de uuid. Para las policies de storage: nunca lanza.';

revoke all on function public.fn_grupo_path_group(text) from public, anon;
grant execute on function public.fn_grupo_path_group(text) to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'grupo_adjuntos_select') then
    create policy grupo_adjuntos_select on storage.objects
      for select to authenticated
      using (
        bucket_id = 'grupo-adjuntos'
        and (
          public.fn_grupo_del_entrenador(public.fn_grupo_path_group(name))
          or public.fn_grupo_path_group(name) in (select public.fn_mis_grupos())
        )
      );
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'grupo_adjuntos_insert') then
    create policy grupo_adjuntos_insert on storage.objects
      for insert to authenticated
      with check (
        bucket_id = 'grupo-adjuntos'
        and public.fn_grupo_del_entrenador(public.fn_grupo_path_group(name))
      );
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'grupo_adjuntos_delete') then
    create policy grupo_adjuntos_delete on storage.objects
      for delete to authenticated
      using (
        bucket_id = 'grupo-adjuntos'
        and public.fn_grupo_del_entrenador(public.fn_grupo_path_group(name))
      );
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4-bis) Firmas de la PRIMERA versión de esta migración que ya no existen
-- ---------------------------------------------------------------------------
-- Si el dueño ya pegó la versión de e75d8465, estas funciones existen con otra
-- firma u otro tipo de vuelta: `create or replace` no las sustituiría (o
-- crearía una sobrecarga y dejaría viva la vieja). Se quitan con su firma
-- EXACTA; en una base sin la primera versión no hacen nada.

drop function if exists public.grupo_push_destinos_item(text, text, text);
drop function if exists public.grupo_push_soltar(text);
drop function if exists private.grupo_estadisticas(uuid[], date, integer);
drop function if exists private.grupo_meta_calculo(uuid, date);
drop function if exists private.grupo_item_dueno(text, text);
drop function if exists private.grupo_cabecera_libre(text);

-- ---------------------------------------------------------------------------
-- 4) Ayudantes privados (no se exponen por PostgREST)
-- ---------------------------------------------------------------------------

create or replace function private.grupo_hoy()
returns date
language sql
stable
set search_path = pg_catalog
as $$
  select (now() at time zone 'Europe/Madrid')::date;
$$;

comment on function private.grupo_hoy() is 'El día de hoy en Madrid (las semanas son lunes-domingo en Europe/Madrid).';

create or replace function private.grupo_lunes()
returns date
language sql
stable
set search_path = pg_catalog
as $$
  select date_trunc('week', private.grupo_hoy()::timestamp)::date;
$$;

comment on function private.grupo_lunes() is 'El lunes de esta semana en Madrid.';

create or replace function private.grupo_es_menor(p_nacimiento date)
returns boolean
language sql
stable
set search_path = pg_catalog
as $$
  select p_nacimiento is not null
     and p_nacimiento > (private.grupo_hoy() - make_interval(years => private.grupo_param('edad_minima')::int))::date;
$$;

comment on function private.grupo_es_menor(date) is
  '¿Menor de edad_minima (16) hoy? Sin fecha de nacimiento cuenta como adulto (las altas son de adultos: spec).';

create or replace function private.grupo_franja(p_hora integer)
returns text
language plpgsql
stable
set search_path = pg_catalog
as $$
declare
  m integer := private.grupo_param('franja_manana_desde')::int;
  t integer := private.grupo_param('franja_tarde_desde')::int;
  n integer := private.grupo_param('franja_noche_desde')::int;
begin
  if p_hora is null or p_hora < 0 or p_hora > 23 then
    return null;
  end if;
  if p_hora >= m and p_hora < t then return 'mañana'; end if;
  if p_hora >= t and p_hora < n then return 'tarde'; end if;
  return 'noche';
end;
$$;

comment on function private.grupo_franja(integer) is
  'La franja de una hora local: mañana [5,14), tarde [14,21), noche el resto. Es lo ÚNICO que sale de la hora de un entreno. Espejo: lib/grupo-social/franja.ts.';

create or replace function private.grupo_nombre_visible(p_nombre text, p_apellidos text)
returns text
language sql
immutable
set search_path = pg_catalog
as $$
  select btrim(coalesce(p_nombre, ''))
         || coalesce(' ' || upper(left(nullif(btrim(coalesce(p_apellidos, '')), ''), 1)) || '.', '');
$$;

comment on function private.grupo_nombre_visible(text, text) is
  'Nombre que ve el grupo: el nombre y la inicial del primer apellido («Ana G.»). Nunca el apellido entero.';

create or replace function private.grupo_primera_linea(p_texto text)
returns text
language sql
immutable
set search_path = pg_catalog
as $$
  select btrim(split_part(replace(coalesce(p_texto, ''), E'\r', ''), E'\n', 1));
$$;

-- La disciplina de la cabecera de un «Libre» («Ciclismo · RODILLO»): espejo de
-- disciplinaDelLibre (lib/periodization/disciplina-del-libre.ts).
create or replace function private.grupo_deporte_libre(p_texto text)
returns text
language sql
immutable
set search_path = pg_catalog
as $$
  select case lower(btrim(split_part(private.grupo_primera_linea(p_texto), '·', 1)))
    when 'natación' then 'natacion'
    when 'ciclismo' then 'ciclismo'
    when 'carrera'  then 'carrera'
    when 'fuerza'   then 'gimnasio'
    else null
  end;
$$;

create or replace function private.grupo_etiqueta_deporte(p_deporte text)
returns text
language sql
immutable
set search_path = pg_catalog
as $$
  select case p_deporte
    when 'natacion' then 'Natación'
    when 'ciclismo' then 'Ciclismo'
    when 'carrera'  then 'Carrera'
    when 'gimnasio' then 'Fuerza'
    else 'Entreno'
  end;
$$;

-- EL TÍTULO que ve el grupo de una sesión hecha: el nombre de la sesión de la
-- biblioteca o, si no tiene (un Libre, un entreno suelto), el del deporte. La
-- cabecera o el texto de un Libre NUNCA: es texto libre del entrenador (puede
-- llevar notas, un sitio o la lesión). Una sola definición para el feed y el
-- aviso push (titulo_item).
create or replace function private.grupo_titulo(p_nombre_sesion text, p_deporte text)
returns text
language sql
immutable
set search_path = pg_catalog
as $$
  select left(coalesce(nullif(btrim(p_nombre_sesion), ''), private.grupo_etiqueta_deporte(p_deporte)), 80);
$$;

comment on function private.grupo_titulo(text, text) is
  'Título compartible de una sesión: su nombre de biblioteca o el deporte («Ciclismo»). Nunca el texto de un Libre.';

-- La disciplina de una actividad de intervals.icu: la de la base
-- (private.disciplina_de_deporte) + la fuerza (lib/actividades/discipline.ts
-- DEPORTES_DE_FUERZA). Lo demás (caminar, yoga…) no entra en el grupo.
create or replace function private.grupo_deporte_actividad(p_tipo text)
returns text
language sql
immutable
set search_path = pg_catalog
as $$
  select coalesce(
    private.disciplina_de_deporte(p_tipo),
    case when p_tipo in ('WeightTraining', 'Crossfit') then 'gimnasio' end
  );
$$;

comment on function private.grupo_deporte_actividad(text) is
  'natacion | ciclismo | carrera | gimnasio de un type de intervals.icu; NULL = no entra en el grupo (caminar, yoga, senderismo…).';

-- ¿Tiene el atleta ese día una sesión de su plan HECHA de ese deporte? Si la
-- tiene, una actividad suelta de icu del mismo deporte ese día es casi siempre
-- la misma sesión sin casar (la marcó a mano): no se cuenta dos veces.
create or replace function private.grupo_tiene_sesion_hecha(p_athlete_id uuid, p_dia date, p_deporte text)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
      from public.workout_assignments wa
      join public.microcycles mc on mc.id = wa.microcycle_id
      join public.mesocycles me on me.id = mc.mesocycle_id
      join public.periodizations per on per.id = me.periodization_id
      left join public.workout_sessions ws on ws.id = wa.session_id
      left join public.disciplines ds on ds.id = ws.discipline_id
      left join public.workouts w on w.id = wa.workout_id
      left join public.workout_blocks wb on wb.id = w.block_id
      left join public.disciplines db on db.id = wb.discipline_id
     where per.athlete_id = p_athlete_id
       and wa.scheduled_date = p_dia
       and wa.status = 'completed'
       and (wa.generated_status is null or wa.generated_status not in ('pending', 'rejected'))
       and coalesce(
             ds.code,
             db.code,
             case when wa.workout_id is null and wa.session_id is null
                  then private.grupo_deporte_libre(wa.custom_description) end
           ) = p_deporte
  );
$$;

comment on function private.grupo_tiene_sesion_hecha(uuid, date, text) is
  'true si el atleta tiene ese día una sesión completada (sin propuestas sin aceptar) de ese deporte. Para no duplicar en el grupo una actividad de icu suelta que es esa misma sesión.';

-- LO HECHO de unos atletas entre dos días: el plan hecho (sesiones
-- completadas, sin propuestas sin aceptar) y las actividades de intervals.icu
-- que no casan con ninguna sesión. UNA definición para el feed, los rankings,
-- la meta y las insignias. Sin Strava en ningún sitio. Devuelve SOLO lo que se
-- puede compartir: ni la hora (solo su franja), ni ningún dato fisiológico.
create or replace function private.grupo_hecho(p_athlete_ids uuid[], p_desde date, p_hasta date)
returns table (
  athlete_id uuid,
  item_tipo  text,
  item_id    text,
  dia        date,
  franja     text,
  deporte    text,
  titulo     text,
  segundos   integer,
  metros     integer
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  with asign as (
    select per.athlete_id,
           wa.id,
           wa.scheduled_date,
           wa.planned_duration_s,
           wa.planned_distance_m,
           ws.name as nombre_sesion,
           ws.total_duration_estimate_s,
           wb.target_duration_seconds,
           coalesce(
             ds.code,
             db.code,
             case when wa.workout_id is null and wa.session_id is null
                  then private.grupo_deporte_libre(wa.custom_description) end
           ) as deporte
      from public.workout_assignments wa
      join public.microcycles mc on mc.id = wa.microcycle_id
      join public.mesocycles me on me.id = mc.mesocycle_id
      join public.periodizations per on per.id = me.periodization_id
      left join public.workout_sessions ws on ws.id = wa.session_id
      left join public.disciplines ds on ds.id = ws.discipline_id
      left join public.workouts w on w.id = wa.workout_id
      left join public.workout_blocks wb on wb.id = w.block_id
      left join public.disciplines db on db.id = wb.discipline_id
     where per.athlete_id = any (p_athlete_ids)
       and wa.status = 'completed'
       and wa.scheduled_date between p_desde and p_hasta
       and (wa.generated_status is null or wa.generated_status not in ('pending', 'rejected'))
  ),
  casadas as (
    select ia.matched_assignment_id as aid,
           sum(ia.moving_time_s)::bigint as seg,
           sum(ia.distance_m) as m,
           min(ia.start_date_local) as inicio
      from public.intervals_activities ia
     where ia.matched_assignment_id in (select a.id from asign a)
       and upper(coalesce(ia.source, '')) <> 'STRAVA'
     group by ia.matched_assignment_id
  )
  select a.athlete_id,
         'sesion'::text,
         a.id::text,
         -- start_date_local guarda la hora LOCAL como si fuera UTC.
         coalesce((c.inicio at time zone 'UTC')::date, a.scheduled_date),
         -- Franja SOLO de una actividad real casada; la hora planificada no
         -- dice cuándo entrenó (NULL = sin franja).
         private.grupo_franja(extract(hour from c.inicio at time zone 'UTC')::int),
         a.deporte,
         private.grupo_titulo(a.nombre_sesion, a.deporte),
         coalesce(nullif(c.seg, 0), a.planned_duration_s, a.total_duration_estimate_s, a.target_duration_seconds)::int,
         round(coalesce(nullif(c.m, 0), a.planned_distance_m))::int
    from asign a
    left join casadas c on c.aid = a.id
  union all
  select ia.athlete_id,
         'actividad'::text,
         ia.id,
         (ia.start_date_local at time zone 'UTC')::date,
         private.grupo_franja(extract(hour from ia.start_date_local at time zone 'UTC')::int),
         d.deporte,
         private.grupo_etiqueta_deporte(d.deporte),
         ia.moving_time_s,
         round(ia.distance_m)::int
    from public.intervals_activities ia
    cross join lateral (select private.grupo_deporte_actividad(ia.type) as deporte) d
   where ia.athlete_id = any (p_athlete_ids)
     and ia.matched_assignment_id is null
     and upper(coalesce(ia.source, '')) <> 'STRAVA'
     and d.deporte is not null
     and not private.grupo_tiene_sesion_hecha(ia.athlete_id, (ia.start_date_local at time zone 'UTC')::date, d.deporte)
     and ia.start_date_local >= (p_desde::timestamp at time zone 'UTC')
     and ia.start_date_local <  ((p_hasta + 1)::timestamp at time zone 'UTC');
$$;

comment on function private.grupo_hecho(uuid[], date, date) is
  'LO HECHO compartible de unos atletas: sesiones completadas de su plan (título = nombre de la sesión o el deporte, NUNCA el texto de un Libre; duración y distancia de lo casado de intervals.icu sin Strava o, si no, lo planificado; franja solo si está casada con una actividad real) + actividades de intervals.icu sueltas (no casadas, no Strava, de natación/ciclismo/carrera/fuerza, y sin una sesión hecha del mismo deporte ese día; título = su deporte, NUNCA su nombre). Día local y franja, nunca la hora.';

-- LA SEMANA de unos atletas: planificadas y hechas de su plan, nados hechos,
-- segundos hechos (private.grupo_hecho) y si tuvo una lesión activa. Una fila
-- por atleta y semana del rango, aunque esté vacía (las rachas la necesitan).
create or replace function private.grupo_semanas(p_athlete_ids uuid[], p_desde date, p_hasta date)
returns table (
  athlete_id      uuid,
  semana          date,
  planificadas    integer,
  hechas          integer,
  nados_hechos    integer,
  segundos_hechos integer,
  lesion          boolean
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  with lim as (
    select date_trunc('week', p_desde::timestamp)::date as l1,
           date_trunc('week', p_hasta::timestamp)::date as l2
  ),
  semanas as (
    select x.aid, gs::date as semana
      from lim
     cross join unnest(p_athlete_ids) as x(aid)
     cross join generate_series(lim.l1::timestamp, lim.l2::timestamp, interval '1 week') as gs
  ),
  plan as (
    select per.athlete_id as aid,
           date_trunc('week', wa.scheduled_date::timestamp)::date as semana,
           count(*)::int as planificadas,
           (count(*) filter (where wa.status = 'completed'))::int as hechas
      from lim, public.workout_assignments wa
      join public.microcycles mc on mc.id = wa.microcycle_id
      join public.mesocycles me on me.id = mc.mesocycle_id
      join public.periodizations per on per.id = me.periodization_id
     where per.athlete_id = any (p_athlete_ids)
       and wa.scheduled_date between lim.l1 and lim.l2 + 6
       and (wa.generated_status is null or wa.generated_status not in ('pending', 'rejected'))
     group by 1, 2
  ),
  hecho as (
    select h.athlete_id as aid,
           date_trunc('week', h.dia::timestamp)::date as semana,
           (count(*) filter (where h.item_tipo = 'sesion' and h.deporte = 'natacion'))::int as nados,
           coalesce(sum(h.segundos), 0)::int as segundos
      from lim, private.grupo_hecho(p_athlete_ids, lim.l1, lim.l2 + 6) h
     group by 1, 2
  )
  select s.aid,
         s.semana,
         coalesce(p.planificadas, 0),
         coalesce(p.hechas, 0),
         coalesce(h.nados, 0),
         coalesce(h.segundos, 0),
         exists (
           select 1 from public.athlete_injuries i
            where i.athlete_id = s.aid
              and coalesce(i.started_on, i.created_at::date) <= s.semana + 6
              and (i.resolved_on is null or i.resolved_on >= s.semana)
         )
    from semanas s
    left join plan p on p.aid = s.aid and p.semana = s.semana
    left join hecho h on h.aid = s.aid and h.semana = s.semana;
$$;

comment on function private.grupo_semanas(uuid[], date, date) is
  'Por atleta y semana (lunes): planificadas y hechas de su plan, nados hechos, segundos hechos y lesión activa (bool). Base de rankings, meta e insignias. La lesión NUNCA sale hacia otro atleta, ni directa ni deducible: los rankings NO la miran (una racha que no se rompe con lesión la delataría); solo la usan las estadísticas del propio atleta y del cron (insignias).';

-- Los miembros ACTIVOS de un grupo con su consentimiento y si son menores.
create or replace function private.grupo_participantes(p_group_id uuid)
returns table (
  athlete_id         uuid,
  nombre             text,
  es_menor           boolean,
  comparte_entrenos  boolean,
  comparte_insignias boolean,
  en_rankings        boolean
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select a.id,
         private.grupo_nombre_visible(a.first_name, a.last_name),
         private.grupo_es_menor(a.birthdate),
         coalesce(s.comparte_entrenos, false),
         coalesce(s.comparte_insignias, false),
         coalesce(s.en_rankings, false)
    from public.athlete_group_members m
    join public.athletes a on a.id = m.athlete_id
    left join public.grupo_social_ajustes s on s.athlete_id = a.id
   where m.group_id = p_group_id
     and a.is_active;
$$;

-- QUIÉN MIRA: el entrenador del grupo (con p_group_id) o un atleta miembro
-- (su grupo, o el p_group_id si es uno de los suyos). Lanza si no es ninguno.
create or replace function private.grupo_contexto(p_group_id uuid)
returns table (
  group_id           uuid,
  es_entrenador      boolean,
  athlete_id         uuid,
  es_menor           boolean,
  comparte_entrenos  boolean,
  comparte_insignias boolean,
  en_rankings        boolean
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
#variable_conflict use_column
begin
  if auth.uid() is null then
    raise exception 'grupo_social: sin_sesion' using errcode = '42501';
  end if;
  if p_group_id is not null and public.fn_grupo_del_entrenador(p_group_id) then
    return query select p_group_id, true, null::uuid, false, true, true, true;
    return;
  end if;
  return query
    select m.group_id,
           false,
           a.id,
           private.grupo_es_menor(a.birthdate),
           coalesce(s.comparte_entrenos, false),
           coalesce(s.comparte_insignias, false),
           coalesce(s.en_rankings, false)
      from public.athletes a
      join public.athlete_group_members m on m.athlete_id = a.id
      left join public.grupo_social_ajustes s on s.athlete_id = a.id
     where a.user_id = auth.uid()
       and a.is_active
       and (p_group_id is null or m.group_id = p_group_id)
     order by m.added_at, a.id
     limit 1;
  if not found then
    raise exception 'grupo_social: sin_grupo' using errcode = '42501';
  end if;
end;
$$;

comment on function private.grupo_contexto(uuid) is
  'Quién mira y desde qué grupo: entrenador del grupo pedido (ve todo lo consentido) o atleta miembro (con sus tres consentimientos y si es menor). Lanza 42501 sin_sesion / sin_grupo.';

-- Un ítem del feed si existe y es de los que se comparten (sin mirar
-- consentimientos todavía): su dueño, su día (el mismo que pinta el feed) y
-- su título compartible (el de grupo_hecho; una insignia se titula
-- 'insignia': su nombre visible vive en el catálogo de lib/grupo-social).
create or replace function private.grupo_item_info(p_item_tipo text, p_item_id text)
returns table (dueno uuid, dia date, titulo text)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
#variable_conflict use_column
declare
  es_uuid boolean := p_item_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  if p_item_tipo = 'sesion' and es_uuid then
    return query
      select per.athlete_id,
             coalesce((
               select (min(ia.start_date_local) at time zone 'UTC')::date
                 from public.intervals_activities ia
                where ia.matched_assignment_id = wa.id
                  and upper(coalesce(ia.source, '')) <> 'STRAVA'
             ), wa.scheduled_date),
             private.grupo_titulo(ws.name, coalesce(
               ds.code,
               db.code,
               case when wa.workout_id is null and wa.session_id is null
                    then private.grupo_deporte_libre(wa.custom_description) end))
        from public.workout_assignments wa
        join public.microcycles mc on mc.id = wa.microcycle_id
        join public.mesocycles me on me.id = mc.mesocycle_id
        join public.periodizations per on per.id = me.periodization_id
        left join public.workout_sessions ws on ws.id = wa.session_id
        left join public.disciplines ds on ds.id = ws.discipline_id
        left join public.workouts w on w.id = wa.workout_id
        left join public.workout_blocks wb on wb.id = w.block_id
        left join public.disciplines db on db.id = wb.discipline_id
       where wa.id = p_item_id::uuid
         and wa.status = 'completed'
         and (wa.generated_status is null or wa.generated_status not in ('pending', 'rejected'));
  elsif p_item_tipo = 'actividad' then
    return query
      select ia.athlete_id,
             (ia.start_date_local at time zone 'UTC')::date,
             private.grupo_etiqueta_deporte(private.grupo_deporte_actividad(ia.type))
        from public.intervals_activities ia
       where ia.id = p_item_id
         and ia.matched_assignment_id is null
         and upper(coalesce(ia.source, '')) <> 'STRAVA'
         and private.grupo_deporte_actividad(ia.type) is not null
         and not private.grupo_tiene_sesion_hecha(
               ia.athlete_id, (ia.start_date_local at time zone 'UTC')::date, private.grupo_deporte_actividad(ia.type));
  elsif p_item_tipo = 'insignia' and es_uuid then
    return query
      select gi.athlete_id, (gi.ganada_en at time zone 'Europe/Madrid')::date, 'insignia'::text
        from public.grupo_insignias gi where gi.id = p_item_id::uuid;
  end if;
end;
$$;

comment on function private.grupo_item_info(text, text) is
  'Dueño, día y título compartible de un ítem del feed (sesion | actividad | insignia), o cero filas si no existe o no es compartible (Strava, propuesta sin aceptar, actividad que duplica una sesión…).';

-- ¿Se enseña este ítem en su grupo, hoy? Su dueño es miembro activo, mayor y
-- consiente ese tipo, y el ítem es de los últimos dias_del_feed días (lo
-- viejo ya no se aplaude, ni se comenta, ni se leen sus comentarios). Lanza
-- 42501 no_visible si no. No mira quién llama (lo usan el camino con JWT y el
-- del servidor de Nexo con secreto).
create or replace function private.grupo_item_visible(p_item_tipo text, p_item_id text)
returns table (dueno uuid, group_id uuid, titulo text)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
#variable_conflict use_column
declare
  v_i record;
  v_grupo uuid;
  v_p record;
begin
  select * into v_i from private.grupo_item_info(p_item_tipo, p_item_id) limit 1;
  if v_i.dueno is null
     or v_i.dia < private.grupo_hoy() - private.grupo_param('dias_del_feed')::int then
    raise exception 'grupo_social: no_visible' using errcode = '42501';
  end if;
  select m.group_id into v_grupo from public.athlete_group_members m where m.athlete_id = v_i.dueno;
  if v_grupo is null then
    raise exception 'grupo_social: no_visible' using errcode = '42501';
  end if;
  select * into v_p from private.grupo_participantes(v_grupo) p where p.athlete_id = v_i.dueno;
  if not found
     or v_p.es_menor
     or (p_item_tipo in ('sesion', 'actividad') and not v_p.comparte_entrenos)
     or (p_item_tipo = 'insignia' and not v_p.comparte_insignias) then
    raise exception 'grupo_social: no_visible' using errcode = '42501';
  end if;
  return query select v_i.dueno, v_grupo, v_i.titulo;
end;
$$;

comment on function private.grupo_item_visible(text, text) is
  'El dueño, el grupo ACTUAL del dueño y el título de un ítem que el grupo puede ver hoy (dueño miembro activo, mayor, que consiente ese tipo; ítem de los últimos dias_del_feed días). Si no, 42501 no_visible.';

-- ¿Puede quien llama ver este ítem? Devuelve el dueño, el grupo y quién mira;
-- si no, lanza 42501 no_visible (o sin_consentimiento si es su reciprocidad).
create or replace function private.grupo_acceso_item(p_item_tipo text, p_item_id text)
returns table (dueno uuid, group_id uuid, es_entrenador boolean, viewer uuid)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
#variable_conflict use_column
declare
  v_it record;
  v record;
begin
  select * into v_it from private.grupo_item_visible(p_item_tipo, p_item_id);
  begin
    select * into v from private.grupo_contexto(v_it.group_id);
  exception when insufficient_privilege then
    raise exception 'grupo_social: no_visible' using errcode = '42501';
  end;
  if not v.es_entrenador and (v.es_menor or not v.comparte_entrenos) then
    raise exception 'grupo_social: sin_consentimiento' using errcode = '42501';
  end if;
  return query select v_it.dueno, v_it.group_id, v.es_entrenador, v.athlete_id;
end;
$$;

comment on function private.grupo_acceso_item(text, text) is
  'Comprueba que quien llama ve el ítem (grupo_item_visible: dueño miembro activo, mayor, que consiente ese tipo; ítem de los últimos dias_del_feed días) y que es el entrenador de ese grupo o un miembro que comparte sus entrenos. Si no, 42501.';

-- Los autores cuyas interacciones (aplausos, comentarios) ve hoy un grupo:
-- sus miembros activos mayores que comparten sus entrenos. Quien revoca, se
-- menorea o se va del grupo deja de aparecer en recuentos y comentarios.
create or replace function private.grupo_autores_visibles(p_group_id uuid)
returns setof uuid
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select p.athlete_id
    from private.grupo_participantes(p_group_id) p
   where p.comparte_entrenos and not p.es_menor;
$$;

-- Cuántos aplausos ve el grupo en un ítem: del grupo ACTUAL y de autores
-- visibles (grupo_autores_visibles).
create or replace function private.grupo_n_aplausos(p_item_tipo text, p_item_id text, p_group_id uuid)
returns integer
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select count(*)::int
    from public.grupo_aplausos ga
   where ga.item_tipo = p_item_tipo and ga.item_id = p_item_id
     and ga.group_id = p_group_id
     and ga.autor_athlete_id in (select private.grupo_autores_visibles(p_group_id));
$$;

-- La clave de orden (y cursor) del feed: día, franja, tipo e id. Ordenable
-- como texto en "C"; NO lleva la hora.
create or replace function private.grupo_cursor(p_dia date, p_franja text, p_tipo text, p_id text)
returns text
language sql
immutable
set search_path = pg_catalog
as $$
  select to_char(p_dia, 'YYYY-MM-DD') || '|'
         || case
              when p_tipo = 'insignia' then '4'
              when p_franja = 'noche' then '3'
              when p_franja = 'tarde' then '2'
              when p_franja = 'mañana' then '1'
              else '0'
            end
         || '|' || p_tipo || '|' || p_id;
$$;

-- Rankings de la semana de un grupo: todos los que están en los rankings y
-- son mayores de edad, con su valor (sin puesto; lo pone la RPC).
create or replace function private.grupo_rankings_calculo(p_group_id uuid, p_semana date)
returns table (ranking text, athlete_id uuid, nombre text, valor numeric)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  with part as (
    select p.athlete_id, p.nombre
      from private.grupo_participantes(p_group_id) p
     where p.en_rankings and not p.es_menor
  ),
  ids as (select array_agg(part.athlete_id) as ids from part),
  sem as (
    select s.* from ids, private.grupo_semanas(ids.ids, p_semana - 7 * 104, p_semana) s
  ),
  umbral as (
    select private.grupo_param('semana_cumplida') as cumplida,
           private.grupo_param('minimo_sesiones_semana') as minimo
  ),
  esta as (select s.* from sem s where s.semana = p_semana),
  -- Racha: semanas con plan cumplidas seguidas hasta esta. Cuentan las
  -- semanas CERRADAS y la que está en curso solo si ya está cumplida (como la
  -- vitrina, que solo mira cerradas). Una semana sin plan ni rompe ni cuenta.
  -- La LESIÓN NO SE MIRA: si una semana con lesión no rompiera la racha, el
  -- ranking dejaría deducir quién estuvo lesionado.
  tipos as (
    select s.athlete_id, s.semana,
           case
             when s.planificadas < u.minimo then 'neutra'
             when s.hechas::numeric / s.planificadas >= u.cumplida then 'cumplida'
             when s.semana + 6 >= private.grupo_hoy() then 'neutra'
             else 'rota'
           end as tipo
      from sem s, umbral u
  ),
  corte as (
    select t.athlete_id, max(t.semana) filter (where t.tipo = 'rota') as ultima_rota
      from tipos t group by t.athlete_id
  ),
  racha as (
    select t.athlete_id,
           count(*) filter (where t.tipo = 'cumplida' and (k.ultima_rota is null or t.semana > k.ultima_rota)) as n
      from tipos t join corte k on k.athlete_id = t.athlete_id
     group by t.athlete_id
  ),
  previas as (
    select s.athlete_id, avg(s.segundos_hechos) as media
      from sem s
     where s.semana between p_semana - 28 and p_semana - 7
     group by s.athlete_id
  ),
  inicio as (
    select (p_semana::timestamp at time zone 'Europe/Madrid') as desde,
           ((p_semana + 7)::timestamp at time zone 'Europe/Madrid') as hasta
  ),
  anima as (
    select x.autor, count(*) as n
      from (
        select ga.autor_athlete_id as autor from public.grupo_aplausos ga, inicio i
         where ga.autor_athlete_id in (select part.athlete_id from part)
           and ga.group_id = p_group_id
           and ga.creado_en >= i.desde and ga.creado_en < i.hasta
        union all
        select gc.autor_athlete_id from public.grupo_comentarios gc, inicio i
         where gc.autor_athlete_id in (select part.athlete_id from part)
           and gc.group_id = p_group_id
           and gc.borrado_en is null
           and gc.creado_en >= i.desde and gc.creado_en < i.hasta
      ) x
     group by x.autor
  )
  select 'constancia'::text, e.athlete_id, p.nombre, round(100.0 * e.hechas / e.planificadas)
    from esta e join part p on p.athlete_id = e.athlete_id, umbral u
   where e.planificadas >= u.minimo
  union all
  select 'racha', r.athlete_id, p.nombre, r.n::numeric
    from racha r join part p on p.athlete_id = r.athlete_id
   where r.n > 0
  union all
  select 'mejora', e.athlete_id, p.nombre, round(100.0 * (e.segundos_hechos - v.media) / v.media)
    from esta e join previas v on v.athlete_id = e.athlete_id join part p on p.athlete_id = e.athlete_id
   where v.media > 0
  union all
  select 'anima', a.autor, p.nombre, a.n::numeric
    from anima a join part p on p.athlete_id = a.autor
   where a.n > 0
  union all
  select 'horas', e.athlete_id, p.nombre, round(e.segundos_hechos / 3600.0, 1)
    from esta e join part p on p.athlete_id = e.athlete_id
   where e.segundos_hechos > 0;
$$;

comment on function private.grupo_rankings_calculo(uuid, date) is
  'Los cinco rankings de una semana: constancia (% de SU plan, con mínimo de sesiones), racha (semanas con plan cumplidas seguidas: cerradas + la actual si ya está cumplida; sin plan, neutra; la lesión no se mira), mejora (% de horas frente a la media de las 4 anteriores), anima (aplausos + comentarios dados en ESTE grupo) y horas. Solo en_rankings y mayores de edad.';

-- La meta común de una semana: lo hecho de los miembros activos mayores de
-- edad QUE COMPARTEN SUS ENTRENOS (agregado, sin nombres) frente a la meta del
-- grupo. Quien no consiente no entra en el agregado. Si quien mira
-- (p_viewer; NULL = el entrenador) no tiene al menos meta_minimo_participantes
-- (3) OTROS con plan esa semana dentro del agregado, las cifras
-- (planificadas, hechas, pct) y participantes van a NULL y solo queda si se
-- alcanzó: restando lo suyo, el agregado dejaría ver lo de uno o dos.
create or replace function private.grupo_meta_calculo(p_group_id uuid, p_semana date, p_viewer uuid)
returns table (semana date, planificadas integer, hechas integer, pct integer, meta_pct integer, alcanzada boolean, participantes integer)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  with part as (
    select array_agg(x.aid) as ids
      from private.grupo_autores_visibles(p_group_id) as x(aid)
  ),
  s as (
    select coalesce(sum(x.planificadas), 0)::int as pl,
           coalesce(sum(x.hechas), 0)::int as he,
           (count(*) filter (where x.planificadas > 0))::int as n,
           (count(*) filter (where x.planificadas > 0 and x.athlete_id is distinct from p_viewer))::int as otros
      from part, private.grupo_semanas(coalesce(part.ids, '{}'::uuid[]), p_semana, p_semana) x
  ),
  m as (
    select coalesce(g.meta_semanal_pct::int, round(private.grupo_param('meta_del_grupo') * 100)::int) as meta
      from public.athlete_groups g
     where g.id = p_group_id
  )
  , minimo as (
    select private.grupo_param('meta_minimo_participantes')::int as n
  )
  select p_semana,
         case when s.otros >= mi.n then s.pl end,
         case when s.otros >= mi.n then s.he end,
         case when s.otros >= mi.n and s.pl > 0 then floor(100.0 * s.he / s.pl)::int end,
         m.meta,
         (s.pl > 0 and 100.0 * s.he / s.pl >= m.meta),
         case when s.otros >= mi.n then s.n end
    from s, m, minimo mi;
$$;

comment on function private.grupo_meta_calculo(uuid, date, uuid) is
  'La meta común de una semana: agregado de los mayores que comparten sus entrenos; cifras y participantes a NULL si quien mira (p_viewer, NULL = entrenador) no tiene al menos meta_minimo_participantes OTROS con plan dentro.';

-- Las estadísticas de unos atletas para decidir insignias
-- (lib/grupo-social/insignias.ts). Una fila por atleta con jsonb ya agrupado.
-- p_con_grupo: si lleva el agregado del grupo (grupo_planificadas/hechas,
-- el mismo de la meta común: mayores que comparten sus entrenos). SOLO el
-- cron (con secreto) lo pide; al atleta le llegan a NULL.
create or replace function private.grupo_estadisticas(p_athlete_ids uuid[], p_hasta date, p_semanas integer, p_con_grupo boolean)
returns table (athlete_id uuid, group_id uuid, semanas jsonb, meses jsonb, records jsonb, ganadas jsonb)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  with atl as (
    select a.id, m.group_id
      from public.athletes a
      left join public.athlete_group_members m on m.athlete_id = a.id
     where a.id = any (p_athlete_ids)
  ),
  rango as (
    select date_trunc('week', p_hasta::timestamp)::date - 7 * (greatest(p_semanas, 1) - 1) as desde,
           p_hasta as hasta
  ),
  miembros as (
    select g.group_id, x.aid as athlete_id
      from (select distinct atl.group_id from atl where atl.group_id is not null and p_con_grupo) g
     cross join lateral private.grupo_autores_visibles(g.group_id) as x(aid)
  ),
  todos as (
    select array_agg(distinct x.id) as ids
      from (select atl.id from atl union select miembros.athlete_id from miembros) x
  ),
  sem as (
    select s.* from rango, todos, private.grupo_semanas(todos.ids, rango.desde, rango.hasta) s
  ),
  semg as (
    select mi.group_id, s.semana, sum(s.planificadas)::int as pl, sum(s.hechas)::int as he
      from sem s join miembros mi on mi.athlete_id = s.athlete_id
     group by mi.group_id, s.semana
  ),
  plan_mes as (
    select per.athlete_id as aid,
           to_char(wa.scheduled_date, 'YYYY-MM') as mes,
           count(*)::int as planificadas,
           (count(*) filter (where wa.status = 'completed'))::int as hechas
      from public.workout_assignments wa
      join public.microcycles mc on mc.id = wa.microcycle_id
      join public.mesocycles me on me.id = mc.mesocycle_id
      join public.periodizations per on per.id = me.periodization_id
     where per.athlete_id = any (p_athlete_ids)
       and wa.scheduled_date <= p_hasta
       and (wa.generated_status is null or wa.generated_status not in ('pending', 'rejected'))
     group by 1, 2
  ),
  hecho_mes as (
    select h.athlete_id as aid, to_char(h.dia, 'YYYY-MM') as mes, coalesce(sum(h.segundos), 0)::bigint as segundos
      from private.grupo_hecho(p_athlete_ids, date '2000-01-01', p_hasta) h
     group by 1, 2
  ),
  meses as (
    select coalesce(p.aid, h.aid) as aid, coalesce(p.mes, h.mes) as mes,
           coalesce(h.segundos, 0) as segundos,
           coalesce(p.planificadas, 0) as planificadas,
           coalesce(p.hechas, 0) as hechas
      from plan_mes p full join hecho_mes h on h.aid = p.aid and h.mes = p.mes
  ),
  dist as (
    select ia.athlete_id as aid,
           private.grupo_deporte_actividad(ia.type) as deporte,
           (ia.start_date_local at time zone 'UTC')::date as dia,
           ia.start_date_local as t,
           ia.distance_m as m
      from public.intervals_activities ia
     where ia.athlete_id = any (p_athlete_ids)
       and upper(coalesce(ia.source, '')) <> 'STRAVA'
       and ia.distance_m > 0
       and ia.start_date_local < ((p_hasta + 1)::timestamp at time zone 'UTC')
  ),
  dist_prev as (
    select d.*,
           max(d.m) over (partition by d.aid, d.deporte order by d.t, d.m
                          rows between unbounded preceding and 1 preceding) as previo
      from dist d
     where d.deporte in ('natacion', 'carrera', 'ciclismo')
  )
  select atl.id,
         atl.group_id,
         coalesce((
           select jsonb_agg(jsonb_build_object(
                    'semana', s.semana,
                    'planificadas', s.planificadas,
                    'hechas', s.hechas,
                    'nados_hechos', s.nados_hechos,
                    'segundos_hechos', s.segundos_hechos,
                    'lesion', s.lesion,
                    'grupo_planificadas', case when p_con_grupo then coalesce(g.pl, 0) end,
                    'grupo_hechas', case when p_con_grupo then coalesce(g.he, 0) end,
                    'meta_pct', gr.meta_semanal_pct
                  ) order by s.semana)
             from sem s
             left join semg g on g.group_id = atl.group_id and g.semana = s.semana
             left join public.athlete_groups gr on gr.id = atl.group_id
            where s.athlete_id = atl.id
         ), '[]'::jsonb),
         coalesce((
           select jsonb_agg(jsonb_build_object(
                    'mes', me.mes, 'segundos', me.segundos,
                    'planificadas', me.planificadas, 'hechas', me.hechas
                  ) order by me.mes)
             from meses me where me.aid = atl.id
         ), '[]'::jsonb),
         coalesce((
           select jsonb_agg(jsonb_build_object('deporte', d.deporte, 'dia', d.dia, 'metros', round(d.m))
                            order by d.t)
             from dist_prev d
            where d.aid = atl.id and (d.previo is null or d.m > d.previo)
         ), '[]'::jsonb),
         coalesce((
           select jsonb_agg(jsonb_build_object('clave', gi.clave, 'periodo', gi.periodo) order by gi.ganada_en)
             from public.grupo_insignias gi where gi.athlete_id = atl.id
         ), '[]'::jsonb)
    from atl;
$$;

comment on function private.grupo_estadisticas(uuid[], date, integer, boolean) is
  'Lo que lib/grupo-social/insignias.ts necesita por atleta: semanas (con lo del grupo si p_con_grupo, si no a NULL, y su meta), meses de toda su historia (segundos, planificadas, hechas), récords de distancia (cada vez que superó su mejor marca en natación/carrera/ciclismo, de intervals.icu sin Strava) e insignias ya ganadas.';

revoke all on function private.grupo_param(text) from public;
revoke all on function private.grupo_hoy() from public;
revoke all on function private.grupo_lunes() from public;
revoke all on function private.grupo_es_menor(date) from public;
revoke all on function private.grupo_franja(integer) from public;
revoke all on function private.grupo_nombre_visible(text, text) from public;
revoke all on function private.grupo_primera_linea(text) from public;
revoke all on function private.grupo_deporte_libre(text) from public;
revoke all on function private.grupo_etiqueta_deporte(text) from public;
revoke all on function private.grupo_titulo(text, text) from public;
revoke all on function private.grupo_deporte_actividad(text) from public;
revoke all on function private.grupo_tiene_sesion_hecha(uuid, date, text) from public;
revoke all on function private.grupo_hecho(uuid[], date, date) from public;
revoke all on function private.grupo_semanas(uuid[], date, date) from public;
revoke all on function private.grupo_participantes(uuid) from public;
revoke all on function private.grupo_contexto(uuid) from public;
revoke all on function private.grupo_item_info(text, text) from public;
revoke all on function private.grupo_item_visible(text, text) from public;
revoke all on function private.grupo_acceso_item(text, text) from public;
revoke all on function private.grupo_autores_visibles(uuid) from public;
revoke all on function private.grupo_n_aplausos(text, text, uuid) from public;
revoke all on function private.grupo_cursor(date, text, text, text) from public;
revoke all on function private.grupo_rankings_calculo(uuid, date) from public;
revoke all on function private.grupo_meta_calculo(uuid, date, uuid) from public;
revoke all on function private.grupo_estadisticas(uuid[], date, integer, boolean) from public;

-- ---------------------------------------------------------------------------
-- 5) RPC · consentimiento
-- ---------------------------------------------------------------------------

create or replace function public.grupo_mis_ajustes()
returns table (
  athlete_id             uuid,
  group_id               uuid,
  group_nombre           text,
  comparte_entrenos      boolean,
  comparte_insignias     boolean,
  en_rankings            boolean,
  consentido_en          timestamptz,
  consentimiento_version text,
  es_menor               boolean
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select a.id,
         m.group_id,
         g.name,
         coalesce(s.comparte_entrenos, false),
         coalesce(s.comparte_insignias, false),
         coalesce(s.en_rankings, false),
         s.consentido_en,
         s.consentimiento_version,
         private.grupo_es_menor(a.birthdate)
    from public.athletes a
    left join public.athlete_group_members m on m.athlete_id = a.id
    left join public.athlete_groups g on g.id = m.group_id
    left join public.grupo_social_ajustes s on s.athlete_id = a.id
   where a.user_id = auth.uid()
     and a.is_active
   order by (m.group_id is null), m.added_at, a.id;
$$;

comment on function public.grupo_mis_ajustes() is
  'ATLETA. Sus fichas (normalmente una) con su grupo y sus tres consentimientos (false si no hay fila) y si es menor. Sin grupo: group_id NULL (la pestaña abre el chat). Para decidir si enseñar la hoja de consentimiento: comparar consentimiento_version con la vigente de lib/grupo-social/parametros.ts.';

create or replace function public.grupo_guardar_ajustes(
  p_comparte_entrenos  boolean,
  p_comparte_insignias boolean,
  p_en_rankings        boolean,
  p_version            text,
  p_athlete_id         uuid default null
)
returns void
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  v_athlete uuid;
  v_menor boolean;
  v_alguno boolean := coalesce(p_comparte_entrenos, false) or coalesce(p_comparte_insignias, false) or coalesce(p_en_rankings, false);
  v_version text := nullif(btrim(coalesce(p_version, '')), '');
begin
  select a.id, private.grupo_es_menor(a.birthdate) into v_athlete, v_menor
    from public.athletes a
   where a.user_id = auth.uid()
     and a.is_active
     and (p_athlete_id is null or a.id = p_athlete_id)
   order by a.created_at, a.id
   limit 1;
  if v_athlete is null then
    raise exception 'grupo_social: sin_atleta' using errcode = '42501';
  end if;
  if v_alguno and v_menor then
    raise exception 'grupo_social: menor' using errcode = '42501';
  end if;
  if v_alguno and (v_version is null or char_length(v_version) > 40) then
    raise exception 'grupo_social: version_no_valida' using errcode = '22023';
  end if;

  insert into public.grupo_social_ajustes as s
    (athlete_id, comparte_entrenos, comparte_insignias, en_rankings, consentido_en, consentimiento_version, actualizado_en)
  values
    (v_athlete, coalesce(p_comparte_entrenos, false), coalesce(p_comparte_insignias, false), coalesce(p_en_rankings, false),
     case when v_alguno then now() end, v_version, now())
  on conflict (athlete_id) do update
    set comparte_entrenos      = excluded.comparte_entrenos,
        comparte_insignias     = excluded.comparte_insignias,
        en_rankings            = excluded.en_rankings,
        consentido_en          = excluded.consentido_en,
        consentimiento_version = coalesce(excluded.consentimiento_version, s.consentimiento_version),
        actualizado_en         = now();

  insert into public.grupo_consentimientos_historial
    (athlete_id, comparte_entrenos, comparte_insignias, en_rankings, consentimiento_version)
  values
    (v_athlete, coalesce(p_comparte_entrenos, false), coalesce(p_comparte_insignias, false), coalesce(p_en_rankings, false), v_version);
end;
$$;

comment on function public.grupo_guardar_ajustes(boolean, boolean, boolean, text, uuid) is
  'ATLETA. Guarda sus tres consentimientos (todo false = revocar, igual de fácil) y deja rastro en grupo_consentimientos_historial. Activar alguno exige p_version (1-40) y ser mayor de edad (si no, 42501 menor). p_athlete_id solo si el usuario tiene más de una ficha.';

create or replace function public.grupo_consentimientos(p_group_id uuid)
returns table (
  athlete_id             uuid,
  nombre                 text,
  comparte_entrenos      boolean,
  comparte_insignias     boolean,
  en_rankings            boolean,
  consentido_en          timestamptz,
  consentimiento_version text,
  es_menor               boolean
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
#variable_conflict use_column
begin
  if not public.fn_grupo_del_entrenador(p_group_id) then
    raise exception 'grupo_social: solo_entrenador' using errcode = '42501';
  end if;
  return query
    select p.athlete_id, p.nombre, p.comparte_entrenos, p.comparte_insignias, p.en_rankings,
           s.consentido_en, s.consentimiento_version, p.es_menor
      from private.grupo_participantes(p_group_id) p
      left join public.grupo_social_ajustes s on s.athlete_id = p.athlete_id
     order by p.nombre;
end;
$$;

comment on function public.grupo_consentimientos(uuid) is
  'ENTRENADOR del grupo. Quién ha consentido qué (sin forzar a nadie: no hay RPC para que el entrenador lo cambie).';

-- ---------------------------------------------------------------------------
-- 6) RPC · feed, rankings y meta
-- ---------------------------------------------------------------------------

create or replace function public.grupo_feed(
  p_antes    text    default null,
  p_limite   integer default 30,
  p_group_id uuid    default null
)
returns table (
  item_tipo        text,
  item_id          text,
  athlete_id       uuid,
  nombre           text,
  es_mio           boolean,
  deporte          text,
  titulo           text,
  duracion_s       integer,
  distancia_m      integer,
  dia              date,
  franja           text,
  insignia_clave   text,
  insignia_periodo text,
  n_aplausos       integer,
  yo_aplaudi       boolean,
  n_comentarios    integer,
  cursor_feed      text
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
#variable_conflict use_column
declare
  v record;
  v_lim integer := least(greatest(coalesce(p_limite, 30), 1), 100);
  v_hoy date := private.grupo_hoy();
  v_desde date := private.grupo_hoy() - private.grupo_param('dias_del_feed')::int;
begin
  select * into v from private.grupo_contexto(p_group_id);
  if not v.es_entrenador then
    if v.es_menor then
      raise exception 'grupo_social: menor' using errcode = '42501';
    end if;
    if not v.comparte_entrenos then
      raise exception 'grupo_social: sin_consentimiento' using errcode = '42501';
    end if;
  end if;

  return query
  with part as (
    select p.* from private.grupo_participantes(v.group_id) p where not p.es_menor
  ),
  vis as (
    select part.athlete_id from part where part.comparte_entrenos
  ),
  ent as (
    select array_agg(vis.athlete_id) as ids from vis
  ),
  items as (
    select h.item_tipo, h.item_id, h.athlete_id, h.deporte, h.titulo, h.segundos, h.metros, h.dia, h.franja,
           null::text as clave, null::text as periodo
      from ent, private.grupo_hecho(ent.ids, v_desde, v_hoy) h
    union all
    select 'insignia'::text, gi.id::text, gi.athlete_id, null::text, null::text, null::integer, null::integer,
           (gi.ganada_en at time zone 'Europe/Madrid')::date, null::text, gi.clave, gi.periodo
      from public.grupo_insignias gi
      join part on part.athlete_id = gi.athlete_id
     where part.comparte_insignias
       and gi.ganada_en >= (v_desde::timestamp at time zone 'Europe/Madrid')
  ),
  con_clave as (
    select i.*, private.grupo_cursor(i.dia, i.franja, i.item_tipo, i.item_id) as k from items i
  ),
  pagina as (
    select c.* from con_clave c
     where p_antes is null or c.k collate "C" < p_antes collate "C"
     order by c.k collate "C" desc
     limit v_lim
  )
  select pg.item_tipo,
         pg.item_id,
         pg.athlete_id,
         part.nombre,
         coalesce(pg.athlete_id = v.athlete_id, false),
         pg.deporte,
         pg.titulo,
         pg.segundos,
         pg.metros,
         pg.dia,
         pg.franja,
         pg.clave,
         pg.periodo,
         -- Aplausos y comentarios: los de ESTE grupo y de autores que hoy
         -- comparten sus entrenos (los del entrenador siempre).
         (select count(*) from public.grupo_aplausos ga
           where ga.item_tipo = pg.item_tipo and ga.item_id = pg.item_id
             and ga.group_id = v.group_id
             and ga.autor_athlete_id in (select vis.athlete_id from vis))::int,
         exists (select 1 from public.grupo_aplausos ga
                  where ga.item_tipo = pg.item_tipo and ga.item_id = pg.item_id
                    and ga.group_id = v.group_id
                    and ga.autor_athlete_id = v.athlete_id),
         (select count(*) from public.grupo_comentarios gc
           where gc.item_tipo = pg.item_tipo and gc.item_id = pg.item_id and gc.borrado_en is null
             and gc.group_id = v.group_id
             and (gc.autor_athlete_id is null or gc.autor_athlete_id in (select vis.athlete_id from vis)))::int,
         pg.k
    from pagina pg
    join part on part.athlete_id = pg.athlete_id
   order by pg.k collate "C" desc;
end;
$$;

comment on function public.grupo_feed(text, integer, uuid) is
  'ATLETA miembro que comparte sus entrenos (si no: 42501 sin_consentimiento; menor: 42501 menor) o ENTRENADOR del grupo (p_group_id). Lo hecho de los compañeros que comparten (y lo propio): item_tipo sesion|actividad|insignia, nombre «Ana G.», deporte, título, duración, distancia, día, franja (mañana|tarde|noche|NULL: sin actividad real casada), aplausos (y si yo aplaudí) y comentarios de ESTE grupo y de autores que hoy comparten sus entrenos (los del entrenador siempre). Últimos dias_del_feed días. Paginación: p_antes = el cursor_feed de la última fila recibida (texto opaco; NO lleva hora). Nunca pulso, potencia, ritmo, GPS, hora, RPE, sensaciones, notas ni lesiones.';

create or replace function public.grupo_rankings_semana(p_semana date default null, p_group_id uuid default null)
returns table (ranking text, puesto integer, athlete_id uuid, nombre text, valor numeric, es_mio boolean)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
#variable_conflict use_column
declare
  v record;
  v_semana date := date_trunc('week', coalesce(p_semana, private.grupo_hoy())::timestamp)::date;
begin
  select * into v from private.grupo_contexto(p_group_id);
  if not v.es_entrenador then
    if v.es_menor then
      raise exception 'grupo_social: menor' using errcode = '42501';
    end if;
    if not v.en_rankings then
      raise exception 'grupo_social: sin_consentimiento' using errcode = '42501';
    end if;
    -- El atleta, solo esta semana o la anterior: semanas viejas una a una
    -- dejarían reconstruir la historia de cada compañero.
    if v_semana not in (private.grupo_lunes(), private.grupo_lunes() - 7) then
      raise exception 'grupo_social: semana_no_permitida' using errcode = '22023';
    end if;
  end if;

  return query
    with r as (
      select c.ranking,
             (rank() over (partition by c.ranking order by c.valor desc))::int as puesto,
             c.athlete_id, c.nombre, c.valor
        from private.grupo_rankings_calculo(v.group_id, v_semana) c
    )
    select r.ranking, r.puesto, r.athlete_id, r.nombre, r.valor, coalesce(r.athlete_id = v.athlete_id, false)
      from r
     where v.es_entrenador or r.puesto <= 3 or r.athlete_id = v.athlete_id
     order by r.ranking, r.puesto, r.nombre;
end;
$$;

comment on function public.grupo_rankings_semana(date, uuid) is
  'Rankings de la semana (lunes de p_semana; por defecto, la actual): ranking constancia (% de su plan) | racha (semanas con plan cumplidas seguidas; la lesión no se mira) | mejora (% de horas frente a la media de las 4 anteriores) | anima (aplausos + comentarios dados en el grupo) | horas (h, 1 decimal). ATLETA en los rankings: podio (puesto <= 3, con empates) + su fila (es_mio), y SOLO la semana actual o la anterior (otra: 22023 semana_no_permitida); si no consiente, 42501 sin_consentimiento. ENTRENADOR del grupo (p_group_id): la tabla entera, cualquier semana. Solo atletas con en_rankings y mayores de edad.';

create or replace function public.grupo_meta_semana(p_semana date default null, p_group_id uuid default null)
returns table (semana date, planificadas integer, hechas integer, pct integer, meta_pct integer, alcanzada boolean, participantes integer)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
#variable_conflict use_column
declare
  v record;
  v_semana date := date_trunc('week', coalesce(p_semana, private.grupo_hoy())::timestamp)::date;
begin
  select * into v from private.grupo_contexto(p_group_id);
  if not v.es_entrenador and v_semana not in (private.grupo_lunes(), private.grupo_lunes() - 7) then
    raise exception 'grupo_social: semana_no_permitida' using errcode = '22023';
  end if;
  return query select * from private.grupo_meta_calculo(v.group_id, v_semana, v.athlete_id);
end;
$$;

comment on function public.grupo_meta_semana(date, uuid) is
  'Meta común de la semana: sesiones planificadas y hechas de los miembros activos mayores de edad QUE COMPARTEN SUS ENTRENOS (agregado, sin nombres), pct (entero, NULL sin plan), meta_pct (athlete_groups.meta_semanal_pct o 85), alcanzada y cuántos tenían plan (participantes). Si quien mira no tiene al menos meta_minimo_participantes (3) OTROS con plan en el agregado, planificadas/hechas/pct/participantes van a NULL y solo quedan alcanzada y meta_pct. La ve cualquier miembro (sin consentir; solo la semana actual o la anterior, si no 22023 semana_no_permitida) y el entrenador del grupo (p_group_id, cualquier semana).';

-- ---------------------------------------------------------------------------
-- 7) RPC · aplausos y comentarios
-- ---------------------------------------------------------------------------

create or replace function public.grupo_aplaudir(p_item_tipo text, p_item_id text)
returns integer
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
#variable_conflict use_column
declare
  a record;
  n integer;
begin
  select * into a from private.grupo_acceso_item(p_item_tipo, p_item_id);
  if a.es_entrenador or a.viewer is null then
    raise exception 'grupo_social: solo_atletas' using errcode = '42501';
  end if;
  if a.viewer = a.dueno then
    raise exception 'grupo_social: propio' using errcode = '22023';
  end if;
  insert into public.grupo_aplausos (item_tipo, item_id, autor_athlete_id, dueno_athlete_id, group_id)
  values (p_item_tipo, p_item_id, a.viewer, a.dueno, a.group_id)
  on conflict on constraint grupo_aplausos_pkey do nothing;
  return private.grupo_n_aplausos(p_item_tipo, p_item_id, a.group_id);
end;
$$;

comment on function public.grupo_aplaudir(text, text) is
  'ATLETA que ve el ítem (grupo_acceso_item; de los últimos dias_del_feed días). Aplaude (idempotente; uno no se aplaude a sí mismo) y devuelve cuántos aplausos ve el grupo (los de este grupo y de autores que comparten). Después, el SERVIDOR de Nexo pide grupo_push_destinos_item(…, ''aplauso'', <secreto>, <user_id>) para avisar al dueño.';

create or replace function public.grupo_quitar_aplauso(p_item_tipo text, p_item_id text)
returns integer
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
#variable_conflict use_column
declare
  v_ids uuid[];
  v_grupo uuid;
begin
  select array_agg(a.id) into v_ids from public.athletes a where a.user_id = auth.uid();
  delete from public.grupo_aplausos ga
   where ga.item_tipo = p_item_tipo and ga.item_id = p_item_id
     and ga.autor_athlete_id = any (coalesce(v_ids, '{}'::uuid[]));
  select m.group_id into v_grupo
    from private.grupo_item_info(p_item_tipo, p_item_id) i
    join public.athlete_group_members m on m.athlete_id = i.dueno;
  return coalesce(private.grupo_n_aplausos(p_item_tipo, p_item_id, v_grupo), 0);
end;
$$;

comment on function public.grupo_quitar_aplauso(text, text) is
  'ATLETA. Quita SU aplauso (aunque ya no vea el ítem) y devuelve cuántos ve el grupo (0 si el ítem ya no existe).';

create or replace function public.grupo_comentar(p_item_tipo text, p_item_id text, p_cuerpo text)
returns uuid
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
#variable_conflict use_column
declare
  a record;
  v_cuerpo text := btrim(coalesce(p_cuerpo, ''));
  v_id uuid;
begin
  select * into a from private.grupo_acceso_item(p_item_tipo, p_item_id);
  if char_length(v_cuerpo) < 1 or char_length(v_cuerpo) > private.grupo_param('max_comentario')::int then
    raise exception 'grupo_social: texto_no_valido' using errcode = '22023';
  end if;
  insert into public.grupo_comentarios
    (item_tipo, item_id, dueno_athlete_id, group_id, autor_user_id, autor_athlete_id, cuerpo)
  values
    (p_item_tipo, p_item_id, a.dueno, a.group_id, auth.uid(), a.viewer, v_cuerpo)
  returning id into v_id;
  return v_id;
end;
$$;

comment on function public.grupo_comentar(text, text, text) is
  'ATLETA que ve el ítem o ENTRENADOR del grupo (ítems de los últimos dias_del_feed días). Comenta (1..max_comentario caracteres) y devuelve el id. Después, grupo_push_destinos_item(…, ''comentario'') avisa al dueño (el entrenador con su sesión; un atleta, por el servidor de Nexo con secreto).';

create or replace function public.grupo_borrar_comentario(p_comentario_id uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  n integer;
begin
  -- Del borrado se guarda solo que se borró (quién y cuándo): el texto se vacía.
  update public.grupo_comentarios gc
     set borrado_en = now(), borrado_por = auth.uid(), cuerpo = ''
   where gc.id = p_comentario_id
     and gc.borrado_en is null
     and (gc.autor_user_id = auth.uid() or public.fn_grupo_del_entrenador(gc.group_id));
  get diagnostics n = row_count;
  return n > 0;
end;
$$;

comment on function public.grupo_borrar_comentario(uuid) is
  'Su AUTOR o el ENTRENADOR del grupo (moderación) borran un comentario (borrado lógico: queda quién y cuándo, el texto se vacía). true si lo borró.';

create or replace function public.grupo_comentarios_de(p_item_tipo text, p_item_id text)
returns table (
  id                  uuid,
  autor_nombre        text,
  autor_es_entrenador boolean,
  es_mio              boolean,
  cuerpo              text,
  creado_en           timestamptz,
  puedo_borrar        boolean
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
#variable_conflict use_column
declare
  a record;
begin
  select * into a from private.grupo_acceso_item(p_item_tipo, p_item_id);
  return query
    select gc.id,
           case when gc.autor_athlete_id is null
                then coalesce(nullif(btrim(pr.display_name), ''), 'Entrenador')
                else private.grupo_nombre_visible(au.first_name, au.last_name) end,
           gc.autor_athlete_id is null,
           gc.autor_user_id = auth.uid(),
           gc.cuerpo,
           gc.creado_en,
           (gc.autor_user_id = auth.uid() or a.es_entrenador)
      from public.grupo_comentarios gc
      left join public.athletes au on au.id = gc.autor_athlete_id
      left join public.profiles pr on pr.id = gc.autor_user_id
     where gc.item_tipo = p_item_tipo and gc.item_id = p_item_id and gc.borrado_en is null
       and gc.group_id = a.group_id
       and (gc.autor_athlete_id is null
            or gc.autor_athlete_id in (select private.grupo_autores_visibles(a.group_id)))
     order by gc.creado_en;
end;
$$;

comment on function public.grupo_comentarios_de(text, text) is
  'Los comentarios vivos de un ítem que quien llama ve, del grupo ACTUAL del dueño y de autores que hoy comparten sus entrenos (los del entrenador, siempre): autor («Ana G.» o el nombre del entrenador), si es el entrenador, si es mío, texto, cuándo y si puedo borrarlo.';

-- ---------------------------------------------------------------------------
-- 8) RPC · tablón del entrenador
-- ---------------------------------------------------------------------------

create or replace function public.grupo_tablon_leer(p_group_id uuid default null, p_limite integer default 20)
returns table (
  id            uuid,
  group_id      uuid,
  cuerpo        text,
  adjunto_path  text,
  adjunto_mime  text,
  fijado        boolean,
  creado_en     timestamptz,
  coach_nombre  text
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
  select * into v from private.grupo_contexto(p_group_id);
  return query
    select t.id, t.group_id, t.cuerpo, t.adjunto_path, t.adjunto_mime, t.fijado, t.creado_en,
           coalesce(nullif(btrim(pr.display_name), ''), 'Entrenador')
      from public.grupo_tablon t
      left join public.profiles pr on pr.id = t.coach_id
     where t.group_id = v.group_id
     order by t.fijado desc, t.creado_en desc
     limit least(greatest(coalesce(p_limite, 20), 1), 100);
end;
$$;

comment on function public.grupo_tablon_leer(uuid, integer) is
  'Cualquier MIEMBRO del grupo (sin consentir) o su ENTRENADOR (p_group_id). Lo fijado primero, luego lo último. La foto se lee del bucket privado grupo-adjuntos con URL firmada (createSignedUrl).';

create or replace function public.grupo_tablon_publicar(
  p_group_id      uuid,
  p_cuerpo        text,
  p_adjunto_path  text    default null,
  p_adjunto_mime  text    default null,
  p_adjunto_bytes integer default null,
  p_fijado        boolean default false
)
returns uuid
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  v_cuerpo text := btrim(coalesce(p_cuerpo, ''));
  v_id uuid;
begin
  if not public.fn_grupo_del_entrenador(p_group_id) then
    raise exception 'grupo_social: solo_entrenador' using errcode = '42501';
  end if;
  if char_length(v_cuerpo) > 2000 or (char_length(v_cuerpo) < 1 and p_adjunto_path is null) then
    raise exception 'grupo_social: texto_no_valido' using errcode = '22023';
  end if;
  if p_adjunto_path is not null then
    if split_part(p_adjunto_path, '/', 1) <> p_group_id::text
       or p_adjunto_mime is null or p_adjunto_bytes is null then
      raise exception 'grupo_social: adjunto_no_valido' using errcode = '22023';
    end if;
    if not exists (
      select 1 from storage.objects o
       where o.bucket_id = 'grupo-adjuntos' and o.name = p_adjunto_path
    ) then
      raise exception 'grupo_social: adjunto_no_subido' using errcode = '22023';
    end if;
  end if;
  insert into public.grupo_tablon (group_id, coach_id, cuerpo, adjunto_path, adjunto_mime, adjunto_bytes, fijado)
  values (p_group_id, auth.uid(), v_cuerpo, p_adjunto_path, p_adjunto_mime, p_adjunto_bytes, coalesce(p_fijado, false))
  returning id into v_id;
  return v_id;
end;
$$;

comment on function public.grupo_tablon_publicar(uuid, text, text, text, integer, boolean) is
  'ENTRENADOR del grupo. Publica en el tablón (texto 0..2000, vacío solo con foto; la foto ya subida a grupo-adjuntos/<group_id>/…). Devuelve el id. Después la app del entrenador avisa a todos con grupo_push_destinos_grupo.';

create or replace function public.grupo_tablon_fijar(p_id uuid, p_fijado boolean)
returns boolean
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  n integer;
begin
  update public.grupo_tablon t
     set fijado = coalesce(p_fijado, false)
   where t.id = p_id and public.fn_grupo_del_entrenador(t.group_id);
  get diagnostics n = row_count;
  return n > 0;
end;
$$;

comment on function public.grupo_tablon_fijar(uuid, boolean) is 'ENTRENADOR del grupo. Fija o suelta una entrada del tablón. true si la cambió.';

create or replace function public.grupo_tablon_borrar(p_id uuid)
returns text
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  v_path text;
  n integer;
begin
  delete from public.grupo_tablon t
   where t.id = p_id and public.fn_grupo_del_entrenador(t.group_id)
  returning t.adjunto_path into v_path;
  get diagnostics n = row_count;
  if n = 0 then
    raise exception 'grupo_social: solo_entrenador' using errcode = '42501';
  end if;
  return v_path;
end;
$$;

comment on function public.grupo_tablon_borrar(uuid) is
  'ENTRENADOR del grupo. Quita una entrada del tablón y devuelve la ruta de su foto (o NULL) para que la app la quite del bucket con su policy de borrado.';

-- ---------------------------------------------------------------------------
-- 9) RPC · insignias
-- ---------------------------------------------------------------------------

create or replace function public.grupo_insignias_de(p_athlete_id uuid default null)
returns table (id uuid, athlete_id uuid, clave text, periodo text, ganada_en timestamptz, detalle jsonb)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select gi.id, gi.athlete_id, gi.clave, gi.periodo, gi.ganada_en, gi.detalle
    from public.grupo_insignias gi
    join public.athletes a on a.id = gi.athlete_id
   where (p_athlete_id is null and a.user_id = auth.uid())
      or (p_athlete_id is not null and gi.athlete_id = p_athlete_id
          and (public.fn_athlete_is_self(p_athlete_id) or public.fn_athlete_managed_by_coach(p_athlete_id)))
   order by gi.ganada_en desc;
$$;

comment on function public.grupo_insignias_de(uuid) is
  'La vitrina: las insignias del ATLETA que llama (sin parámetro) o de un atleta del ENTRENADOR que llama. Nadie más.';

create or replace function public.grupo_estadisticas_para_insignias(
  p_secreto     text,
  p_hasta       date    default null,
  p_semanas     integer default 60,
  p_athlete_ids uuid[]  default null
)
returns table (athlete_id uuid, group_id uuid, semanas jsonb, meses jsonb, records jsonb, ganadas jsonb)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
set statement_timeout = '120s'
as $$
#variable_conflict use_column
declare
  v_ids uuid[];
begin
  perform private.assert_webhook_secret('grupo_cron', p_secreto);
  v_ids := coalesce(p_athlete_ids, (
    select array_agg(m.athlete_id)
      from public.athlete_group_members m
      join public.athletes a on a.id = m.athlete_id
     where a.is_active
  ));
  return query
    select * from private.grupo_estadisticas(coalesce(v_ids, '{}'::uuid[]),
                                             coalesce(p_hasta, private.grupo_hoy()),
                                             least(greatest(coalesce(p_semanas, 60), 1), 260),
                                             true);
end;
$$;

comment on function public.grupo_estadisticas_para_insignias(text, date, integer, uuid[]) is
  'CRON con secreto grupo_cron (GRUPO_CRON_DB_SECRET). Por atleta (p_athlete_ids; el cron los pide en lotes con grupo_atletas_para_insignias; NULL = todos los miembros activos de algún grupo): semanas [{semana, planificadas, hechas, nados_hechos, segundos_hechos, lesion, grupo_planificadas, grupo_hechas, meta_pct}] (grupo_* = el agregado de la meta común: mayores que comparten sus entrenos), meses [{mes, segundos, planificadas, hechas}] de toda su historia, records [{deporte, dia, metros}] y ganadas [{clave, periodo}]. Entrada de evaluarInsignias (lib/grupo-social/insignias.ts).';

create or replace function public.grupo_atletas_para_insignias(p_secreto text)
returns table (athlete_id uuid)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
#variable_conflict use_column
begin
  perform private.assert_webhook_secret('grupo_cron', p_secreto);
  return query
    select m.athlete_id
      from public.athlete_group_members m
      join public.athletes a on a.id = m.athlete_id
     where a.is_active
     order by m.athlete_id;
end;
$$;

comment on function public.grupo_atletas_para_insignias(text) is
  'CRON con secreto grupo_cron. Los atletas activos de algún grupo, para pedir grupo_estadisticas_para_insignias en lotes (una llamada con todos puede pasar del statement_timeout).';

create or replace function public.grupo_mis_estadisticas_para_insignias(p_hasta date default null, p_semanas integer default 60)
returns table (athlete_id uuid, group_id uuid, semanas jsonb, meses jsonb, records jsonb, ganadas jsonb)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
#variable_conflict use_column
declare
  v_ids uuid[];
begin
  select array_agg(a.id) into v_ids from public.athletes a where a.user_id = auth.uid() and a.is_active;
  if v_ids is null then
    raise exception 'grupo_social: sin_atleta' using errcode = '42501';
  end if;
  return query
    select * from private.grupo_estadisticas(v_ids,
                                             coalesce(p_hasta, private.grupo_hoy()),
                                             least(greatest(coalesce(p_semanas, 60), 1), 260),
                                             false);
end;
$$;

comment on function public.grupo_mis_estadisticas_para_insignias(date, integer) is
  'ATLETA. Lo mismo que grupo_estadisticas_para_insignias, SOLO de sus fichas y SIN el agregado del grupo (grupo_planificadas y grupo_hechas a NULL: restando lo suyo se deduciría lo de quien no consiente; meta_del_grupo la decide solo el cron): para que Nexo enseñe al momento su progreso y las próximas. SOLO LECTURA: otorgar es del cron.';

create or replace function public.grupo_otorgar_insignias(p_secreto text, p_insignias jsonb)
returns table (id uuid, athlete_id uuid, clave text, periodo text, detalle jsonb, ganada_en timestamptz)
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
#variable_conflict use_column
begin
  perform private.assert_webhook_secret('grupo_cron', p_secreto);
  if jsonb_typeof(coalesce(p_insignias, '[]'::jsonb)) <> 'array' then
    raise exception 'grupo_social: insignias_no_validas' using errcode = '22023';
  end if;
  return query
    with entrada as (
      select (e ->> 'athlete_id')::uuid as aid,
             e ->> 'clave' as clave,
             e ->> 'periodo' as periodo,
             coalesce(e -> 'detalle', '{}'::jsonb) as detalle
        from jsonb_array_elements(coalesce(p_insignias, '[]'::jsonb)) as e
    ),
    puestas as (
      insert into public.grupo_insignias (athlete_id, clave, periodo, detalle)
      select en.aid, en.clave, en.periodo, en.detalle
        from entrada en
        join public.athletes a on a.id = en.aid
      on conflict on constraint grupo_insignias_unica do nothing
      returning grupo_insignias.id, grupo_insignias.athlete_id, grupo_insignias.clave,
                grupo_insignias.periodo, grupo_insignias.detalle, grupo_insignias.ganada_en
    )
    select * from puestas;
end;
$$;

comment on function public.grupo_otorgar_insignias(text, jsonb) is
  'CRON con secreto grupo_cron. Inserta [{athlete_id, clave, periodo, detalle}] (las repetidas se ignoran) y devuelve SOLO las nuevas, para avisar al atleta.';

-- ---------------------------------------------------------------------------
-- 10) RPC · avisos push
-- ---------------------------------------------------------------------------
-- Las suscripciones (endpoint, p256dh, auth) NUNCA llegan al navegador de un
-- atleta: sus destinos los pide el SERVIDOR de Nexo con el secreto
-- grupo_cron, o el entrenador del grupo con su sesión (sus comentarios). El
-- registro de avisos y la marca de cada comentario se escriben bajo un
-- candado por destinatario (pg_advisory_xact_lock): dos aplausos a la vez
-- dan un aviso, no dos.

create or replace function public.grupo_push_destinos_item(
  p_item_tipo     text,
  p_item_id       text,
  p_motivo        text,
  p_secreto       text default null,
  p_autor_user_id uuid default null
)
returns table (
  athlete_id    uuid,
  endpoint      text,
  p256dh        text,
  auth          text,
  autores       text[],
  total_autores integer,
  titulo_item   text
)
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
#variable_conflict use_column
declare
  v_it record;
  v_autor_user uuid;
  v_autor_atleta uuid;
  v_coment record;
  v_ventana interval;
  v_ultimo timestamptz;
  v_autores text[];
  v_total integer;
begin
  if p_motivo is null or p_motivo not in ('aplauso', 'comentario') then
    raise exception 'grupo_social: motivo_no_valido' using errcode = '22023';
  end if;

  if p_secreto is not null then
    -- (b) El servidor de Nexo: secreto + quién aplaudió o comentó.
    perform private.assert_webhook_secret('grupo_cron', p_secreto);
    if p_autor_user_id is null then
      raise exception 'grupo_social: sin_accion' using errcode = '42501';
    end if;
    select * into v_it from private.grupo_item_visible(p_item_tipo, p_item_id);
    v_autor_user := p_autor_user_id;
  else
    -- (a) El entrenador del grupo con su sesión. Un atleta con su JWT, nunca.
    if auth.uid() is null then
      raise exception 'grupo_social: sin_sesion' using errcode = '42501';
    end if;
    if not exists (select 1 from public.athlete_groups g where public.fn_grupo_del_entrenador(g.id)) then
      raise exception 'grupo_social: solo_entrenador' using errcode = '42501';
    end if;
    select * into v_it from private.grupo_item_visible(p_item_tipo, p_item_id);
    if not public.fn_grupo_del_entrenador(v_it.group_id) then
      raise exception 'grupo_social: solo_entrenador' using errcode = '42501';
    end if;
    v_autor_user := auth.uid();
  end if;

  -- Un aviso por destinatario a la vez.
  perform pg_advisory_xact_lock(hashtext('grupo_aviso:' || v_it.dueno::text));

  if p_motivo = 'aplauso' then
    select ga.autor_athlete_id into v_autor_atleta
      from public.grupo_aplausos ga
      join public.athletes au on au.id = ga.autor_athlete_id
     where ga.item_tipo = p_item_tipo and ga.item_id = p_item_id
       and ga.group_id = v_it.group_id
       and au.user_id = v_autor_user
       and ga.creado_en > now() - interval '10 minutes'
     order by ga.creado_en desc
     limit 1;
    if v_autor_atleta is null then
      raise exception 'grupo_social: sin_accion' using errcode = '42501';
    end if;
    v_ventana := make_interval(hours => private.grupo_param('ventana_aplausos_horas')::int);
    select max(e.enviado_en) into v_ultimo
      from public.grupo_avisos_enviados e
     where e.destinatario_athlete_id = v_it.dueno and e.motivo = 'aplauso';
    if v_ultimo is not null and v_ultimo > now() - v_ventana then
      return; -- ya se le avisó dentro de la ventana: este aplauso irá en el siguiente
    end if;
    select array_agg(x.nombre order by x.ultimo desc), count(*)::int
      into v_autores, v_total
      from (
        select ga.autor_athlete_id,
               max(ga.creado_en) as ultimo,
               private.grupo_nombre_visible(au.first_name, au.last_name) as nombre
          from public.grupo_aplausos ga
          join public.athletes au on au.id = ga.autor_athlete_id
         where ga.dueno_athlete_id = v_it.dueno
           and ga.group_id = v_it.group_id
           and ga.autor_athlete_id in (select private.grupo_autores_visibles(v_it.group_id))
           and ga.creado_en > greatest(coalesce(v_ultimo, now() - v_ventana), now() - interval '7 days')
         group by ga.autor_athlete_id, au.first_name, au.last_name
      ) x;
    v_autores := v_autores[1:3];
  else
    -- El último comentario de ese autor en el ítem (< 10 min); cada
    -- comentario pide destinos UNA vez (avisado_en).
    select gc.id, gc.autor_athlete_id, gc.avisado_en into v_coment
      from public.grupo_comentarios gc
     where gc.item_tipo = p_item_tipo and gc.item_id = p_item_id
       and gc.group_id = v_it.group_id
       and gc.autor_user_id = v_autor_user and gc.borrado_en is null
       and gc.creado_en > now() - interval '10 minutes'
     order by (gc.avisado_en is null) desc, gc.creado_en desc
     limit 1
     for update;
    if not found then
      raise exception 'grupo_social: sin_accion' using errcode = '42501';
    end if;
    if v_coment.avisado_en is not null then
      return;
    end if;
    update public.grupo_comentarios gc set avisado_en = now() where gc.id = v_coment.id;
    v_autor_atleta := v_coment.autor_athlete_id;
    -- Uno no se avisa a sí mismo.
    if v_autor_atleta = v_it.dueno then
      return;
    end if;
    -- Como mucho un aviso por autor y destinatario en ventana_comentarios_minutos.
    v_ventana := make_interval(mins => private.grupo_param('ventana_comentarios_minutos')::int);
    if exists (
      select 1 from public.grupo_avisos_enviados e
       where e.destinatario_athlete_id = v_it.dueno and e.motivo = 'comentario'
         and e.autor_user_id = v_autor_user
         and e.enviado_en > now() - v_ventana
    ) then
      return;
    end if;
    if v_autor_atleta is null then
      select array[coalesce(nullif(btrim(pr.display_name), ''), 'Tu entrenador')] into v_autores
        from public.profiles pr where pr.id = v_autor_user;
      v_autores := coalesce(v_autores, array['Tu entrenador']);
    else
      select array[private.grupo_nombre_visible(au.first_name, au.last_name)] into v_autores
        from public.athletes au where au.id = v_autor_atleta;
    end if;
    v_total := 1;
  end if;

  insert into public.grupo_avisos_enviados (destinatario_athlete_id, motivo, item_tipo, item_id, autor_user_id)
  values (v_it.dueno, p_motivo, p_item_tipo, p_item_id, v_autor_user);

  return query
    select s.athlete_id, s.endpoint, s.p256dh, s.auth, v_autores, coalesce(v_total, 0), v_it.titulo
      from public.push_subscriptions s
     where s.athlete_id = v_it.dueno;
end;
$$;

comment on function public.grupo_push_destinos_item(text, text, text, text, uuid) is
  'Los destinos Web Push del DUEÑO de un ítem del feed tras un aplauso o un comentario. DOS caminos: (a) el ENTRENADOR del grupo con su sesión (p_secreto NULL; autor = él; en la práctica, comentarios); (b) el SERVIDOR de Nexo con p_secreto = grupo_cron y p_autor_user_id = quien aplaudió o comentó. Un atleta con su JWT y sin secreto: 42501. Exige que el autor tenga ese aplauso o comentario en el ítem (este grupo, < 10 min). Devuelve las suscripciones + autores (hasta 3 nombres, el último primero), total_autores y titulo_item (el título del feed, leído aquí; insignia para una insignia). Aplausos agrupados por destinatario (ventana_aplausos_horas); comentarios: cada uno avisa UNA vez y como mucho uno por autor y destinatario en ventana_comentarios_minutos. Cero filas si no toca avisar. Uno no se avisa a sí mismo.';

create or replace function public.grupo_push_destinos_grupo(p_group_id uuid)
returns table (athlete_id uuid, endpoint text, p256dh text, auth text)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select s.athlete_id, s.endpoint, s.p256dh, s.auth
    from public.push_subscriptions s
    join public.athlete_group_members m on m.athlete_id = s.athlete_id
    join public.athletes a on a.id = s.athlete_id
   where m.group_id = p_group_id
     and a.is_active
     and public.fn_grupo_del_entrenador(p_group_id)
     and public.fn_athlete_managed_by_coach(s.athlete_id);
$$;

comment on function public.grupo_push_destinos_grupo(uuid) is
  'ENTRENADOR del grupo (tablón nuevo): las suscripciones Web Push de todos los miembros activos. Como coach_push_targets: de un grupo ajeno, cero filas.';

create or replace function public.grupo_push_destinos_cron(p_secreto text, p_athlete_ids uuid[])
returns table (athlete_id uuid, endpoint text, p256dh text, auth text)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
#variable_conflict use_column
begin
  perform private.assert_webhook_secret('grupo_cron', p_secreto);
  return query
    select s.athlete_id, s.endpoint, s.p256dh, s.auth
      from public.push_subscriptions s
     where s.athlete_id = any (coalesce(p_athlete_ids, '{}'::uuid[]));
end;
$$;

comment on function public.grupo_push_destinos_cron(text, uuid[]) is
  'CRON con secreto grupo_cron (insignia ganada): las suscripciones de esos atletas.';

create or replace function public.grupo_push_soltar(p_endpoint text, p_secreto text default null)
returns void
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  v_athlete uuid;
begin
  if p_secreto is not null then
    perform private.assert_webhook_secret('grupo_cron', p_secreto);
    delete from public.push_subscriptions s where s.endpoint = p_endpoint;
    return;
  end if;
  -- Sin secreto, solo un ENTRENADOR, y solo la de un miembro de su grupo.
  if auth.uid() is null
     or not exists (select 1 from public.athlete_groups g where public.fn_grupo_del_entrenador(g.id)) then
    raise exception 'grupo_social: solo_entrenador' using errcode = '42501';
  end if;
  select s.athlete_id into v_athlete from public.push_subscriptions s where s.endpoint = p_endpoint;
  if v_athlete is null then
    return; -- ya no estaba
  end if;
  if not exists (
    select 1 from public.athlete_group_members m
     where m.athlete_id = v_athlete and public.fn_grupo_del_entrenador(m.group_id)
  ) then
    raise exception 'grupo_social: solo_entrenador' using errcode = '42501';
  end if;
  delete from public.push_subscriptions s where s.endpoint = p_endpoint;
end;
$$;

comment on function public.grupo_push_soltar(text, text) is
  'Quita una suscripción caducada (el servicio de push respondió 404/410): el ENTRENADOR del grupo del dueño de la suscripción (sin secreto) o el servidor de Nexo con p_secreto = grupo_cron. Un atleta con su JWT: 42501.';

create or replace function public.grupo_push_soltar_cron(p_secreto text, p_endpoint text)
returns void
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
begin
  perform private.assert_webhook_secret('grupo_cron', p_secreto);
  delete from public.push_subscriptions s where s.endpoint = p_endpoint;
end;
$$;

comment on function public.grupo_push_soltar_cron(text, text) is
  'CRON con secreto grupo_cron. Quita una suscripción caducada.';

-- ---------------------------------------------------------------------------
-- 11) Permisos de las RPC: ni public ni anon; authenticated sí. Las cinco del
--     cron, también a anon: el cron no tiene sesión y llama con la clave
--     publicable (rol anon), como icu_traida_*; las protege el secreto.
--     grupo_push_destinos_item y grupo_push_soltar con secreto las llama el
--     servidor de Nexo CON la sesión del atleta: authenticated basta.
-- ---------------------------------------------------------------------------

revoke all on function public.grupo_mis_ajustes() from public, anon;
revoke all on function public.grupo_guardar_ajustes(boolean, boolean, boolean, text, uuid) from public, anon;
revoke all on function public.grupo_consentimientos(uuid) from public, anon;
revoke all on function public.grupo_feed(text, integer, uuid) from public, anon;
revoke all on function public.grupo_rankings_semana(date, uuid) from public, anon;
revoke all on function public.grupo_meta_semana(date, uuid) from public, anon;
revoke all on function public.grupo_aplaudir(text, text) from public, anon;
revoke all on function public.grupo_quitar_aplauso(text, text) from public, anon;
revoke all on function public.grupo_comentar(text, text, text) from public, anon;
revoke all on function public.grupo_borrar_comentario(uuid) from public, anon;
revoke all on function public.grupo_comentarios_de(text, text) from public, anon;
revoke all on function public.grupo_tablon_leer(uuid, integer) from public, anon;
revoke all on function public.grupo_tablon_publicar(uuid, text, text, text, integer, boolean) from public, anon;
revoke all on function public.grupo_tablon_fijar(uuid, boolean) from public, anon;
revoke all on function public.grupo_tablon_borrar(uuid) from public, anon;
revoke all on function public.grupo_insignias_de(uuid) from public, anon;
revoke all on function public.grupo_mis_estadisticas_para_insignias(date, integer) from public, anon;
revoke all on function public.grupo_push_destinos_item(text, text, text, text, uuid) from public, anon;
revoke all on function public.grupo_push_destinos_grupo(uuid) from public, anon;
revoke all on function public.grupo_push_soltar(text, text) from public, anon;
revoke all on function public.grupo_estadisticas_para_insignias(text, date, integer, uuid[]) from public;
revoke all on function public.grupo_otorgar_insignias(text, jsonb) from public;
revoke all on function public.grupo_push_destinos_cron(text, uuid[]) from public;
revoke all on function public.grupo_push_soltar_cron(text, text) from public;
revoke all on function public.grupo_atletas_para_insignias(text) from public;

grant execute on function public.grupo_mis_ajustes() to authenticated;
grant execute on function public.grupo_guardar_ajustes(boolean, boolean, boolean, text, uuid) to authenticated;
grant execute on function public.grupo_consentimientos(uuid) to authenticated;
grant execute on function public.grupo_feed(text, integer, uuid) to authenticated;
grant execute on function public.grupo_rankings_semana(date, uuid) to authenticated;
grant execute on function public.grupo_meta_semana(date, uuid) to authenticated;
grant execute on function public.grupo_aplaudir(text, text) to authenticated;
grant execute on function public.grupo_quitar_aplauso(text, text) to authenticated;
grant execute on function public.grupo_comentar(text, text, text) to authenticated;
grant execute on function public.grupo_borrar_comentario(uuid) to authenticated;
grant execute on function public.grupo_comentarios_de(text, text) to authenticated;
grant execute on function public.grupo_tablon_leer(uuid, integer) to authenticated;
grant execute on function public.grupo_tablon_publicar(uuid, text, text, text, integer, boolean) to authenticated;
grant execute on function public.grupo_tablon_fijar(uuid, boolean) to authenticated;
grant execute on function public.grupo_tablon_borrar(uuid) to authenticated;
grant execute on function public.grupo_insignias_de(uuid) to authenticated;
grant execute on function public.grupo_mis_estadisticas_para_insignias(date, integer) to authenticated;
grant execute on function public.grupo_push_destinos_item(text, text, text, text, uuid) to authenticated;
grant execute on function public.grupo_push_destinos_grupo(uuid) to authenticated;
grant execute on function public.grupo_push_soltar(text, text) to authenticated;
grant execute on function public.grupo_estadisticas_para_insignias(text, date, integer, uuid[]) to anon, authenticated;
grant execute on function public.grupo_otorgar_insignias(text, jsonb) to anon, authenticated;
grant execute on function public.grupo_push_destinos_cron(text, uuid[]) to anon, authenticated;
grant execute on function public.grupo_push_soltar_cron(text, text) to anon, authenticated;
grant execute on function public.grupo_atletas_para_insignias(text) to anon, authenticated;

commit;
