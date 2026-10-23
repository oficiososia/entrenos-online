/**
 * descargas.ts — LA DESCARGA de cada bloque del mapa de temporada, que el
 * entrenador decide desde la tabla (14-oct-2026: «editar los mesociclos, su
 * longitud y si llevan descarga o no»):
 *
 *   · el PATRÓN del bloque: «sin descarga», 2+1, 3+1 o 4+1 — el vocabulario
 *     de `mesocycles.loading_pattern` (y del ciclo de recuperación,
 *     `ciclo-de-recuperacion.ts`: N = semanas de carga antes de la descarga).
 *     Sin patrón = el ciclo del grupo, como siempre;
 *   · una SEMANA puesta a mano en carga, en descarga o en ENTRADA (la fila
 *     «Tipo» de la tabla): se guarda en `microcycles.microcycle_type`, la
 *     MISMA columna que edita la fila «Tipo» de la Foto. No hay columna nueva:
 *     al leer, una semana es «a mano» si lo guardado no coincide (carga,
 *     descarga o entrada: `claseDeSemana`) con lo que sale del patrón
 *     (`semanasAManoDesdeGuardado`).
 *
 * ENTRADA (17-oct-2026, petición del entrenador): la primera semana del ciclo
 * siguiente, que empieza más suave. NO es descarga (`esSemanaDeDescarga` →
 * false): es CARGA SUAVE, con el factor de horas `FACTOR_SEMANA_DE_ENTRADA`
 * (microcycle-type-factors.ts). Así puede quitar la descarga de un bloque y
 * que la primera semana del siguiente sea de entrada. El motor nunca la
 * calcula: solo existe puesta a mano. Tocar la celda «Tipo» recorre lo
 * calculado → lo contrario (carga ↔ descarga) → ENTRADA → lo calculado
 * (`siguienteSemanaAMano`).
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
import { CARGAS_POR_DEFECTO, factorDeDescarga } from "@/lib/periodization/factor-de-descarga";
import { FACTOR_SEMANA_DE_ENTRADA, esSemanaDeEntrada } from "@/lib/periodization/microcycle-type-factors";
import type { MicrocycleType } from "@/lib/planning/peak-weeks";

export const PATRONES_DE_DESCARGA = ["sin", "1+1", "2+1", "3+1", "4+1"] as const;
export type PatronDeDescarga = (typeof PATRONES_DE_DESCARGA)[number];

/** Lo que se ofrece en el pop-up del bloque (el 1+1 solo si ya lo tiene). */
export const PATRONES_EN_PANTALLA: readonly PatronDeDescarga[] = ["sin", "2+1", "3+1", "4+1"];

export type SemanaAMano = "CARGA" | "REC" | "ENTRADA";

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

/** ¿Es una semana de descarga? (REC, RECU y el afinamiento, AJUSTE; ENTRADA no.) */
export function esSemanaDeDescarga(tipo: string | null | undefined): boolean {
  return tipo === "REC" || tipo === "RECU" || tipo === "AJUSTE";
}

/**
 * La CLASE de una semana para lo que se pone a mano: descarga, entrada o carga
 * (CARGA e IMPACTO, y lo desconocido). Una semana guardada es «a mano» si su
 * clase no es la que sale del patrón.
 */
export type ClaseDeSemana = "descarga" | "entrada" | "carga";
export function claseDeSemana(tipo: string | null | undefined): ClaseDeSemana {
  if (esSemanaDeDescarga(tipo)) return "descarga";
  if (esSemanaDeEntrada(tipo)) return "entrada";
  return "carga";
}

/**
 * Lo que queda puesto a mano al tocar la celda «Tipo» de una semana: lo
 * calculado (`null`) → lo contrario de lo que sale del patrón (carga ↔
 * descarga) → ENTRADA → otra vez lo calculado.
 */
/** «carga» · «descarga» · «entrada»; `null` = «como sale del ciclo». */
export function textoDeSemanaAMano(m: SemanaAMano | null | undefined): string {
  if (m === "REC") return "descarga";
  if (m === "ENTRADA") return "entrada";
  if (m === "CARGA") return "carga";
  return "como sale del ciclo";
}

export function siguienteSemanaAMano(actual: SemanaAMano | null | undefined, esDescargaCalculada: boolean): SemanaAMano | null {
  if (!actual) return esDescargaCalculada ? "CARGA" : "REC";
  if (actual === "ENTRADA") return null;
  return "ENTRADA";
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
 * Factor de horas de una semana puesta a mano en DESCARGA sin ninguna semana
 * de carga delante en su bloque (la primera): el del ciclo por defecto (3+1,
 * 0,70) sobre la media de las de trabajo (1,0) — `factorDeDescarga`, la MISMA
 * función que usa `mesocycleWeekPlan` (antes, 0,55 copiado a mano).
 */
export const FACTOR_DESCARGA_A_MANO = factorDeDescarga(CARGAS_POR_DEFECTO);

/**
 * El plan semana a semana de un bloque con sus semanas puestas a mano. Una
 * semana en DESCARGA vale lo que valdría la REC de su ciclo:
 * `factorDeDescarga(cargas, ajuste)` × la media de las semanas de carga que
 * lleva delante desde la descarga anterior (o el inicio del bloque), contadas
 * ya con lo puesto a mano; sin ninguna delante, `FACTOR_DESCARGA_A_MANO` (o el
 * ajuste). Una en CARGA, la media de las de trabajo (1,0); una en ENTRADA,
 * `FACTOR_SEMANA_DE_ENTRADA` (0,82, carga suave). Las demás, como salen del
 * patrón. `factorDescarga` = el ajuste del entrenador para el bloque
 * (`mesocycles.deload_factor`), el mismo que recibe `mesocycleWeekPlan`.
 */
export function aplicarSemanasAMano(
  plan: readonly WeekPlan[],
  aMano: ReadonlyArray<SemanaAMano | null | undefined>,
  factorDescarga: number | null = null,
): WeekPlan[] {
  const out: WeekPlan[] = [];
  let cargas: number[] = [];
  plan.forEach((w, i) => {
    const m = aMano[i];
    let semana: WeekPlan = w;
    if (m === "ENTRADA") semana = { type: "ENTRADA", hoursFactor: FACTOR_SEMANA_DE_ENTRADA, factorLarga: FACTOR_SEMANA_DE_ENTRADA };
    else if (m === "CARGA" && esSemanaDeDescarga(w.type)) semana = { type: "CARGA", hoursFactor: 1, factorLarga: 1 };
    else if (m === "REC" && !esSemanaDeDescarga(w.type)) {
      const media = cargas.length > 0 ? cargas.reduce((a, b) => a + b, 0) / cargas.length : 1;
      const f = factorDeDescarga(cargas.length > 0 ? cargas.length : CARGAS_POR_DEFECTO, factorDescarga) * media;
      const r = Math.round(f * 1000) / 1000;
      semana = { type: "REC", hoursFactor: r, factorLarga: r };
    }
    if (esSemanaDeDescarga(semana.type)) cargas = [];
    else cargas.push(semana.hoursFactor);
    out.push(semana);
  });
  return out;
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
 * Las semanas «a mano» de un plan guardado: las que, en carga, descarga o
 * entrada (`claseDeSemana`), no coinciden con lo que sale del patrón de su
 * bloque. Una ENTRADA guardada lo es siempre (el patrón nunca la da).
 * `calculado` y `guardado`: lunes → tipo.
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
    const clase = claseDeSemana(g.tipo);
    if (clase === claseDeSemana(c)) continue;
    out[g.lunes] = clase === "descarga" ? "REC" : clase === "entrada" ? "ENTRADA" : "CARGA";
  }
  return out;
}
