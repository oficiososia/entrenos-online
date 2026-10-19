/**
 * motor-de-la-mini-semana.ts — LA MINI SEMANA EN EL MOTOR EN RESERVA (F6 de
 * docs/specs/mini-semana-mesociclo/propuesta.md, §5.1; decisiones 10, 11, 12,
 * 14 y 17). Puro: sin BD, sin IA.
 *
 * Qué hace: traduce la mini semana de un bloque (sus `SesionTipo`) a lo que el
 * motor de catálogo ya entiende, sin vocabulario nuevo en el motor:
 *   · `fotoDeLaSemanaConLaMiniSemana` — la FOTO (`microcycle_zone_distribution`)
 *     de cada semana del bloque se DERIVA de la mini semana: una sesión tipo =
 *     una sesión en su disciplina × zona (§5.1.1). Así no hay dos Fotos (la
 *     objeción de §2). Solo los deportes con sesiones en la mini semana; un
 *     deporte sin ninguna se queda con la Foto de la doctrina, el mismo
 *     criterio que la casilla del mapa (`mini-semana-del-mapa.ts`, F4). Las
 *     celdas que él editó a mano (`is_manual_override`) siguen mandando: las
 *     protege quien escribe (`foto-fill-core.ts`), como hoy;
 *   · `casarConLaMiniSemana` — casa las sesiones de la Foto de la semana con
 *     las sesiones tipo y devuelve un PIN EXACTO por cada una (día + disciplina
 *     + zona + orden, `ExactDayPin` del scheduler); a la sesión casada le pone
 *     su id, su tipo y su carácter (`deriveSessionObjective` los toma, §5.1.5)
 *     y la marca de larga SOLO si él la puso `larga` — en cualquier disciplina,
 *     natación incluida (H1), y en su zona (H3). Dos largas del mismo deporte
 *     son dos sesiones (decisión 14);
 *   · `duracionesDeLaMiniSemana` — la duración de cada sesión tipo con
 *     `repartirLasHoras` (mini-semana-horas.ts): las suyas mandan, las que no
 *     tienen la reparte el sistema con las horas del mapa (§5.8);
 * Los días de entreno de más (decisión 12: 6 o 7 se RESPETAN y se marcan) no
 * se cuentan aquí: es `resumenDeLaMiniSemana(...).diasDeMas` (mini-semana.ts),
 * el mismo número que el pie del panel — un concepto, un sitio.
 *
 * La zona con la que una sesión entra en el motor es la PRIMERA de las suyas
 * (`zonasEfectivas`, ascendentes): la misma que «Poner la semana» intenta
 * primero (`celdaASuNivel`). Una sesión con dos zonas («Z4 + Z6») es UNA
 * sesión, contada en la primera — A CALIBRAR con él si la Foto debe repartirla.
 * Una `series` sin zona todavía no entra (no hay celda que buscar, I5) y el
 * gimnasio tampoco: su día lo pone la fuerza (F5, `assign-strength-sessions.ts`).
 *
 * LO QUE NO SE RETIRA (decisión 17): mientras haya bloques sin mini semana, el
 * motor los sigue llevando con lo de siempre — qué disciplinas llevan larga
 * (H1, `build-week-schedule.ts`), cuál de las Z1-Z2 es la larga (H3,
 * `ORDEN_ZONA_SESION_LARGA`), en qué días caen las suaves (H8, fase 2b del
 * scheduler) y el objetivo de calidad por la fase del bloque
 * (`QUALITY_OBJECTIVE_BY_PHASE`). Esto se SUMA para los bloques que la tienen.
 *
 * Lo llaman `build-week-schedule.ts` (casar y pines), `assign-catalog-workouts.ts`
 * (duraciones) y `foto-fill-core.ts` (la Foto derivada).
 */

import { zonasEfectivas, type SesionTipo } from "./mini-semana";
import { repartirLasHoras, type EntradaDeHoras } from "./mini-semana-horas";
import type { ExactDayPin, PrescribedSession } from "./session-scheduler";

/** Los deportes que el motor de resistencia coloca (el gimnasio va por la fuerza). */
const DEPORTES_DEL_MOTOR = new Set(["natacion", "ciclismo", "carrera"]);

/** La zona con la que la sesión tipo entra en el motor, o `null` si no entra (gimnasio, `series` sin zona). PURA. */
export function zonaDelMotor(s: Pick<SesionTipo, "disciplina" | "tipo" | "zonas">): string | null {
  if (!DEPORTES_DEL_MOTOR.has(s.disciplina) || s.tipo === "gym") return null;
  return zonasEfectivas(s)[0] ?? null;
}

/** Las sesiones tipo que el motor de resistencia ve, en orden de día y de orden. PURA. */
function sesionesDelMotor(sesiones: readonly SesionTipo[]): Array<{ s: SesionTipo; zona: string }> {
  return [...sesiones]
    .sort((a, b) => a.dia - b.dia || a.orden - b.orden)
    .map((s) => ({ s, zona: zonaDelMotor(s) }))
    .filter((x): x is { s: SesionTipo; zona: string } => x.zona != null);
}

/**
 * Los deportes de resistencia de los que la mini semana HABLA (tienen alguna
 * sesión). Los demás siguen con la doctrina (su Foto, su larga, sus días). PURA.
 */
export function deportesDeLaMiniSemana(sesiones: readonly SesionTipo[] | null | undefined): Set<string> {
  return new Set((sesiones ?? []).filter((s) => DEPORTES_DEL_MOTOR.has(s.disciplina)).map((s) => s.disciplina));
}

/** La Foto que DICE la mini semana: sesiones por disciplina × zona. PURA. */
export function fotoDeLaMiniSemana(
  sesiones: readonly SesionTipo[],
): Array<{ discipline: string; zone: string; count: number }> {
  const cuenta = new Map<string, number>();
  for (const { s, zona } of sesionesDelMotor(sesiones)) {
    const k = `${s.disciplina}|${zona}`;
    cuenta.set(k, (cuenta.get(k) ?? 0) + 1);
  }
  return [...cuenta.entries()].map(([k, count]) => {
    const [discipline, zone] = k.split("|") as [string, string];
    return { discipline, zone, count };
  });
}

/**
 * Las celdas de la Foto de UNA semana con la mini semana del bloque: las de los
 * deportes de los que la mini semana habla se SUSTITUYEN por lo que ella dice
 * (una celda por disciplina × zona); las de los demás deportes quedan como
 * vienen. Sin mini semana (o vacía), devuelve las mismas celdas. No muta. PURA.
 */
export function fotoDeLaSemanaConLaMiniSemana<C extends { discipline_code: string; zone_code: string; sessions: number }>(
  celdas: readonly C[],
  sesiones: readonly SesionTipo[] | null | undefined,
  nueva: (discipline: string, zone: string, sessions: number) => C,
): C[] {
  const deportes = deportesDeLaMiniSemana(sesiones);
  if (deportes.size === 0) return [...celdas];
  const quedan = celdas.filter((c) => !deportes.has(c.discipline_code));
  const derivadas = fotoDeLaMiniSemana(sesiones ?? []).map((f) => nueva(f.discipline, f.zone, f.count));
  return [...quedan, ...derivadas];
}

/**
 * Casa las sesiones de la Foto de la semana (`sessions`, ya expandidas) con las
 * sesiones tipo y devuelve un pin EXACTO por cada sesión tipo casada. MUTA
 * `sessions`: a la casada le pone `sesionTipoId`, `tipo`, `caracter` e
 * `isLong` (solo si es `larga`). Una sesión tipo cuya disciplina × zona la
 * Foto no trae (él bajó esa celda a mano) no da pin: no hay nada que colocar.
 * Lo que la Foto trae DE MÁS queda sin casar y va con la heurística.
 */
export function casarConLaMiniSemana(sessions: PrescribedSession[], sesiones: readonly SesionTipo[]): ExactDayPin[] {
  const pins: ExactDayPin[] = [];
  for (const { s, zona } of sesionesDelMotor(sesiones)) {
    const target = sessions.find((x) => x.sesionTipoId == null && x.discipline === s.disciplina && x.zone === zona);
    if (!target) continue;
    const larga = s.tipo === "larga";
    target.sesionTipoId = s.id;
    target.tipo = s.tipo;
    target.caracter = s.caracter;
    target.isLong = larga;
    pins.push({
      discipline: s.disciplina,
      kind: "exact",
      dayOfWeek: s.dia,
      zone: zona,
      orden: s.orden,
      isLong: larga,
      sesionTipoId: s.id,
    });
  }
  return pins;
}

/**
 * La duración de cada sesión tipo (por su id) en una semana, con
 * `repartirLasHoras`: la suya si la fijó (bajada por la descarga si toca,
 * decisión 6), la del sistema si no. Sin gimnasio (lo dosifica la fuerza).
 * Devuelve también lo que la semana se pasa del mapa (`excesoS`), que nunca se
 * recorta de una `series` ni de una `larga`. PURA.
 */
export function duracionesDeLaMiniSemana(
  entrada: Omit<EntradaDeHoras, "sesiones"> & { sesiones: readonly SesionTipo[] },
): { porSesion: Map<string, number>; excesoS: number } {
  const sesiones = entrada.sesiones.filter((s) => zonaDelMotor(s) != null);
  if (sesiones.length === 0) return { porSesion: new Map(), excesoS: 0 };
  const r = repartirLasHoras({ ...entrada, sesiones });
  return { porSesion: new Map(r.sesiones.map((x) => [x.id, x.duracionS] as const)), excesoS: r.excesoS };
}

/**
 * La Foto de VARIAS semanas (las celdas de `computeZoneDistribution`) con la
 * mini semana de su bloque: cada semana cuyo bloque tiene mini semana propia
 * pasa por `fotoDeLaSemanaConLaMiniSemana`; las demás quedan como vienen. Una
 * semana de un bloque con mini semana sale con sus celdas aunque la doctrina no
 * le diera ninguna. No muta. PURA.
 */
export function fotoDelPlanConLasMiniSemanas(
  celdas: readonly { microcycle_id: string; discipline_code: string; zone_code: string; sessions: number }[],
  semanas: readonly { microcycle_id: string; mesocycle_id: string }[],
  miniPorMeso: ReadonlyMap<string, readonly SesionTipo[]>,
): Array<{ microcycle_id: string; discipline_code: string; zone_code: string; sessions: number }> {
  if (miniPorMeso.size === 0) return [...celdas];
  const mesoDe = new Map(semanas.map((s) => [s.microcycle_id, s.mesocycle_id] as const));
  const conMini = new Set(semanas.filter((s) => miniPorMeso.has(s.mesocycle_id)).map((s) => s.microcycle_id));
  const out = celdas.filter((c) => !conMini.has(c.microcycle_id));
  for (const microId of conMini) {
    const sesiones = miniPorMeso.get(mesoDe.get(microId)!)!;
    const deLaSemana = celdas.filter((c) => c.microcycle_id === microId);
    out.push(
      ...fotoDeLaSemanaConLaMiniSemana(deLaSemana, sesiones, (discipline_code, zone_code, sessions) => ({
        microcycle_id: microId,
        discipline_code,
        zone_code,
        sessions,
      })),
    );
  }
  return out;
}
