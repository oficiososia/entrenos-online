-- Reclama las familias del catálogo (workout_families) para el coach.
--
-- Contexto (hallazgo en vivo): la superficie de escalado de familia
-- (`FamilyScalingRuleTrigger`, montada desde
-- app/(app)/library/blocks/[blockId]/page.tsx:461) está gateada por
--   const familyIsEditable = family !== null && family.owner_user_id !== null;
-- (page.tsx:301) — "editable solo si la familia tiene dueño". El mismo criterio
-- se repite server-side en `loadOwnedFamily`
-- (app/(app)/library/families/[familyId]/actions.ts:142-186), que además exige
-- `owner_user_id === user.id`. En BD, 38 de las 39 `workout_families` tienen
-- `owner_user_id IS NULL` (29 sin `scaling_rule` + 9 que ya la tienen calibrada
-- pero siguen sin dueño) y solo 1 tiene owner. Las familias nacieron sin dueño
-- al importarse/derivarse (backfill de 20260621120000_familia_propagacion_niveles_f1.sql),
-- así que el coach no puede abrir ni editar el escalado de su propio catálogo.
--
-- Precedente EXACTO: 20260620180000_claim_catalog_blocks_to_coach.sql resolvió
-- el mismo problema para `workout_blocks` (mismo gate "owner_user_id IS NULL =
-- solo lectura", ver `loadOwnedBlock` en
-- app/(app)/library/blocks/[blockId]/actions.ts:95-121). Esta migración
-- replica EXACTAMENTE su mecanismo de identificación del coach y su guard de
-- idempotencia (mismo query, mismo umbral de "exactamente 1 coach").
--
-- Nota sobre RLS (no es lo que bloquea, pero se documenta): la policy de
-- escritura de workout_families ("workout_families_write_coach",
-- 20260621120000_familia_propagacion_niveles_f1.sql:53-68) ya exige solo
-- `profiles.role = 'coach'` — NO compara con `owner_user_id` — así que el RLS
-- de UPDATE nunca fue el obstáculo aquí; el bloqueo es 100% de aplicación
-- (el gate de page.tsx:301 / loadOwnedFamily). En cualquier caso, este UPDATE
-- se aplica vía MCP con service-role (bypassa RLS por completo), así que la
-- policy de escritura no aplica al ejecutar esta migración.
--
-- Idempotente: solo actúa si existe EXACTAMENTE un coach. Con 0 ó >1 coaches no
-- toca nada (evita asignar el catálogo al coach equivocado en multi-tenant).
do $$
declare
  coach_id uuid;
  coach_count int;
begin
  select count(*) into coach_count from public.profiles where role = 'coach';

  if coach_count = 1 then
    select id into coach_id from public.profiles where role = 'coach';

    update public.workout_families
    set owner_user_id = coach_id
    where owner_user_id is null;

    raise notice 'Familias del catálogo reclamadas por el coach %', coach_id;
  else
    raise notice 'Saltado: % coaches (se requiere exactamente 1)', coach_count;
  end if;
end $$;
