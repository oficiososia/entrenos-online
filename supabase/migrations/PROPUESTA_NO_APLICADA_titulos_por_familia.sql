-- ============================================================================
-- PROPUESTA — NO APLICADA
-- Títulos de bloque: un título por FAMILIA, idéntico en los 10 niveles.
--
-- Contexto: hoy la ficha del bloque pinta `workout_blocks.notes`, y en 90 de los
-- 502 bloques eso es una nota de migración compartida. El bloque 512 muestra
-- 1294 caracteres que empiezan por "CORREGIDO 2026-08-12 --".
-- Diagnóstico completo y justificación de cada título:
--   scripts/eval/_titulos-propuestos.md
--
-- Esta migración NO se ha ejecutado. Antes de aplicarla hacen falta dos cosas:
--   (1) que el entrenador valide los títulos uno a uno;
--   (2) el cambio de lectura en la app (ver bloque 4 al final) — sin él, esto
--       no cambia nada en pantalla, porque `workout_families.name` es hoy una
--       columna muerta en TypeScript: ningún SELECT la pide.
--
-- Se emparejan las familias por COORDENADA (disciplina, zona, objetivo), que es
-- única por familia, en vez de por uuid: así el fichero se lee y se audita.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. Títulos por familia (44 filas en workout_families; 4 quedan fuera a
--    propósito por no tener notación que leer — ver §5 de _titulos-propuestos.md)
-- ----------------------------------------------------------------------------

with titulos (disc, zona, obj, titulo) as (values
  -- ---------------- CICLISMO ----------------
  ('ciclismo', 'Z1', 'desarrollo_activar',    'Ciclismo recuperación'),
  ('ciclismo', 'Z2', 'desarrollo_generico',   'Ciclismo rodaje aeróbico'),
  ('ciclismo', 'Z2', 'desarrollo_progresion', 'Ciclismo largo'),
  ('ciclismo', 'Z3', 'desarrollo_progresion', 'Tempo Z3 en bloques largos'),
  ('ciclismo', 'Z4', 'desarrollo_activar',    'Umbral subiendo puerto'),
  ('ciclismo', 'Z4', 'mantenimiento',         'Minutos de umbral en llano'),
  ('ciclismo', 'Z5', 'desarrollo_habilidad',  'Puerto largo con final en Z6'),
  -- ciclismo Z5 mantenimiento: SIN NOTACIÓN en ningún nivel → no se nombra
  ('ciclismo', 'Z6', 'desarrollo_activar',    'Series descendentes Z6 por bloques'),
  ('ciclismo', 'Z6', 'desarrollo_habilidad',  'Repeticiones de 2'' en cuesta Z6'),
  ('ciclismo', 'Z6', 'mantenimiento',         'Series descendentes Z6 en llano'),
  ('ciclismo', 'Z7', 'desarrollo_generico',   'Z6 con remate en Z7'),
  ('ciclismo', 'Z7', 'mantenimiento',         'Repeticiones de 40" en Z7'),
  ('ciclismo', 'Z8', 'desarrollo_generico',   'Sprints de 20" y 10" al 100%'),
  ('ciclismo', 'Z8', 'mantenimiento',         'Sprints de 10" al 100%'),

  -- ---------------- NATACIÓN ----------------
  ('natacion', 'Z1', 'desarrollo_activar',    'Natación suave continua'),
  ('natacion', 'Z1', 'desarrollo_progresion', 'Natación largo continuo'),
  ('natacion', 'Z2', 'desarrollo_generico',   'Natación aeróbica base'),
  ('natacion', 'Z3', 'desarrollo_activar',    'Series de 100 en Z3'),
  -- OJO: las dos de Z4 son la única pareja cuya forma NO es invariante al nivel
  -- (N1 y N10 son continuos e idénticos entre ambas; solo divergen en el medio).
  -- Los títulos describen el tramo medio. Revisar antes de aplicar.
  ('natacion', 'Z4', 'desarrollo_habilidad',  'Umbral nadado en tramos de 200'),
  ('natacion', 'Z4', 'desarrollo_progresion', 'Umbral en escalera 100-200-50'),
  -- natación Z5 activar:       SIN NOTACIÓN en los 10 niveles → no se nombra
  ('natacion', 'Z5', 'desarrollo_habilidad',  'Escalera 50-200-100 al 95%'),
  -- natación Z5 progresión:    familia SIN BLOQUES            → no se nombra
  -- natación Z5 mantenimiento: SIN NOTACIÓN en los 10 niveles → no se nombra
  ('natacion', 'Z6', 'desarrollo_activar',    'Series de 50 en Z6 por bloques'),
  ('natacion', 'Z6', 'desarrollo_progresion', '50 en Z6 en serie única'),
  ('natacion', 'Z6', 'mantenimiento',         '50 y 25 en Z6 con cierre en Z5'),
  ('natacion', 'Z7', 'desarrollo_generico',   'Series de 50 en Z7 por bloques'),
  ('natacion', 'Z7', 'mantenimiento',         'Series cortas de 50 en Z7'),
  ('natacion', 'Z8', 'desarrollo_generico',   '25 en Z8 con recuperación larga'),

  -- ---------------- CARRERA ----------------
  ('carrera',  'Z1', 'desarrollo_activar',    'Carrera recuperación'),
  ('carrera',  'Z1', 'mantenimiento',         'Rodaje Z1 con progresivos'),
  ('carrera',  'Z2', 'desarrollo_generico',   'Carrera rodaje aeróbico'),
  ('carrera',  'Z2', 'desarrollo_progresion', 'Carrera largo'),
  -- Z3 activar y Z3 mantenimiento hacen lo MISMO a distinta dosis
  -- (20x(1'Z3+3'Z1) vs 10x(1'Z3+3'Z1)). Mismo título a propósito: los separa
  -- la insignia de objetivo. Si él prefiere distinguirlos, cambiar aquí.
  ('carrera',  'Z3', 'desarrollo_activar',    'Minutos de Z3 alternados con Z1'),
  ('carrera',  'Z3', 'mantenimiento',         'Minutos de Z3 alternados con Z1'),
  ('carrera',  'Z4', 'desarrollo_activar',    'Series de 5'' en umbral'),
  ('carrera',  'Z4', 'desarrollo_habilidad',  'Mil metros en umbral'),
  ('carrera',  'Z4', 'mantenimiento',         'Series de 2'' en umbral por bloques'),
  ('carrera',  'Z5', 'desarrollo_activar',    'Quinientos en Z5 por bloques'),
  ('carrera',  'Z7', 'desarrollo_generico',   'Minutos en Z7 por bloques'),
  ('carrera',  'Z7', 'mantenimiento',         'Series de 30" en Z7 por bloques'),
  ('carrera',  'Z8', 'mantenimiento',         'Progresivos de 20" hasta Z8')
)
update workout_families f
   set name = t.titulo,
       updated_at = now()
  from titulos t
  join disciplines d on d.code = t.disc
  join zones      z on z.code = t.zona and z.discipline_id = d.id
  join objectives o on o.code = t.obj
 where f.discipline_id = d.id
   and f.zone_id       = z.id
   and f.objective_id  = o.id;

-- Comprobación: 40 filas actualizadas (44 familias − 4 no nombrables).
-- Verificado en seco 2026-08-17: la lista tiene 40 entradas y encajan 40
-- familias, 1 a 1, sin sobrantes por ningún lado.
-- Si sale otro número, PARAR y revisar antes de hacer commit.


-- ----------------------------------------------------------------------------
-- 2. Limpiar los `workout_blocks.name` que no son títulos (166 bloques)
--
--    A. código de coordenada crudo  `Z3 · desarrollo_activar · N3`   (40)
--    B. familia + sufijo de nivel   `Carrera recuperación N7`       (100)
--    C. notación cruda del peldaño  `+-300metros`, `2'30`, `30"`     (26)
--
--    Se ponen a NULL para que no tapen al título de la familia. La lectura
--    propuesta es `block.name ?? family.name ?? coordenada`, de modo que
--    `workout_blocks.name` queda reservado para la excepción de verdad: un
--    peldaño con nombre propio puesto por el entrenador.
-- ----------------------------------------------------------------------------

update workout_blocks b
   set name = null
 where b.name is not null
   and (
        b.name ~ '^Z[0-9]+ · [a-z_]+ · N[0-9]+$'                        -- patrón A
     or b.name ~ '\sN([1-9]|10)$'                                        -- patrón B
     or b.name ~ '^[+\-0-9]'                                             -- patrón C
     or b.name ~ '(metros|''|")'                                         -- patrón C
   );

-- Comprobación: 166 filas.


-- ----------------------------------------------------------------------------
-- 3. Sacar las notas de migración de `notes` NO se hace aquí.
--
--    `notes` guarda trazabilidad legítima ("N10 canónico; N1-N9 por curva
--    aeróbica", "Ancla real (csv row 421)") y hay que conservarla. El problema
--    no es que exista, es que la ficha la lee como si fuera el título.
--    Eso se arregla en el código (bloque 4), no borrando el dato.
-- ----------------------------------------------------------------------------

rollback;  -- ← PROPUESTA. Cambiar a `commit;` sólo tras validar los títulos.

-- ============================================================================
-- 4. LO QUE FALTA EN EL CÓDIGO (sin esto, la migración no se ve en pantalla)
--
-- 4.1 La avería concreta que él está mirando — dos líneas:
--     app/(app)/library/blocks/[blockId]/page.tsx:175
--        añadir "name" al SELECT (hoy pide "notes" y no pide "name")
--     app/(app)/library/blocks/[blockId]/page.tsx:252
--        extractDisplayName(b.notes, `Bloque #${b.id}`, b.name)
--
-- 4.2 Unificar los TRES cómputos de título que hoy conviven:
--     - ficha / migaja / diálogo de niveles → `notes` primero  (extractDisplayName)
--     - mapa del catálogo                   → `name` + limpieza (catalog-map.tsx:141-164)
--     - pantalla de celda y buscador        → `name` crudo      (cell-levels-screen.tsx:305,
--                                                                global-search.ts:296)
--     El mapa ya descarta `Z·obj·N` y ya recorta ` N10`: esa es la regla buena,
--     y debe subir a `lib/library/display-name.ts` como única implementación,
--     con el respaldo nuevo a `family.name`.
--
-- 4.3 Traer `family_id → workout_families.name` en las queries de detalle,
--     hoja, celda y buscador. Ninguna lo pide todavía.
--
-- 4.4 Dejar de escribir `${zone} · ${obj} · N${n}` como nombre en
--     lib/library/catalog-cell-core.ts:441 y :535 — es el generador del
--     patrón A que el bloque 2 acaba de limpiar.
--
-- 4.5 Las 12 familias implícitas: 114 bloques sin `family_id` que forman 12
--     grupos limpios de coordenada (10 bloques cada uno, salvo uno de 8 y otro
--     de 6). Necesitan su fila en `workout_families` para tener dónde colgar el
--     título. Van listadas en scripts/eval/_titulos-propuestos.md (#32, #33,
--     #47-#56). No se crean aquí: crear familias toca `scaling_rule` y
--     `canonical_block_id`, y eso es decisión de doctrina, no de nombres.
-- ============================================================================
