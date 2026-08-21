/**
 * Shim de `next/cache` para los arneses de eval que llaman a SERVER ACTIONS de
 * verdad (p.ej. `createPeriodization`, `saveCoachDials`, `saveBlockIntents`).
 *
 * Esas actions terminan con `revalidatePath(...)`, que fuera de un request
 * scope de Next revienta (no hay static generation store). Aquí es un no-op:
 * en un script no hay caché de páginas que invalidar. NO sustituye ninguna
 * escritura de dominio — todo lo que la action persiste en BD se persiste
 * igual; solo se anula la invalidación de caché del App Router.
 *
 * Solo se usa vía los `paths` de `scripts/eval/tsconfig.v2.json`.
 */

export function revalidatePath(_path: string, _type?: "layout" | "page"): void {
  // no-op fuera de Next
}

export function revalidateTag(_tag: string): void {
  // no-op fuera de Next
}
