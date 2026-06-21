-- Elimina los bloques NO procedentes del Excel del coach (ids 307-358):
-- recovery, drills, rodaje base, long ride/run, tempo — añadidos por IA/lote,
-- formato verboso, no presentes en la matriz Excel original.
-- Decisión del coach (2026-06-20): el catálogo de bloques queda 100% Excel.
-- Las 7 sesiones-brick (remodeladas desde 359-365) SE CONSERVAN — son sesiones,
-- no bloques, y ya están bien modeladas.
-- FK verificado antes: 0 referencias en workout_assignments / session_segments.
-- Orden de borrado por dependencias.

delete from public.workout_variations      where block_id between 307 and 358;
delete from public.workout_tag_assignments  where block_id between 307 and 358;
delete from public.workouts                 where block_id between 307 and 358;
delete from public.workout_blocks           where id       between 307 and 358;
