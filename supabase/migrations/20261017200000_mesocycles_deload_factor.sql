-- =============================================================================
-- PROFUNDIDAD DE LA DESCARGA POR BLOQUE: mesocycles.deload_factor (APLICADA el 17-oct-2026)
-- =============================================================================
--
-- Lo pidió el entrenador el 17-oct-2026: «la descarga quita demasiadas horas:
-- cámbialo, y que los porcentajes se puedan ajustar». El motor ya no deja la
-- semana de descarga en 0,55 de la media de las de carga: la saca de
-- lib/periodization/factor-de-descarga.ts (1+1 → 0,80 · 2+1 → 0,75 ·
-- 3+1 → 0,70 · 4+1 o más → 0,65; suelo 0,60 y techo 0,95). Base:
-- docs/investigacion/descarga-volumen-evidencia.md §7.
--
-- Esta columna guarda el AJUSTE del entrenador para UN bloque (el pop-up del
-- bloque del mapa de temporada: 60, 65, 70, 75, 80 o 90 %): las horas de la
-- semana de descarga respecto a la media de las semanas de carga de su ciclo.
-- NULL = la del ciclo (la tabla de arriba). El CHECK es el mismo suelo y techo
-- de `factorDeDescarga`.
--
-- Sin esta migración el código sigue funcionando: la lectura
-- (`leerFactoresDeDescarga`, lib/periodization/factor-de-descarga-queries.ts)
-- detecta el 42703 y usa la tabla por nº de cargas, y la escritura guarda todo
-- lo demás del bloque y avisa «falta aplicar un cambio»
-- (`MENSAJE_FACTOR_DESCARGA_PENDIENTE`).
--
-- Ninguna función de la base lee ni escribe esta columna; las vistas sobre
-- `mesocycles` (si las hay) no la necesitan.
--
-- Reversible:
--   alter table public.mesocycles drop constraint if exists mesocycles_deload_factor_check;
--   alter table public.mesocycles drop column if exists deload_factor;
-- =============================================================================

alter table public.mesocycles
  add column if not exists deload_factor numeric null;

alter table public.mesocycles drop constraint if exists mesocycles_deload_factor_check;

alter table public.mesocycles
  add constraint mesocycles_deload_factor_check check (
    deload_factor is null
    or (deload_factor >= 0.6 and deload_factor <= 0.95)
  );

comment on column public.mesocycles.deload_factor is
  'Profundidad de la descarga del bloque que ajustó el entrenador (17-oct-2026): horas de la semana de descarga respecto a la media de las semanas de carga de su ciclo, entre 0,60 y 0,95. NULL = la del ciclo (lib/periodization/factor-de-descarga.ts: 1+1 0,80 · 2+1 0,75 · 3+1 0,70 · 4+1 0,65).';
