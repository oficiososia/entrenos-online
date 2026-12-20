/**
 * «Últimos cambios» de la BIBLIOTECA: sus tipos de cambio y cómo se dice el
 * sitio. Lo genérico vive en `lib/ultimos-cambios/`; el registro (cómo se
 * deshace cada tipo) en `app/(app)/library/ultimos-cambios-actions.ts`.
 */

import { SCAFFOLD_OBJECTIVES } from "@/lib/library/catalog-scaffold";

export const TIPO_ESCRIBIR_ENTRENO = "escribir_entreno";
export const TIPO_ESCRIBIR_VARIOS = "escribir_varios";
export const TIPO_BAJAR_NIVELES = "bajar_niveles";
export const TIPO_BAJAR_NIVEL_ENTERO = "bajar_nivel_entero";
export const TIPO_DESCARTAR_DERIVADA = "descartar_derivada";
export const TIPO_GUARDAR_TRANSICION = "guardar_transicion";

const NOMBRE_DISCIPLINA: Record<string, string> = { natacion: "Natación", ciclismo: "Bici", carrera: "Carrera" };

/** «Natación · Z6 · Desarrollo · N10» (sin nivel, el bloque entero). */
export function dondeEnLaBiblioteca(c: {
  discipline_code: string;
  zone_code: string;
  objective_code: string;
  level_n?: number | null;
}): string {
  const objetivo = SCAFFOLD_OBJECTIVES.find((o) => o.code === c.objective_code)?.name ?? c.objective_code;
  const partes = [NOMBRE_DISCIPLINA[c.discipline_code] ?? c.discipline_code, c.zone_code, objetivo];
  if (c.level_n != null) partes.push(`N${c.level_n}`);
  return partes.join(" · ");
}
