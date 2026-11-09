# Qué pegar en el editor SQL de Supabase (proyecto nlxoxzvtykvjuzbwkubs)

Pega UNO A UNO, en este orden, y comprueba que cada uno acaba sin error antes de pasar al siguiente.

1. `1-validador2.sql` — privacidad: las insignias dejan de leer lesiones y cifras del grupo.
   Comprobado el 8-nov: NO está aplicada (la función private.grupo_estadisticas aún lee lesiones).
   La migración vive en la rama `claude/grupo-validador2` (commit 05395f8f), no en la rama actual.
2. `2-desnivel-y-hitos.sql` — claves `desnivel`, récords de desnivel, y convierte el 160 km en 150 km
   (contiene un `drop constraint` y un `delete` de duplicados, es normal).
3. `3-logros.sql` — claves de logros (gran fondo, brick, triatleta…). Redefine otra vez grupo_estadisticas.

4. `4-trainingpeaks.sql` — `private.grupo_estadisticas` lee TAMBIÉN las actividades de TrainingPeaks
   (`trainingpeaks_activities`, el histórico de quien viene de allí) y no cuenta dos veces la misma sesión
   si está en las dos tablas (regla de `emparejarTp`: mismo día + misma familia + duración a 10 % o 180 s).
   Sin él, los récords y logros de esos atletas salen a cero («Aún sin 1 km» con nados de 2 km).
   Va DESPUÉS de la 3 (parte de la función viva de esa migración). Copia idéntica: `supabase/migrations/20261108142000_grupo_estadisticas_con_trainingpeaks.sql`.

7. `7-metas-trainingpeaks.sql` — las metas mensuales del grupo (`private.grupo_mes_atleta`) cuentan TAMBIÉN las actividades de
   TrainingPeaks, sin duplicar la misma sesión (regla de `emparejarTp`) ni una sesión ya hecha del plan. Sin él, un atleta con
   1,7 h de natación del histórico de TP sale con 0 km en la meta de natación. Solo redefine esa función (idéntica firma);
   se puede pegar sola. Las referencias de un mes ya abierto están congeladas y no cambian. Copia idéntica:
   `supabase/migrations/20261108150000_metas_con_trainingpeaks.sql`. Probada en PGlite (`lib/grupo-social/migracion-metas-con-trainingpeaks.test.ts`).

8. `8-rendimiento.sql` — arregla los `canceling statement due to statement timeout` (57014) de Nexo (/analitica, /calendario, /actividades):
   las policies de `trainingpeaks_activities`, `trainingpeaks_mmp` e `intervals_activity_details` llamaban a funciones POR FILA; ahora
   el predicado se evalúa una vez por consulta (1.000 filas de TP: 389 ms -> ~10 ms). Mismas filas visibles. Parte en SELECT +
   INSERT/UPDATE/DELETE las policies `ALL` del entrenador y borra un índice redundante. Se puede pegar sola; lleva su REVERTIR al final.
   Copia idéntica: `supabase/migrations/20261108160000_rendimiento_timeouts.sql`.

9. `9-picos.sql` — precalcula y GUARDA las marcas/picos de /analitica de Nexo (tabla `athlete_picos` + 3 funciones). Hoy cada visita lee todo el
   histórico con streams (~2.100 bloques de disco, ~17 MB, ~920 ms para el atleta más pesado): es lo que gasta el Disk IO Budget del plan FREE.
   Con ella la visita normal lee UNA fila pequeña (clave de invalidación: ~220 bloques) y solo se recalcula cuando entra una actividad nueva
   o cambia el día. Incluye también `activity_sparklines` (las miniaturas del feed de Actividades: 30 streams completos por visita, ~690 bloques
   -> una lectura de 30 filas pequeñas). RLS: el atleta lee la suya, el entrenador las de sus atletas; nadie escribe por la tabla (solo por funciones que comprueban el
   dueño). Se puede pegar sola (redefine, idénticas, las `fn_mis_atletas_*` de la 8); la app funciona igual sin ella (calcula como antes), pero
   hasta aplicarla no ahorra nada. Lleva su REVERTIR al final. Copia idéntica: `supabase/migrations/20261108170000_picos_persistidos.sql`.
   Probada en PGlite (`lib/actividades/picos-persistidos.migracion.test.ts`). Después de aplicarla, desplegar Nexo (`entrenos-atleta`).
   Guía de qué mirar en el panel: `docs/qa/GUIA-presupuesto-disco-supabase.md`.

Ya aplicada (no repetir): `20261108130000_metas_mensuales_grupo.sql` (metas mensuales).

Después: desplegar la app del entrenador (`entrenos-online`) — el cron que OTORGA las insignias vive ahí.
Copias idénticas en `supabase/migrations/` (2, 3 y 4); la 1 solo existe en la rama de arriba.
