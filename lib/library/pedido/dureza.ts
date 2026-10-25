/**
 * dureza.ts — CONTRA LO SUYO: la comprobación de cordura de una principal
 * propuesta frente a SUS peldaños de esa disciplina·zona·objetivo en N10.
 * Pura. Su queja del 16-oct: lo de la IA salía «durísimo» (la validación lo
 * midió: «2 h bici series Z4» daba 8x10' = 80' de Z4).
 *
 * Con lo que ya mide la biblioteca:
 *   · la dureza de `measureHardness` (`lib/workouts/hardness.ts`, 0-1: la que
 *     se persiste en cada peldaño): no pasa la de su peldaño MÁS duro en más
 *     de `MARGEN_DE_DUREZA`;
 *   · el trabajo en la zona (`medirPrincipal`, el mismo volumen de la
 *     búsqueda y de la escalera): ni más que su peldaño más grande ni menos
 *     que el más pequeño;
 *   · la pieza más corta: no más corta que la más corta suya.
 * Solo de Z3 para arriba (`ZONA_MINIMA`): en Z1-Z2 lo largo no es lo duro. Sin
 * peldaños suyos con qué comparar, no dice nada: no se inventa un listón. El
 * techo de la literatura (Z4 60’, Z5 24’) es otra cosa y vive en
 * `TECHO_DE_TRABAJO_S` (`lib/library/pedido/escalera-del-bloque.ts`).
 *
 * Quién lo llama: `lib/ai/pedido-de-entreno.ts` (`verificarPropuesta`: cada
 * violación, literal y con sus cifras, gasta el reintento). Sus peldaños los
 * lee `buscar-queries.ts` (`suyosN10`) y los recorta a la celda `pedir.ts`.
 */

import { measureHardness } from "@/lib/workouts/hardness";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { serieDeLaEstructura } from "./serie";
import { medirPrincipal } from "./verificar";

/** ⚠️ PARÁMETRO — cuánto puede pasar la dureza (0-1) de su peldaño más duro. */
export const MARGEN_DE_DUREZA = 0.1;

/** ⚠️ PARÁMETRO — cuánto puede pasar el trabajo en zona de su peldaño más grande (0 = nada). */
export const MARGEN_DE_VOLUMEN = 0;

/** ⚠️ PARÁMETRO — desde qué zona se compara (Z3). */
export const ZONA_MINIMA = 3;

interface Medida {
  dureza: number;
  /** Trabajo en la zona, en su unidad. */
  volumen: number;
  unidad: "s" | "m";
  /** La pieza más corta de la zona, en su unidad. */
  piezaMinima: number | null;
}

function medir(texto: string, disciplina: DisciplineCode, zona: string): Medida | null {
  const m = medirPrincipal(texto, disciplina, zona);
  if (!m.structure || m.volumen == null || !m.unidad) return null;
  const p = parseWorkoutDescription(texto, disciplina);
  const h = p.structure ? measureHardness(p.structure, { targetZone: zona, cellZone: zona }) : null;
  const serie = serieDeLaEstructura(m.structure, zona);
  const piezas = (serie?.trabajos ?? []).filter((t) => t.unidad === m.unidad).map((t) => t.valor);
  return {
    dureza: h?.hardness ?? 0,
    volumen: m.volumen,
    unidad: m.unidad,
    piezaMinima: piezas.length ? Math.min(...piezas) : null,
  };
}

function cifra(v: number, unidad: "s" | "m"): string {
  if (unidad === "m") return `${Math.round(v)} m`;
  const m = Math.floor(v / 60);
  const s = Math.round(v % 60);
  if (m === 0) return `${s}"`;
  return s === 0 ? `${m}’` : `${m}’${String(s).padStart(2, "0")}"`;
}

/**
 * Sin peldaños suyos de N10 en la celda: la banda de su corpus para esa
 * duración (`bandaDeDosis`, `buscar.ts`; bici·Z4 de 2 h: 8’-33’), en segundos.
 * Sin banda, nada (no se inventa un listón). Revisión de los motores, 16-oct, B4.
 */
function fueraDeLaBanda(p: Medida, banda: { min: number; max: number } | null, zona: string): string[] {
  if (!banda || p.unidad !== "s") return [];
  if (p.volumen > banda.max + 1e-9) {
    return [`lleva ${cifra(p.volumen, "s")} de trabajo en ${zona} y en una sesión así él escribe como mucho ${cifra(banda.max, "s")}: menos repeticiones o más cortas`];
  }
  if (p.volumen < banda.min - 1e-9) {
    return [`lleva ${cifra(p.volumen, "s")} de trabajo en ${zona} y en una sesión así él escribe al menos ${cifra(banda.min, "s")}`];
  }
  return [];
}

/**
 * Lo que la deja fuera de lo suyo, literal; `[]` si cabe (o si no hay con qué
 * comparar). `suyos` = sus peldaños de esa disciplina·zona(·objetivo) en N10.
 */
export function contraLoSuyo(
  texto: string,
  suyos: readonly string[],
  disciplina: DisciplineCode,
  zona: string,
  nivel: number,
  banda: { min: number; max: number } | null = null,
): string[] {
  const n = Number(/(\d)/.exec(zona)?.[1] ?? 0);
  if (n < ZONA_MINIMA) return [];
  const p = medir(texto, disciplina, zona);
  if (!p) return [];
  const suyas = suyos.map((t) => medir(t, disciplina, zona)).filter((m): m is Medida => m != null && m.unidad === p.unidad);
  if (suyas.length === 0) return fueraDeLaBanda(p, banda, zona);
  const fuera: string[] = [];
  const u = p.unidad;

  const maxDureza = Math.max(...suyas.map((m) => m.dureza));
  if (p.dureza > maxDureza + MARGEN_DE_DUREZA + 1e-9) {
    fuera.push(
      `es más dura que el peldaño más duro de N${nivel} en ${zona} (dureza ${p.dureza.toFixed(2)} frente a ${maxDureza.toFixed(2)}): más descanso o piezas más cortas`,
    );
  }
  const maxVol = Math.max(...suyas.map((m) => m.volumen));
  const minVol = Math.min(...suyas.map((m) => m.volumen));
  if (maxVol > 0 && p.volumen > maxVol * (1 + MARGEN_DE_VOLUMEN) + 1e-9) {
    fuera.push(
      `lleva ${cifra(p.volumen, u)} de trabajo en ${zona} y el peldaño más grande de N${nivel} lleva ${cifra(maxVol, u)}: menos repeticiones o más cortas`,
    );
  } else if (p.volumen < minVol - 1e-9) {
    fuera.push(`lleva ${cifra(p.volumen, u)} de trabajo en ${zona} y el peldaño más pequeño de N${nivel} lleva ${cifra(minVol, u)}`);
  }
  const piezasSuyas = suyas.map((m) => m.piezaMinima).filter((x): x is number => x != null);
  if (p.piezaMinima != null && piezasSuyas.length > 0) {
    const minPieza = Math.min(...piezasSuyas);
    if (p.piezaMinima < minPieza - 1e-9) {
      fuera.push(`tiene piezas de ${cifra(p.piezaMinima, u)} en ${zona} y las de los peldaños de N${nivel} no bajan de ${cifra(minPieza, u)}`);
    }
  }
  return fuera;
}
