/**
 * completar-semana.ts — «COMPLETAR ESTA SEMANA»: la excepción explícita a la
 * guarda de las semanas del entrenador, y lo que hace falta para que la
 * máquina rellene SOLO los huecos sin tocar ni sumarse a lo suyo. PURO.
 *
 * ── EL HUECO QUE CIERRA ─────────────────────────────────────────────────────
 * Funciona-1 (`semanas-del-entrenador.ts`) dejó fuera de toda pasada
 * automática cualquier semana con un entreno suyo. Era lo correcto por
 * defecto, pero sin excepción: si él empieza la semana (pone la larga del
 * domingo y la calidad del martes) y quiere que la máquina ponga el resto, no
 * había forma. «Completar esta semana» es esa excepción, por semana y a
 * petición suya.
 *
 * ── QUÉ RESPETA ─────────────────────────────────────────────────────────────
 * La guarda trabaja a grano SEMANA porque lo que se dobla es la CARGA: si la
 * máquina solo esquivara los días ocupados, colocaría su semana entera en
 * menos días. Completar respeta lo suyo a los DOS granos:
 *   · DÍA — un día con cualquier entreno (suyo o no, de cualquier estado) no
 *     recibe nada nuevo (`diasOcupados`).
 *   · SESIÓN — cada sesión que ya está en la semana DESCUENTA una de la
 *     rejilla de esa semana (`descontarSesionesExistentes`): primero de su
 *     misma casilla (disciplina × zona) y, si su zona no estaba en la rejilla,
 *     de la casilla de su disciplina con más sesiones. Así la carga total de la
 *     semana no pasa de la que pide la Foto.
 * Nada se borra: en modo completar el motor no borra ni lo suyo ni lo propio.
 *
 * Lo usan `assignCatalogWorkouts` (resistencia) y `assignStrengthSessions`
 * (fuerza) cuando reciben `completarSemanaId`, vía `fillFotoGridCore`.
 */

import { dayOffsetInWeek } from "./duplicate-week";

/** Una casilla de la rejilla de la semana (`microcycle_zone_distribution`). */
export interface CasillaDeLaSemana {
  microcycle_id: string;
  zone_id: number;
  discipline_id: number;
  planned_sessions_count: number;
}

/** Una sesión que ya está en la semana, situada en el catálogo (si se pudo). */
export interface SesionExistente {
  discipline_id: number | null;
  zone_id: number | null;
}

/**
 * Días ISO de la semana (1 = lunes … 7 = domingo) que ya tienen algo. PURA.
 * Cualquier fila cuenta: suya, del motor, hecha o saltada.
 */
export function diasOcupados(
  weekStart: string,
  filas: ReadonlyArray<{ scheduled_date: string }>,
): Set<number> {
  const out = new Set<number>();
  for (const f of filas) out.add(dayOffsetInWeek(weekStart, f.scheduled_date) + 1);
  return out;
}

/**
 * Descuenta de la rejilla de la semana las sesiones que ya hay. PURA: devuelve
 * casillas nuevas, nunca muta las de entrada.
 *
 * `sinCasilla` = sesiones que no se pudieron descontar (texto libre, sesión de
 * biblioteca, o una disciplina que la rejilla de esa semana no tiene). Se
 * cuentan para poder decirlo; no se inventa a qué casilla corresponden.
 */
export function descontarSesionesExistentes(
  casillas: readonly CasillaDeLaSemana[],
  existentes: readonly SesionExistente[],
): { casillas: CasillaDeLaSemana[]; descontadas: number; sinCasilla: number } {
  const out = casillas.map((c) => ({ ...c }));
  let descontadas = 0;
  let sinCasilla = 0;
  for (const e of existentes) {
    if (e.discipline_id == null) {
      sinCasilla += 1;
      continue;
    }
    let destino = out.find(
      (c) => c.discipline_id === e.discipline_id && c.zone_id === e.zone_id && c.planned_sessions_count > 0,
    );
    if (!destino) {
      destino = out
        .filter((c) => c.discipline_id === e.discipline_id && c.planned_sessions_count > 0)
        .sort((a, b) => b.planned_sessions_count - a.planned_sessions_count || a.zone_id - b.zone_id)[0];
    }
    if (!destino) {
      sinCasilla += 1;
      continue;
    }
    destino.planned_sessions_count -= 1;
    descontadas += 1;
  }
  return { casillas: out.filter((c) => c.planned_sessions_count > 0), descontadas, sinCasilla };
}
