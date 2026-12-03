-- =============================================================================
-- 20261203090000 · PREPARAR CARRERA — ALIMENTOS DE REFERENCIA (3-dic-2026,
-- docs/specs/nutricion/PLAN-INTEGRACION-PABLO.md §2.1, paquete A1; la «53»).
--
-- SIN APLICAR. SOLO CREA Y AÑADE (ni un `drop` ni un `delete`, tampoco dentro
-- de funciones): vale por el MCP de Supabase. Se puede pegar dos veces. No
-- depende de ninguna otra migración salvo de `public.fn_is_coach_or_admin()`
-- (la de las migraciones del entrenador). Copia idéntica:
-- docs/entregables/aplicar-en-supabase/53-alimentos-de-referencia.sql. Probada
-- en PGlite: lib/preparacion-carrera/migracion-alimentos-de-referencia.test.ts.
--
-- QUÉ CREA
--   `alimentos_de_referencia`: el subconjunto de USDA FoodData Central que es
--   FUENTE DE HIDRATOS (cereal, panadería, fruta, dulces, lácteo, bebida,
--   legumbre, verdura, snack; ≥ 5 g por 100 g; sin las filas donde USDA no restó
--   la fibra). Una fila por `fdc_id`. Solo columnas de hidratos: `hidratos_100`
--   son hidratos DISPONIBLES (sin fibra, como el etiquetado de la UE).
--   `fibra_alta` es solo una marca para la línea de «poca fibra»; nunca se
--   guardan ni se muestran gramos de fibra.
--
-- LO QUE NO SE GUARDA (C1 y minimización): ni kcal, ni proteína, ni grasa, ni
-- sodio; nada de BEDCA ni de Open Food Facts (el CHECK de `conjunto` solo
-- admite los dos conjuntos de USDA). Los nombres en español son nuestros.
--
-- ACCESO (PLAN §2.1): lectura para `authenticated` con rol de entrenador o
-- administrador (`fn_is_coach_or_admin()`); escritura solo con `service_role`
-- (el importador scripts/catalogo/alimentos-usda.ts). Sin acceso de `anon` ni
-- de los atletas. NADIE borra ni escribe con sesión.
--
-- CÓMO REVERTIR (a mano en el SQL Editor): la tabla no la usa nada más; basta
-- quitarla. No hay datos de atletas.
-- =============================================================================

begin;

create table if not exists public.alimentos_de_referencia (
  -- El identificador de USDA FoodData Central.
  fdc_id integer primary key check (fdc_id > 0),
  conjunto text not null check (conjunto in ('SR Legacy 2018-04', 'Foundation 2026-04-30')),
  nombre_es text not null check (char_length(btrim(nombre_es)) between 1 and 300),
  nombre_en text not null check (char_length(btrim(nombre_en)) between 1 and 300),
  categoria text not null
    check (categoria in ('cereal', 'panaderia', 'fruta', 'dulces', 'lacteo', 'bebida', 'legumbre', 'verdura', 'snack')),
  -- Hidratos DISPONIBLES por 100 g (o 100 ml): sin fibra.
  hidratos_100 numeric(5, 2) not null check (hidratos_100 >= 0 and hidratos_100 <= 100),
  -- Solo una marca (≥ 3 g de fibra por 100 g) para la línea de «poca fibra».
  fibra_alta boolean not null default false,
  unidad text not null default 'g' check (unidad in ('g', 'ml')),
  -- La ración de USDA («1 taza»), en gramos y en palabras.
  porcion_g numeric(7, 2) check (porcion_g is null or (porcion_g > 0 and porcion_g <= 2000)),
  descripcion_porcion text check (descripcion_porcion is null or char_length(descripcion_porcion) <= 200),
  -- El día en que se tomó la cifra de USDA.
  consultado date not null,
  created_at timestamptz not null default now()
);

comment on table public.alimentos_de_referencia is
  'Alimentos de referencia para las raciones de hidratos: subconjunto de USDA FoodData Central (U.S. Department of Agriculture, Agricultural Research Service. FoodData Central; dominio público, CC0 1.0) que es fuente de hidratos. Solo hidratos DISPONIBLES por 100 g (sin fibra), una marca de fibra alta y la ración; sin kcal, proteína, grasa ni sodio; nada de BEDCA ni de Open Food Facts. Nombres en español propios. Lo llena scripts/catalogo/alimentos-usda.ts con service_role; lo lee solo el entrenador.';

create index if not exists alimentos_de_referencia_categoria_idx
  on public.alimentos_de_referencia (categoria, nombre_es);

alter table public.alimentos_de_referencia enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'alimentos_de_referencia'
                  and policyname = 'alimentos_de_referencia_leer_entrenador') then
    create policy alimentos_de_referencia_leer_entrenador on public.alimentos_de_referencia
      for select to authenticated using ((select public.fn_is_coach_or_admin()));
  end if;
end $$;

-- Sin escritura con sesión (ni política ni permiso); sin `anon`.
revoke all on public.alimentos_de_referencia from public, anon, authenticated;
grant select on public.alimentos_de_referencia to authenticated;
grant all on public.alimentos_de_referencia to service_role;

commit;
