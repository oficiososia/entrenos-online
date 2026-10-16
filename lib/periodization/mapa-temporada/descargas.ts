/**
 * descargas.ts — LA DESCARGA de cada bloque del mapa de temporada, que el
 * entrenador decide desde la tabla (14-oct-2026: «editar los mesociclos, su
 * longitud y si llevan descarga o no»):
 *
 *   · el PATRÓN del bloque: «sin descarga», 2+1, 3+1 o 4+1 — el vocabulario
 *     de `mesocycles.loading_pattern` (y del ciclo de recuperación,
 *     `ciclo-de-recuperacion.ts`: N = semanas de carga antes de la descarga).
 *     Sin patrón = el ciclo del grupo, como siempre;
 *   · una SEMANA puesta a mano en carga o en descarga (la fila «Tipo» de la
 *     tabla): se guarda en `microcycles.microcycle_type`, la MISMA columna que
 *     edita la fila «Tipo» de la Foto. No hay columna nueva: al leer, una
 *     semana es «a mano» si lo guardado no coincide (carga vs descarga) con lo
 *     que sale del patrón (`semanasAManoDesdeGuardado`).
 *
 * «Sin descarga» se guarda como `loading_pattern = 'custom'` (el CHECK de la
 * columna no admite otro valor, y `custom` ya significa «patrón irregular»):
 * al leer, un `custom` sin ninguna semana de descarga es «sin descarga»; con
 * alguna, es el ciclo del grupo con esas semanas a mano.
 *
 * Puro. Lo usan `borrador.ts`, `carga-prevista.ts` (el motor del mapa),
 * `cambios-de-bloques.ts` (guardar) y la tabla; lo prueba `descargas.test.ts`.
 */

import type { WeekPlan } from "@/lib/periodization/mesocycle-progression";
import type { MicrocycleType } from "@/lib/planning/peak-weeks";

export const PATRONES_DE_DESCARGA = ["sin", "1+1", "2+1", "3+1", "4+1"] as const;
export type PatronDeDescarga = (typeof PATRONES_DE_DESCARGA)[number];

/** Lo que se ofrece en el pop-up del bloque (el 1+1 solo si ya lo tiene). */
export const PATRONES_EN_PANTALLA: readonly PatronDeDescarga[] = ["sin", "2+1", "3+1", "4+1"];

export type SemanaAMano = "CARGA" | "REC";

export function esPatronDeDescarga(v: unknown): v is PatronDeDescarga {
  return typeof v === "string" && (PATRONES_DE_DESCARGA as readonly string[]).includes(v);
}

/** «Sin descarga» / «3+1». */
export function textoDelPatron(p: PatronDeDescarga): string {
  return p === "sin" ? "Sin descarga" : p;
}

/** El ciclo con el que se ondula el bloque: el de su patrón o, sin patrón, el del grupo. */
export function cicloDelPatron(
  patron: PatronDeDescarga | null | undefined,
  cicloPorDefecto: number | null,
): { cicloSemanasDeCarga: number | null; sinDescarga: boolean } {
  if (patron === "sin") return { cicloSemanasDeCarga: null, sinDescarga: true };
  if (patron) return { cicloSemanasDeCarga: Number(patron.split("+")[0]), sinDescarga: false };
  return { cicloSemanasDeCarga: cicloPorDefecto, sinDescarga: false };
}

/** ¿Es una semana de descarga? (REC, RECU y el afinamiento, AJUSTE.) */
export function esSemanaDeDescarga(tipo: string | null | undefined): boolean {
  return tipo === "REC" || tipo === "RECU" || tipo === "AJUSTE";
}

/**
 * El tipo de semana que enseña el mapa de una semana del motor
 * (`SemanaMapa.tipos_de_semana`, uno por deporte): el del primer deporte que
 * entra (nado, bici, carrera). `null` = ningún deporte entra esa semana. Es
 * EL sitio donde se elige: lo usan la fila «Tipo» del mapa y la tabla del
 * equipo (`lib/periodization/equipo/`), para que enseñen la misma letra.
 */
export function tipoDeSemanaDelMapa(
  semana: { tipos_de_semana?: Partial<Record<string, MicrocycleType>> } | null | undefined,
): MicrocycleType | null {
  const tipos = Object.values(semana?.tipos_de_semana ?? {});
  return tipos.length > 0 ? tipos[0]! : null;
}

/**
 * Factor de horas de una semana puesta a mano en DESCARGA cuando el bloque no
 * tiene ninguna de la que copiarlo: el de la REC del pico único
 * (`singlePeakBlockSlots`, 0,55 de la media de las de trabajo).
 */
export const FACTOR_DESCARGA_A_MANO = 0.55;

/**
 * El plan semana a semana de un bloque con sus semanas puestas a mano: una
 * semana en DESCARGA toma el factor de la descarga del propio bloque (o
 * `FACTOR_DESCARGA_A_MANO`); una en CARGA, el de la media de las de trabajo
 * (1,0). Las demás, como salen del patrón.
 */
export function aplicarSemanasAMano(plan: readonly WeekPlan[], aMano: ReadonlyArray<SemanaAMano | null | undefined>): WeekPlan[] {
  const factorDescarga = plan.find((w) => w.type === "REC")?.hoursFactor ?? FACTOR_DESCARGA_A_MANO;
  return plan.map((w, i) => {
    const m = aMano[i];
    if (!m) return w;
    if (m === "REC") return esSemanaDeDescarga(w.type) ? w : { type: "REC", hoursFactor: factorDescarga };
    return esSemanaDeDescarga(w.type) ? { type: "CARGA", hoursFactor: 1 } : w;
  });
}

/** El `loading_pattern` que se guarda. */
export function patronAGuardar(p: PatronDeDescarga | null | undefined): string | null {
  if (!p) return null;
  return p === "sin" ? "custom" : p;
}

/** El patrón de un bloque guardado (ver la cabecera para `custom`). */
export function patronDesdeGuardado(loadingPattern: string | null | undefined, tiposGuardados: ReadonlyArray<string | null>): PatronDeDescarga | null {
  if (loadingPattern === "custom") return tiposGuardados.some((t) => esSemanaDeDescarga(t)) ? null : "sin";
  return esPatronDeDescarga(loadingPattern) && loadingPattern !== "sin" ? loadingPattern : null;
}

/**
 * Las semanas «a mano» de un plan guardado: las que, en carga o descarga, no
 * coinciden con lo que sale del patrón de su bloque. `calculado` y
 * `guardado`: lunes → tipo.
 */
export function semanasAManoDesdeGuardado(
  calculado: ReadonlyMap<string, string>,
  guardado: ReadonlyArray<{ lunes: string; tipo: string | null }>,
): Record<string, SemanaAMano> {
  const out: Record<string, SemanaAMano> = {};
  for (const g of guardado) {
    if (g.tipo == null) continue;
    const c = calculado.get(g.lunes);
    if (c == null) continue;
    const dGuardado = esSemanaDeDescarga(g.tipo);
    if (dGuardado !== esSemanaDeDescarga(c)) out[g.lunes] = dGuardado ? "REC" : "CARGA";
  }
  return out;
}
