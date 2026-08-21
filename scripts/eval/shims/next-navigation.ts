/**
 * Shim de `next/navigation` para los arneses de eval que importan módulos con
 * server actions (p.ej. `app/(app)/periodization/actions.ts` importa
 * `redirect` en su cabecera aunque `createPeriodization` no lo llame).
 *
 * Importar el `next/navigation` real fuera de Next puede arrastrar internals
 * del App Router; aquí basta un stub honesto: si un eval llegara a llamar a
 * `redirect`/`notFound`, es un error del arnés y debe reventar con un mensaje
 * claro, no navegar a ninguna parte.
 *
 * Solo se usa vía los `paths` de `scripts/eval/tsconfig.v2.json`.
 */

export function redirect(url: string): never {
  throw new Error(`[shim next/navigation] redirect(${url}) llamado fuera de Next`);
}

export function notFound(): never {
  throw new Error("[shim next/navigation] notFound() llamado fuera de Next");
}
