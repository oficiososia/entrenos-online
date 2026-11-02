/**
 * tipo-de-sesion.ts — EL TIPO DE UNA SESIÓN (suave · larga · series · tecnica ·
 * gym, el vocabulario de la mini semana) cuando no viene dicho. PURO.
 *
 * Decisión 7 de la gestión de lesiones (aprobada el 22-oct-2026): el hueco del
 * grupo GUARDA su tipo al ponerlo (`group_plan_slots.tipo_sesion`) y solo se
 * deduce en los huecos viejos. La deducción es una HEURÍSTICA marcada: la
 * vista previa dice «leída como larga» para que él la vea.
 *
 *  · gimnasio                          → gym
 *  · zona ≥ Z3                          → series
 *  · sin zona, un esfuerzo al máximo escrito («ALL OUT», «al 100 %»,
 *    `esEsfuerzoMaximo`)                → series (batería del 2-nov-2026: los
 *    sprints de bici se leían como rodaje y pasaban un tope de Z2)
 *  · el título o la familia dicen técnica → tecnica
 *  · la sesión más larga de esa disciplina en la semana (con duración, y sin
 *    empate: dos igual de largas no son larga ninguna) → larga
 *  · si no                              → suave
 *
 * Lo usan `lib/grupos/aplicar-plan.ts` (huecos sin tipo) y
 * `lib/grupos/plan-del-grupo-escritura.ts` (`tipoSeguroAlPoner`: lo que se
 * guarda al poner un hueco cuando nadie lo dice).
 */

import { TIPOS_DE_SESION, type TipoDeSesion } from "@/lib/periodization/mini-semana";
import { zonaMaximaDelTexto } from "@/lib/library/warmup-checks";
import { esEsfuerzoMaximo } from "@/lib/workouts/segmentar-sesion";
import { zoneNumber } from "@/lib/zones";

/** Zona a partir de la cual una sesión es «series» (calidad). */
export const ZONA_MINIMA_DE_SERIES = 3;

const TECNICA = /t[ée]cnic/i;

export function esTipoDeSesion(v: unknown): v is TipoDeSesion {
  return typeof v === "string" && (TIPOS_DE_SESION as readonly string[]).includes(v);
}

export interface SesionParaTipo {
  disciplina: string;
  zona: string | null;
  titulo?: string | null;
  duracionS?: number | null;
}

/**
 * La zona de una sesión: la suya o, en una de texto libre sin zona, la MAYOR
 * que nombra su título («2x(3x100Z8)…» → Z8). Para no leer como rodaje unas
 * series escritas a mano. PURA.
 */
export function zonaDeLaSesion(s: { zona: string | null; titulo?: string | null }): string | null {
  return s.zona ?? (s.titulo ? zonaMaximaDelTexto(s.titulo) : null);
}

/**
 * El tipo que se puede afirmar mirando SOLO la sesión (sin su semana): gym,
 * series o técnica. `null` = no se sabe (suave o larga dependen de la semana).
 * Es lo que `ponerHueco` guarda cuando quien pone el hueco no dice el tipo.
 */
export function tipoSeguroAlPoner(s: SesionParaTipo): TipoDeSesion | null {
  if (s.disciplina === "gimnasio") return "gym";
  const zona = zonaDeLaSesion(s);
  const z = zona ? zoneNumber(zona) : null;
  if (z != null && z >= ZONA_MINIMA_DE_SERIES) return "series";
  if (s.zona == null && s.titulo && esEsfuerzoMaximo(s.titulo)) return "series";
  if (s.titulo && TECNICA.test(s.titulo)) return "tecnica";
  return null;
}

/**
 * El tipo DEDUCIDO de una sesión en su semana (heurística, ver cabecera).
 * `semana` = las sesiones de esa semana (incluida ella) con su duración.
 */
export function deducirTipoDeSesion(s: SesionParaTipo, semana: readonly SesionParaTipo[]): TipoDeSesion {
  const seguro = tipoSeguroAlPoner(s);
  if (seguro) return seguro;
  const d = s.duracionS ?? null;
  if (d != null && d > 0) {
    const mismas = semana.filter((x) => x.disciplina === s.disciplina && tipoSeguroAlPoner(x) == null && (x.duracionS ?? 0) > 0);
    const max = Math.max(...mismas.map((x) => x.duracionS ?? 0));
    // Larga: la más larga de su disciplina en la semana, y solo si hay otra con la que compararla.
    // Y ÚNICA: dos empatadas en la más larga (dos rodajes de 30′) no son «larga» ninguna.
    const empatadas = mismas.filter((x) => (x.duracionS ?? 0) === max).length;
    if (mismas.length >= 2 && d >= max && empatadas === 1) return "larga";
  }
  return "suave";
}
