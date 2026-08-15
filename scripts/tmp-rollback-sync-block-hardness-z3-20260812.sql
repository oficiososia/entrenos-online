-- ROLLBACK para supabase/migrations/20260812170000_sync_block_hardness_z3_desarrollo_activar.sql
--
-- Generado 2026-08-12 CONTRA EL ESTADO REAL en BD, ANTES de aplicar esa
-- migración (consulta directa confirmó los 10 bloques 512,524-532 con
-- progression_mechanic='plana' y hardness_span=0 exactos, sin variación
-- entre filas -- por eso el UPDATE de abajo es uniforme, sin necesidad de
-- quote_literal por fila como en las migraciones hermanas de hoy).
--
-- OJO: esto restaura el estado OBSOLETO que motivó el fix (progression_
-- mechanic='plana' con 1 solo peldaño por bloque), no un estado "bueno".
-- Solo usar si hay que deshacer 20260812170000 por algún motivo operativo
-- (p.ej. se detecta que el análisis de esta sesión estaba equivocado).
--
-- Uso: pegar en el SQL editor de Supabase, o aplicar con el MCP de Supabase
-- (apply_migration) si hace falta revertir.

update workout_blocks
set progression_mechanic = 'plana',
    hardness_span = 0
where id in (512,524,525,526,527,528,529,530,531,532);

-- Verificación esperada tras el rollback: 10 filas, todas 'plana'/0.
--
-- select id, progression_mechanic, hardness_span from workout_blocks
-- where id in (512,524,525,526,527,528,529,530,531,532) order by id;
