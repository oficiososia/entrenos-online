/**
 * cambios-de-bloques.ts — De un plan que YA existe (sus mesociclos y sus
 * semanas) y el borrador del mapa, a la LISTA EXACTA de cambios que hay que
 * escribir y a la VISTA PREVIA que el entrenador lee antes de aceptarlos.
 * Puro: sin BD.
 *
 * Decisiones del entrenador (14-oct-2026): editar los bloques de un plan
 * existente es con vista previa y deshacer, y nunca pisa lo tocado a mano en
 * los atletas. Aquí eso se traduce en:
 *   · las semanas (`microcycles`) se CONSERVAN: mover un límite reasigna la
 *     semana a otro bloque (`mesocycle_id`), no la borra — así los huecos del
 *     plan del grupo (que cuelgan de la semana) siguen donde estaban;
 *   · quitar una semana que tiene huecos del grupo NO se hace: es un bloqueo
 *     con su porqué («quítalos antes en el plan del grupo»);
 *   · el tipo de semana (carga/descarga) se recalcula con el ciclo SOLO en los
 *     bloques que cambian (nuevos, con otras fechas, otra fase u otro patrón
 *     de descarga); en el resto solo cambian las semanas que él pasó a mano de
 *     carga a descarga, a ENTRADA o al revés (`descargas.ts`, `claseDeSemana`).
 *     Y una semana con el tipo PUESTO A MANO en BD (en la Foto: distinto del
 *     que da el patrón de su bloque) no se pisa al recalcular, salvo que
 *     cambie de bloque o que él le cambie la clase en el mapa;
 *   · ENTRADA (carga suave, la primera semana del ciclo siguiente) se guarda
 *     tal cual en `microcycles.microcycle_type = 'ENTRADA'`; el motor nunca la
 *     calcula, así que al leer es siempre una semana a mano;
 *   · la profundidad de la descarga de un bloque (`deload_factor`,
 *     `factor-de-descarga.ts`) no cambia el tipo de ninguna semana, solo sus
 *     horas: va aparte (`factoresDeDescarga`) para que el escritor la guarde
 *     sin tocar lo demás si falta su migración;
 *   · las horas de una semana suelta puestas a mano (`horas_a_mano`,
 *     `microcycles.planned_hours_override`, `horas-a-mano.ts`) tampoco cambian
 *     su tipo: van aparte (`horasAMano`), por lunes, con el mismo fail-soft;
 *   · la subida por semana de carga del plan (`subida_por_semana`,
 *     `periodizations.load_ramp_per_week`, `rampa-del-ciclo.ts`) tampoco toca
 *     ningún tipo: va aparte (`subidaPorSemana`), con el mismo fail-soft;
 *   · los planes de los atletas no aparecen aquí: no se tocan.
 *
 * El plan de UN ATLETA usa la misma cuenta (`opts.de = "atleta"`): sus
 * «huecos» son los entrenos de cada semana (`workout_assignments`), y quitar
 * una semana con entrenos es el mismo bloqueo, dicho en sus palabras.
 *
 * Deshacer = aplicar el borrador de antes con esta misma función: como las
 * semanas conservan su id, el viaje de ida y vuelta las deja en su sitio.
 *
 * Lo llaman `lib/grupos/bloques-del-plan-escritura.ts` (vista previa y
 * escritura del grupo), `plan-del-atleta-escritura.ts` (los del atleta) y
 * `cambios-de-bloques.test.ts`.
 */

import { resolveWeekPlansByMicrocycle } from "@/lib/periodization/mesocycle-progression";
import { planPhaseFromTrainingPhaseCode } from "@/lib/periodization/discipline-volume";
import { formatShortDate } from "@/lib/periodization/utils";
import { porcentajeDeFactor } from "@/lib/periodization/factor-de-descarga";
import { SUBIDA_POR_SEMANA_POR_DEFECTO, textoDeSubida } from "@/lib/periodization/rampa-del-ciclo";
import type { TrainingPhaseCode } from "@/lib/periodization/phase-map";
import {
  DEPORTES_DEL_MAPA,
  NOMBRE_DEL_DEPORTE,
  estadoDeCasilla,
  faseParaGuardar,
  finDeBloque,
  finDelBorrador,
  inicioDeBloque,
  mismasCasillas,
  nombreDeBloque,
  nombreDeFase,
  notaDeCasilla,
  semanasDelBorrador,
  textoDeCasilla,
  textoDeTramo,
  type BorradorDelMapa,
} from "./borrador";
import type { TiposDeBloque } from "./tipos";
import {
  cicloDelPatron,
  claseDeSemana,
  patronAGuardar,
  patronDesdeGuardado,
  semanasAManoDesdeGuardado,
  textoDelPatron,
  type PatronDeDescarga,
} from "./descargas";

/** El plan tal como está en BD, en lo que importa aquí. */
export interface EstructuraGuardada {
  inicio: string;
  fin: string;
  /** `periodizations.load_ramp_per_week` (o la del plan de grupo); null/ausente = la suya. */
  subida_por_semana?: number | null;
  bloques: Array<{
    id: string;
    inicio: string;
    fin: string;
    phase_code: string | null;
    objetivo: string | null;
    horas: number | null;
    tipos: TiposDeBloque;
    /** `mesocycles.loading_pattern` (ver `descargas.ts`). */
    loading_pattern?: string | null;
    /** `mesocycles.deload_factor` (null = la del ciclo; ausente si falta su migración). */
    deload_factor?: number | null;
  }>;
  semanas: Array<{
    id: string;
    lunes: string;
    mesocycle_id: string;
    microcycle_type: string | null;
    huecos: number;
    /** `microcycles.planned_hours_override` (null = las calculadas; ausente si falta su migración). */
    horas_a_mano?: number | null;
  }>;
}

export interface BloqueAEscribir {
  /** `mesocycles.id` si existe; si no, la clave del borrador. */
  clave: string;
  existe: boolean;
  inicio: string;
  fin: string;
  order_index: number;
  phase_code: TrainingPhaseCode;
  objetivo: string | null;
  horas: number | null;
  /** Lo que se guarda en `loading_pattern`. */
  loading_pattern: string | null;
  /** Lo que se guarda en `deload_factor` (null = la del ciclo). */
  factor_descarga: number | null;
}

export interface PlanDeCambios {
  inicio: string;
  fin: string;
  /** Todos los bloques del borrador, en orden (los nuevos con `existe = false`). */
  bloques: BloqueAEscribir[];
  /** Bloques de BD que desaparecen (sus semanas ya se han reasignado o quitado). */
  bloquesQueSeQuitan: string[];
  /** Semana existente → clave del bloque al que pasa (solo las que cambian de bloque). */
  semanasQueSeMueven: Array<{ id: string; lunes: string; a: string }>;
  semanasNuevas: Array<{ lunes: string; a: string }>;
  semanasQueSeQuitan: string[];
  /** Tipo de semana recalculado, por lunes (solo bloques que cambian). */
  tiposDeSemana: Array<{ lunes: string; tipo: string }>;
  /** Casillas a escribir, por clave de bloque (nuevos o cambiados). */
  casillas: Array<{ clave: string; tipos: TiposDeBloque }>;
  /**
   * Profundidad de la descarga a escribir en `deload_factor`, por clave de
   * bloque: los nuevos con ajuste y los que cambian (null = vuelve a la del ciclo).
   */
  factoresDeDescarga: Array<{ clave: string; factor: number | null }>;
  /**
   * Horas a mano a escribir en `planned_hours_override`, por lunes: las
   * semanas nuevas con horas y las que cambian (null = vuelve a las calculadas).
   */
  horasAMano: Array<{ lunes: string; horas: number | null }>;
  /**
   * La subida por semana de carga del plan a escribir en
   * `periodizations.load_ramp_per_week` (null = vuelve a la suya); ausente =
   * no cambia.
   */
  subidaPorSemana?: { valor: number | null };
  /** La vista previa, en sus palabras. */
  frases: string[];
  /** Lo que impide guardar. */
  bloqueos: string[];
  sinCambios: boolean;
}

/**
 * Tipo de cada semana con el patrón de descarga de su bloque (o el ciclo del
 * grupo) — la MISMA cuenta del motor (`resolveWeekPlansByMicrocycle`) — y,
 * encima, las semanas que él puso a mano en carga, descarga o ENTRADA.
 * Devuelve lunes → tipo.
 */
export function tiposDeSemanaDelBorrador(b: BorradorDelMapa, ciclo: number | null): Map<string, string> {
  const semanas = semanasDelBorrador(b);
  const mesos = b.bloques.map((x) => ({
    id: x.clave,
    phase: planPhaseFromTrainingPhaseCode(faseParaGuardar(x)),
    ...cicloDelPatron(x.patron, ciclo),
  }));
  const micros = semanas.map((s) => ({ id: s.lunes, mesocycle_id: b.bloques[s.bloque]!.clave, week_start: s.lunes }));
  const plans = resolveWeekPlansByMicrocycle(mesos, micros, { cicloSemanasDeCarga: ciclo });
  const aMano = b.semanas_a_mano ?? {};
  return new Map(
    semanas.map((s) => {
      const t = plans.get(s.lunes)?.type ?? "CARGA";
      const m = aMano[s.lunes];
      if (m === "ENTRADA") return [s.lunes, "ENTRADA"] as const;
      if (m === "REC" && claseDeSemana(t) !== "descarga") return [s.lunes, "REC"] as const;
      if (m === "CARGA" && claseDeSemana(t) === "descarga") return [s.lunes, "CARGA"] as const;
      return [s.lunes, t] as const;
    }),
  );
}

function textoPatron(p: PatronDeDescarga | null | undefined): string {
  return p ? textoDelPatron(p) : "el ciclo del grupo";
}

function textoCasillaCompleta(t: TiposDeBloque, d: (typeof DEPORTES_DEL_MAPA)[number]): string {
  const n = notaDeCasilla(t, d);
  return n ? `${textoDeCasilla(t, d)} («${n}»)` : textoDeCasilla(t, d);
}

function horasTxt(h: number | null): string {
  return h == null ? "las de siempre" : `${h} h/sem`;
}

/** El plan de cambios para pasar de `actual` a `borrador`. PURA. */
export function planificarCambios(
  actual: EstructuraGuardada,
  b: BorradorDelMapa,
  ciclo: number | null,
  opts: { de?: "grupo" | "atleta" } = {},
): PlanDeCambios {
  const deAtleta = opts.de === "atleta";
  const frases: string[] = [];
  const bloqueos: string[] = [];
  const idsActuales = new Set(actual.bloques.map((x) => x.id));
  const porId = new Map(actual.bloques.map((x) => [x.id, x] as const));
  const ordenActual = new Map(actual.bloques.map((x, i) => [x.id, i] as const));

  const bloques: BloqueAEscribir[] = b.bloques.map((x, i) => {
    const existe = x.id != null && idsActuales.has(x.id);
    return {
      clave: existe ? x.id! : x.clave,
      existe,
      inicio: inicioDeBloque(b, i),
      fin: finDeBloque(b, i),
      order_index: i,
      phase_code: faseParaGuardar(x),
      objetivo: x.objetivo,
      horas: x.horas_semana,
      loading_pattern: patronAGuardar(x.patron),
      factor_descarga: x.factor_descarga ?? null,
    };
  });
  const quedan = new Set(bloques.filter((x) => x.existe).map((x) => x.clave));
  const bloquesQueSeQuitan = actual.bloques.filter((x) => !quedan.has(x.id)).map((x) => x.id);

  // Semanas: el bloque de cada lunes del borrador.
  const semanasBorrador = semanasDelBorrador(b);
  const claveDeLunes = new Map(semanasBorrador.map((s) => [s.lunes, bloques[s.bloque]!.clave] as const));
  const semanaActualPorLunes = new Map(actual.semanas.map((s) => [s.lunes, s] as const));
  const semanasQueSeMueven: PlanDeCambios["semanasQueSeMueven"] = [];
  const semanasNuevas: PlanDeCambios["semanasNuevas"] = [];
  for (const s of semanasBorrador) {
    const a = claveDeLunes.get(s.lunes)!;
    const ya = semanaActualPorLunes.get(s.lunes);
    if (!ya) semanasNuevas.push({ lunes: s.lunes, a });
    else if (ya.mesocycle_id !== a) semanasQueSeMueven.push({ id: ya.id, lunes: s.lunes, a });
  }
  const semanasQueSeQuitan: string[] = [];
  for (const s of actual.semanas) {
    if (claveDeLunes.has(s.lunes)) continue;
    if (s.huecos > 0) {
      bloqueos.push(
        deAtleta
          ? `La semana del ${formatShortDate(s.lunes)} tiene ${s.huecos} ${s.huecos === 1 ? "entreno" : "entrenos"} y saldría del plan: ${s.huecos === 1 ? "quítalo" : "quítalos"} antes en Semanas (o no acortes el plan por ahí).`
          : `La semana del ${formatShortDate(s.lunes)} tiene ${s.huecos} ${s.huecos === 1 ? "hueco" : "huecos"} del plan del grupo y saldría del plan: ${s.huecos === 1 ? "quítalo" : "quítalos"} antes en el plan del grupo (o no acortes el plan por ahí).`,
      );
    } else {
      semanasQueSeQuitan.push(s.id);
    }
  }

  // Bloques que cambian: nuevos, con otras fechas, otra fase, otro objetivo, otras horas o casillas.
  const casillas: PlanDeCambios["casillas"] = [];
  const factoresDeDescarga: PlanDeCambios["factoresDeDescarga"] = [];
  const clavesConTipoNuevo = new Set<string>();
  b.bloques.forEach((x, i) => {
    const w = bloques[i]!;
    const nombre = nombreDeBloque(b, i);
    if (!w.existe) {
      frases.push(`Nuevo bloque «${nombre}»: ${textoDeTramo(w.inicio, w.fin, x.semanas)}.`);
      clavesConTipoNuevo.add(w.clave);
      if (w.factor_descarga != null) {
        factoresDeDescarga.push({ clave: w.clave, factor: w.factor_descarga });
        frases.push(`  Descarga: ${textoFactor(w.factor_descarga)} de la carga.`);
      }
      if (estadoDeTodas(x.tipos) !== "todo_en_blanco") {
        casillas.push({ clave: w.clave, tipos: x.tipos });
        for (const d of DEPORTES_DEL_MAPA) {
          if (estadoDeCasilla(x.tipos, d) !== "en_blanco" || notaDeCasilla(x.tipos, d)) {
            frases.push(`  ${NOMBRE_DEL_DEPORTE[d]}: ${textoCasillaCompleta(x.tipos, d)}.`);
          }
        }
      }
      return;
    }
    const antes = porId.get(w.clave)!;
    const semanasAntes = actual.semanas.filter((s) => s.mesocycle_id === antes.id).length;
    if (antes.inicio !== w.inicio || antes.fin !== w.fin) {
      frases.push(
        `«${nombre}»: ${textoDeTramo(antes.inicio, antes.fin, semanasAntes)} → ${textoDeTramo(w.inicio, w.fin, x.semanas)}.`,
      );
      clavesConTipoNuevo.add(w.clave);
    }
    if ((antes.phase_code ?? "base") !== w.phase_code) {
      frases.push(
        `«${nombre}» se guarda como ${nombreDeFase("natacion", w.phase_code)} (antes ${nombreDeFase("natacion", antes.phase_code ?? "base")}).`,
      );
      clavesConTipoNuevo.add(w.clave);
    }
    if ((antes.objetivo ?? null) !== (w.objetivo ?? null)) {
      frases.push(`Bloque ${i + 1}: nombre u objetivo «${antes.objetivo ?? "—"}» → «${w.objetivo ?? "—"}».`);
    }
    if ((antes.horas ?? null) !== (w.horas ?? null)) {
      frases.push(`«${nombre}»: horas ${horasTxt(antes.horas)} → ${horasTxt(w.horas)}.`);
    }
    const patronAntes = patronDesdeGuardado(
      antes.loading_pattern ?? null,
      actual.semanas.filter((s) => s.mesocycle_id === antes.id).map((s) => s.microcycle_type),
    );
    if ((patronAntes ?? null) !== (x.patron ?? null)) {
      frases.push(`«${nombre}»: descarga ${textoPatron(patronAntes)} → ${textoPatron(x.patron)}.`);
      clavesConTipoNuevo.add(w.clave);
    }
    if ((antes.deload_factor ?? null) !== w.factor_descarga) {
      factoresDeDescarga.push({ clave: w.clave, factor: w.factor_descarga });
      frases.push(`«${nombre}»: profundidad de la descarga ${textoFactor(antes.deload_factor ?? null)} → ${textoFactor(w.factor_descarga)}.`);
    }
    if (!mismasCasillas(antes.tipos, x.tipos)) {
      casillas.push({ clave: w.clave, tipos: x.tipos });
      for (const d of DEPORTES_DEL_MAPA) {
        const a = textoCasillaCompleta(antes.tipos, d);
        const n = textoCasillaCompleta(x.tipos, d);
        if (a !== n) frases.push(`  ${NOMBRE_DEL_DEPORTE[d]} en «${nombre}»: ${a} → ${n}.`);
      }
    }
    if ((ordenActual.get(w.clave) ?? i) !== i) clavesConTipoNuevo.add(w.clave);
  });
  for (const id of bloquesQueSeQuitan) {
    const x = porId.get(id)!;
    const nombre = x.objetivo?.trim() || `el bloque del ${formatShortDate(x.inicio)}`;
    frases.push(`Se quita «${nombre}» (${formatShortDate(x.inicio)} – ${formatShortDate(x.fin)}): sus semanas pasan a los bloques de al lado.`);
  }

  const fin = finDelBorrador(b);
  if (actual.inicio !== b.inicio) frases.push(`El plan empieza el ${formatShortDate(b.inicio)} (antes el ${formatShortDate(actual.inicio)}).`);
  if (actual.fin !== fin) frases.push(`El plan termina el ${formatShortDate(fin)} (antes el ${formatShortDate(actual.fin)}).`);
  if (semanasNuevas.length > 0) frases.push(`Se añaden ${semanasNuevas.length} ${semanasNuevas.length === 1 ? "semana" : "semanas"}.`);
  if (semanasQueSeQuitan.length > 0) {
    frases.push(`Salen del plan ${semanasQueSeQuitan.length} ${semanasQueSeQuitan.length === 1 ? "semana vacía" : "semanas vacías"}.`);
  }

  // Tipo de semana recalculado en los bloques que cambian; en los demás, solo
  // las semanas que pasan de carga a descarga o al revés (las que él tocó).
  // Un tipo PUESTO A MANO en BD (en la Foto o en el mapa: distinto del que da
  // el patrón de su bloque guardado) no se pisa al recalcular: solo cambia si
  // la semana cambia de bloque o si él la pasa en el mapa de carga a descarga
  // o al revés.
  const tipos = tiposDeSemanaDelBorrador(b, ciclo);
  const delPatronGuardado = tiposDeSemanaDelBorrador(bloquesDesdeGuardado(actual), ciclo);
  const aManoGuardado = borradorDesdeGuardado(actual, ciclo).semanas_a_mano ?? {};
  const tiposDeSemana: PlanDeCambios["tiposDeSemana"] = [];
  const aMano = b.semanas_a_mano ?? {};
  let conservadas = 0;
  for (const s of semanasBorrador) {
    const clave = bloques[s.bloque]!.clave;
    const nuevo = tipos.get(s.lunes) ?? "CARGA";
    const ya = semanaActualPorLunes.get(s.lunes);
    const cambiaDeClase = ya != null && claseDeSemana(ya.microcycle_type) !== claseDeSemana(nuevo);
    const tipoAMano =
      ya != null && ya.mesocycle_id === clave && ya.microcycle_type != null && delPatronGuardado.get(s.lunes) !== ya.microcycle_type;
    if (ya && tipoAMano) {
      const tocadaEnElMapa = (aMano[s.lunes] ?? null) !== (aManoGuardado[s.lunes] ?? null);
      if (tocadaEnElMapa && cambiaDeClase) {
        tiposDeSemana.push({ lunes: s.lunes, tipo: nuevo });
        frases.push(`Semana del ${formatShortDate(s.lunes)}: ${claseDeSemana(nuevo)}.`);
      } else if (clavesConTipoNuevo.has(clave) && ya.microcycle_type !== nuevo) {
        conservadas += 1;
      }
      continue;
    }
    if (!ya || clavesConTipoNuevo.has(clave) || cambiaDeClase) {
      if (!ya || ya.microcycle_type !== nuevo) tiposDeSemana.push({ lunes: s.lunes, tipo: nuevo });
    }
    if (ya && cambiaDeClase && !clavesConTipoNuevo.has(clave)) {
      frases.push(
        `Semana del ${formatShortDate(s.lunes)}: ${claseDeSemana(nuevo)}${aMano[s.lunes] ? "" : " (como sale del ciclo)"}.`,
      );
    }
  }
  // Horas a mano de cada semana (no tocan su tipo).
  const horasAMano: PlanDeCambios["horasAMano"] = [];
  const horasBorrador = b.horas_a_mano ?? {};
  for (const s of semanasBorrador) {
    const nueva = horasBorrador[s.lunes] ?? null;
    const antes = semanaActualPorLunes.get(s.lunes)?.horas_a_mano ?? null;
    if (nueva === antes) continue;
    horasAMano.push({ lunes: s.lunes, horas: nueva });
    frases.push(
      nueva == null
        ? `Semana del ${formatShortDate(s.lunes)}: vuelve a las horas calculadas.`
        : `Semana del ${formatShortDate(s.lunes)}: ${horasTxtSemana(nueva)} a mano${antes != null ? ` (antes ${horasTxtSemana(antes)})` : ""}.`,
    );
  }

  // La subida por semana de carga del plan (no toca ningún tipo, solo horas).
  const subidaAntes = actual.subida_por_semana ?? null;
  const subidaNueva = b.subida_por_semana ?? null;
  const cambiaLaSubida = subidaAntes !== subidaNueva;
  if (cambiaLaSubida) {
    frases.push(`Subida por semana de carga: ${textoSubida(subidaAntes)} → ${textoSubida(subidaNueva)}.`);
  }

  const recalculadas = tiposDeSemana.filter((t) => {
    const ya = semanaActualPorLunes.get(t.lunes);
    return ya != null && clavesConTipoNuevo.has(claveDeLunes.get(t.lunes) ?? "");
  }).length;
  if (recalculadas > 0) {
    frases.push(
      `${recalculadas} ${recalculadas === 1 ? "semana cambia" : "semanas cambian"} de carga o descarga (${deAtleta ? "su ciclo" : "el ciclo del grupo"}, contado desde el nuevo inicio de su bloque).`,
    );
  }
  if (conservadas > 0) {
    frases.push(
      `${conservadas === 1 ? "1 semana con el tipo puesto a mano lo conserva" : `${conservadas} semanas con el tipo puesto a mano lo conservan`}.`,
    );
  }

  const sinCambios =
    frases.length === 0 &&
    semanasQueSeMueven.length === 0 &&
    semanasNuevas.length === 0 &&
    semanasQueSeQuitan.length === 0 &&
    bloquesQueSeQuitan.length === 0 &&
    tiposDeSemana.length === 0 &&
    horasAMano.length === 0 &&
    !cambiaLaSubida;

  return {
    inicio: b.inicio,
    fin,
    bloques,
    bloquesQueSeQuitan,
    semanasQueSeMueven,
    semanasNuevas,
    semanasQueSeQuitan,
    tiposDeSemana,
    casillas,
    factoresDeDescarga,
    horasAMano,
    ...(cambiaLaSubida ? { subidaPorSemana: { valor: subidaNueva } } : {}),
    frases,
    bloqueos,
    sinCambios,
  };
}

/** «6,5 %» / «la tuya (4 %)». */
function textoSubida(s: number | null): string {
  return s == null ? `la tuya (${textoDeSubida(SUBIDA_POR_SEMANA_POR_DEFECTO)})` : textoDeSubida(s);
}

/** «7,5 h». */
function horasTxtSemana(h: number): string {
  return `${String(h).replace(".", ",")} h`;
}

/** «70 %» / «la del ciclo». */
function textoFactor(f: number | null): string {
  return f == null ? "la del ciclo" : `${porcentajeDeFactor(f)} %`;
}

function estadoDeTodas(t: TiposDeBloque): "todo_en_blanco" | "algo" {
  return DEPORTES_DEL_MAPA.every((d) => estadoDeCasilla(t, d) === "en_blanco" && notaDeCasilla(t, d) == null)
    ? "todo_en_blanco"
    : "algo";
}

/**
 * Lo que se guarda: un borrador, o un GESTO sobre el guardado (lo recibe ya
 * leído y devuelve el borrador nuevo). El gesto es lo que usa la temporada
 * continua (`asegurarSemanas`, lib/periodization/semanas-del-dueno-escritura.ts):
 * añade semanas en blanco al guardado SIN una segunda lectura.
 */
export type BorradorOGesto = BorradorDelMapa | ((antes: BorradorDelMapa) => BorradorDelMapa);

/** El borrador que sale de `b` sobre el guardado `antes`. PURA. */
export function resolverBorrador(b: BorradorOGesto, antes: BorradorDelMapa): BorradorDelMapa {
  return typeof b === "function" ? b(antes) : b;
}

/**
 * El borrador de un plan guardado: un bloque por cada racha de semanas del
 * mismo mesociclo, en orden de fecha, con su patrón de descarga; y las semanas
 * cuyo tipo guardado no coincide (carga, descarga o entrada) con el que sale
 * del patrón, como semanas a mano (`descargas.ts`); y las horas puestas a mano
 * en cada semana (`horas_a_mano`). `ciclo` = el del grupo. PURA.
 */
export function borradorDesdeGuardado(actual: EstructuraGuardada, ciclo: number | null = null): BorradorDelMapa {
  const base = bloquesDesdeGuardado(actual);
  const guardados = actual.semanas.map((s) => ({ lunes: s.lunes, tipo: s.microcycle_type }));
  const semanas_a_mano = semanasAManoDesdeGuardado(tiposDeSemanaDelBorrador(base, ciclo), guardados);
  const horas_a_mano: Record<string, number> = {};
  for (const s of actual.semanas) if (s.horas_a_mano != null) horas_a_mano[s.lunes] = s.horas_a_mano;
  return {
    ...base,
    ...(actual.subida_por_semana != null ? { subida_por_semana: actual.subida_por_semana } : {}),
    ...(Object.keys(semanas_a_mano).length > 0 ? { semanas_a_mano } : {}),
    ...(Object.keys(horas_a_mano).length > 0 ? { horas_a_mano } : {}),
  };
}

function bloquesDesdeGuardado(actual: EstructuraGuardada): BorradorDelMapa {
  const semanas = [...actual.semanas].sort((a, b) => a.lunes.localeCompare(b.lunes));
  const porId = new Map(actual.bloques.map((x) => [x.id, x] as const));
  const bloques: BorradorDelMapa["bloques"] = [];
  let previo: string | null = null;
  for (const s of semanas) {
    if (s.mesocycle_id === previo) {
      bloques[bloques.length - 1]!.semanas += 1;
      continue;
    }
    previo = s.mesocycle_id;
    const m = porId.get(s.mesocycle_id);
    const yaUsado = bloques.some((x) => x.id === s.mesocycle_id);
    bloques.push({
      clave: yaUsado ? `${s.mesocycle_id}:${s.lunes}` : s.mesocycle_id,
      id: yaUsado ? null : s.mesocycle_id,
      semanas: 1,
      objetivo: m?.objetivo ?? null,
      horas_semana: m?.horas ?? null,
      fase_sugerida: (m?.phase_code as TrainingPhaseCode | null) ?? null,
      tipos: m?.tipos ?? {},
      patron: patronDesdeGuardado(
        m?.loading_pattern ?? null,
        actual.semanas.filter((x) => x.mesocycle_id === s.mesocycle_id).map((x) => x.microcycle_type),
      ),
      factor_descarga: m?.deload_factor ?? null,
    });
  }
  return { inicio: semanas[0]?.lunes ?? actual.inicio, bloques };
}
