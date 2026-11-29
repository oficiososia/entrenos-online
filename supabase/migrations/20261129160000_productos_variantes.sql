-- =============================================================================
-- 20261129160000 · PREPARAR CARRERA — LOS PRODUCTOS POR MARCA → PRODUCTO →
-- SABOR (29-nov-2026, decisión del dueño sobre el selector del entrenador;
-- docs/specs/preparar-carrera/NUTRICION-TOMAS.md §1.1 y §4).
--
-- SIN APLICAR. SOLO AÑADE Y CREA (ni un `drop` ni un `delete`): vale por el
-- MCP de Supabase. Se puede pegar dos veces. VA DESPUÉS DE LA 36
-- (20261129120000_productos_nutricion.sql: añade columnas a su tabla). Copia
-- idéntica: docs/entregables/aplicar-en-supabase/40-productos-variantes.sql.
-- Probada en PGlite sobre la 36: lib/preparacion-carrera/migracion-productos-variantes.test.ts.
--
-- QUÉ AÑADE a `productos_nutricion` (cada fila sigue siendo UNA VARIANTE: lo
-- que tiene sus propias cifras y su propia verificación):
--   · `producto`: el nombre comercial SIN el sabor («Liquid Gel»). `null` en
--     las filas de antes del importador nuevo: el selector usa `nombre`;
--   · `sabor`: el de esta variante («cola»), `null` si las cifras no cambian
--     con el sabor;
--   · `sabores`: los sabores que comparten ESTA fila (cifras idénticas:
--     «naranja, limón»), hasta 12, cada uno de 1 a 40 caracteres;
--   · `color`: el del dibujo de la variante (#rrggbb, de la tabla de colores
--     del sabor de `lib/preparacion-carrera/productos-variantes.ts`). El
--     dibujo es NUESTRO (por tipo, en el color del sabor y con la marca en
--     texto): no se guarda ni se enseña ninguna foto de la marca.
-- `clave`, `nombre` (sigue incluyendo el sabor), las cifras, la RLS, los
-- permisos y las RPC NO cambian: las respuestas siguen citando una fila por
-- `ref` (`validarProductosElegidos` y `private.productos_elegidos_validos`
-- igual). Las columnas nuevas entran en los permisos de tabla de la 36.
--
-- CÓMO REVERTIR (a mano en el SQL Editor): no hace falta; las columnas nuevas
-- son opcionales y la app las lee solo si existen.
-- =============================================================================

begin;

-- Los sabores de una fila: hasta 12, cada uno de 1 a 40 caracteres, sin nulos.
create or replace function private.productos_sabores_validos(p text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p is not null
     and coalesce(array_length(p, 1), 0) <= 12
     and array_position(p, null) is null
     and not exists (
       select 1 from unnest(p) as s(v)
        where char_length(pg_catalog.btrim(s.v)) < 1 or char_length(s.v) > 40
     );
$$;
-- Va en un CHECK: lo ejecuta quien escribe (el entrenador con sesión y el importador).
revoke all on function private.productos_sabores_validos(text[]) from public, anon, authenticated;
grant execute on function private.productos_sabores_validos(text[]) to authenticated, service_role;

alter table public.productos_nutricion
  add column if not exists producto text
    check (producto is null or (char_length(btrim(producto)) between 1 and 60 and char_length(producto) <= 60)),
  add column if not exists sabor text
    check (sabor is null or (char_length(btrim(sabor)) between 1 and 60 and char_length(sabor) <= 60)),
  add column if not exists sabores text[] not null default '{}'
    check (private.productos_sabores_validos(sabores)),
  add column if not exists color text
    check (color is null or color ~ '^#[0-9a-f]{6}$');

comment on column public.productos_nutricion.producto is
  'El nombre comercial SIN el sabor («Liquid Gel»). null = fila anterior al importador nuevo (el selector usa nombre).';
comment on column public.productos_nutricion.sabor is
  'El sabor de esta variante; null si las cifras no cambian con el sabor.';
comment on column public.productos_nutricion.sabores is
  'Los sabores que comparten esta fila (cifras idénticas).';
comment on column public.productos_nutricion.color is
  'El color del dibujo de la variante (#rrggbb), de la tabla de colores del sabor (productos-variantes.ts). El dibujo es nuestro: ninguna foto de la marca.';

-- El selector va por marca y producto.
create index if not exists productos_nutricion_marca_producto_idx
  on public.productos_nutricion (marca, producto) where activo;

commit;
