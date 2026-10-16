/**
 * dureza.ts — ¿ES MÁS DURA QUE LO SUYO? La comprobación de cordura de una
 * principal propuesta contra SUS peldaños de la misma disciplina·zona·nivel.
 * Pura. Su queja del 16-oct: lo de la IA salía «durísimo».
 *
 * Mide con lo que ya mide la biblioteca, `measureHardness`
 * (`lib/workouts/hardness.ts`, la dureza que se persiste en cada peldaño):
 *   · `hardness` (0-1: densidad y continuidad del trabajo en la zona);
 *   · `zoneSeconds` (el trabajo en la zona, en su unidad).
 * Una propuesta es «claramente más dura» si pasa la dureza de su peldaño MÁS
 * duro en más de `MARGEN_DE_DUREZA`, o el trabajo en zona de su peldaño más
 * grande en más de `MARGEN_DE_VOLUMEN`. Solo de Z3 para arriba (`ZONA_MINIMA`):
 * en Z1-Z2 lo largo no es lo duro. Sin peldaños suyos con qué comparar, no
 * dice nada: no se inventa un listón.
 *
 * Quién lo llama: `lib/ai/pedido-de-entreno.ts` (`verificarPropuesta`: la
 * violación gasta el reintento con la cifra literal).
 */

import { measureHardness } from "@/lib/workouts/hardness";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";

/** ⚠️ PARÁMETRO — cuánto puede pasar la dureza (0-1) de su peldaño más duro. */
export const MARGEN_DE_DUREZA = 0.1;

/** ⚠️ PARÁMETRO — cuánto puede pasar el trabajo en zona de su peldaño más grande (+25 %). */
export const MARGEN_DE_VOLUMEN = 0.25;

/** ⚠️ PARÁMETRO — desde qué zona se compara (Z3). */
export const ZONA_MINIMA = 3;

interface Medida {
  dureza: number;
  zona: number;
  unidad: "s" | "m" | null;
}

function medir(texto: string, disciplina: DisciplineCode, zona: string): Medida | null {
  const p = parseWorkoutDescription(texto, disciplina);
  if (!p.structure || p.status === "unparsed") return null;
  const m = measureHardness(p.structure, { targetZone: zona, cellZone: zona });
  if (!m.unit) return null;
  return { dureza: m.hardness, zona: m.zoneSeconds, unidad: m.unit };
}

function cifra(v: number, unidad: "s" | "m"): string {
  return unidad === "m" ? `${Math.round(v)} m` : `${Math.round(v / 60)}’`;
}

/**
 * Lo que la hace claramente más dura que lo suyo, literal; `[]` si no lo es
 * (o si no hay con qué comparar). `suyos` = sus peldaños de esa
 * disciplina·zona·nivel.
 */
export function masDuraQueLoSuyo(
  texto: string,
  suyos: readonly string[],
  disciplina: DisciplineCode,
  zona: string,
  nivel: number,
): string[] {
  const n = Number(/(\d)/.exec(zona)?.[1] ?? 0);
  if (n < ZONA_MINIMA) return [];
  const p = medir(texto, disciplina, zona);
  if (!p || !p.unidad) return [];
  const suyas = suyos.map((t) => medir(t, disciplina, zona)).filter((m): m is Medida => m != null && m.unidad === p.unidad);
  if (suyas.length === 0) return [];
  const fuera: string[] = [];
  const maxDureza = Math.max(...suyas.map((m) => m.dureza));
  if (p.dureza > maxDureza + MARGEN_DE_DUREZA + 1e-9) {
    fuera.push(
      `es más dura que su peldaño más duro de N${nivel} en ${zona} (dureza ${p.dureza.toFixed(2)} frente a ${maxDureza.toFixed(2)}): más descanso o piezas más cortas`,
    );
  }
  const maxZona = Math.max(...suyas.map((m) => m.zona));
  if (maxZona > 0 && p.zona > maxZona * (1 + MARGEN_DE_VOLUMEN) + 1e-9) {
    fuera.push(
      `lleva ${cifra(p.zona, p.unidad)} de trabajo en ${zona} y su peldaño más grande de N${nivel} lleva ${cifra(maxZona, p.unidad)}: menos repeticiones o más cortas`,
    );
  }
  return fuera;
}
