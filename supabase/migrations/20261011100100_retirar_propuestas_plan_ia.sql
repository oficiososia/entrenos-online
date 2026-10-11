-- =============================================================================
-- Lote 5 (BD) · 2/5 — Retirada del almacén de propuestas del wizard (D4.3)
-- =============================================================================
--
-- ⚠ NO APLICAR HASTA CUMPLIR EL PRERREQUISITO (ver abajo). Las demás migraciones
--   del lote 5 son independientes de esta y pueden ir antes.
--
-- QUÉ
--   1. Tabla public.ai_assignment_decisions   (0 filas; hija de ai_plan_proposals)
--   2. Tabla public.ai_plan_proposals          (13 filas, VOLCADAS antes)
--   3. Funciones del wizard retirado que la leían o que solo usaba ese flujo:
--        orchestrate_macro_materialize(uuid, uuid)   — lee y actualiza ai_plan_proposals
--        orchestrate_macro_commit(uuid, uuid, text, date, date, jsonb)
--        orchestrate_micro_commit(uuid, uuid, jsonb)
--      (orchestrate_meso_commit SE QUEDA: la llama la app vía callMesoCommit en
--       lib/periodization/materialize-composed-mesocycle.ts)
--
-- POR QUÉ
--   La app se quedó sin escritores de ai_plan_proposals al retirar el wizard
--   (lo dicen lib/mcp/plan.ts:83 y lib/methodologies/compliance-gate.ts:29), y
--   20260820184546_revoke_orchestrate_rpcs_wizard_retirado ya revocó las tres
--   funciones a authenticated/anon. Las 13 filas son TODAS ai_model='build-plans',
--   coach_decision='accepted', creadas el 2026-08-21 entre 18:12 y 18:15: salida
--   de `npm run eval:build-plans`, no decisiones del entrenador.
--   orchestrate_macro_materialize además exige coach_decision='pending', así que
--   no podría usar ninguna de las 13 filas existentes.
--
-- PRUEBA DE NO-USO EN PRODUCCIÓN (2026-10-11, `git grep`, ambos repos)
--   ai_plan_proposals ........ 0 `.from()` en app/ lib/ components/ de entrenos-online
--                              (solo comentarios y tests que afirman que YA no se lee);
--                              0 en entrenos-atleta (solo database.types.ts).
--   ai_assignment_decisions .. 0 refs en código de ningún repo.
--   orchestrate_macro_commit . 0 refs en código de ningún repo.
--   orchestrate_macro_materialize / orchestrate_micro_commit
--                              único llamador: callMacroMaterialize / callMicroCommit
--                              en lib/orchestrator/db-helpers.ts, que en producción
--                              no importa nadie (materialize-composed-mesocycle.ts
--                              solo importa callMesoCommit/OrchestrateError).
--
-- ⚠ PRERREQUISITO — lo que SÍ los usa hoy (fuera de producción, pero cableado)
--   - scripts/eval/integration.ts  (`npm run eval:integration`): inserta en
--     ai_plan_proposals y llama a callMacroMaterialize + callMicroCommit.
--   - scripts/cleanup-demo-account.ts (`npm run demo:limpiar`): cuenta y borra
--     ai_plan_proposals → fallará con «relation does not exist».
--   - scripts/eval/cleanup.ts: borra ai_plan_proposals.
--   - tests/e2e/periodization-wizard.spec.ts: siembra y borra ai_plan_proposals.
--   - lib/orchestrator/db-helpers.ts exporta callMacroMaterialize/callMicroCommit
--     (y db-helpers.test.ts los prueba con un cliente simulado: no se rompe, pero
--     queda probando código muerto).
--   Antes de aplicar: retirar esos usos (o decidir que esas herramientas también
--   se retiran) en el MISMO cambio, y regenerar lib/database.types.ts en ambos repos.
--
-- COPIA DE SEGURIDAD
--   C:\Users\migue\Desktop\entrenos-archivo\2026-10-11-bd-tablas-retiradas\
--     ai_plan_proposals.json      (13 filas; md5 de ids y de fechas comprobados contra la base)
--     ai_plan_proposals.ddl.sql   (DDL de las DOS tablas, índices, policies, comentarios)
--     funciones_retiradas.sql     (cuerpo exacto de las tres orchestrate_*)
--
-- CÓMO REVERTIR
--   1. Ejecutar ai_plan_proposals.ddl.sql (crea las dos tablas) y su receta de
--      restauración de datos.
--   2. Ejecutar la sección orchestrate_* de funciones_retiradas.sql.
--   3. Restaurar los permisos que tenían:
--        revoke all on function <cada una> from public, anon, authenticated;
--        grant execute on function <cada una> to service_role;
-- =============================================================================

begin;

drop table if exists public.ai_assignment_decisions;
drop table if exists public.ai_plan_proposals;

drop function if exists public.orchestrate_macro_materialize(uuid, uuid);
drop function if exists public.orchestrate_macro_commit(uuid, uuid, text, date, date, jsonb);
drop function if exists public.orchestrate_micro_commit(uuid, uuid, jsonb);

commit;
