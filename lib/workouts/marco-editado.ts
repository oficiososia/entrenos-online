/**
 * marco-editado.ts — EL MARCO QUE ÉL EDITÓ de una sesión pedida: lo que va
 * ANTES de la principal y lo que va DESPUÉS, una parte por línea, en su
 * notación (17-oct: «poder editar TODO en ese mismo cuadro»). Puro.
 *
 * Lo que se guarda es el MARCO, nunca la sesión congelada: la principal es el
 * peldaño de la biblioteca de CADA nivel, y en el grupo cada atleta recibe la
 * de su nivel. Así, al copiar, exportar o ver la sesión, es `antes` + la
 * principal de SU nivel + `despues` (`sesionEnteraConMarco`, marco-del-entreno.ts). Solo se guarda si
 * difiere del calculado (`marcoSiDifiere`); sin él, todo como siempre (el
 * marco calculado de `lib/library/pedido/marco.ts` y `relleno.ts`).
 *
 * Vive en la columna `marco_editado jsonb` de `workout_assignments` y de
 * `group_plan_slots` (migración 20261017210000_marco_editado). La forma se
 * valida aquí con zod (`leerMarcoEditado`): lo que no la cumpla se lee como
 * «sin marco editado», nunca rompe una lectura.
 *
 * Desde el 25-oct también lo escribe el EDITOR del entreno (el marco
 * propuesto cuando lo leído no llega a lo planificado,
 * `lib/workouts/marco-del-entreno.ts`), con la recuperación entre series que
 * no estaba escrita (`recuperacion`). El marco VACÍO es «sin marco», decidido.
 *
 * Quién lo llama: la pantalla «Pide un entreno» (`lib/library/pedido/sesion-editable.ts`),
 * su escritura (`marco-editado-queries.ts`, `lib/grupos/plan-del-grupo-escritura.ts`),
 * «Aplicar» del grupo (`lib/grupos/aplicar-plan.ts`), lo que se copia
 * (`app/(app)/periodization/copiar-sesion-actions.ts`), las exportaciones
 * (`lib/export/trainingpeaks.ts`, `lib/export/export-queries.ts`,
 * `lib/publish/piezas-de-asignacion.ts`) y la ficha de la sesión.
 */

import { z } from "zod";

/** ⚠️ PARÁMETRO — cuántas líneas caben a cada lado de la principal. */
export const LINEAS_MAXIMAS_DEL_MARCO = 20;
/** ⚠️ PARÁMETRO — largo máximo de una línea del marco. */
export const LARGO_MAXIMO_DE_LINEA = 200;

const linea = z.string().trim().min(1).max(LARGO_MAXIMO_DE_LINEA);

export const marcoEditadoSchema = z
  .object({
    antes: z.array(linea).max(LINEAS_MAXIMAS_DEL_MARCO),
    despues: z.array(linea).max(LINEAS_MAXIMAS_DEL_MARCO),
    /**
     * La recuperación entre series que él no escribió y aceptó en el editor
     * («r=4′ Z1»): va detrás de cada serie de la principal que no la tiene
     * (`principalConMarco`, marco-del-entreno.ts). Ausente = ninguna.
     */
    recuperacion: linea.optional(),
  })
  .strict();

export type MarcoEditado = z.infer<typeof marcoEditadoSchema>;

/** Lo guardado (jsonb) → el marco, o `null` si no lo hay o no tiene la forma. */
export function leerMarcoEditado(crudo: unknown): MarcoEditado | null {
  if (crudo == null) return null;
  const r = marcoEditadoSchema.safeParse(crudo);
  return r.success ? r.data : null;
}

/** Las líneas de verdad: sin espacios de más y sin las vacías. */
export function lineasLimpias(lineas: readonly string[]): string[] {
  return lineas.map((l) => l.trim()).filter((l) => l.length > 0);
}

/** Un espacio de más, o una comilla curva por una recta, no es un cambio. */
function normal(t: string): string {
  return t
    .trim()
    .replace(/[’‘´`]/g, "'")
    .replace(/[″“”]/g, '"')
    .replace(/\s+/g, " ");
}

/** ¿Dicen lo mismo dos listas de líneas (espacios, vacías y comillas aparte)? */
export function mismasLineas(a: readonly string[], b: readonly string[]): boolean {
  const x = lineasLimpias(a);
  const y = lineasLimpias(b);
  return x.length === y.length && x.every((l, i) => normal(l) === normal(y[i]!));
}

/** ¿Es el mismo marco (o los dos ninguno)? */
export function mismoMarco(a: MarcoEditado | null | undefined, b: MarcoEditado | null | undefined): boolean {
  if (a == null || b == null) return a == null && b == null;
  return (
    mismasLineas(a.antes, b.antes) &&
    mismasLineas(a.despues, b.despues) &&
    mismasLineas(a.recuperacion ? [a.recuperacion] : [], b.recuperacion ? [b.recuperacion] : [])
  );
}

/**
 * El marco que se GUARDA: el editado, limpio, solo si difiere del calculado
 * (`null` = el calculado manda, como siempre).
 */
export function marcoSiDifiere(
  editado: { antes: readonly string[]; despues: readonly string[] },
  calculado: { antes: readonly string[]; despues: readonly string[] },
): MarcoEditado | null {
  if (mismasLineas(editado.antes, calculado.antes) && mismasLineas(editado.despues, calculado.despues)) return null;
  const m = { antes: lineasLimpias(editado.antes), despues: lineasLimpias(editado.despues) };
  return marcoEditadoSchema.safeParse(m).success ? m : null;
}

/**
 * El marco como las dos piezas de lo que se copia: lo de antes ocupa el
 * sitio del calentamiento y lo de después el de la vuelta a la calma (texto,
 * una parte por línea); `null` donde no hay nada.
 */
export function piezasDelMarco(marco: MarcoEditado): { antes: string | null; despues: string | null } {
  const antes = lineasLimpias(marco.antes);
  const despues = lineasLimpias(marco.despues);
  return { antes: antes.length > 0 ? antes.join("\n") : null, despues: despues.length > 0 ? despues.join("\n") : null };
}
