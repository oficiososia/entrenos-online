/**
 * poner-la-semana-queries.ts — «PONER LA SEMANA», lo que lee y escribe (la
 * lógica pura, en `poner-la-semana.ts`; diseño en
 * docs/specs/mini-semana-mesociclo/propuesta.md §5.2 y decisión 15). Vale para
 * los dos dueños de un plan: el de un GRUPO (escribe HUECOS, `group_plan_slots`,
 * por `ponerHueco`) y el de un ATLETA (escribe ASIGNACIONES,
 * `workout_assignments`, como las del «Poner» del «＋»: `is_manual_override`,
 * autoría suya). Quién es lo dice el plan (`periodizations.group_id`).
 *
 * QUÉ EXPORTA, Y PARA QUIÉN:
 *   · `semanasDelBloque(supabase, { planId, mesocicloId })` — las semanas del
 *     bloque (cuál es de descarga, cuáles ya pasaron) para elegir la que se pone;
 *   · `previsualizarPonerLaSemana(supabase, petición)` — el resumen: una línea
 *     por sesión tipo (se pone / intención / se omite y por qué), la tabla de
 *     peldaños y la `firma` de lo enseñado. **NO ESCRIBE**;
 *   · `ponerLaSemana(supabase, petición + firma)` — lo escribe, tras comprobar
 *     que sigue siendo lo enseñado (`MSG_HA_CAMBIADO`); devuelve los ids para
 *     «Deshacer»;
 *   · `deshacerPonerLaSemana(supabase, { destino, ids })`.
 *
 * Reutiliza, sin reescribirlo: la estructura del plan y el índice del
 * catálogo de «Duplicar» (`cargarEstructuraDelPlan`, `cargarIndiceDelCatalogo`),
 * los días del atleta (`diasDelAtleta` + pertenencia), la piscina de su ficha
 * (`loadEngineConstraints`), las carreras (`cargarReservasDeCarrera`, J1) y la
 * lectura del selector de peldaños (`cargarEscalerasParaElegir`).
 *
 * LÍMITES CONOCIDOS (a decir, no a fingir):
 *   · en el GRUPO solo guardan los días del grupo (`athlete_groups.available_days`):
 *     la piscina y las carreras son de cada atleta y las aplica «Aplicar»;
 *   · si no se pueden leer las carreras del atleta, se pone sin esa guarda (como
 *     hace el motor, `cargarReservasDeCarrera` es fail-soft por contrato);
 *   · la LARGA de las horas escala con la distancia de la carrera objetivo: la
 *     del atleta (`leerObjetivosEfectivos`: las suyas ∪ las de su grupo) o, en
 *     un plan de GRUPO, las del grupo (`athlete_goal_events.group_id`). Si no se
 *     pueden leer o no hay ninguna dentro del plan, se reparte con la olímpica
 *     (fail-soft, `resolverLasCarreras`);
 *   · el grupo escribe hueco a hueco (`ponerHueco`): si uno falla, quita los que
 *     acababa de poner y lo dice — nunca queda media semana.
 */

import { loadEngineConstraints } from "@/lib/athletes/injuries-queries";
import { entradaDeLesionDelAtleta, marcarAjustesDeshechos, registrarAjustes } from "@/lib/athletes/lesiones/lesiones-para-adaptar-queries";
import {
  firmaPorLesion,
  idsDeEntrenosPorLesion,
  mapaDeDecisionesPorLesion,
  registroDeLinea,
  vistaPorLesion,
  type DecisionPorLesion,
  type VistaPorLesion,
} from "@/lib/athletes/lesiones/por-lesion";
import { leerObjetivosEfectivos, leerParticipaciones } from "@/lib/carreras/leer-carreras";
import { ventanaDeCarrera } from "@/lib/carreras/ventana-de-carrera";
import { carrerasParaElMotor, type ParticipacionLeida } from "@/lib/grupos/mapa-del-grupo";
import { fetchPertenencia } from "@/lib/grupos/pertenencia";
import { ponerHueco, quitarHueco } from "@/lib/grupos/plan-del-grupo-escritura";
import { aHueco, cargarTraducciones, leerHuecosDelGrupo, nivelesDeAtletas, situarFila, titulosDeEntrenos } from "@/lib/grupos/plan-del-grupo-queries";
import { nivelDeReferencia } from "@/lib/grupos/sugeridor-del-grupo";
import { dayOffsetInWeek } from "./duplicate-week";
import { cargarEstructuraDelPlan, cargarIndiceDelCatalogo } from "./duplicar-semanas";
import { cargarEscalerasParaElegir } from "./escaleras-para-elegir";
import { diasDelAtleta, horasDelAtleta } from "./horas-del-bloque";
import { horasDeLaSemana, type HorasDeLaSemana } from "./horas-de-poner-la-semana";
import { leerEstructuraGuardada } from "./mapa-temporada/estructura-guardada-queries";
import type { CarreraMapa } from "./mapa-temporada/tipos";
import { leerMiniSemanaDelMesociclo } from "./mini-semana-queries";
import { isWeekLived } from "./plan-temporal-state";
import { escaleraDelNivel } from "./progresion-por-orden";
import {
  planDePonerLaSemana,
  resumenDePoner,
  type EntradaDePoner,
  type LineaDePoner,
  type ResumenDePoner,
} from "./poner-la-semana";
import type { EscalerasParaElegir, LineaDeProyeccion } from "./proyectar-semana";
import { cargarReservasDeCarrera } from "./reserva-dia-de-carrera";
import { todayIso } from "./utils";

export interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

export type Resultado<T> = { ok: true; data: T } | { ok: false; error: string };

export const MSG_HA_CAMBIADO = "La semana o la biblioteca han cambiado, vuelve a revisar.";
export const MSG_SIN_MINI_SEMANA = "Este bloque no tiene mini semana propia.";
export const MSG_MINI_SEMANA_VACIA = "La mini semana de este bloque no tiene sesiones.";
const MSG_NO_ES_DEL_PLAN = "Esa semana no es de este bloque.";

export type DestinoDePoner = "grupo" | "atleta";

type Embed<T> = T | T[] | null | undefined;
function pick<T>(e: Embed<T>): T | null {
  if (e == null) return null;
  return Array.isArray(e) ? (e[0] ?? null) : e;
}

/* -------------------------------------------------------------------------- */
/* Las semanas del bloque                                                      */
/* -------------------------------------------------------------------------- */

export interface SemanaParaPoner {
  microcycleId: string;
  weekStart: string;
  /** 1-based dentro del bloque. */
  semanaDelBloque: number;
  descarga: boolean;
  /** Ya pasó entera: no se toca. */
  vivida: boolean;
}

/** Las semanas del bloque `mesocicloId` del plan `planId`, por fecha. */
export async function semanasDelBloque(
  supabase: SupabaseLike,
  args: { planId: string; mesocicloId: string; hoy?: string },
): Promise<Resultado<SemanaParaPoner[]>> {
  const estructura = await cargarEstructuraDelPlan(supabase, args.planId);
  if (!estructura) return { ok: false, error: "No he podido situar las semanas del bloque." };
  const hoy = args.hoy ?? todayIso();
  const { data: meso, error } = await supabase
    .from("mesocycles")
    .select("id")
    .eq("id", args.mesocicloId)
    .eq("periodization_id", args.planId)
    .maybeSingle();
  if (error || !meso) return { ok: false, error: "Ese bloque no es de este plan." };
  const delBloque = estructura.semanas.filter((s) => s.mesocycle_id === args.mesocicloId);
  const out: SemanaParaPoner[] = [];
  for (const [i, s] of delBloque.entries()) {
    const destino = estructura.destino(s.id, s.week_start);
    out.push({
      microcycleId: s.id,
      weekStart: s.week_start,
      semanaDelBloque: destino?.weekInBlock ?? i + 1,
      descarga: s.deload,
      vivida: isWeekLived(s.week_start, hoy),
    });
  }
  return { ok: true, data: out };
}

/* -------------------------------------------------------------------------- */
/* Cargar lo que hace falta para planear                                       */
/* -------------------------------------------------------------------------- */

export interface PeticionDePoner {
  planId: string;
  mesocicloId: string;
  microcycleId: string;
  /** Lo que eligió en la tabla de peldaños: sesión tipo → entreno de su escalera. */
  elecciones?: ReadonlyArray<{ sesionId: string; workoutId: number }>;
  /** «Repite»: el peldaño de la semana anterior del bloque (`EntradaDePoner.repetir`). */
  repetir?: boolean;
  /** Lo que decidió en las sesiones «por lesión»: sesión tipo → decisión (plan de un atleta). */
  porLesion?: Readonly<Record<string, DecisionPorLesion>>;
  /** «Hoy» `YYYY-MM-DD`, SOLO para tests. */
  hoy?: string;
}

interface Cargado {
  destino: DestinoDePoner;
  /** El atleta del plan (destino atleta). */
  atletaId: string | null;
  planId: string;
  entrada: EntradaDePoner;
  index: Awaited<ReturnType<typeof cargarIndiceDelCatalogo>>;
  /** Las traducciones ya leídas: el grupo las pasa a `ponerHueco` para no releer el catálogo en cada hueco. */
  traducciones: Awaited<ReturnType<typeof cargarTraducciones>>;
  semanaDelBloque: number;
  esDescarga: boolean;
  /** Lo que el reparto de las horas dice de la semana; `null` = no se pudo resolver (se pone como antes). */
  horas: HorasDeLaSemana | null;
}

const COLUMNAS_CARRERA_REPARTO = "id, name, event_date, priority, distance, sport";

/**
 * Las carreras de quien manda en la forma del motor, para que el reparto de las
 * horas use la distancia de la OBJETIVO (la referencia la elige el mapa:
 * `carreraDeReferencia`). Atleta: sus carreras efectivas (las suyas ∪ las de
 * su grupo). Grupo: las del grupo. FAIL-SOFT: cualquier fallo es `[]` (sin
 * carrera → distancia olímpica, como antes).
 */
async function resolverLasCarreras(
  supabase: SupabaseLike,
  a: { destino: DestinoDePoner; atletaId: string | null; grupoId: string | null },
): Promise<CarreraMapa[]> {
  try {
    if (a.destino === "atleta" && a.atletaId) {
      const r = await leerObjetivosEfectivos<ParticipacionLeida>(supabase, a.atletaId, COLUMNAS_CARRERA_REPARTO);
      if (r.error || !r.data) return [];
      return carrerasParaElMotor(r.data);
    }
    if (a.destino === "grupo" && a.grupoId) {
      const r = await leerParticipaciones<ParticipacionLeida>(supabase, COLUMNAS_CARRERA_REPARTO, (q) =>
        q.eq("group_id", a.grupoId!).order("event_date", { ascending: true }),
      );
      if (r.error || !r.data) return [];
      return carrerasParaElMotor(r.data.map((f) => ({ ...f, ventana: ventanaDeCarrera(f as Parameters<typeof ventanaDeCarrera>[0]) })));
    }
  } catch {
    // fail-soft
  }
  return [];
}

/**
 * Las horas de la semana y su reparto entre las sesiones tipo (ver
 * `horas-de-poner-la-semana.ts`). FAIL-SOFT: lo que no se pueda leer o calcular
 * es `null` y las duraciones quedan como estaban (la suya o la del entreno).
 */
async function resolverLasHoras(
  supabase: SupabaseLike,
  a: {
    planId: string;
    weekStart: string;
    sesiones: EntradaDePoner["sesiones"];
    horasDeReferencia: number | null;
    cicloDeQuienManda: number | null;
    descarga: boolean;
    loadWeeksInBlock: number;
    carreras: readonly CarreraMapa[];
  },
): Promise<HorasDeLaSemana | null> {
  try {
    const { data, error } = await supabase
      .from("periodizations")
      .select("start_date, end_date, recovery_cycle_weeks_override")
      .eq("id", a.planId)
      .maybeSingle();
    const plan = data as { start_date: string; end_date: string; recovery_cycle_weeks_override: number | null } | null;
    if (error || !plan) return null;
    const est = await leerEstructuraGuardada(supabase, { id: a.planId, start_date: plan.start_date, end_date: plan.end_date }, async () => ({
      porSemana: new Map<string, number>(),
      error: null,
    }));
    if (!est.ok) return null;
    return horasDeLaSemana({
      sesiones: a.sesiones,
      guardado: est.data.guardado,
      weekStart: a.weekStart,
      horasDeReferencia: a.horasDeReferencia,
      ciclo: plan.recovery_cycle_weeks_override ?? a.cicloDeQuienManda,
      descarga: a.descarga,
      loadWeeksInBlock: a.loadWeeksInBlock,
      carreras: a.carreras,
    });
  } catch {
    return null;
  }
}

function eleccionesAMapa(e: PeticionDePoner["elecciones"]): Map<string, number> {
  const out = new Map<string, number>();
  for (const x of (e ?? []).slice(0, 80)) {
    if (x && typeof x.sesionId === "string" && Number.isInteger(x.workoutId) && x.workoutId > 0) out.set(x.sesionId, x.workoutId);
  }
  return out;
}

async function cargar(supabase: SupabaseLike, p: PeticionDePoner): Promise<Resultado<Cargado>> {
  // 1. La semana, su bloque y de quién es el plan.
  const { data: micro, error: mErr } = await supabase
    .from("microcycles")
    .select("id, week_start, mesocycle_id, mesocycles ( periodization_id, periodizations ( athlete_id, group_id ) )")
    .eq("id", p.microcycleId)
    .maybeSingle();
  if (mErr) return { ok: false, error: "No he podido leer la semana." };
  const m = micro as {
    id: string;
    week_start: string;
    mesocycle_id: string;
    mesocycles: Embed<{ periodization_id: string; periodizations: Embed<{ athlete_id: string | null; group_id: string | null }> }>;
  } | null;
  const meso = pick(m?.mesocycles);
  if (!m || !meso || meso.periodization_id !== p.planId || m.mesocycle_id !== p.mesocicloId) {
    return { ok: false, error: MSG_NO_ES_DEL_PLAN };
  }
  const plan = pick(meso.periodizations);
  const grupoId = plan?.group_id ?? null;
  const atletaId = plan?.athlete_id ?? null;
  const destino: DestinoDePoner = grupoId ? "grupo" : "atleta";
  if (destino === "atleta" && !atletaId) return { ok: false, error: "No encuentro el atleta del plan." };

  // 2. Su mini semana (propia): sin ella no hay nada que poner.
  const mini = await leerMiniSemanaDelMesociclo(supabase, p.mesocicloId);
  if (!mini.ok) return { ok: false, error: "No he podido leer la mini semana del bloque." };
  if (!mini.miniSemana) return { ok: false, error: MSG_SIN_MINI_SEMANA };
  if (mini.miniSemana.sesiones.length === 0) return { ok: false, error: MSG_MINI_SEMANA_VACIA };

  // 3. Su sitio en el bloque — el cálculo de «Duplicar» —, sin pasos desde la
  //    base: el peldaño es el de la semana del bloque, como en el «＋».
  const estructura = await cargarEstructuraDelPlan(supabase, p.planId);
  if (!estructura) return { ok: false, error: "No he podido situar la semana en su bloque." };
  const sitio = estructura.destino(m.id, m.week_start);
  if (!sitio) return { ok: false, error: "No he podido situar la semana en su bloque." };
  const semana = { deload: sitio.deload, phase: sitio.phase, loadWeeksInBlock: sitio.loadWeeksInBlock, weekInBlock: sitio.weekInBlock };

  // 4. Catálogo, traducciones, niveles y lo ya puesto, en paralelo.
  const [index, t] = await Promise.all([cargarIndiceDelCatalogo(supabase), cargarTraducciones(supabase)]);
  if (index.length === 0) return { ok: false, error: "No he podido leer tu biblioteca." };
  const zonaIdPorCodigo = new Map<string, number>();
  for (const r of index) {
    const dc = t.discCodigoPorId.get(r.disciplineId);
    if (dc && r.zoneCode) zonaIdPorCodigo.set(`${dc}|${r.zoneCode}`, r.zoneId);
  }

  let niveles: Partial<Record<string, number>> = {};
  let diasEntrenables: number[] | null = null;
  let diasDePiscina: number[] | null = null;
  let reserva: EntradaDePoner["reserva"] = null;
  let yaPuesto: EntradaDePoner["yaPuesto"] = [];
  let horasDeReferencia: number | null = null;
  let cicloDeQuienManda: number | null = null;
  let lesion: EntradaDePoner["lesion"];

  if (destino === "atleta") {
    const [nv, ath, pert, restr, asig] = await Promise.all([
      nivelesDeAtletas(supabase, [atletaId!], t),
      supabase.from("athletes").select("available_days").eq("id", atletaId!).maybeSingle(),
      fetchPertenencia(supabase, atletaId),
      loadEngineConstraints(supabase, atletaId!),
      supabase
        .from("workout_assignments")
        .select(
          "id, scheduled_date, workout_id, session_id, custom_description, workout_sessions!workout_assignments_session_id_fkey ( disciplines ( code ) )",
        )
        .eq("microcycle_id", m.id),
    ]);
    if (ath.error) return { ok: false, error: "No he podido leer los días del atleta." };
    if (asig.error) return { ok: false, error: "No he podido leer lo que ya hay puesto." };
    // La piscina viene de su ficha: no leerla NO es «sin restricciones».
    if (restr.status === "unknown") return { ok: false, error: "No he podido leer la ficha del atleta." };
    niveles = nv.get(atletaId!) ?? {};
    // Sus horas por defecto (grupo → ficha): fail-soft, la ficha se lee aparte para no tumbar lo demás.
    try {
      const f = await supabase.from("athletes").select("weekly_hours_target").eq("id", atletaId!).maybeSingle();
      const h = (f.data as { weekly_hours_target: unknown } | null)?.weekly_hours_target;
      horasDeReferencia = horasDelAtleta(typeof h === "string" ? Number(h) : (h as number | null | undefined), pert).horas;
      cicloDeQuienManda = pert?.grupo.recovery_cycle_weeks ?? null;
    } catch {
      horasDeReferencia = null;
    }
    const dias = diasDelAtleta((ath.data as { available_days: number[] | null } | null)?.available_days, pert).dias;
    diasEntrenables = dias ? dias.filter((d) => d >= 1 && d <= 7) : null;
    diasDePiscina = restr.status === "ok" ? (restr.constraints.poolDays ?? null) : null;
    const reservas = await cargarReservasDeCarrera(
      supabase,
      atletaId,
      p.planId,
      estructura.semanas.map((s) => ({ id: s.id, week_start: s.week_start })),
    );
    reserva = reservas.get(m.id) ?? null;
    // Sus lesiones (L3): lo que se pone pasa por `adaptarPorLesion` con la etapa de esa fecha.
    const les = await entradaDeLesionDelAtleta(supabase, {
      athleteId: atletaId!,
      planId: p.planId,
      semanas: [{ weekStart: m.week_start, mesocycleId: m.mesocycle_id }],
      index,
      hoy: p.hoy ?? todayIso(),
      decisiones: mapaDeDecisionesPorLesion(p.porLesion),
      niveles,
      diasDePiscina,
    });
    if (!les.ok) return { ok: false, error: les.error };
    lesion = les.entrada ?? undefined;
    const bloquePorWorkout = new Map(index.map((r) => [r.workoutId, r] as const));
    yaPuesto = ((asig.data ?? []) as Array<{
      scheduled_date: string;
      workout_id: number | null;
      session_id: string | null;
      custom_description: string | null;
      workout_sessions?: unknown;
    }>).map((a) => ({
      dia: dayOffsetInWeek(m.week_start, a.scheduled_date) + 1,
      disciplina: situarFila(a, bloquePorWorkout, t).disciplina,
    }));
  } else {
    const [miembros, grupo, huecos] = await Promise.all([
      supabase.from("athlete_group_members").select("athlete_id").eq("group_id", grupoId!),
      supabase.from("athlete_groups").select("available_days").eq("id", grupoId!).maybeSingle(),
      leerHuecosDelGrupo(supabase, (q) => q.eq("microcycle_id", m.id).is("borrado_en", null)),
    ]);
    if (miembros.error) return { ok: false, error: "No he podido leer los atletas del grupo." };
    if (grupo.error) return { ok: false, error: "No he podido leer los días del grupo." };
    if (huecos.error) return { ok: false, error: "No he podido leer los huecos del grupo." };
    // El nivel de referencia del grupo (la mediana de los suyos, como el «＋» del grupo).
    const ids = ((miembros.data ?? []) as Array<{ athlete_id: string }>).map((x) => x.athlete_id);
    const porAtleta = await nivelesDeAtletas(supabase, ids, t);
    const porDisciplina = new Map<string, number[]>();
    for (const nv of porAtleta.values()) {
      for (const [dc, n] of Object.entries(nv)) if (typeof n === "number") porDisciplina.set(dc, [...(porDisciplina.get(dc) ?? []), n]);
    }
    for (const d of ["natacion", "ciclismo", "carrera"]) niveles[d] = nivelDeReferencia(porDisciplina.get(d) ?? []);
    try {
      const g = await supabase.from("athlete_groups").select("weekly_hours_target, recovery_cycle_weeks").eq("id", grupoId!).maybeSingle();
      const gd = g.data as { weekly_hours_target: unknown; recovery_cycle_weeks: number | null } | null;
      const h = typeof gd?.weekly_hours_target === "string" ? Number(gd.weekly_hours_target) : (gd?.weekly_hours_target as number | null | undefined);
      horasDeReferencia = h != null && Number.isFinite(h) && h > 0 ? h : null;
      cicloDeQuienManda = gd?.recovery_cycle_weeks ?? null;
    } catch {
      horasDeReferencia = null;
    }
    const dias = (grupo.data as { available_days: number[] | null } | null)?.available_days;
    diasEntrenables = Array.isArray(dias) && dias.length > 0 ? dias.filter((d) => d >= 1 && d <= 7) : null;
    const semanaPorId = new Map(estructura.semanas.map((s) => [s.id, s.week_start] as const));
    yaPuesto = ((huecos.data ?? []) as Parameters<typeof aHueco>[0][])
      .map((r) => aHueco(r, semanaPorId))
      .filter((h): h is NonNullable<ReturnType<typeof aHueco>> => h != null)
      .map((h) => ({ dia: h.dia, disciplina: h.disciplina }));
  }

  const horas = await resolverLasHoras(supabase, {
    planId: p.planId,
    weekStart: m.week_start,
    sesiones: mini.miniSemana.sesiones,
    horasDeReferencia,
    cicloDeQuienManda,
    descarga: sitio.deload,
    loadWeeksInBlock: sitio.loadWeeksInBlock,
    carreras: await resolverLasCarreras(supabase, { destino, atletaId, grupoId }),
  });
  const entrada: EntradaDePoner = {
    sesiones: mini.miniSemana.sesiones,
    weekStart: m.week_start,
    semana,
    hoy: p.hoy ?? todayIso(),
    diasEntrenables,
    diasDePiscina,
    reserva,
    yaPuesto,
    catalogo: {
      index,
      disciplinaIdPorCodigo: t.discIdPorCodigo,
      zonaIdPorCodigo,
      nivelIdPorN: t.levelIdByN,
      nivelNPorId: t.nByLevelId,
    },
    niveles,
    elecciones: eleccionesAMapa(p.elecciones),
    repetir: p.repetir === true,
    ...(lesion ? { lesion } : {}),
    // Las que fijó él mandan; el resto, lo que reparte el mapa. Sin horas resueltas, como antes.
    ...(horas ? { duracionDe: (s: EntradaDePoner["sesiones"][number]) => horas.duracionPorSesion.get(s.id) ?? s.duracionS } : {}),
  };
  return { ok: true, data: { destino, atletaId, planId: p.planId, entrada, index, traducciones: t, semanaDelBloque: sitio.weekInBlock, esDescarga: sitio.deload, horas } };
}

/** Lo enseñado, resumido en una cadena: si cambia, lo escrito no sería lo prometido. */
export function firmaDeLasLineas(lineas: readonly LineaDePoner[]): string {
  return lineas.map((l) => `${l.sesionId}:${l.estado}:${l.workoutId ?? ""}:${l.duracionS ?? ""}:${firmaPorLesion(l.porLesion)}`).join("|");
}

/* -------------------------------------------------------------------------- */
/* El resumen (no escribe)                                                     */
/* -------------------------------------------------------------------------- */

export interface PrevisualizacionDePoner {
  destino: DestinoDePoner;
  microcycleId: string;
  weekStart: string;
  semanaDelBloque: number;
  esDescarga: boolean;
  lineas: LineaDePoner[];
  /** Las que se ponen, en la forma de la `TablaDePeldanos` de «Duplicar». */
  proyeccion: LineaDeProyeccion[];
  escaleras: EscalerasParaElegir;
  resumen: ResumenDePoner;
  /** Lo que la semana pasa (`excesoS`) o deja (`holguraS`) respecto al mapa, en segundos; `null` = sin horas resueltas. */
  horas: { excesoS: number; holguraS: number } | null;
  /** Se manda de vuelta al poner: lo escrito es lo enseñado. */
  firma: string;
  /** Las sesiones que cambia su lesión (sesión tipo → lo que se enseña). */
  porLesion: Record<string, VistaPorLesion>;
}

export async function previsualizarPonerLaSemana(
  supabase: SupabaseLike,
  p: PeticionDePoner,
): Promise<Resultado<PrevisualizacionDePoner>> {
  const c = await cargar(supabase, p);
  if (!c.ok) return c;
  const { entrada, index, destino } = c.data;
  const lineas = planDePonerLaSemana(entrada);

  const aPoner = lineas.filter((l) => l.estado === "poner" && l.workoutId != null);
  const detalle = await cargarEscalerasParaElegir(
    supabase,
    aPoner.map((l) => escaleraDelNivel(index, l.workoutId!)),
    aPoner.map((l) => l.workoutId!),
  );
  if (!detalle.ok) return detalle;
  const conLesion = lineas.filter((l) => l.porLesion);
  const titulos = conLesion.length > 0 ? await titulosDeEntrenos(supabase, idsDeEntrenosPorLesion(conLesion.map((l) => l.porLesion!))) : new Map<number, string>();
  const nombre = (id: number | null, t: string | null) => (id != null ? (titulos.get(id) ?? detalle.data.textos.get(id) ?? null) : t);
  const porLesion: Record<string, VistaPorLesion> = {};
  for (const l of conLesion) {
    const x = l.porLesion!;
    porLesion[l.sesionId] = vistaPorLesion(x.ajuste, x.decision, x.elegida, x.resultado, nombre);
  }
  const proyeccion: LineaDeProyeccion[] = aPoner.map((l) => ({
    sourceId: l.sesionId,
    fecha: l.fecha,
    motivo: l.motivoDelPeldano ?? "base",
    workoutId: l.workoutId,
    escalera: l.claveEscalera && detalle.data.escaleras[l.claveEscalera] ? l.claveEscalera : null,
    titulo: detalle.data.textos.get(l.workoutId!) || l.texto,
  }));
  return {
    ok: true,
    data: {
      destino,
      microcycleId: p.microcycleId,
      weekStart: entrada.weekStart,
      semanaDelBloque: c.data.semanaDelBloque,
      esDescarga: c.data.esDescarga,
      lineas,
      proyeccion,
      escaleras: detalle.data.escaleras,
      resumen: resumenDePoner(lineas),
      horas: c.data.horas ? { excesoS: c.data.horas.excesoS, holguraS: c.data.horas.holguraS } : null,
      firma: firmaDeLasLineas(lineas),
      porLesion,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Poner                                                                       */
/* -------------------------------------------------------------------------- */

export interface SemanaPuesta {
  destino: DestinoDePoner;
  /** Ids de lo escrito: asignaciones (atleta) o huecos (grupo), para «Deshacer». */
  ids: string[];
  /** Los ajustes por lesión registrados (atleta), para que «Deshacer» los dé por deshechos. */
  ajustes?: string[];
  puestas: number;
  /** Huecos sin entreno que se han escrito (solo el grupo). */
  intenciones: number;
  /** Sin entreno en el atleta: no se escribe, queda en el resumen. */
  intencionesSinEscribir: number;
  omitidas: number;
  resumen: ResumenDePoner;
}

export async function ponerLaSemana(
  supabase: SupabaseLike,
  p: PeticionDePoner & { firma: string },
): Promise<Resultado<SemanaPuesta>> {
  const c = await cargar(supabase, p);
  if (!c.ok) return c;
  const lineas = planDePonerLaSemana(c.data.entrada);
  // Lo prometido es lo escrito: si la semana o la biblioteca se movieron, se vuelve a revisar.
  if (firmaDeLasLineas(lineas) !== p.firma) return { ok: false, error: MSG_HA_CAMBIADO };

  const resumen = resumenDePoner(lineas);
  const aPoner = lineas.filter((l) => l.estado === "poner" && l.workoutId != null);
  const intenciones = lineas.filter((l) => l.estado === "intencion");
  const base = { destino: c.data.destino, omitidas: resumen.omitidas, resumen };

  if (c.data.destino === "atleta") {
    // Por lesión (L3): lo que él decidió; lo que está por decidir o se quita no se escribe.
    const seEscriben = aPoner.flatMap((l) => {
      const r = l.porLesion ? l.porLesion.resultado : null;
      if (l.porLesion && (!r || r.tipo === "quitar")) return [];
      const workoutId = r && r.tipo === "poner" ? r.workoutId : l.workoutId;
      if (workoutId == null) return [];
      return [{ l, workoutId, duracionS: r && r.tipo === "poner" ? r.duracionS : l.duracionS }];
    });
    const quitadasPorLesion = aPoner.filter((l) => l.porLesion?.resultado?.tipo === "quitar");
    let ids: string[] = [];
    if (seEscriben.length > 0) {
      const filas = seEscriben.map((x) => ({
        microcycle_id: p.microcycleId,
        scheduled_date: x.l.fecha,
        workout_id: x.workoutId,
        planned_duration_s: x.duracionS,
        // Autoría directa del coach: la protege de «Rellenar foto» / «Regenerar».
        is_manual_override: true,
      }));
      const { data, error } = await supabase.from("workout_assignments").insert(filas).select("id");
      if (error || !data) {
        console.error("[ponerLaSemana] insertar asignaciones", error);
        return { ok: false, error: "No he podido poner la semana." };
      }
      ids = (data as Array<{ id: string }>).map((r) => r.id);
    }
    // Su registro (para «Devolver» al alta): las adaptadas con su fila, y las quitadas.
    const atletaId = c.data.atletaId!;
    const registros = [
      ...seEscriben.flatMap((x, i) =>
        x.l.porLesion ? [registroDeLinea(x.l.porLesion, { athleteId: atletaId, fecha: x.l.fecha, assignmentId: ids[i] ?? null, microcycleId: p.microcycleId })] : [],
      ),
      ...quitadasPorLesion.map((l) => registroDeLinea(l.porLesion!, { athleteId: atletaId, fecha: l.fecha, assignmentId: null, microcycleId: p.microcycleId })),
    ].filter((r): r is NonNullable<typeof r> => r != null);
    const ajustes = await registrarAjustes(supabase, registros);
    return { ok: true, data: { ...base, ids, ajustes, puestas: ids.length, intenciones: 0, intencionesSinEscribir: intenciones.length } };
  }

  // El grupo: hueco a hueco, en el orden de la mini semana (`ponerHueco` da el
  // `orden` por lo que ya hay ese día). Si uno falla, se quitan los puestos.
  const ids: string[] = [];
  // El catálogo ya está leído: se pasa a cada hueco en vez de releerlo diez veces.
  const catalogo = { index: c.data.index, traducciones: c.data.traducciones };
  for (const l of lineas.filter((x) => x.estado === "poner" || x.estado === "intencion")) {
    const r =
      l.estado === "poner"
        ? await ponerHueco(supabase, {
            planId: p.planId,
            microcycleId: p.microcycleId,
            dia: l.dia,
            workoutId: l.workoutId,
            duracionPedidaS: l.duracionS,
            // El tipo de su sesión tipo: se guarda en el hueco (gestión de lesiones, decisión 7).
            tipoSesion: l.tipo,
            catalogo,
          })
        : await ponerHueco(supabase, {
            planId: p.planId,
            microcycleId: p.microcycleId,
            dia: l.dia,
            titulo: l.texto,
            disciplina: l.disciplina,
            tipoSesion: l.tipo,
          });
    if (!r.ok) {
      for (const id of ids) await quitarHueco(supabase, id);
      return { ok: false, error: r.error };
    }
    ids.push(r.data.id);
  }
  return {
    ok: true,
    data: { ...base, ids, puestas: aPoner.length, intenciones: intenciones.length, intencionesSinEscribir: 0 },
  };
}

/* -------------------------------------------------------------------------- */
/* Deshacer                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Quita lo que acaba de poner: las asignaciones (solo si siguen planificadas —
 * lo que el atleta ya hizo se queda) o los huecos (borrado en blando).
 */
export async function deshacerPonerLaSemana(
  supabase: SupabaseLike,
  args: { destino: DestinoDePoner; ids: readonly string[]; ajustes?: readonly string[] },
): Promise<Resultado<{ quitadas: number }>> {
  await marcarAjustesDeshechos(supabase, args.ajustes ?? []);
  if (args.ids.length === 0) return { ok: true, data: { quitadas: 0 } };
  if (args.destino === "atleta") {
    const { data, error } = await supabase
      .from("workout_assignments")
      .delete()
      .in("id", [...args.ids])
      .eq("status", "planned")
      .select("id");
    if (error) return { ok: false, error: "No he podido deshacerlo." };
    return { ok: true, data: { quitadas: (data ?? []).length } };
  }
  let quitadas = 0;
  for (const id of args.ids) {
    const r = await quitarHueco(supabase, id);
    if (!r.ok) return { ok: false, error: r.error };
    quitadas += 1;
  }
  return { ok: true, data: { quitadas } };
}
