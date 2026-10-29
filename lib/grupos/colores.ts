/**
 * colores.ts — La paleta FIJA de los grupos de atletas. El color de un grupo
 * es una clave (`athlete_groups.color`, con CHECK en BD) y no un hex libre:
 * así se lee igual en claro y en oscuro y no hay dos verdes casi iguales.
 *
 * Lo usan la vista de atletas (`components/grupos/*`), la ficha del grupo y
 * la del atleta. Puro.
 */

export const COLORES_DE_GRUPO = [
  "azul",
  "verde",
  "ambar",
  "rojo",
  "violeta",
  "turquesa",
  "rosa",
  "gris",
] as const;

export type ColorDeGrupo = (typeof COLORES_DE_GRUPO)[number];

export function esColorDeGrupo(v: unknown): v is ColorDeGrupo {
  return typeof v === "string" && (COLORES_DE_GRUPO as readonly string[]).includes(v);
}

export const ETIQUETA_COLOR: Record<ColorDeGrupo, string> = {
  azul: "Azul",
  verde: "Verde",
  ambar: "Ámbar",
  rojo: "Rojo",
  violeta: "Violeta",
  turquesa: "Turquesa",
  rosa: "Rosa",
  gris: "Gris",
};

/** Punto de color (relleno). */
export const PUNTO_COLOR: Record<ColorDeGrupo, string> = {
  azul: "bg-blue-500",
  verde: "bg-emerald-500",
  ambar: "bg-amber-500",
  rojo: "bg-red-500",
  violeta: "bg-violet-500",
  turquesa: "bg-teal-500",
  rosa: "bg-pink-500",
  gris: "bg-zinc-400",
};

/** Clave segura: un valor desconocido se pinta gris en vez de romper. */
export function colorSeguro(v: unknown): ColorDeGrupo {
  return esColorDeGrupo(v) ? v : "gris";
}
