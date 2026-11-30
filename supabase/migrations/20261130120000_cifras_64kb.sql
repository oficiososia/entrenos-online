-- 43 · EL TOPE DE `cifras` SUBE DE 16 KB A 64 KB (30-nov).
--
-- EL CASO: con las tomas por marca·producto·sabor (la 40) y la previsión hora a
-- hora de la carrera (`clima.horas`), las `cifras` de un informe personal ya no
-- caben en 16 KB: la v3 de Carla ocupaba 13,5 KB y la v4 pasaba de 16 KB
-- (`informes_carrera_versiones_cifras_check`). La 42 y el código ya hacen que
-- una versión que no cabe FALLE con el motivo y sin pagar la IA; esta sube el
-- tope para que quepa.
--
-- POR QUÉ SUBIR Y NO ENCOGER: las `cifras` son lo que la versión CONGELA (las
-- reglas y sus números, y los productos de las tomas con sus cifras, su fuente
-- y su fecha: la versión se tiene que seguir leyendo igual aunque cambie el
-- catálogo). Lo que se podría quitar sin perder nada (las claves a `null`, los
-- puestos que salen en dos tablas) son 2-3 KB, se los comería la próxima
-- pieza y obligaría a tocar los pintores de las dos apps. 64 KB es el tope de
-- `entradas` y `secciones` de la misma fila.
--
-- QUÉ HACE: cambia el CHECK de `cifras` en las DOS tablas que lo llevan (la
-- versión y la fila, porque `informe_copiar_a_la_fila` copia las `cifras` de la
-- versión a la fila al entregar): el mismo CHECK con 65536 en vez de 16384.
-- Nada más: ni datos, ni funciones, ni permisos.
--
-- LLEVA `drop constraint`: el MCP de Supabase lo rechaza; la pega el dueño en
-- el SQL Editor. Se puede pegar dos veces (`drop constraint if exists`).
-- Copia idéntica: docs/entregables/aplicar-en-supabase/43-cifras-64kb.sql.
-- Probada en PGlite (lib/preparacion-carrera/migracion-cifras-64kb.test.ts).
-- PEGARLA ANTES de desplegar el código con `TOPES_DE_LA_VERSION.cifras =
-- 65_536` (motor/servidor.ts): con el código nuevo y la base vieja, una versión
-- de más de 16 KB se pagaría y la base la rechazaría (falla con su motivo).

begin;

alter table public.informes_carrera_versiones
  drop constraint if exists informes_carrera_versiones_cifras_check;
alter table public.informes_carrera_versiones
  add constraint informes_carrera_versiones_cifras_check
  check (cifras is null or (jsonb_typeof(cifras) = 'object' and octet_length(cifras::text) <= 65536));

alter table public.informes_carrera
  drop constraint if exists informes_carrera_cifras_check;
alter table public.informes_carrera
  add constraint informes_carrera_cifras_check
  check (cifras is null or (jsonb_typeof(cifras) = 'object' and octet_length(cifras::text) <= 65536));

commit;
