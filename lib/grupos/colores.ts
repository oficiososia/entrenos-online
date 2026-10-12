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

/** Etiqueta (borde + fondo suave + texto) legible en claro y oscuro. */
export const CHIP_COLOR: Record<ColorDeGrupo, string> = {
  azul: "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300",
  verde: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  ambar: "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300",
  rojo: "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300",
  violeta: "border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300",
  turquesa: "border-teal-500/30 bg-teal-500/10 text-teal-700 dark:text-teal-300",
  rosa: "border-pink-500/30 bg-pink-500/10 text-pink-700 dark:text-pink-300",
  gris: "border-zinc-500/30 bg-zinc-500/10 text-zinc-700 dark:text-zinc-300",
};

/** Clave segura: un valor desconocido se pinta gris en vez de romper. */
export function colorSeguro(v: unknown): ColorDeGrupo {
  return esColorDeGrupo(v) ? v : "gris";
}
