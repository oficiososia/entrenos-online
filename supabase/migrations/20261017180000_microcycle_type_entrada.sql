-- =============================================================================
-- TIPO DE SEMANA «ENTRADA» (APLICADA el 17-oct-2026)
-- =============================================================================
--
-- Lo pidió el entrenador el 17-oct-2026: la semana de descarga se queda como
-- está, pero quiere poder decir desde la fila «Tipo» del mapa de temporada que
-- una semana es de ENTRADA: la primera semana del ciclo siguiente, que empieza
-- más suave. No es una descarga: es carga suave (factor de horas 0,82 por
-- defecto, `FACTOR_SEMANA_DE_ENTRADA` en
-- lib/periodization/microcycle-type-factors.ts). Así puede quitar la descarga
-- de un bloque y que la primera semana del siguiente sea de entrada.
--
-- NO SE AÑADE COLUMNA: va en la MISMA `microcycles.microcycle_type`, que ya
-- edita la fila «Tipo» del mapa (lib/periodization/mapa-temporada/descargas.ts).
-- Solo cambia el CHECK `microcycles_microcycle_type_check`, que hoy (leído de
-- la BD viva el 17-oct-2026; no estaba en ninguna migración) admite NULL o
-- AJUSTE, CARGA, REC, IMPACTO y RECU. La única función de la base que lee o
-- escribe `microcycle_type` es `orchestrate_meso_commit`, que solo escribe los
-- tipos del motor: ampliar el CHECK no la toca.
--
-- Sin esta migración el código sigue funcionando: `escribir-cambios.ts`
-- detecta el 23514 de una semana ENTRADA, la guarda como CARGA y dice «falta
-- aplicar un cambio» (`MENSAJE_ENTRADA_PENDIENTE`).
--
-- Reversible (antes, pasar a CARGA las semanas de entrada:
--   update public.microcycles set microcycle_type = 'CARGA' where microcycle_type = 'ENTRADA';):
--   alter table public.microcycles drop constraint if exists microcycles_microcycle_type_check;
--   alter table public.microcycles add constraint microcycles_microcycle_type_check check (
--     microcycle_type is null or microcycle_type in ('AJUSTE','CARGA','REC','IMPACTO','RECU'));
-- =============================================================================

alter table public.microcycles drop constraint if exists microcycles_microcycle_type_check;

alter table public.microcycles
  add constraint microcycles_microcycle_type_check check (
    microcycle_type is null
    or microcycle_type in ('AJUSTE', 'CARGA', 'REC', 'IMPACTO', 'RECU', 'ENTRADA')
  );

comment on constraint microcycles_microcycle_type_check on public.microcycles is
  'Tipo de semana: los del motor (AJUSTE, CARGA, REC, IMPACTO, RECU) y ENTRADA (17-oct-2026): la primera semana del ciclo siguiente, carga suave, que solo pone el entrenador a mano en el mapa de temporada.';
