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

Ya aplicada (no repetir): `20261108130000_metas_mensuales_grupo.sql` (metas mensuales).

Después: desplegar la app del entrenador (`entrenos-online`) — el cron que OTORGA las insignias vive ahí.
Copias idénticas en `supabase/migrations/` (2, 3 y 4); la 1 solo existe en la rama de arriba.
