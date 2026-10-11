-- Retirada del wizard D4.3 — FASE 0: cerrar el camino directo por PostgREST.
--
-- EL AGUJERO QUE CIERRA (verificado en pg_proc, no supuesto). Las cuatro RPC
-- `orchestrate_*` tienen `authenticated=X` en su ACL. La guarda fail-closed que
-- impide materializar un macro sin permiso vive en TypeScript
-- (`ai-proposal-actions.ts`), NO en la función. Por tanto CUALQUIER sesión de
-- navegador autenticada podía llamar hoy a `orchestrate_macro_materialize`
-- directamente por PostgREST y saltársela. Y esa RPC es DESTRUCTIVA: borra
-- todos los mesociclos del plan y arrastra por CASCADE la Foto, los objetivos
-- de bloque y la intención por disciplina.
--
-- Retirar el componente de la interfaz NO cierra ese camino. Esto sí.
--
-- POR QUÉ REVOKE Y NO DROP:
--   · El DROP es irreversible y la definición de estas funciones está repartida
--     por DIEZ migraciones (20260611120000_orchestrate_procs,
--     20260611130100_patch_micro_commit, 20260613140000_macro_materialize_rpc,
--     20260810150530_fix_orchestrate_rpcs_unauthorized_coach_id,
--     20260812072301_guard_orchestrate_meso_commit_protected_data, …).
--     Recrearlas exigiría replicar la cadena entera de parches.
--   · Una función sin llamante no cuesta almacenamiento ni CPU. Su único coste
--     real es superficie de ataque, y eso lo cierra el REVOKE.
--   · El REVOKE es reversible con un GRANT de una línea.
--   · `service_role` CONSERVA el EXECUTE, así que los scripts de eval
--     (`scripts/eval/build-plans.ts`, que usa SUPABASE_SERVICE_ROLE_KEY) siguen
--     funcionando durante la transición: esta migración se puede aplicar ANTES
--     de re-apuntar la batería, sin romperla.
--
-- `orchestrate_meso_commit` NO SE TOCA: la usa `materialize-composed-mesocycle.ts`,
-- que es el camino VIVO de «componer mesociclo» desde /objetivos.

revoke execute on function public.orchestrate_macro_materialize(uuid, uuid) from authenticated;
revoke execute on function public.orchestrate_micro_commit(uuid, uuid, jsonb) from authenticated;
revoke execute on function public.orchestrate_macro_commit(uuid, uuid, text, date, date, jsonb) from authenticated;

comment on function public.orchestrate_macro_materialize(uuid, uuid) is
  'RETIRADA 2026-08-20 con el wizard D4.3. DESTRUCTIVA: borra todos los mesociclos '
  'y arrastra por CASCADE la Foto, los objetivos de bloque y la intencion por '
  'disciplina. EXECUTE revocado a `authenticated` (la guarda fail-closed vivia en '
  'TypeScript, no aqui). NO restaurar sin arreglar antes la siembra de %zona, que '
  'no filtra por distance_band: cada (metodologia, fase) tiene 24 filas = 8 zonas x '
  '3 bandas y con `on conflict do nothing` gana siempre `all`, asi que un Ironman '
  'recibia Z5=3% y Z6=2% cuando la doctrina dice cero en ambas.';

comment on function public.orchestrate_micro_commit(uuid, uuid, jsonb) is
  'RETIRADA 2026-08-20 con el wizard D4.3. EXECUTE revocado a `authenticated`. '
  'Su motor (lib/orchestrator/micro-pipeline.ts) se retira por duplicacion: no '
  'aportaba nada que no hiciera assign-catalog-workouts.';

comment on function public.orchestrate_macro_commit(uuid, uuid, text, date, date, jsonb) is
  'RETIRADA 2026-08-20 con el wizard D4.3. Ya estaba sin llamante antes de la '
  'retirada (`callMacroCommit` marcado deprecated en db-helpers.ts). EXECUTE '
  'revocado a `authenticated`.';
