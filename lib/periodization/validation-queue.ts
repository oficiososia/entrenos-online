/**
 * validation-queue.ts — SOLO un reexporte, de paso.
 *
 * La cola «Por validar» de la periodización se borró en la limpieza del
 * 20-dic-2026 (decisión 19). Sus dos detectores de esquema
 * (`isMissingColumnError`, `isMissingRelationError`) se mudaron a
 * `lib/errores-de-esquema.ts`, que es donde se importan.
 *
 * Este fichero sigue solo porque dos ficheros de la BIBLIOTECA, que la
 * limpieza no podía tocar, aún los importan desde aquí
 * (`lib/library/sustituir-peldano.ts` y `app/(app)/library/gym-catalog-actions.ts`).
 * Cuando se cambie su import a `@/lib/errores-de-esquema`, se borra.
 */
export { isMissingColumnError, isMissingRelationError } from "@/lib/errores-de-esquema";
