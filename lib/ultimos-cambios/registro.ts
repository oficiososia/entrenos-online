/**
 * EL REGISTRO DE «ÚLTIMOS CAMBIOS» POR ÁMBITO — cada ámbito dice qué tipos de
 * cambio apunta, cómo se llama su botón y cómo se deshace (normalmente, la
 * acción de «Deshacer» que ya devolvía su toast). La biblioteca registra el
 * suyo en `app/(app)/library/ultimos-cambios-actions.ts`; la periodización
 * registrará el suyo igual, sin tocar este módulo.
 */

import type { CambioApuntado } from "./cambios";

export type ResultadoDeDeshacer = { ok: true } | { ok: false; error: string };

export interface TipoDeCambio {
  /** El botón: «Deshacer»; para un descarte, «Recuperar». */
  boton: string;
  /** Deshace con el token apuntado (que valida quien deshace). */
  deshacer: (token: unknown) => Promise<ResultadoDeDeshacer>;
}

export type RegistroDeAmbito = Readonly<Record<string, TipoDeCambio>>;

/** El botón que lleva un cambio en la lista; `null` si ya no se puede deshacer. */
export function botonDe(registro: RegistroDeAmbito, c: Pick<CambioApuntado, "tipo" | "deshecho" | "deshacer">): string | null {
  if (c.deshecho || c.deshacer == null) return null;
  return registro[c.tipo]?.boton ?? null;
}

/** Deshace un cambio por su tipo. Quien lo llama marca la fila como deshecha. */
export async function deshacerConElRegistro(
  registro: RegistroDeAmbito,
  c: Pick<CambioApuntado, "tipo" | "deshecho" | "deshacer">,
): Promise<ResultadoDeDeshacer> {
  if (c.deshecho) return { ok: false, error: "Ya estaba deshecho." };
  const tipo = registro[c.tipo];
  if (!tipo || c.deshacer == null) return { ok: false, error: "Este cambio no se puede deshacer desde aquí." };
  return tipo.deshacer(c.deshacer);
}
