-- =============================================================================
-- 54 · PREPARAR CARRERA — BIBLIOTECAS DE IDEAS DE HIDRATOS (3-dic-2026).
--
-- QUÉ ES (docs/specs/nutricion/PLAN-INTEGRACION-PABLO.md §2.1, §3.3, A4): el
-- entrenador cura BIBLIOTECAS DE IDEAS (raciones intercambiables con los gramos
-- de hidratos de cada una), no menús ni dietas. Una por defecto del entrenador
-- y, si quiere, otra elegida POR INFORME; nunca por atleta (X8).
--
-- LAS DECISIONES DEL DUEÑO QUE VIVEN AQUÍ:
--   · el atleta NO tiene ningún permiso sobre las bibliotecas: lee la copia que
--     va dentro de su versión aprobada (`entradas.parametros`, la pone el motor);
--   · la firma de un dietista-nutricionista son SOLO metadatos (nombre, colegio,
--     número, fecha) y un interruptor `nutricion_firma_dn_activa` = 0 en
--     `private.informes_parametros`: con 0, la firma NO se puede escribir; la
--     pone a 1 el dueño, a mano, cuando haya un contrato firmado;
--   · cambiar `contenido` sube `version` y BORRA la firma (lo firmado era otro).
--
-- QUÉ CAMBIA (solo crea y añade):
--   1. `public.bibliotecas_de_hidratos`: id, coach_id (FK a profiles, cascade),
--      nombre (1–80), version, estado (borrador · aprobada · retirada),
--      por_defecto (una por entrenador: índice único parcial), contenido jsonb
--      (≤ 32 kB; `alimentos` lista y `plantillas` objeto cuyas claves son SOLO
--      los momentos cerrados, X3; ninguna clave de kcal, proteína, grasa, fibra
--      ni del atleta a ninguna profundidad, X1 y X4; la validación fina es el
--      código: lib/preparacion-carrera/bibliotecas/validar.ts), las cuatro
--      columnas de firma (todas o ninguna) y las fechas.
--   2. `private.biblioteca_hidratos_antes()`: el trigger (versión, firma,
--      interruptor, por defecto solo si aprobada, tope por entrenador).
--   3. RLS: el entrenador ve, crea y edita SOLO las suyas. Sin borrar (se
--      retiran). Sin `anon`. Las columnas que puede escribir, por GRANT.
--   4. `public.biblioteca_hidratos_por_defecto(id | null)`: cambia la «por
--      defecto» en un paso (quita la vieja y pone la nueva; solo `aprobada`).
--   5. `public.bibliotecas_firma_activa()`: la pantalla sabe si enseña la firma.
--   6. `informes_carrera.biblioteca_id` (null; FK `on delete set null`), su
--      guarda (solo una `aprobada` del entrenador del informe) y
--      `public.informe_biblioteca_asignar(informe, biblioteca | null)`.
--   7. Las filas `nutricion_firma_dn_activa` (0) y
--      `max_bibliotecas_por_entrenador` (50) en `private.informes_parametros`.
--   8. `public.informe_auto_biblioteca(secreto, informe)`: «generar y entregar
--      al recibir» (la 52), SIN sesión y SOLO con el secreto `preparar_carrera`:
--      el `contenido` de la «por defecto» `aprobada` del entrenador del informe,
--      o null (el motor usa entonces la del sistema).
--
-- RGPD: no hay datos de atletas. El borrado de un entrenador cascada desde
-- `profiles`; no hace falta tocar `rgpd_borrar_*`.
--
-- SOLO CREA, AÑADE Y REEMPLAZA (sin `drop` ni `delete`): vale por el MCP. Se
-- puede pegar dos veces. VA DESPUÉS DE LA 52 (20261202120000) y de la 31
-- (`private.informe_es_del_entrenador`). No depende de la 53.
-- Copia idéntica: docs/entregables/aplicar-en-supabase/54-bibliotecas-de-hidratos.sql.
-- Probada en PGlite: lib/preparacion-carrera/migracion-bibliotecas.test.ts.
-- Con el código nuevo y la base vieja: la pantalla dice «sin activar» y el
-- motor usa la biblioteca del sistema (raciones-de-hidratos.json).
--
-- CÓMO REVERTIR (a mano en el SQL Editor; aquí no se escribe la orden): poner
-- `biblioteca_id` a null en `informes_carrera` basta para que el motor vuelva a
-- la del sistema; la tabla puede quedarse.
-- =============================================================================

begin;

-- ── 7. Los parámetros (primero: el trigger los lee) ─────────────────────────

-- Para encenderla (SOLO con contrato firmado, §3.3):
--   update private.informes_parametros set valor = 1 where clave = 'nutricion_firma_dn_activa';
insert into private.informes_parametros (clave, valor, que) values
  ('nutricion_firma_dn_activa', 0, '(54) 1 = el entrenador puede anotar la firma de un dietista-nutricionista colegiado en una biblioteca de hidratos. APAGADO (0) hasta que haya un contrato firmado (PLAN-INTEGRACION-PABLO §3.3).'),
  ('max_bibliotecas_por_entrenador', 50, '(54) Bibliotecas de ideas de hidratos por entrenador (contando las retiradas).')
on conflict (clave) do nothing;

-- ── 1. La tabla ─────────────────────────────────────────────────────────────

create table if not exists public.bibliotecas_de_hidratos (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  nombre text not null check (char_length(btrim(nombre)) between 1 and 80 and nombre = btrim(nombre)),
  version integer not null default 1 check (version between 1 and 1000000),
  estado text not null default 'borrador' check (estado in ('borrador', 'aprobada', 'retirada')),
  por_defecto boolean not null default false,
  contenido jsonb not null default '{"alimentos": [], "plantillas": {}}'::jsonb
    -- (coalesce: una clave que falta da null, y un CHECK con null pasaría.)
    check (coalesce(
      jsonb_typeof(contenido) = 'object'
      and octet_length(contenido::text) <= 32768
      and jsonb_typeof(contenido -> 'alimentos') = 'array'
      and jsonb_typeof(contenido -> 'plantillas') = 'object'
      -- X3: solo los momentos cerrados (la carga, el día D y después de meta).
      and (contenido -> 'plantillas') - array['desayuno', 'media_manana', 'comida', 'merienda', 'cena',
                                              'desayuno_d0', 'desayuno_d0_liquido', 'despues_de_meta'] = '{}'::jsonb
      -- X1 y X4: ni otros nutrientes ni nada del atleta, a ninguna profundidad.
      and not jsonb_path_exists(contenido,
        'strict $.** ? (@.type() == "object" && (exists(@.kcal) || exists(@.calorias) || exists(@.energia) || exists(@.energia_kcal) || exists(@.proteina) || exists(@.proteinas) || exists(@.proteina_g) || exists(@.grasa) || exists(@.grasas) || exists(@.grasa_g) || exists(@.fibra) || exists(@.fibra_g) || exists(@.peso) || exists(@.peso_kg) || exists(@.athlete_id) || exists(@.email) || exists(@.alergias) || exists(@.intolerancias)))'),
      false)),
  -- La firma (§3.3): todas o ninguna; solo se escribe con el interruptor a 1.
  firma_dn_nombre text check (firma_dn_nombre is null or char_length(btrim(firma_dn_nombre)) between 1 and 120),
  firma_dn_colegio text check (firma_dn_colegio is null or char_length(btrim(firma_dn_colegio)) between 1 and 120),
  firma_dn_numero text check (firma_dn_numero is null or char_length(btrim(firma_dn_numero)) between 1 and 40),
  firma_dn_fecha date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bibliotecas_de_hidratos_firma_entera
    check (num_nonnulls(firma_dn_nombre, firma_dn_colegio, firma_dn_numero, firma_dn_fecha) in (0, 4)),
  -- `aprobada` exige contenido: alguna ración y algún momento con ideas.
  constraint bibliotecas_de_hidratos_aprobada_con_contenido
    check (estado <> 'aprobada' or (jsonb_array_length(contenido -> 'alimentos') > 0 and contenido -> 'plantillas' <> '{}'::jsonb)),
  -- Solo una `aprobada` puede ser la «por defecto».
  constraint bibliotecas_de_hidratos_defecto_aprobada
    check (not por_defecto or estado = 'aprobada')
);

comment on table public.bibliotecas_de_hidratos is
  '(54) Bibliotecas de IDEAS de hidratos del entrenador (no menús): contenido = { alimentos, plantillas por momento } (forma: lib/preparacion-carrera/bibliotecas/biblioteca.ts). Lee y escribe solo su entrenador (RLS); el atleta no tiene permisos: lee la copia de su versión aprobada. Cambiar contenido sube version y borra la firma. La firma solo con nutricion_firma_dn_activa = 1.';
comment on column public.bibliotecas_de_hidratos.por_defecto is
  'La que usa el motor si el informe no elige otra (y la única que usa «generar y entregar al recibir»). Una por entrenador; solo aprobada. Se cambia con biblioteca_hidratos_por_defecto().';
comment on column public.bibliotecas_de_hidratos.version is
  'Sube sola cada vez que cambia contenido (trigger). El motor guarda la copia con su versión en entradas.parametros.';

create unique index if not exists bibliotecas_de_hidratos_defecto_uq
  on public.bibliotecas_de_hidratos (coach_id) where por_defecto;
create index if not exists bibliotecas_de_hidratos_coach_idx
  on public.bibliotecas_de_hidratos (coach_id, estado);

-- ── 2. El trigger ───────────────────────────────────────────────────────────

create or replace function private.biblioteca_hidratos_antes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_firma_nueva boolean;
begin
  if tg_op = 'INSERT' then
    new.version := 1;
    new.created_at := now();
    if (select count(*) from public.bibliotecas_de_hidratos b where b.coach_id = new.coach_id)
       >= coalesce(private.informes_parametro('max_bibliotecas_por_entrenador'), 50) then
      raise exception 'biblioteca_hidratos: demasiadas' using errcode = '54000';
    end if;
    v_firma_nueva := num_nonnulls(new.firma_dn_nombre, new.firma_dn_colegio, new.firma_dn_numero, new.firma_dn_fecha) > 0;
  else
    -- Lo que no cambia nunca.
    new.id := old.id;
    new.coach_id := old.coach_id;
    new.created_at := old.created_at;
    new.version := old.version;
    -- Otro contenido: otra versión, y lo firmado era el anterior.
    if new.contenido is distinct from old.contenido then
      new.version := old.version + 1;
      new.firma_dn_nombre := null;
      new.firma_dn_colegio := null;
      new.firma_dn_numero := null;
      new.firma_dn_fecha := null;
    end if;
    v_firma_nueva := num_nonnulls(new.firma_dn_nombre, new.firma_dn_colegio, new.firma_dn_numero, new.firma_dn_fecha) > 0
      and (new.firma_dn_nombre, new.firma_dn_colegio, new.firma_dn_numero, new.firma_dn_fecha)
          is distinct from (old.firma_dn_nombre, old.firma_dn_colegio, old.firma_dn_numero, old.firma_dn_fecha);
  end if;

  -- El interruptor: con 0 (o sin la fila) la firma no se escribe. Quitarla, siempre.
  if v_firma_nueva then
    if coalesce(private.informes_parametro('nutricion_firma_dn_activa'), 0) <> 1 then
      raise exception 'biblioteca_hidratos: firma_no_activa' using errcode = '42501';
    end if;
    if new.firma_dn_fecha > current_date then
      raise exception 'biblioteca_hidratos: firma_no_valida' using errcode = '22023';
    end if;
  end if;

  -- Retirarla o volverla a borrador le quita el «por defecto».
  if new.estado <> 'aprobada' then
    new.por_defecto := false;
  end if;

  new.updated_at := now();
  return new;
end $$;
revoke all on function private.biblioteca_hidratos_antes() from public, anon, authenticated;

create or replace trigger trg_biblioteca_hidratos_antes
  before insert or update on public.bibliotecas_de_hidratos
  for each row execute function private.biblioteca_hidratos_antes();

-- ── 3. RLS y permisos ───────────────────────────────────────────────────────

alter table public.bibliotecas_de_hidratos enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'bibliotecas_de_hidratos'
                  and policyname = 'bibliotecas_de_hidratos_entrenador_select') then
    create policy bibliotecas_de_hidratos_entrenador_select on public.bibliotecas_de_hidratos
      for select to authenticated
      using (coach_id = (select auth.uid()) and (select public.fn_es_entrenador()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'bibliotecas_de_hidratos'
                  and policyname = 'bibliotecas_de_hidratos_entrenador_insert') then
    create policy bibliotecas_de_hidratos_entrenador_insert on public.bibliotecas_de_hidratos
      for insert to authenticated
      with check (coach_id = (select auth.uid()) and (select public.fn_es_entrenador()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'bibliotecas_de_hidratos'
                  and policyname = 'bibliotecas_de_hidratos_entrenador_update') then
    create policy bibliotecas_de_hidratos_entrenador_update on public.bibliotecas_de_hidratos
      for update to authenticated
      using (coach_id = (select auth.uid()) and (select public.fn_es_entrenador()))
      with check (coach_id = (select auth.uid()) and (select public.fn_es_entrenador()));
  end if;
end $$;

-- Sin borrar (se retiran) y sin `anon`. `coach_id` lo pone la base (auth.uid());
-- `por_defecto` solo por la RPC; `version` y las fechas, el trigger.
revoke all on public.bibliotecas_de_hidratos from public, anon, authenticated;
grant select on public.bibliotecas_de_hidratos to authenticated;
grant insert (nombre, contenido) on public.bibliotecas_de_hidratos to authenticated;
grant update (nombre, estado, contenido, firma_dn_nombre, firma_dn_colegio, firma_dn_numero, firma_dn_fecha)
  on public.bibliotecas_de_hidratos to authenticated;
grant all on public.bibliotecas_de_hidratos to service_role;

-- ── 4. La «por defecto» ─────────────────────────────────────────────────────

-- Con SU sesión: null la quita; un id suyo y `aprobada` la pone (y quita la
-- anterior en el mismo paso). Devuelve el id que queda por defecto (o null).
create or replace function public.biblioteca_hidratos_por_defecto(p_biblioteca uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_estado text;
begin
  if v_uid is null or not coalesce(public.fn_es_entrenador(), false) then
    raise exception 'biblioteca_hidratos_por_defecto: no_es_tuyo' using errcode = '42501';
  end if;
  if p_biblioteca is not null then
    select b.estado into v_estado from public.bibliotecas_de_hidratos b
     where b.id = p_biblioteca and b.coach_id = v_uid
     for update;
    if not found then
      raise exception 'biblioteca_hidratos_por_defecto: no_es_tuyo' using errcode = '42501';
    end if;
    if v_estado <> 'aprobada' then
      raise exception 'biblioteca_hidratos_por_defecto: no_aprobada' using errcode = '22023';
    end if;
  end if;
  update public.bibliotecas_de_hidratos b set por_defecto = false
   where b.coach_id = v_uid and b.por_defecto and b.id is distinct from p_biblioteca;
  if p_biblioteca is not null then
    update public.bibliotecas_de_hidratos b set por_defecto = true where b.id = p_biblioteca;
  end if;
  return p_biblioteca;
end $$;
revoke all on function public.biblioteca_hidratos_por_defecto(uuid) from public, anon;
grant execute on function public.biblioteca_hidratos_por_defecto(uuid) to authenticated, service_role;

-- ── 5. ¿Se puede anotar la firma? ───────────────────────────────────────────

create or replace function public.bibliotecas_firma_activa()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.fn_es_entrenador(), false)
     and coalesce(private.informes_parametro('nutricion_firma_dn_activa'), 0) = 1;
$$;
revoke all on function public.bibliotecas_firma_activa() from public, anon;
grant execute on function public.bibliotecas_firma_activa() to authenticated, service_role;

-- ── 6. La biblioteca de un informe ──────────────────────────────────────────

alter table public.informes_carrera
  add column if not exists biblioteca_id uuid references public.bibliotecas_de_hidratos(id) on delete set null;
comment on column public.informes_carrera.biblioteca_id is
  '(54) La biblioteca de ideas de hidratos elegida para ESTE informe; null = la por defecto del entrenador o, si no hay, la del sistema. La copia que manda va en entradas.parametros de cada versión: editar la biblioteca no cambia lo aprobado.';

-- La guarda: solo una `aprobada` del entrenador del informe (el que gestiona
-- hoy al atleta, o el dueño si no hay atleta). Quitarla (null), siempre.
create or replace function private.informe_biblioteca_valida()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_coach uuid;
begin
  if new.biblioteca_id is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.biblioteca_id is not distinct from old.biblioteca_id then
    return new;
  end if;
  v_coach := case when new.athlete_id is not null
                  then (select a.coach_id from public.athletes a where a.id = new.athlete_id)
                  else new.coach_id end;
  if not exists (select 1 from public.bibliotecas_de_hidratos b
                  where b.id = new.biblioteca_id and b.coach_id = v_coach and b.estado = 'aprobada') then
    raise exception 'informe_biblioteca: no_valida' using errcode = '22023';
  end if;
  return new;
end $$;
revoke all on function private.informe_biblioteca_valida() from public, anon, authenticated;

create or replace trigger trg_informe_biblioteca_valida
  before insert or update of biblioteca_id on public.informes_carrera
  for each row execute function private.informe_biblioteca_valida();

-- Con SU sesión, en un informe suyo. Solo apunta la elección: la versión nueva
-- (`motivo = 'parametros'`) con la copia la abre el motor.
create or replace function public.informe_biblioteca_asignar(p_informe uuid, p_biblioteca uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.informe_es_del_entrenador(p_informe) then
    raise exception 'informe_biblioteca_asignar: no_es_tuyo' using errcode = '42501';
  end if;
  if p_biblioteca is not null and not exists (
       select 1 from public.bibliotecas_de_hidratos b where b.id = p_biblioteca and b.coach_id = (select auth.uid())) then
    raise exception 'informe_biblioteca_asignar: no_es_tuyo' using errcode = '42501';
  end if;
  update public.informes_carrera i set biblioteca_id = p_biblioteca where i.id = p_informe;
end $$;
revoke all on function public.informe_biblioteca_asignar(uuid, uuid) from public, anon;
grant execute on function public.informe_biblioteca_asignar(uuid, uuid) to authenticated, service_role;

-- ── 8. Al recibir (servidor, secreto) ───────────────────────────────────────

-- «Generar y entregar al recibir» (la 52) va sin sesión: la tabla no se lee
-- (sin `anon`). Con el secreto `preparar_carrera`, como `informe_auto_abrir`,
-- da SOLO el `contenido` de la «por defecto» `aprobada` del entrenador del
-- informe (el que gestiona hoy al atleta, o el dueño si no hay atleta); si no
-- hay, null y el motor usa la del sistema.
create or replace function public.informe_auto_biblioteca(p_secreto text, p_informe_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_coach uuid;
begin
  perform private.assert_webhook_secret('preparar_carrera', p_secreto);
  select case when i.athlete_id is not null
              then (select a.coach_id from public.athletes a where a.id = i.athlete_id)
              else i.coach_id end
    into v_coach
    from public.informes_carrera i where i.id = p_informe_id;
  if v_coach is null then
    return null;
  end if;
  return (select b.contenido from public.bibliotecas_de_hidratos b
           where b.coach_id = v_coach and b.por_defecto and b.estado = 'aprobada'
           limit 1);
end $$;
comment on function public.informe_auto_biblioteca(text, uuid) is
  '(54) Servidor de la app del entrenador, secreto preparar_carrera: el contenido de la biblioteca de ideas de hidratos «por defecto» y aprobada del entrenador del informe, o null (la del sistema). Lo usa «generar y entregar al recibir».';
revoke all on function public.informe_auto_biblioteca(text, uuid) from public;
grant execute on function public.informe_auto_biblioteca(text, uuid) to anon, authenticated, service_role;

commit;
