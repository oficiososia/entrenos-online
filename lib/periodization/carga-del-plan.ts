/**
 * carga-del-plan.ts — LA CARGA DEL PLAN, día a día y en TSS: lo único que
 * alimenta la forma prevista (`formaPrevista`, lib/actividades/metrics.ts) en la
 * Foto, el mapa de temporada (el del atleta y el del grupo), las señales de
 * riesgo del roster y el PMC del análisis. Una carga, una proyección: las
 * pantallas no pueden dar otro TSB para la misma semana.
 *
 * Dos pasos, los dos puros:
 *
 *   1. `cargaColocada(asignaciones)` — lo PUESTO. Cada sesión cuenta su TSS en
 *      su día (`medidaDeCarga`): `planned_tss` si lo tiene; si no, tramo a
 *      tramo (`tssDeTramo`: un brick suma cada segmento con su disciplina) la
 *      estimación por su estructura (`estimatePlannedTss`, la del PMC) o, sin
 *      estructura, por su duración y su zona (`computeZoneWeightedTss`, la
 *      misma cuenta horas × IF² × 100 con la que el mapa estima sus bloques).
 *      Una sesión de BIBLIOTECA, cuyo catálogo es solo la principal, suma
 *      además el TSS de SU MARCO (`tssDelMarcoDeLaSesion`): las piezas
 *      REALES de su bloque (el calentamiento escalado y la vuelta, o los
 *      override de la fila), el resto hasta lo pedido si se puso con su
 *      duración («2 h bici series Z4» → `planned_duration_s`; en el grupo,
 *      `duracion_pedida_s`) y, si al bloque le falta una pieza, la de la
 *      doctrina — con la MISMA composición que se copia y se publica
 *      (`componerElMarco`, lib/workouts/marco-compuesto.ts). Con el marco que
 *      él aceptó, sus líneas (`tssDelMarco`).
 *      Y sus HORAS, las de la cuenta única (`medirAsignacion`,
 *      totales-por-disciplina.ts: la duración guardada, nunca inventada). Qué
 *      cuenta y qué no lo decide esa misma cuenta: las propuestas de IA
 *      pendientes o rechazadas no están puestas, y la fuerza no suma TSS. Es
 *      serializable: viaja al navegador para que el mapa recalcule a cada gesto.
 *
 *   2. `cargaDiariaDelPlan` — semana ISO a semana ISO: lo PUESTO más la
 *      estimación de las horas que AÚN NO están puestas:
 *
 *        carga(día) = puesto(día) + estimación(día) × max(0, 1 − h_puestas / h_semana)
 *
 *      con `h_semana` las horas que la estimación da a esa semana (sus 7 días)
 *      y `h_puestas` las de las sesiones puestas con TSS conocido. Una semana
 *      con dos sesiones de 9,5 h ya no se proyecta como si fueran toda la
 *      semana (antes bastaba UNA sesión con TSS para tirar la estimación
 *      entera). Y dice de dónde salió cada semana: «sesiones» (todo puesto y
 *      con TSS), «mixta» (puesto + estimación, o sesiones sin TSS) o
 *      «estimación» (nada puesto: la estimación, o descanso SUPUESTO si
 *      tampoco hay estimación). La pantalla marca «≈» todo lo que no es
 *      «sesiones» (`esEstimada`).
 *
 * La sesión puesta sin duración guardada no descuenta horas (la cuenta única
 * no las inventa): su semana sigue con la estimación entera y sale «≈».
 *
 * El ECO no entra aquí NUNCA: es otra moneda (la Foto lo enseña en su
 * toggle) y meterlo en una proyección anclada en TSS era la avería de la
 * Foto. Lo prueba `carga-del-plan.test.ts`.
 */

import { estimatePlannedTss, type PhysiologyThresholds } from "@/lib/actividades/metrics";
import { isValidStructure, type WorkoutStructure } from "@/lib/workouts/structure";
import { resolveWarmupCooldown, type OrigenDePieza } from "@/lib/library/warmup-cooldown-resolver";
import { componerElMarco, partesDeLasLineas, tssDeLasPartes, type SerieDePieza } from "@/lib/workouts/marco-compuesto";
import type { MarcoEditado } from "@/lib/workouts/marco-editado";
import { leerPrincipal, recuperacionDeLinea } from "@/lib/workouts/marco-del-entreno";
import type { DisciplineCode } from "@/lib/workouts/stringify";
import type { AssignmentRow, SessionSummary } from "./queries";
import { computeZoneWeightedTss } from "./target-tss";
import { formatDate, getISOWeekStart, parseDate, shiftIso } from "./utils";
import { sumaALoPrevisto } from "./sesion-opcional";
import {
  DISCIPLINAS_DE_RESISTENCIA,
  medirAsignacion,
  segundosPorZona,
  type AsignacionContable,
  type DisciplinaDeResistencia,
  type TramoMedido,
} from "./totales-por-disciplina";

/**
 * De dónde sale la carga de una semana: «sesiones» = todo lo puesto, con TSS;
 * «mixta» = lo puesto y la estimación de lo que falta (o sesiones sin TSS);
 * «estimación» = nada puesto (o un descanso supuesto).
 */
export type FuenteDeCarga = "sesiones" | "mixta" | "estimación";

/** ¿Lleva «≈»? Todo lo que no sale entero de sesiones con TSS. */
export function esEstimada(fuente: FuenteDeCarga | null | undefined): boolean {
  return fuente != null && fuente !== "sesiones";
}

/** Lo puesto de una semana: cuántas sesiones con y sin TSS, y las horas de las que lo tienen. */
export interface PuestoDeSemana {
  conTss: number;
  sinTss: number;
  /** Horas (natación + ciclismo + carrera, de la cuenta única) de las sesiones con TSS. */
  horas: number;
}

/**
 * Lo puesto en UNA zona de una disciplina un día: sus segundos (los de la
 * cuenta única repartidos por `segundosPorZona`; 0 si nadie guardó la
 * duración, como casi toda la natación) y su peso en SESIONES (cada tramo
 * reparte 1 entre sus zonas con la misma proporción), para que lo no medido
 * en tiempo también se vea.
 */
export interface ZonaPuesta {
  segundos: number;
  sesiones: number;
}

/** Día → disciplina de resistencia → zona («Z5») → lo puesto en ella. */
export type LoPuestoPorZona = Record<string, Partial<Record<DisciplinaDeResistencia, Record<string, ZonaPuesta>>>>;

/** Lo puesto, en TSS. Serializable (viaja al navegador). */
export interface CargaColocada {
  /** TSS por día (`YYYY-MM-DD`) de las sesiones puestas que tienen TSS. */
  porDia: Record<string, number>;
  /** Por lunes ISO, solo las semanas con alguna sesión de resistencia puesta. */
  porSemana: Record<string, PuestoDeSemana>;
  /**
   * Lo puesto por día, disciplina y zona (`sumarZonasALoPuesto`): de aquí
   * deduce el mapa la zona de una casilla en blanco
   * (`mapa-temporada/casilla-deducida.ts`). Ausente = nada puesto con zona.
   */
  porZona?: LoPuestoPorZona;
}

export const CARGA_COLOCADA_VACIA: CargaColocada = { porDia: {}, porSemana: {} };

/** Una asignación con lo que la carga necesita además de lo que mide la cuenta. */
export type AsignacionConCarga = AsignacionContable & {
  scheduled_date: string;
  planned_tss?: number | null;
} & Partial<Pick<AssignmentRow, "override_warmup_session_id" | "override_cooldown_session_id" | "piezas_del_bloque" | "opcional" | "status">>;

/** La fórmula relativa (IF²) no lee los umbrales: `estimatePlannedTss` los pide por contrato. */
const SIN_UMBRALES: PhysiologyThresholds = {
  ftpWatts: null,
  thresholdHr: null,
  maxHr: null,
  thresholdPaceSPerKm: null,
  cssSwimSPer100m: null,
};

function esDeResistencia(code: string): code is DisciplineCode {
  return (DISCIPLINAS_DE_RESISTENCIA as readonly string[]).includes(code);
}

/** El lunes ISO de una fecha. */
export function lunesDe(iso: string): string {
  return formatDate(getISOWeekStart(parseDate(iso)));
}

/**
 * Lo que el MARCO de una sesión de biblioteca puesta necesita de su entreno
 * para contarse (`tssDelMarcoDeLaSesion`): las entradas de `componerElMarco`
 * (lib/workouts/marco-compuesto.ts), la composición de lo copiado y lo
 * publicado. El atleta lo saca de su asignación (`pedidoDeLaAsignacion`); el
 * grupo, de su hueco y su entreno de referencia (`cargaDeLosHuecos`,
 * lib/grupos/mapa-del-grupo.ts).
 */
export interface PedidoDeLaSesion {
  /** La duración con la que se puso (s): `planned_duration_s` / `duracion_pedida_s`; `null` = la del bloque. */
  duracionS: number | null;
  /** La principal en su notación (`workouts.description`). */
  principal: string | null;
  /** Nivel del bloque (el factor de su calentamiento). */
  nivel: number | null;
  /** `workout_blocks.target_duration_seconds`. */
  objetivoDelBloqueS: number | null;
  /** `workout_blocks.target_volume_meters` (el tamaño al que se escala el calentamiento en el agua). */
  objetivoDelBloqueM?: number | null;
  /**
   * El marco que él editó o aceptó (`marco_editado`): con él, el resto es SUS
   * líneas —lo mismo que se copia y se publica—, no las piezas del bloque.
   */
  marco?: MarcoEditado | null;
  /**
   * Las piezas REALES del bloque (override > defecto, `resolveWarmupCooldown`)
   * con sus series, ya leídas. Ausente = sin piezas: el respaldo de la doctrina.
   */
  piezas?: PiezasDeLaSesion | null;
}

/** Las piezas de una sesión: de dónde sale cada una y sus series (`null` = no se leyeron). */
export interface PiezasDeLaSesion {
  origenCalentamiento: OrigenDePieza;
  origenVuelta: OrigenDePieza;
  calentamiento: readonly SerieDePieza[] | null;
  vuelta: readonly SerieDePieza[] | null;
}

/**
 * EL TSS DEL MARCO de una sesión de biblioteca puesta: todo lo que va
 * alrededor de su principal, contado con la MISMA composición que se copia y
 * se publica (`componerElMarco`): las piezas reales del bloque (el
 * calentamiento escalado), el resto hasta lo pedido y, donde al bloque le
 * falta una pieza y la sesión se puso con su duración, la de la doctrina.
 * Con el marco que él aceptó, sus líneas (`tssDelMarco`). 0 = nada alrededor.
 */
export function tssDelMarcoDeLaSesion(code: string, zona: string | null, pedido: PedidoDeLaSesion | null | undefined): number {
  if (!pedido || !esDeResistencia(code)) return 0;
  if (pedido.marco) return tssDelMarco(code, pedido.marco, pedido.principal);
  const piezas = pedido.piezas;
  const compuesto = componerElMarco({
    disciplina: code,
    zona,
    principal: pedido.principal ?? "",
    duracionPedidaS: pedido.duracionS,
    objetivoDelBloqueS: pedido.objetivoDelBloqueS,
    tamanoPrincipal: (code === "natacion" ? pedido.objetivoDelBloqueM : pedido.objetivoDelBloqueS) ?? null,
    nivel: pedido.nivel,
    origenCalentamiento: piezas?.origenCalentamiento ?? "none",
    origenVuelta: piezas?.origenVuelta ?? "none",
    calentamiento: piezas?.calentamiento ?? null,
    vuelta: piezas?.vuelta ?? null,
  });
  return tssDeLasPartes([...compuesto.antes, ...compuesto.despues], code);
}

/**
 * EL TSS DEL MARCO que él editó o aceptó: sus líneas de antes y de después y
 * la recuperación entre series (una por repetición de cada serie que no la
 * tenía), cada una en SU zona. Son las MISMAS líneas que se copian y se
 * publican (`piezas-de-asignacion.ts`), contadas como cualquier parte de un
 * marco (`tssDeLasPartes`, marco-compuesto.ts: la fórmula de la principal).
 */
export function tssDelMarco(code: DisciplineCode, marco: MarcoEditado, principal: string | null | undefined): number {
  const partes = partesDeLasLineas([...marco.antes, ...marco.despues]);
  if (marco.recuperacion && principal) {
    const r = recuperacionDeLinea(marco.recuperacion, code);
    const huecos = leerPrincipal(principal, code).huecos;
    if (r && huecos > 0) partes.push({ texto: "", cantidad: r.cantidad * huecos, zonas: [r.zona] });
  }
  return tssDeLasPartes(partes, code);
}

/**
 * El TSS de UN tramo de resistencia: por su estructura (`estimatePlannedTss`)
 * o, sin ella, por su duración y su zona (`computeZoneWeightedTss`: horas ×
 * IF² × 100 —IF³ en natación—, repartida por zonas como las cuenta `segundosPorZona`). `null` =
 * nada con qué estimarlo (ni estructura ni duración con zona): no es cero.
 * Una sesión de biblioteca (`pedido`) suma a su estructura —que es solo la
 * principal— el TSS de su MARCO (`tssDelMarcoDeLaSesion`: sus piezas reales,
 * el resto hasta lo pedido). Sin estructura no: la duración × zona es toda la
 * medida que hay.
 * Lo usan las asignaciones de un atleta y los huecos del plan del grupo: UNA
 * cuenta para los dos.
 */
export function tssDeTramo(
  t: Pick<TramoMedido, "code" | "segundos" | "estructura" | "zona">,
  pedido?: PedidoDeLaSesion | null,
): number | null {
  if (!esDeResistencia(t.code)) return null;
  if (isValidStructure(t.estructura)) {
    const tss = estimatePlannedTss(t.estructura as WorkoutStructure, t.code, SIN_UMBRALES);
    if (tss != null && tss > 0) return tss + tssDelMarcoDeLaSesion(t.code, t.zona, pedido);
  }
  if (t.segundos == null || t.segundos <= 0) return null;
  const zonas = segundosPorZona({ segundos: t.segundos, estructura: null, zona: t.zona })
    .filter((z): z is { zona: string; segundos: number } => z.zona != null && z.segundos > 0)
    .map((z) => ({ zone_code: z.zona, target_pct: (z.segundos / t.segundos!) * 100 }));
  return computeZoneWeightedTss(t.segundos / 3600, zonas, t.code);
}

/**
 * El marco de una asignación de BIBLIOTECA (un entreno directo, puesto o no
 * con su duración): su principal, su bloque, el marco que él aceptó y las
 * piezas reales de su bloque (`piezas_del_bloque`, que trae la lectura única,
 * y los override de la fila). Una sesión compuesta trae sus piezas como
 * segmentos y no tiene marco aparte; un Libre, tampoco.
 */
export function pedidoDeLaAsignacion(a: AsignacionConCarga): PedidoDeLaSesion | null {
  if (a.session || !a.workout) return null;
  const b = a.workout.block;
  return {
    duracionS: a.planned_duration_s ?? null,
    principal: a.workout.description ?? null,
    nivel: b?.level_n ?? null,
    objetivoDelBloqueS: b?.target_duration_seconds ?? null,
    objetivoDelBloqueM: b?.target_volume_meters ?? null,
    marco: a.marco_editado ?? null,
    piezas: piezasDeLaAsignacion(a),
  };
}

/** Las series de una sesión-pieza leída. */
function seriesDeLaSesion(s: SessionSummary | null | undefined): SerieDePieza[] | null {
  if (!s) return null;
  return s.segments.map((seg) => ({
    position: seg.position,
    texto: seg.custom_description,
    duracionS: seg.duration_seconds,
    metros: seg.volume_meters,
    swimRole: seg.swim_role ?? null,
    entreno: seg.workout ? { structure: seg.workout.structure, description: seg.workout.description } : null,
  }));
}

/**
 * Las piezas efectivas de una asignación, con la regla de siempre
 * (`resolveWarmupCooldown`: el override de la fila gana al defecto del
 * bloque). Las series salen de lo que la lectura ya trajo; una pieza cuyo id
 * está pero cuyas series no llegaron queda `null` (no se cuenta, y su medida
 * para el resto es la de la doctrina).
 */
export function piezasDeLaAsignacion(a: AsignacionConCarga): PiezasDeLaSesion {
  const b = a.workout?.block;
  const r = resolveWarmupCooldown(
    a.override_warmup_session_id,
    a.override_cooldown_session_id,
    b?.default_warmup_session_id,
    b?.default_cooldown_session_id,
    b?.is_whole_workout ?? null,
  );
  const serie = (id: string | null, override: SessionSummary | null | undefined, delBloque: SessionSummary | null | undefined) =>
    id == null ? null : override?.id === id ? seriesDeLaSesion(override) : delBloque?.id === id ? seriesDeLaSesion(delBloque) : null;
  return {
    origenCalentamiento: r.warmup_source,
    origenVuelta: r.cooldown_source,
    calentamiento: serie(r.warmup_session_id, a.override_warmup_session, a.piezas_del_bloque?.calentamiento),
    vuelta: serie(r.cooldown_session_id, a.override_cooldown_session, a.piezas_del_bloque?.vuelta),
  };
}

/**
 * Lo que una asignación pone: su TSS y sus horas. `undefined` = no cuenta (no
 * está puesta, fuerza o sin disciplina de resistencia); `tss: null` = cuenta
 * pero nadie sabe su TSS (ni `planned_tss` ni nada que estimar) — no es cero.
 */
export function medidaDeCarga(a: AsignacionConCarga): { tss: number | null; horas: number } | undefined {
  const medida = medirAsignacion(a);
  if (!medida || medida.fuerza || !esDeResistencia(medida.code)) return undefined;
  const deResistencia = medida.tramos.filter((t) => esDeResistencia(t.code));
  const horas = deResistencia.reduce((s, t) => s + (t.segundos ?? 0), 0) / 3600;
  if (a.planned_tss != null && Number.isFinite(Number(a.planned_tss))) return { tss: Math.max(0, Number(a.planned_tss)), horas };
  const pedido = pedidoDeLaAsignacion(a);
  let total: number | null = null;
  for (const t of deResistencia) {
    const tss = tssDeTramo(t, pedido);
    if (tss != null && tss > 0) total = (total ?? 0) + tss;
  }
  return { tss: total, horas };
}

/** El TSS de UNA asignación (ver `medidaDeCarga`). */
export function tssDeAsignacion(a: AsignacionConCarga): number | null | undefined {
  return medidaDeCarga(a)?.tss;
}

/** Suma una sesión (su fecha, su TSS y sus horas) a lo puesto. Muta `c`. */
export function sumarALoPuesto(c: CargaColocada, fecha: string, tss: number | null, horas: number): void {
  const dia = fecha.slice(0, 10);
  const semana = (c.porSemana[lunesDe(dia)] ??= { conTss: 0, sinTss: 0, horas: 0 });
  if (tss == null) {
    semana.sinTss += 1;
    return;
  }
  semana.conTss += 1;
  semana.horas += horas;
  c.porDia[dia] = (c.porDia[dia] ?? 0) + tss;
}

/**
 * Suma los tramos de UNA sesión a lo puesto por zona (`porZona`), con la
 * cuenta única: el reparto por zona de `segundosPorZona` (la estructura si la
 * hay; si no, la zona titular). Solo resistencia y solo zonas con nombre.
 * Lo usan lo puesto al atleta (`cargaColocada`) y los huecos del grupo
 * (`cargaDeLosHuecos`). Muta `c`.
 */
export function sumarZonasALoPuesto(
  c: CargaColocada,
  fecha: string,
  tramos: ReadonlyArray<Pick<TramoMedido, "code" | "segundos" | "estructura" | "zona">>,
): void {
  const dia = fecha.slice(0, 10);
  for (const t of tramos) {
    if (!esDeResistencia(t.code)) continue;
    const code = t.code as DisciplinaDeResistencia;
    const total = t.segundos != null && t.segundos > 0 ? t.segundos : 0;
    // El reparto con 1 «segundo»: la proporción de cada zona en la sesión.
    for (const r of segundosPorZona({ segundos: 1, estructura: t.estructura, zona: t.zona })) {
      const zona = r.zona?.trim().toUpperCase();
      if (!zona || !(r.segundos > 0)) continue;
      const porDisciplina = ((c.porZona ??= {})[dia] ??= {});
      const z = ((porDisciplina[code] ??= {})[zona] ??= { segundos: 0, sesiones: 0 });
      z.sesiones += r.segundos;
      z.segundos += r.segundos * total;
    }
  }
}

/** Lo puesto, día a día y en TSS (paso 1). `desde`/`hasta` acotan las fechas (incluidas). */
export function cargaColocada(
  asignaciones: Iterable<AsignacionConCarga>,
  ventana: { desde?: string; hasta?: string } = {},
): CargaColocada {
  const c: CargaColocada = { porDia: {}, porSemana: {} };
  for (const a of asignaciones) {
    if (!a.scheduled_date) continue;
    const fecha = a.scheduled_date.slice(0, 10);
    if ((ventana.desde && fecha < ventana.desde) || (ventana.hasta && fecha > ventana.hasta)) continue;
    // Una sesión opcional (decisión 15) no suma a lo puesto, salvo hecha.
    if (!sumaALoPrevisto(a)) continue;
    const m = medidaDeCarga(a);
    if (m === undefined) continue;
    sumarALoPuesto(c, fecha, m.tss, m.horas);
    sumarZonasALoPuesto(c, fecha, medirAsignacion(a)?.tramos ?? []);
  }
  return c;
}

/** La estimación de un día: su TSS y sus horas (las de resistencia). */
export interface EstimacionDelDia {
  tss: number;
  horas: number;
}

/** Lo que se proyecta en una semana y de dónde sale. */
export interface CargaDeSemana {
  fuente: FuenteDeCarga;
  /** TSS de la semana dentro de `[desde, hasta]`: lo puesto + la estimación de lo que falta. */
  tss: number;
  /** De ellos, los de la estimación. */
  estimado: number;
}

/** La carga del plan en TSS por día y la fuente de cada semana (paso 2). */
export interface CargaDelPlan {
  /** TSS por día de `[desde, hasta]` (los días sin carga no están). */
  porDia: Map<string, number>;
  /** Por lunes ISO de las semanas que tocan `[desde, hasta]`. */
  semanas: Map<string, CargaDeSemana>;
}

/**
 * La carga con la que se proyecta la forma, de `desde` a `hasta` (ambos
 * incluidos), semana ISO a semana ISO: lo puesto más la estimación de las
 * horas que no están puestas (la fórmula de la cabecera). Una semana partida
 * por `desde`/`hasta` decide con TODA su semana (sus 7 días de estimación y
 * todo lo puesto en ella), no con el trozo.
 */
export function cargaDiariaDelPlan(args: {
  colocada: CargaColocada | null | undefined;
  estimacion: ReadonlyMap<string, EstimacionDelDia>;
  desde: string;
  hasta: string;
}): CargaDelPlan {
  const { desde, hasta } = args;
  const colocada = args.colocada ?? CARGA_COLOCADA_VACIA;
  const porDia = new Map<string, number>();
  const semanas = new Map<string, CargaDeSemana>();
  if (!(desde <= hasta)) return { porDia, semanas };

  const factorDe = new Map<string, number>();
  const factor = (lunes: string): number => {
    let f = factorDe.get(lunes);
    if (f == null) {
      let horasSemana = 0;
      for (let i = 0; i < 7; i += 1) horasSemana += Math.max(0, args.estimacion.get(shiftIso(lunes, i))?.horas ?? 0);
      const puestas = colocada.porSemana[lunes]?.horas ?? 0;
      f = horasSemana > 0 ? Math.max(0, 1 - puestas / horasSemana) : 1;
      factorDe.set(lunes, f);
    }
    return f;
  };

  for (let fecha = desde; fecha <= hasta; fecha = shiftIso(fecha, 1)) {
    const lunes = lunesDe(fecha);
    const semana = semanas.get(lunes) ?? { fuente: "estimación" as FuenteDeCarga, tss: 0, estimado: 0 };
    semanas.set(lunes, semana);
    const puesto = positivo(colocada.porDia[fecha]);
    const estimado = positivo(args.estimacion.get(fecha)?.tss) * factor(lunes);
    const tss = puesto + estimado;
    if (tss > 0) porDia.set(fecha, tss);
    semana.tss += tss;
    semana.estimado += estimado;
  }

  for (const [lunes, s] of semanas) {
    const p = colocada.porSemana[lunes];
    const conTss = p?.conTss ?? 0;
    s.fuente = conTss === 0 ? "estimación" : s.estimado > 1e-9 || (p?.sinTss ?? 0) > 0 ? "mixta" : "sesiones";
  }
  return { porDia, semanas };
}

function positivo(v: number | null | undefined): number {
  return v != null && Number.isFinite(v) && v > 0 ? v : 0;
}
