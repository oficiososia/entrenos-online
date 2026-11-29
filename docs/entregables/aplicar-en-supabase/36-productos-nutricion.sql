-- =============================================================================
-- 20261129120000 · PREPARAR CARRERA — LOS PRODUCTOS DE NUTRICIÓN y LAS
-- RESPUESTAS DE LAS TOMAS (29-nov-2026, docs/specs/preparar-carrera/
-- NUTRICION-TOMAS.md §1).
--
-- SIN APLICAR. SOLO CREA Y REEMPLAZA (ni un `drop` ni un `delete`, tampoco
-- dentro de funciones): vale por el MCP de Supabase. Se puede pegar dos veces.
-- VA DESPUÉS DE LA 24 (reemplaza `private.informes_respuestas_validas`, que
-- solo define la 24: si después se vuelve a pegar la 24, hay que volver a
-- pegar esta). Copia idéntica:
-- docs/entregables/aplicar-en-supabase/36-productos-nutricion.sql. Probada en
-- PGlite sobre la cadena 24 → 35: lib/preparacion-carrera/migracion-productos.test.ts.
--
-- QUÉ CREA
--   1. `productos_nutricion`: el CATÁLOGO COMÚN de geles, bebidas, barritas y
--      gominolas, con sus cifras POR UNIDAD (hidratos, cafeína, sodio), de
--      dónde sale cada una (`fuente_url`, `fuente_tipo`, `verificado_at`), si
--      está VERIFICADO (solo esos entran en el cálculo) y lo que no cuadra
--      entre fuentes (`discrepancia`, solo para el entrenador). Datos públicos
--      del envase: lo lee cualquiera (también `anon`, solo lo `activo`); el
--      entrenador o el administrador ven también lo inactivo, dan de alta y
--      cambian; `service_role` puede todo (scripts/catalogo/productos-nutricion.ts).
--      NADIE BORRA con sesión: las versiones aprobadas citan el producto, así
--      que se desactiva (`activo = false`). El atleta no escribe nunca aquí.
--      Forma: `ProductoDeNutricion` en lib/preparacion-carrera/productos.ts.
--   2. `private.producto_nombre_libre_valido(text)` y
--      `private.productos_elegidos_validos(jsonb)`: la respuesta `productos`,
--      la MISMA regla que `validarProductosElegidos` (productos.ts; un test con
--      una batería de casos vigila que coinciden). Hasta 6 elementos, cada uno
--      con UNA clave: `ref` (un uuid, sin repetir; si existe lo mira el
--      servidor, no la base) o `libre` (la entrada libre: tipo, hidratos
--      0-150 g con un decimal como mucho, cafeína 0-400 mg y sodio
--      0-3.000 mg enteros u omitidos, y un nombre opcional de 1-40 caracteres
--      latinos sin «@», sin «:», sin `www.` y sin teléfono). La entrada libre
--      NO es catálogo: vive solo en las respuestas de esa solicitud y versión.
--   3. `private.informes_respuestas_validas` (REEMPLAZA la de la 24, mismo
--      cuerpo): dos claves de tramo nuevas, `cafeina_quiere` y
--      `cafeina_probada` (`si`/`no`; práctica de entreno, no salud), y la rama
--      `productos`. El tope de 2 KB de las respuestas no cambia: seis entradas
--      libres con nombre caben.
--
-- `informes_carrera`, sus versiones y las RPC NO se tocan: todas validan las
-- respuestas con (3), también la enmienda `respuesta.productos`.
--
-- CÓMO REVERTIR (a mano en el SQL Editor): volver a pegar
-- `private.informes_respuestas_validas` de la 24. La tabla y las dos funciones
-- nuevas pueden quedarse (nadie más las usa).
-- =============================================================================

begin;

-- ── 1. El catálogo de productos ─────────────────────────────────────────────

create table if not exists public.productos_nutricion (
  id uuid primary key default gen_random_uuid(),
  -- Estable: la del fichero del importador («enervit-liquid-gel-orange»).
  clave text not null unique check (clave ~ '^[a-z0-9-]{3,80}$'),
  marca text not null check (char_length(btrim(marca)) between 1 and 40 and char_length(marca) <= 40),
  -- Incluye el sabor.
  nombre text not null check (char_length(btrim(nombre)) between 1 and 80 and char_length(nombre) <= 80),
  -- Los datos de la investigación traen `chew`: aquí es `gominola`. El agua y
  -- la fruta NO son productos del catálogo (no tienen medida).
  tipo text not null check (tipo in ('gel', 'bebida', 'barrita', 'gominola')),
  -- La unidad: «sobre de 60 ml», «botella de 500 ml», «45 g». Una de las dos.
  unidad_ml numeric(6, 1) check (unidad_ml is null or unidad_ml > 0),
  unidad_g numeric(6, 1) check (unidad_g is null or unidad_g > 0),
  -- POR UNIDAD. null = no se sabe (distinto de 0).
  hidratos_g numeric(5, 1) check (hidratos_g is null or hidratos_g between 0 and 150),
  cafeina_mg integer check (cafeina_mg is null or cafeina_mg between 0 and 400),
  -- POR UNIDAD y nunca se suma por hora (H-04).
  sodio_mg integer check (sodio_mg is null or sodio_mg between 0 and 3000),
  -- La etiqueta lo da, sale de la sal ÷ 2,5 («≈ 3 mg, de la sal») o no se sabe.
  sodio_origen text not null default 'sin_dato'
    check (sodio_origen in ('etiqueta', 'derivado_de_sal', 'sin_dato')),
  -- Solo los verificados entran en el cálculo de las tomas.
  verificado boolean not null default false,
  -- Lo que no cuadra entre fuentes (Enervit: el sodio de la ficha UK y el de
  -- la IT). Lo ve solo el entrenador.
  discrepancia text check (discrepancia is null or char_length(discrepancia) <= 300),
  fuente_url text not null check (char_length(fuente_url) <= 500 and fuente_url ~ '^https://[^[:space:]]+$'),
  fuente_tipo text check (fuente_tipo is null or fuente_tipo in ('fabricante', 'etiqueta', 'tienda')),
  -- «Cifras del fabricante a {fecha}».
  verificado_at date not null,
  -- NO se borra nunca (las versiones aprobadas lo citan): se desactiva.
  activo boolean not null default true,
  creado_por uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint productos_nutricion_unidad check (unidad_ml is not null or unidad_g is not null),
  -- Un verificado sin hidratos no sirve para repartir nada.
  constraint productos_nutricion_verificado_con_hidratos check (not verificado or hidratos_g is not null),
  -- Sin sodio, «sin dato»; con sodio, nunca «sin dato».
  constraint productos_nutricion_sodio_y_origen check ((sodio_mg is null) = (sodio_origen = 'sin_dato'))
);

comment on table public.productos_nutricion is
  'El CATÁLOGO COMÚN de productos de nutrición (geles, bebidas, barritas, gominolas): cifras POR UNIDAD con su fuente y su fecha; solo los verificados entran en el cálculo de las tomas. No se borra: se desactiva. Forma: lib/preparacion-carrera/productos.ts. Lo llena scripts/catalogo/productos-nutricion.ts. La entrada libre de la persona NO vive aquí (va en sus respuestas).';

create index if not exists productos_nutricion_tipo_idx on public.productos_nutricion (tipo, marca) where activo;

create or replace trigger trg_productos_nutricion_updated
  before update on public.productos_nutricion
  for each row execute function public.set_updated_at();

alter table public.productos_nutricion enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'productos_nutricion'
                  and policyname = 'productos_nutricion_leer') then
    create policy productos_nutricion_leer on public.productos_nutricion
      for select to anon, authenticated using (activo);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'productos_nutricion'
                  and policyname = 'productos_nutricion_leer_entrenador') then
    create policy productos_nutricion_leer_entrenador on public.productos_nutricion
      for select to authenticated using ((select public.fn_is_coach_or_admin()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'productos_nutricion'
                  and policyname = 'productos_nutricion_alta_entrenador') then
    create policy productos_nutricion_alta_entrenador on public.productos_nutricion
      for insert to authenticated with check ((select public.fn_is_coach_or_admin()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'productos_nutricion'
                  and policyname = 'productos_nutricion_cambio_entrenador') then
    create policy productos_nutricion_cambio_entrenador on public.productos_nutricion
      for update to authenticated
      using ((select public.fn_is_coach_or_admin()))
      with check ((select public.fn_is_coach_or_admin()));
  end if;
end $$;

-- Sin `delete` para nadie con sesión (ni política ni permiso).
revoke all on public.productos_nutricion from public, anon, authenticated;
grant select on public.productos_nutricion to anon, authenticated;
grant insert, update on public.productos_nutricion to authenticated;
grant all on public.productos_nutricion to service_role;

-- ── 2. La respuesta `productos` ─────────────────────────────────────────────

-- El nombre de una entrada libre: 1-40 caracteres, letras latinas (rangos de
-- Latin-1, no `\p{L}`: JavaScript y la base tienen que decir lo mismo),
-- cifras, espacio y . , ' + ( ) / % -; sin `www.` y sin teléfono (la misma
-- expresión que `private.informe_texto_corto_valido`). Sin «@» ni «:» no cabe
-- un correo ni un `https://`. Espejo de `nombreLibreValido` (productos.ts).
create or replace function private.producto_nombre_libre_valido(p text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p is not null
     and char_length(p) <= 40
     and char_length(btrim(p)) >= 1
     and p ~ '^[A-Za-z0-9À-ÖØ-öø-ÿ .,''+()/%-]+$'
     and p !~* 'www\.'
     and p !~ '\+?[0-9](?:[ .-]?[0-9]){8,}';
$$;
revoke all on function private.producto_nombre_libre_valido(text) from public, anon, authenticated;

-- Lo que va a tomar en carrera. Espejo de `validarProductosElegidos`
-- (productos.ts; un test con una batería de casos vigila que coinciden).
create or replace function private.productos_elegidos_validos(p jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  e jsonb;
  l jsonb;
  v jsonb;
  k text;
  n numeric;
  v_refs text[] := '{}';
begin
  -- (Los `if` van anidados: SQL no promete cortar un `or` y jsonb_array_length
  -- o jsonb_object_keys fallan sobre el tipo que no es.)
  if p is null or jsonb_typeof(p) <> 'array' then
    return false;
  end if;
  if jsonb_array_length(p) > 6 then
    return false;
  end if;
  for e in select x from jsonb_array_elements(p) x loop
    if jsonb_typeof(e) <> 'object' then
      return false;
    end if;
    if (select count(*) from jsonb_object_keys(e)) <> 1 then
      return false;
    end if;
    if e ? 'ref' then
      if jsonb_typeof(e -> 'ref') <> 'string'
         or (e ->> 'ref') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
         or lower(e ->> 'ref') = any (v_refs) then
        return false;
      end if;
      v_refs := v_refs || lower(e ->> 'ref');
    elsif e ? 'libre' then
      l := e -> 'libre';
      if jsonb_typeof(l) <> 'object' then
        return false;
      end if;
      for k in select jsonb_object_keys(l) loop
        if k not in ('tipo', 'nombre', 'hidratos_g', 'cafeina_mg', 'sodio_mg') then
          return false;
        end if;
      end loop;
      -- El tipo (obligatorio).
      if jsonb_typeof(l -> 'tipo') is distinct from 'string'
         or (l ->> 'tipo') not in ('gel', 'bebida', 'barrita', 'gominola') then
        return false;
      end if;
      -- El nombre (opcional).
      v := l -> 'nombre';
      if v is not null and jsonb_typeof(v) <> 'null'
         and (jsonb_typeof(v) <> 'string' or not private.producto_nombre_libre_valido(v #>> '{}')) then
        return false;
      end if;
      -- Los hidratos por unidad (obligatorios): 0-150 g, un decimal como mucho.
      v := l -> 'hidratos_g';
      if jsonb_typeof(v) is distinct from 'number' then
        return false;
      end if;
      n := (v #>> '{}')::numeric;
      if n not between 0 and 150 or n * 10 <> trunc(n * 10) then
        return false;
      end if;
      -- La cafeína y el sodio por unidad (opcionales): enteros, 0-400 mg y 0-3.000 mg.
      v := l -> 'cafeina_mg';
      if v is not null and jsonb_typeof(v) <> 'null' then
        if jsonb_typeof(v) <> 'number' then
          return false;
        end if;
        n := (v #>> '{}')::numeric;
        if n not between 0 and 400 or n <> trunc(n) then
          return false;
        end if;
      end if;
      v := l -> 'sodio_mg';
      if v is not null and jsonb_typeof(v) <> 'null' then
        if jsonb_typeof(v) <> 'number' then
          return false;
        end if;
        n := (v #>> '{}')::numeric;
        if n not between 0 and 3000 or n <> trunc(n) then
          return false;
        end if;
      end if;
    else
      return false;
    end if;
  end loop;
  return true;
end $$;
revoke all on function private.productos_elegidos_validos(jsonb) from public, anon, authenticated;

-- ── 3. Las respuestas (reemplaza la de la 24) ───────────────────────────────

-- Las RESPUESTAS del formulario (y de la petición desde Nexo): solo estas
-- claves y estos valores, en TRAMOS, NADA DE SALUD (ni peso, ni historial
-- digestivo, ni sexo, ni fecha de nacimiento, ni texto libre: REGISTRO.md
-- §2.1). Espejo de `VALORES_DE_RESPUESTA` de lib/preparacion-carrera/modelo.ts
-- (un test vigila que coinciden). Además, `productos` (la lista de lo que va
-- a tomar: `private.productos_elegidos_validos`).
create or replace function private.informes_respuestas_validas(p jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_valores constant jsonb := '{"objetivo":["terminar","mejorar","competir"],"experiencia":["primera_vez","repite"],"volumen_semanal_h":["menos_de_3","3_a_6","6_a_10","mas_de_10"],"sesion_larga_min":["menos_de_60","60_a_120","120_a_180","mas_de_180"],"hidratos_entreno_g_h":["nunca","hasta_30","30_a_60","mas_de_60"],"marca_distancia":["5k","10k","media","maraton"],"cafeina_quiere":["si","no"],"cafeina_probada":["si","no"]}';
  -- Los números enteros (espejo de `LIMITES_NUMERICOS_DE_RESPUESTA`): minutos del objetivo y segundos de la marca.
  v_limites constant jsonb := '{"tiempo_objetivo_min":[10,3000],"marca_s":[600,36000]}';
  k text;
  v jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'object' or octet_length(p::text) > 2048 then
    return false;
  end if;
  for k, v in select e.key, e.value from jsonb_each(p) e loop
    if jsonb_typeof(v) = 'null' then
      continue;
    elsif k = 'productos' then
      if not private.productos_elegidos_validos(v) then
        return false;
      end if;
    elsif v_limites ? k then
      if jsonb_typeof(v) <> 'number'
         or (v #>> '{}')::numeric not between (v_limites -> k ->> 0)::numeric and (v_limites -> k ->> 1)::numeric
         or (v #>> '{}')::numeric <> trunc((v #>> '{}')::numeric) then
        return false;
      end if;
    elsif v_valores ? k then
      if jsonb_typeof(v) <> 'string' or not ((v_valores -> k) ? (v #>> '{}')) then
        return false;
      end if;
    else
      return false;
    end if;
  end loop;
  return true;
end $$;
revoke all on function private.informes_respuestas_validas(jsonb) from public, anon, authenticated;

commit;
