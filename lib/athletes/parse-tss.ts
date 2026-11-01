/**
 * parse-tss.ts — lee el TSS que el entrenador escribe a mano en el PMC
 * («TSS real» por sesión). Acepta la coma decimal («50,5», como la pantalla
 * escribe los números) además del punto, y distingue los tres casos: vacío
 * (quitar la corrección), número válido (0-2000) o texto que no es un número.
 * Lo usa `components/athletes/pmc-tss-panel.tsx`.
 */

export const TSS_MAX = 2000;

export type TssEscrito =
  | { tipo: "vacio" }
  | { tipo: "numero"; valor: number }
  | { tipo: "invalido"; motivo: "no_numero" | "fuera_de_rango" };

export function leerTssEscrito(entrada: string): TssEscrito {
  const crudo = entrada.trim().replace(/\s+/g, "");
  if (crudo === "") return { tipo: "vacio" };
  // Solo dígitos con un separador decimal (coma o punto): «1.234,5» no es un TSS.
  if (!/^\d+(?:[.,]\d+)?$/.test(crudo)) return { tipo: "invalido", motivo: "no_numero" };
  const n = Number(crudo.replace(",", "."));
  if (!Number.isFinite(n)) return { tipo: "invalido", motivo: "no_numero" };
  if (n < 0 || n > TSS_MAX) return { tipo: "invalido", motivo: "fuera_de_rango" };
  return { tipo: "numero", valor: n };
}
