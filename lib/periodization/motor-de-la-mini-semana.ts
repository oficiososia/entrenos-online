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
 * VARIAS ZONAS («Z4 + Z6») — DECISIÓN DEL ENTRENADOR, 19-oct-2026: una sesión
 * con dos zonas ya NO cuenta como una sesión en la primera; se REPARTE entre
 * las suyas, a partes iguales (`repartoPorZona`, la misma regla que la mezcla
 * del mapa, `mezclaDeLaMiniSemana`). Pero la sesión sigue siendo UNA: un día,
 * un pin exacto, un entreno (I5: nunca se inventa uno) — y la Foto guarda
 * sesiones ENTERAS (`planned_sessions_count` es entero y el scheduler expande
 * una `PrescribedSession` por cada una). Así que el reparto se hace sobre el
 * total de la disciplina: cada zona recibe lo que le toca (media Z4 + media Z6
 * = 0,5 y 0,5) y las fracciones se redondean por restos mayores (el empate lo
 * gana la zona con menos sesiones enteras, luego la más baja), de modo que las
 * sesiones de la disciplina suman SIEMPRE las que él puso. Al casar, una
 * sesión multi-zona toma la celda de las suyas que la Foto le dejó libre
 * (`casarConLaMiniSemana`); su pin lleva esa zona. Las de una sola zona no
 * cambian nada. Una `series` sin zona todavía no entra (no hay celda que
 * buscar, I5) y el gimnasio tampoco: su día lo pone la fuerza (F5,
 * `assign-strength-sessions.ts`). «Poner la semana» sigue buscando por la
 * PRIMERA zona (`celdaASuNivel`): llevarlo a la que case con su biblioteca es
 * un paso aparte.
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

import { repartoPorZona, zonasEfectivas, type SesionTipo } from "./mini-semana";
import { repartirLasHoras, type EntradaDeHoras } from "./mini-semana-horas";
import type { ExactDayPin, PrescribedSession } from "./session-scheduler";

/** Los deportes que el motor de resistencia coloca (el gimnasio va por la fuerza). */
const DEPORTES_DEL_MOTOR = new Set(["natacion", "ciclismo", "carrera"]);

/** Las zonas con las que la sesión tipo entra en el motor (vacío si no entra: gimnasio, `series` sin zona). PURA. */
function zonasDelMotor(s: Pick<SesionTipo, "disciplina" | "tipo" | "zonas">): string[] {
  if (!DEPORTES_DEL_MOTOR.has(s.disciplina) || s.tipo === "gym") return [];
  return zonasEfectivas(s);
}

/** La zona PRINCIPAL (la primera) de la sesión tipo, o `null` si no entra en el motor. Solo marca «entra»; el reparto lo hace la Foto. PURA. */
export function zonaDelMotor(s: Pick<SesionTipo, "disciplina" | "tipo" | "zonas">): string | null {
  return zonasDelMotor(s)[0] ?? null;
}

/** Las sesiones tipo que el motor de resistencia ve, en orden de día y de orden. PURA. */
function sesionesDelMotor(sesiones: readonly SesionTipo[]): SesionTipo[] {
  return [...sesiones].sort((a, b) => a.dia - b.dia || a.orden - b.orden).filter((s) => zonaDelMotor(s) != null);
}

/**
 * Los deportes de resistencia de los que la mini semana HABLA (tienen alguna
 * sesión). Los demás siguen con la doctrina (su Foto, su larga, sus días). PURA.
 */
export function deportesDeLaMiniSemana(sesiones: readonly SesionTipo[] | null | undefined): Set<string> {
  return new Set((sesiones ?? []).filter((s) => DEPORTES_DEL_MOTOR.has(s.disciplina)).map((s) => s.disciplina));
}

/**
 * La Foto que DICE la mini semana: sesiones ENTERAS por disciplina × zona. Una
 * sesión de varias zonas se reparte entre ellas (`repartoPorZona`) y las
 * fracciones de cada disciplina se redondean por restos mayores, así que la
 * disciplina suma exactamente sus sesiones. Sin multi-zona, una sesión = una
 * celda. PURA.
 */
export function fotoDeLaMiniSemana(
  sesiones: readonly SesionTipo[],
): Array<{ discipline: string; zone: string; count: number }> {
  const porDisciplina = new Map<string, { n: number; cuota: Map<string, number> }>();
  for (const s of sesionesDelMotor(sesiones)) {
    const d = porDisciplina.get(s.disciplina) ?? { n: 0, cuota: new Map<string, number>() };
    d.n += 1;
    for (const { zona, fraccion } of repartoPorZona(s)) d.cuota.set(zona, (d.cuota.get(zona) ?? 0) + fraccion);
    porDisciplina.set(s.disciplina, d);
  }
  const out: Array<{ discipline: string; zone: string; count: number }> = [];
  for (const [discipline, { n, cuota }] of porDisciplina) {
    const filas = [...cuota.entries()].map(([zone, q]) => ({ zone, base: Math.floor(q + 1e-9), resto: q - Math.floor(q + 1e-9) }));
    let faltan = n - filas.reduce((x, f) => x + f.base, 0);
    const porResto = [...filas];
    // Restos mayores; empate (±1e-9): menos sesiones enteras, luego la zona más baja.
    porResto.sort((a, b) =>
      Math.abs(a.resto - b.resto) > 1e-9 ? b.resto - a.resto : a.base - b.base || a.zone.localeCompare(b.zone),
    );
    for (const f of porResto) {
      if (faltan <= 0) break;
      if (f.resto > 1e-9) {
        f.base += 1;
        faltan -= 1;
      }
    }
    for (const f of filas) if (f.base > 0) out.push({ discipline, zone: f.zone, count: f.base });
  }
  return out;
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
  const delMotor = sesionesDelMotor(sesiones);
  const pinDe = new Map<SesionTipo, ExactDayPin>();
  asignarCeldas(delMotor, (s, z) => {
    const target = sessions.find((x) => x.sesionTipoId == null && x.discipline === s.disciplina && x.zone === z);
    if (!target) return false;
    const larga = s.tipo === "larga";
    target.sesionTipoId = s.id;
    target.tipo = s.tipo;
    target.caracter = s.caracter;
    target.isLong = larga;
    pinDe.set(s, {
      discipline: s.disciplina,
      kind: "exact",
      dayOfWeek: s.dia,
      zone: z,
      orden: s.orden,
      isLong: larga,
      sesionTipoId: s.id,
    });
    return true;
  });
  return delMotor.flatMap((s) => pinDe.get(s) ?? []);
}

/**
 * LA regla de reparto de celdas entre sesiones tipo (una sola, la usan
 * `casarConLaMiniSemana` y `zonasEnOrdenDelMotor`): primero las de UNA zona (no
 * tienen elección); después las multi-zona, cada una en la primera de sus zonas
 * (la más baja primero) para la que `tomar` consigue celda. `tomar` devuelve
 * true si la celda existía y la ha ocupado. Devuelve la zona que tomó cada una.
 */
function asignarCeldas(delMotor: readonly SesionTipo[], tomar: (s: SesionTipo, zona: string) => boolean): Map<SesionTipo, string> {
  const turnos = [...delMotor.filter((s) => zonasDelMotor(s).length === 1), ...delMotor.filter((s) => zonasDelMotor(s).length > 1)];
  const zonaDe = new Map<SesionTipo, string>();
  for (const s of turnos) {
    for (const z of zonasDelMotor(s)) {
      if (tomar(s, z)) {
        zonaDe.set(s, z);
        break;
      }
    }
  }
  return zonaDe;
}

/**
 * En qué ORDEN debe probar el «Poner la semana» las zonas de cada sesión tipo
 * para repartirse como el motor: la zona que el motor le daría (con la Foto de
 * la mini semana, `fotoDeLaMiniSemana`, y `asignarCeldas`) primero y las demás
 * de la sesión detrás, en su orden, por si en la biblioteca no hay entreno en
 * la primera. Dos sesiones multi-zona de una disciplina que comparten zonas
 * no piden la misma celda. Solo las sesiones del motor; el resto no sale. PURA.
 */
export function zonasEnOrdenDelMotor(sesiones: readonly SesionTipo[]): Map<string, string[]> {
  const delMotor = sesionesDelMotor(sesiones);
  const libres = new Map<string, number>();
  for (const f of fotoDeLaMiniSemana(sesiones)) libres.set(`${f.discipline}|${f.zone}`, f.count);
  const zonaDe = asignarCeldas(delMotor, (s, z) => {
    const k = `${s.disciplina}|${z}`;
    const n = libres.get(k) ?? 0;
    if (n <= 0) return false;
    libres.set(k, n - 1);
    return true;
  });
  const out = new Map<string, string[]>();
  for (const s of delMotor) {
    const zonas = zonasDelMotor(s);
    const primera = zonaDe.get(s);
    out.set(s.id, primera ? [primera, ...zonas.filter((z) => z !== primera)] : zonas);
  }
  return out;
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
