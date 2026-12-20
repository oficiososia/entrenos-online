/**
 * duplicar-semanas.ts — «Duplicar semana» a UNA o a VARIAS semanas seguidas,
 * con «Progresar los entrenos» por bloque y sin borrar nunca lo del
 * entrenador sin que lo pida dos veces.
 *
 * Lo llama la server action `duplicateMicrocycleAssignments`
 * (app/(app)/periodization/actions.ts), que solo resuelve la sesión y
 * revalida; aquí vive todo lo demás, con el cliente inyectado para poder
 * probarlo sin BD. El resumen previo (`previsualizarDuplicado`) repite las
 * MISMAS guardas y la MISMA proyección, para que lo prometido sea lo escrito.
 *
 * ── LO QUE CAMBIA RESPECTO DE «UNA SEMANA CADA VEZ» ─────────────────────────
 *  1. VARIAS SEMANAS DE UNA VEZ. El entrenador planifica copiando una semana y
 *     pegándola varias veces seguidas; antes eran N diálogos. Ahora el destino
 *     es una lista (las N semanas que siguen a la primera elegida).
 *  2. PROGRESIÓN QUE REINICIA POR BLOQUE. Con «Progresar», dentro del bloque
 *     de la semana base semana+1 sube 1 peldaño, semana+2 sube 2…; al entrar
 *     en un bloque NUEVO se vuelve al peldaño que puso ÉL y se sube desde ahí
 *     (decisión del entrenador, 12-oct-2026; `pasosRelativosDesdeLaBase`,
 *     duplicate-week.ts). Los peldaños se recorren en SU orden de la
 *     biblioteca, no por dureza (decisión del 15-oct; progresion-por-orden.ts):
 *     al final de su escalera se repite el último y la descarga baja uno.
 *     Una semana de ENTRADA (17-oct: `microcycle_type = 'ENTRADA'`, la primera
 *     del ciclo siguiente, carga suave puesta a mano en el mapa) reinicia como
 *     un bloque nuevo: en ella el peldaño base (k = 0), las de carga
 *     siguientes cuentan desde ella y sus elecciones anteriores no pasan.
 *  2b. EL BLOQUE SE MOLDEA EN EL RESUMEN. Cada semana × sesión se puede cambiar
 *     por otro peldaño SUYO de ese nivel (`elecciones`); su elección manda en
 *     esa casilla y las semanas de carga siguientes del bloque siguen desde
 *     ella. El pegado y el resumen proyectan con la MISMA función
 *     (`proyectarDestinos`), así que lo que se enseña es lo que se escribe.
 *  3. «REEMPLAZAR» YA NO BORRA LO SUYO SIN AVISAR. Una semana destino con algo
 *     que puso él (`semanas-del-entrenador.ts`: `is_manual_override`, salvo la
 *     fuerza que siembra el motor) se SALTA con «Reemplazar» y se dice cuál.
 *     Borrar también lo suyo es otra opción, `reemplazarLoMio`, que la pantalla
 *     solo envía tras una confirmación explícita. Sin «Reemplazar» se añade
 *     encima como siempre (no borra nada) y se cuenta lo que ya había.
 *
 * ── LO QUE NO CAMBIA ────────────────────────────────────────────────────────
 * Mapeo por día de semana (`buildDuplicatedAssignmentRows`), guarda del pasado
 * (semana vivida = no se toca; en la semana en curso solo desde hoy), la fuerza
 * re-dosificada con sus ejercicios, el reintento sin columnas nuevas (42703) y
 * `is_manual_override: true` en lo pegado: es autoría suya.
 */

import { isWeekLived } from "./plan-temporal-state";
import { todayIso } from "./utils";
import {
  MAX_SEMANAS_DUPLICAR,
  buildDuplicatedAssignmentRows,
  mapDateToTargetWeek,
  pasosRelativosDesdeLaBase,
  type CopyableAssignmentFields,
  type DuplicatedAssignmentRow,
  type SemanaDelPlanParaDuplicar,
} from "./duplicate-week";
import { assignmentNaturalKey, correlateInsertedRows } from "./clone-periodization";
import {
  loadCatalogIndex,
  mesocycleWeekPositions,
} from "./assign-catalog-workouts";
import type { CatalogBlockRow } from "./resolve-catalog-workout";
import { resolveDeloadByMicrocycle } from "./deload-by-microcycle";
import { planPhaseFromTrainingPhaseCode } from "./discipline-volume";
import {
  aplicarProyeccion,
  pasosDesdeElAncla,
  proyectarSemana,
  redosificarFuerza,
  opcionesDePasoDeFuerzaDeLaSemana,
  type OpcionesDePasoDeFuerza,
  tituloDeDosisDeFuerza,
  type EscalerasParaElegir,
  type ItemDeFuerza,
  type LineaDeProyeccion,
  type ProyeccionDeFila,
  type RegimenDeEjercicio,
  type ResumenPrevioDeProyeccion,
  type SemanaDestino,
} from "./proyectar-semana";
import { claveDelNivel, escaleraDelNivel, type DesdeSuEleccion } from "./progresion-por-orden";
import { isStrengthDoseTitle } from "./strength-volume";
import { cargarSemanasDelEntrenador } from "./semanas-del-entrenador";
import { isMissingColumnError } from "@/lib/errores-de-esquema";
import { cargarEscalerasParaElegir } from "./escaleras-para-elegir";
import { esSemanaDeEntrada } from "./microcycle-type-factors";
import { claveDeCopia, filasConLesion, lineasDeLasCopias } from "./duplicar-por-lesion";
import { entradaDeLesionDelAtleta, registrarAjustes } from "@/lib/athletes/lesiones/lesiones-para-adaptar-queries";
import {
  idsDeEntrenosPorLesion,
  mapaDeDecisionesPorLesion,
  registroDeLinea,
  vistaPorLesion,
  type DecisionPorLesion,
  type EntradaDeLesion,
  type LineaPorLesion,
  type VistaPorLesion,
} from "@/lib/athletes/lesiones/por-lesion";
import { titulosDeEntrenos } from "@/lib/grupos/plan-del-grupo-queries";

export interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

/** Tope de semanas por pegado (el único, en duplicate-week.ts). */
export { MAX_SEMANAS_DUPLICAR };

/**
 * Una elección suya en el selector del resumen: en ESA semana destino, para ESA
 * fila de la semana base, ESE peldaño. Solo vale un peldaño de SU nivel; otro
 * id se ignora y decide la regla (que es lo que el resumen enseña). La MISMA
 * para el duplicado del grupo (lib/grupos/duplicar-huecos.ts), donde la fila
 * origen es un hueco: la tabla que la produce es una (`TablaDePeldanos`).
 */
export interface EleccionDeSesion {
  /** `microcycles.id` de la semana destino. */
  semana: string;
  /** La fila ORIGEN: `workout_assignments.id` (atleta) o `group_plan_slots.id` (grupo). */
  origen: string;
  workoutId: number;
}

/** Tope de elecciones por petición: doce semanas de una semana muy llena. */
const MAX_ELECCIONES = MAX_SEMANAS_DUPLICAR * 40;

/** El pegado no escribe lo que el resumen no enseñó. */
export const MSG_BIBLIOTECA_CAMBIADA = "La biblioteca ha cambiado, vuelve a revisar.";

/**
 * ¿Cada elección es todavía un peldaño del NIVEL de su fila origen? Lo comprueba
 * el pegado contra el índice que acaba de leer: el diálogo le manda todas las
 * casillas que enseñó, y una que ya no está en su nivel (o una fila origen que
 * ya no está) quiere decir que lo prometido ya no es lo que se escribiría. PURA.
 */
export function eleccionesSiguenEnSuNivel(
  elecciones: ReadonlyMap<string, ReadonlyMap<string, number>>,
  filasOrigen: readonly Pick<CopyableAssignmentFields, "id" | "workout_id">[],
  index: readonly CatalogBlockRow[],
): boolean {
  const filaPorId = new Map(filasOrigen.map((f) => [f.id, f] as const));
  for (const porFila of elecciones.values()) {
    for (const [origenId, workoutId] of porFila) {
      const fila = filaPorId.get(origenId);
      if (!fila || fila.workout_id == null) return false;
      if (!escaleraDelNivel(index, fila.workout_id).some((r) => r.workoutId === workoutId)) return false;
    }
  }
  return true;
}

/**
 * Las elecciones por semana destino y, dentro, por fila origen. Lo malformado
 * se descarta. La usan los dos duplicados (atleta y grupo).
 */
export function eleccionesPorSemana(
  elecciones: readonly EleccionDeSesion[] | undefined,
): Map<string, Map<string, number>> {
  const out = new Map<string, Map<string, number>>();
  for (const e of (elecciones ?? []).slice(0, MAX_ELECCIONES)) {
    if (
      !e ||
      typeof e.semana !== "string" ||
      typeof e.origen !== "string" ||
      !Number.isInteger(e.workoutId) ||
      e.workoutId <= 0
    ) {
      continue;
    }
    const porFila = out.get(e.semana) ?? new Map<string, number>();
    porFila.set(e.origen, e.workoutId);
    out.set(e.semana, porFila);
  }
  return out;
}

export interface OpcionesDuplicado {
  /** Borrar antes lo planificado del destino (desde hoy). */
  replace?: boolean;
  /** Cada copia avanza al peldaño que le toca a su semana (reinicia por bloque). */
  progresar?: boolean;
  /** Con `progresar`: lo que eligió él en el resumen, semana × sesión. */
  elecciones?: readonly EleccionDeSesion[];
  /**
   * Con `replace`, borrar TAMBIÉN lo que puso él. La pantalla solo lo envía
   * tras una confirmación explícita. Sin esto, sus semanas se saltan.
   */
  reemplazarLoMio?: boolean;
  /** «Hoy» `YYYY-MM-DD`, SOLO para tests. En producción, `todayIso()`. */
  today?: string;
  /** Lo que decidió en las copias «por lesión» (`claveDeCopia` → decisión). */
  porLesion?: Readonly<Record<string, DecisionPorLesion>>;
}

export type EstadoSemanaDuplicada =
  /** Se pegó (puede que 0 filas si todas caían en días ya vividos). */
  | "copiada"
  /** Tenía entrenos suyos y se pidió «Reemplazar» sin «también lo mío». */
  | "saltada_tuya"
  /** Ya pasó: historia, no plan. */
  | "saltada_vivida";

export interface InformeSemanaDuplicada {
  microcycleId: string;
  weekStart: string;
  estado: EstadoSemanaDuplicada;
  copiados: number;
  progresados: number;
  /** Filas planificadas que se borraron antes de pegar. */
  borrados: number;
  /** De esas, cuántas eran SUYAS (solo con `reemplazarLoMio`). */
  borradosTuyos: number;
  /** Sin «Reemplazar»: filas que ya había y se quedan (lo pegado se suma). */
  yaHabia: number;
}

export interface ResultadoDuplicado {
  periodizationId: string;
  copied: number;
  progresados: number;
  ejerciciosDeFuerza: number;
  semanas: InformeSemanaDuplicada[];
}

export type Resultado<T> = { ok: true; data: T } | { ok: false; error: string };

const MSG_VIVIDA =
  "Esa semana ya pasó: no se puede sobrescribir lo que el atleta ya ha vivido. Duplica sobre una semana en curso o futura.";

/* -------------------------------------------------------------------------- */
/* Lecturas compartidas por el pegado y el resumen previo                      */
/* -------------------------------------------------------------------------- */

interface SemanaLeida {
  id: string;
  week_start: string;
  periodization_id: string | null;
  mesocycle_id?: string | null;
}

/** Normaliza el destino: lista sin repetidos, sin la origen, con tope. */
function normalizarDestinos(
  sourceId: string,
  destinos: string | readonly string[],
): Resultado<string[]> {
  const lista = [...new Set(typeof destinos === "string" ? [destinos] : destinos)].filter(
    (d) => typeof d === "string" && d.length > 0,
  );
  if (lista.length === 0) return { ok: false, error: "Elige al menos una semana destino." };
  if (lista.includes(sourceId)) {
    return { ok: false, error: "Elige una semana destino distinta de la semana origen." };
  }
  if (lista.length > MAX_SEMANAS_DUPLICAR) {
    return {
      ok: false,
      error: `Como mucho ${MAX_SEMANAS_DUPLICAR} semanas de una vez.`,
    };
  }
  return { ok: true, data: lista };
}

/**
 * Lee origen y destinos y comprueba que son del MISMO plan. RLS ya oculta lo
 * ajeno (si falta alguno, «no encontrada»); que caigan en la misma
 * periodización no lo cubre RLS y se comprueba aquí.
 */
async function leerSemanas(
  supabase: SupabaseLike,
  sourceId: string,
  destinos: readonly string[],
): Promise<Resultado<{ source: SemanaLeida; targets: SemanaLeida[]; periodizationId: string }>> {
  const { data, error } = await supabase
    .from("microcycles")
    .select("id, week_start, mesocycle_id, mesocycles ( periodization_id )")
    .in("id", [sourceId, ...destinos]);
  if (error) {
    console.error("[duplicarSemanas] leer microcycles", error);
    return { ok: false, error: "No hemos podido leer las semanas." };
  }
  const filas = ((data ?? []) as Array<{
    id: string;
    week_start: string;
    mesocycle_id?: string | null;
    mesocycles: { periodization_id: string } | null;
  }>).map((r) => ({
    id: r.id,
    week_start: r.week_start,
    periodization_id: r.mesocycles?.periodization_id ?? null,
    mesocycle_id: r.mesocycle_id ?? null,
  }));
  const source = filas.find((r) => r.id === sourceId);
  const targets = destinos.map((d) => filas.find((r) => r.id === d));
  if (!source || targets.some((t) => t == null)) {
    return { ok: false, error: "Semana origen o destino no encontrada." };
  }
  const periodizationId = source.periodization_id;
  if (!periodizationId || targets.some((t) => t!.periodization_id !== periodizationId)) {
    return { ok: false, error: "Origen y destino deben pertenecer a la misma periodización." };
  }
  return {
    ok: true,
    data: {
      source,
      targets: (targets as SemanaLeida[]).sort((a, b) => a.week_start.localeCompare(b.week_start)),
      periodizationId,
    },
  };
}

/**
 * La ESTRUCTURA del plan que hace falta para proyectar: posición de cada
 * semana en su bloque, si es descarga y su fase — con el mismo criterio que
 * el motor (tipo persistido; si es NULL, el derivado por
 * `resolveWeekPlansByMicrocycle`). Una sola lectura para todos los destinos.
 * `null` si el plan no se puede leer: el caller no escribe a ciegas.
 */
export async function cargarEstructuraDelPlan(
  supabase: SupabaseLike,
  periodizationId: string,
): Promise<{
  semanas: SemanaDelPlanParaDuplicar[];
  destino: (targetId: string, sourceWeekStart: string) => SemanaDestino | null;
} | null> {
  const { data: mesoRows } = await supabase
    .from("mesocycles")
    .select("id, phase_id")
    .eq("periodization_id", periodizationId);
  const mesos = (mesoRows ?? []) as Array<{ id: string; phase_id: number }>;
  if (mesos.length === 0) return null;

  const { data: microRows } = await supabase
    .from("microcycles")
    .select("id, mesocycle_id, week_start, microcycle_type")
    .in(
      "mesocycle_id",
      mesos.map((m) => m.id),
    );
  const micros = (microRows ?? []) as Array<{
    id: string;
    mesocycle_id: string;
    week_start: string;
    microcycle_type: string | null;
  }>;
  if (micros.length === 0) return null;

  const { data: phaseRows } = await supabase.from("training_phases").select("id, code");
  const phaseCodeById = new Map<number, string>(
    ((phaseRows ?? []) as Array<{ id: number; code: string }>).map((p) => [p.id, p.code]),
  );
  const phaseByMeso = new Map(
    mesos.map((m) => [m.id, phaseCodeById.get(m.phase_id) ?? "base"] as const),
  );

  const deloadByMicro = await resolveDeloadByMicrocycle(
    supabase,
    periodizationId,
    mesos.map((m) => ({ id: m.id, phaseCode: phaseByMeso.get(m.id) })),
    micros,
    "duplicarSemanas",
  );

  const posiciones = mesocycleWeekPositions(micros, deloadByMicro);
  const semanas: SemanaDelPlanParaDuplicar[] = micros
    .map((m) => ({
      id: m.id,
      week_start: m.week_start,
      mesocycle_id: m.mesocycle_id,
      deload: deloadByMicro.get(m.id) === true,
      entrada: esSemanaDeEntrada(m.microcycle_type),
    }))
    .sort((a, b) => a.week_start.localeCompare(b.week_start));
  const microById = new Map(micros.map((m) => [m.id, m] as const));

  return {
    semanas,
    destino: (targetId, sourceWeekStart) => {
      const target = microById.get(targetId);
      const pos = posiciones.get(targetId);
      if (!target || !pos) return null;
      return {
        deload: deloadByMicro.get(targetId) === true,
        phase: planPhaseFromTrainingPhaseCode(phaseByMeso.get(target.mesocycle_id)),
        loadWeeksInBlock: pos.loadWeeks,
        weekInBlock: pos.weekInBlock,
        weeksInBlock: pos.weeksInBlock,
        pasosDesdeLaBase: pasosRelativosDesdeLaBase(semanas, sourceWeekStart, target.week_start),
        bloqueId: target.mesocycle_id,
        entrada: esSemanaDeEntrada(target.microcycle_type),
      };
    },
  };
}

/** Índice del catálogo con el `loadCatalogIndex` del motor (paginado: tope de 1.000). */
export async function cargarIndiceDelCatalogo(supabase: SupabaseLike): Promise<CatalogBlockRow[]> {
  const { data: zonesRows } = await supabase.from("zones").select("id, code");
  const zoneCodeById = new Map<number, string>();
  for (const z of (zonesRows ?? []) as Array<{ id: number; code: string }>) {
    zoneCodeById.set(z.id, z.code);
  }
  return loadCatalogIndex(supabase, zoneCodeById);
}

/**
 * El índice del catálogo ACOTADO a la celda (disciplina × zona × objetivo,
 * todos sus niveles) del entreno `workoutId`: las mismas filas que esa celda
 * tiene en `cargarIndiceDelCatalogo`, sin leer el catálogo entero. Basta para
 * resolver un hueco con `resolverHueco` (su entreno y la escalera de su
 * familia, que es de UNA celda). Vacío si el entreno no existe o no se ve.
 * Lo usa el modal del hueco del grupo (`leerNivelesDelHueco`).
 */
export async function cargarIndiceDeLaCelda(supabase: SupabaseLike, workoutId: number): Promise<CatalogBlockRow[]> {
  const [{ data: zonesRows }, { data: ref }] = await Promise.all([
    supabase.from("zones").select("id, code"),
    supabase.from("workouts").select("id, workout_blocks ( discipline_id, zone_id, objective_id )").eq("id", workoutId).maybeSingle(),
  ]);
  const b = (ref as { workout_blocks?: unknown } | null)?.workout_blocks;
  const bloque = (Array.isArray(b) ? b[0] : b) as { discipline_id: number; zone_id: number; objective_id: number } | null | undefined;
  if (!bloque) return [];
  const zoneCodeById = new Map<number, string>();
  for (const z of (zonesRows ?? []) as Array<{ id: number; code: string }>) zoneCodeById.set(z.id, z.code);
  return loadCatalogIndex(supabase, zoneCodeById, {
    disciplineId: bloque.discipline_id,
    zoneId: bloque.zone_id,
    objectiveId: bloque.objective_id,
  });
}

/**
 * Las filas de la semana ORIGEN. ORDEN FIJO (fecha, id) y el MISMO en el
 * pegado y en el resumen: la semilla de la proyección es POSICIONAL, así que
 * sin `ORDER BY` el resumen podía prometer un peldaño y escribirse otro.
 */
async function leerFilasOrigen(
  supabase: SupabaseLike,
  sourceId: string,
): Promise<Resultado<CopyableAssignmentFields[]>> {
  const { data, error } = await supabase
    .from("workout_assignments")
    .select(
      "id, scheduled_date, scheduled_time, workout_id, session_id, custom_description, override_warmup_session_id, override_cooldown_session_id, planned_duration_s, planned_distance_m, planned_tss",
    )
    .eq("microcycle_id", sourceId)
    .order("scheduled_date", { ascending: true })
    .order("id", { ascending: true });
  if (error) {
    console.error("[duplicarSemanas] leer la semana origen", error);
    return { ok: false, error: "No hemos podido leer los entrenos de la semana origen." };
  }
  return { ok: true, data: (data ?? []) as CopyableAssignmentFields[] };
}

/** Lo que ya hay en cada semana destino: total, y lo borrable (planned, desde hoy). */
async function leerOcupacionDestinos(
  supabase: SupabaseLike,
  destinos: readonly string[],
  minDate: string,
): Promise<Resultado<Map<string, { total: number; borrables: number }>>> {
  const out = new Map<string, { total: number; borrables: number }>();
  for (const d of destinos) out.set(d, { total: 0, borrables: 0 });
  const { data, error } = await supabase
    .from("workout_assignments")
    .select("microcycle_id, status, scheduled_date")
    .in("microcycle_id", [...destinos]);
  if (error) {
    console.error("[duplicarSemanas] leer las semanas destino", error);
    return { ok: false, error: "No hemos podido leer lo que ya hay en las semanas destino." };
  }
  for (const r of (data ?? []) as Array<{ microcycle_id: string; status: string; scheduled_date: string }>) {
    const o = out.get(r.microcycle_id);
    if (!o) continue;
    o.total += 1;
    if (r.status === "planned" && r.scheduled_date >= minDate) o.borrables += 1;
  }
  return { ok: true, data: out };
}

/** Una sesión de gimnasio NUESTRA: sin workout, sin sesión y con título de dosis. */
function esFuerzaNuestra(a: Pick<CopyableAssignmentFields, "workout_id" | "session_id" | "custom_description">): boolean {
  return a.workout_id == null && a.session_id == null && isStrengthDoseTitle(a.custom_description);
}

/** Lo que se va a escribir en UNA semana destino con «Progresar». */
interface DestinoProyectado {
  semana: SemanaDestino;
  /** Las filas origen cuyo día destino aún no ha pasado, en el orden de origen. */
  vigentes: CopyableAssignmentFields[];
  proyeccion: ProyeccionDeFila[];
  /** Las filas listas para mapear al destino: peldaño cambiado y dosis de fuerza. */
  filas: CopyableAssignmentFields[];
  progresados: number;
}

/**
 * Proyecta las filas origen sobre TODAS las semanas destino que aún no han
 * pasado, EN ORDEN, llevando la cadena de sus elecciones: lo que elige él en
 * una semana de carga es el punto desde el que siguen las semanas de carga
 * siguientes del MISMO bloque (un bloque nuevo reinicia en su peldaño). Por
 * cada semana: filtra los días que ya pasaron, cambia el peldaño y re-deriva
 * la dosis de fuerza.
 *
 * La llaman el pegado y el resumen con los mismos datos, y por eso lo prometido
 * es lo escrito. Una semana que no se puede situar en su bloque no entra en el
 * mapa (el pegado lo trata como error; el resumen, como «sin proyección»).
 */
function proyectarDestinos(
  filasOrigen: readonly CopyableAssignmentFields[],
  source: SemanaLeida,
  targets: readonly SemanaLeida[],
  today: string,
  estructura: NonNullable<Awaited<ReturnType<typeof cargarEstructuraDelPlan>>>,
  index: readonly CatalogBlockRow[],
  elecciones: ReadonlyMap<string, ReadonlyMap<string, number>>,
): Map<string, DestinoProyectado> {
  const out = new Map<string, DestinoProyectado>();
  const cadena = new Map<string, DesdeSuEleccion & { bloqueId: string | undefined }>();
  const ordenados = [...targets].sort((a, b) => a.week_start.localeCompare(b.week_start));
  for (const target of ordenados) {
    if (isWeekLived(target.week_start, today)) continue;
    const semana = estructura.destino(target.id, source.week_start);
    if (!semana) continue;

    // Una semana de ENTRADA arranca el ciclo siguiente: lo que eligió antes no pasa.
    if (semana.entrada === true) cadena.clear();
    const desde = new Map<string, DesdeSuEleccion>();
    for (const [sourceId, d] of cadena) {
      if (d.bloqueId === semana.bloqueId) desde.set(sourceId, { workoutId: d.workoutId, pasos: d.pasos });
    }
    // Los días que en el destino ya pasaron se quitan ANTES de proyectar (ver
    // `leerFilasOrigen`): lo que se proyecta es lo que se va a escribir.
    const vigentes = filasOrigen.filter(
      (a) => mapDateToTargetWeek(source.week_start, target.week_start, a.scheduled_date) >= today,
    );
    const proyeccion = proyectarSemana({
      filas: vigentes,
      index,
      semana,
      elecciones: elecciones.get(target.id),
      desde,
    });
    // Su elección en una semana de CARGA arrastra; en la descarga, no: la
    // semana de carga siguiente vuelve a la escalera del bloque.
    if (!semana.deload) {
      for (const p of proyeccion) {
        if (p.motivo === "elegido" && p.workoutIdDestino != null) {
          cadena.set(p.sourceId, {
            workoutId: p.workoutIdDestino,
            pasos: pasosDesdeElAncla(semana),
            bloqueId: semana.bloqueId,
          });
        }
      }
    }
    const tituloFuerza = tituloDeDosisDeFuerza(semana.weekInBlock, opcionesDePasoDeFuerzaDeLaSemana(semana));
    const filas = aplicarProyeccion(vigentes, proyeccion).map((a) =>
      esFuerzaNuestra(a) ? { ...a, custom_description: tituloFuerza } : a,
    );
    out.set(target.id, {
      semana,
      vigentes,
      proyeccion,
      filas,
      progresados: proyeccion.filter((p) => p.cambia).length,
    });
  }
  return out;
}

/**
 * Sus lesiones, si el plan es de un ATLETA (gestión de lesiones L3): lo que
 * hace falta para adaptar las copias con la etapa prevista de cada semana.
 * `null` = plan de grupo (lo adapta «Aplicar») o sin lesiones. Un fallo al
 * leerlas es un error: nunca se pega carrera a un lesionado a ciegas.
 */
async function lesionDelPlan(
  supabase: SupabaseLike,
  periodizationId: string,
  targets: readonly SemanaLeida[],
  today: string,
  index: () => Promise<readonly CatalogBlockRow[]>,
  porLesion: OpcionesDuplicado["porLesion"],
): Promise<Resultado<EntradaDeLesion | null>> {
  const { data: plan, error } = await supabase.from("periodizations").select("athlete_id").eq("id", periodizationId).maybeSingle();
  if (error) return { ok: false, error: "No he podido leer de quién es el plan." };
  const athleteId = (plan as { athlete_id: string | null } | null)?.athlete_id ?? null;
  if (!athleteId) return { ok: true, data: null };
  const r = await entradaDeLesionDelAtleta(supabase, {
    athleteId,
    planId: periodizationId,
    semanas: targets.filter((t) => t.mesocycle_id).map((t) => ({ weekStart: t.week_start, mesocycleId: t.mesocycle_id! })),
    index,
    hoy: today,
    decisiones: mapaDeDecisionesPorLesion(porLesion),
  });
  return r.ok ? { ok: true, data: r.entrada } : r;
}

/* -------------------------------------------------------------------------- */
/* El pegado                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Duplica las asignaciones de `sourceId` en cada semana de `destinos` (una o
 * varias), mapeando por día de semana. Ver la cabecera del módulo para qué se
 * salta, qué se borra y cómo se progresa.
 *
 * Si una semana falla a mitad (insert), las anteriores YA están escritas: se
 * devuelve el error diciendo cuántas semanas entraron, nunca un «ok» a medias.
 */
export async function duplicarSemanas(
  supabase: SupabaseLike,
  sourceId: string,
  destinos: string | readonly string[],
  opts: OpcionesDuplicado = {},
): Promise<Resultado<ResultadoDuplicado>> {
  const norm = normalizarDestinos(sourceId, destinos);
  if (!norm.ok) return norm;

  const leidas = await leerSemanas(supabase, sourceId, norm.data);
  if (!leidas.ok) return leidas;
  const { source, targets, periodizationId } = leidas.data;

  const today = opts.today ?? todayIso();
  /** En la semana EN CURSO, hoy todavía es plan y ayer ya es historia. */
  const minDate = today;

  const vivas = targets.filter((t) => !isWeekLived(t.week_start, today));
  if (vivas.length === 0) return { ok: false, error: MSG_VIVIDA };

  const origen = await leerFilasOrigen(supabase, sourceId);
  if (!origen.ok) return origen;

  // De quién es cada semana destino. Si no se puede saber, no se escribe: con
  // «Reemplazar» sería borrar a ciegas.
  const suyas = await cargarSemanasDelEntrenador(
    supabase,
    vivas.map((t) => t.id),
  );
  if (!suyas.ok) {
    return { ok: false, error: `No he podido comprobar qué semanas tienen entrenos tuyos: ${suyas.error}` };
  }
  const ocupacion = await leerOcupacionDestinos(
    supabase,
    vivas.map((t) => t.id),
    minDate,
  );
  if (!ocupacion.ok) return ocupacion;

  // Progresar: estructura e índice UNA vez, y la proyección de TODAS las
  // semanas de una pasada (la cadena de sus elecciones cruza semanas).
  let proyectadas: Map<string, DestinoProyectado> | null = null;
  if (opts.progresar) {
    const estructura = await cargarEstructuraDelPlan(supabase, periodizationId);
    const index = estructura ? await cargarIndiceDelCatalogo(supabase) : [];
    if (!estructura || index.length === 0) {
      return {
        ok: false,
        error:
          "No hemos podido leer la escalera del catálogo para progresar los entrenos. Duplica sin progresar o inténtalo de nuevo.",
      };
    }
    const elecciones = eleccionesPorSemana(opts.elecciones);
    // El diálogo manda TODAS las casillas que enseñó: si una ya no es un
    // peldaño de su nivel (la biblioteca cambió entre el resumen y el clic),
    // no se escribe otra cosa a escondidas: se para y se dice.
    if (!eleccionesSiguenEnSuNivel(elecciones, origen.data, index)) {
      return { ok: false, error: MSG_BIBLIOTECA_CAMBIADA };
    }
    proyectadas = proyectarDestinos(origen.data, source, targets, today, estructura, index, elecciones);
  }

  // Sus lesiones (L3): lo copiado pasa después por la lesión de ESA semana.
  let indiceLeido: readonly CatalogBlockRow[] | null = null;
  const leerIndice = async () => (indiceLeido ??= await cargarIndiceDelCatalogo(supabase));
  const lesion = await lesionDelPlan(supabase, periodizationId, vivas, today, leerIndice, opts.porLesion);
  if (!lesion.ok) return lesion;
  const registros: NonNullable<ReturnType<typeof registroDeLinea>>[] = [];
  let athleteIdDelPlan: string | null = null;
  if (lesion.data) athleteIdDelPlan = lesion.data.lesiones[0]?.athlete_id ?? null;

  const informe: InformeSemanaDuplicada[] = [];
  let copied = 0;
  let progresados = 0;
  let ejerciciosDeFuerza = 0;

  for (const target of targets) {
    const base: InformeSemanaDuplicada = {
      microcycleId: target.id,
      weekStart: target.week_start,
      estado: "copiada",
      copiados: 0,
      progresados: 0,
      borrados: 0,
      borradosTuyos: 0,
      yaHabia: 0,
    };
    if (isWeekLived(target.week_start, today)) {
      informe.push({ ...base, estado: "saltada_vivida" });
      continue;
    }
    const esSuya = suyas.ids.has(target.id);
    const occ = ocupacion.data.get(target.id) ?? { total: 0, borrables: 0 };
    if (opts.replace && esSuya && !opts.reemplazarLoMio) {
      informe.push({ ...base, estado: "saltada_tuya" });
      continue;
    }

    // 1. Qué se escribe.
    let filas = origen.data;
    let semanaDestino: SemanaDestino | null = null;
    let subieron = 0;
    if (proyectadas) {
      const p = proyectadas.get(target.id);
      if (!p) {
        return { ok: false, error: "No hemos podido situar la semana destino en su bloque para progresar." };
      }
      semanaDestino = p.semana;
      filas = p.filas;
      subieron = p.progresados;
    }
    let lineasPorLesion = new Map<string, LineaPorLesion>();
    if (lesion.data) {
      lineasPorLesion = lineasDeLasCopias(filas, source, target, lesion.data.catalogo.index, lesion.data);
      filas = filasConLesion(filas, target.id, lineasPorLesion);
    }
    const rowsToInsert = buildDuplicatedAssignmentRows({
      sourceWeekStart: source.week_start,
      targetWeekStart: target.week_start,
      targetMicrocycleId: target.id,
      assignments: filas,
      minDate,
    });

    // 2. Reemplazar: lo planificado desde hoy. En una semana SUYA solo se llega
    //    aquí con `reemplazarLoMio` (confirmado en pantalla).
    let borrados = 0;
    if (opts.replace) {
      const { error: delErr } = await supabase
        .from("workout_assignments")
        .delete()
        .eq("microcycle_id", target.id)
        .eq("status", "planned")
        // La otra mitad de la guarda del pasado: en la semana en curso los días
        // ya vividos NO se borran aunque sigan `planned`.
        .gte("scheduled_date", minDate);
      if (delErr) {
        console.error("[duplicarSemanas] borrar el destino", delErr);
        return {
          ok: false,
          error: errorAMitad("No hemos podido reemplazar los entrenos existentes del destino.", informe),
        };
      }
      borrados = occ.borrables;
    }

    // 3. Pegar.
    let nuevaPorOrigen = new Map<string, string>();
    if (rowsToInsert.length > 0) {
      const insertadas = await insertarCopias(supabase, rowsToInsert.map((p) => p.row));
      if (!insertadas.ok) {
        return { ok: false, error: errorAMitad("No hemos podido duplicar los entrenos.", informe) };
      }
      nuevaPorOrigen = correlateInsertedRows(
        rowsToInsert.map((p) => ({ sourceId: p.sourceId, key: assignmentNaturalKey(p.row) })),
        insertadas.data,
        (r) => assignmentNaturalKey(r),
        (r) => r.id,
      );
      ejerciciosDeFuerza += await duplicarEjerciciosDeFuerza(
        supabase,
        rowsToInsert,
        insertadas.data,
        // El paso de fuerza de la semana destino, SOLO si se pidió progresar.
        semanaDestino?.weekInBlock ?? null,
        semanaDestino ? opcionesDePasoDeFuerzaDeLaSemana(semanaDestino) : undefined,
      );
    }

    // Su registro por lesión (para «Devolver» al alta): las copias adaptadas con su fila nueva, y las quitadas.
    if (lineasPorLesion.size > 0 && athleteIdDelPlan) {
      for (const [clave, l] of lineasPorLesion) {
        const sourceId = clave.slice(target.id.length + 1);
        const fila = origen.data.find((x) => x.id === sourceId);
        if (!fila) continue;
        const reg = registroDeLinea(l, {
          athleteId: athleteIdDelPlan,
          fecha: mapDateToTargetWeek(source.week_start, target.week_start, fila.scheduled_date),
          assignmentId: nuevaPorOrigen.get(sourceId) ?? null,
          microcycleId: target.id,
        });
        if (reg) registros.push(reg);
      }
    }

    copied += rowsToInsert.length;
    progresados += subieron;
    informe.push({
      ...base,
      copiados: rowsToInsert.length,
      progresados: subieron,
      borrados,
      borradosTuyos: opts.replace && esSuya ? borrados : 0,
      yaHabia: opts.replace ? 0 : occ.total,
    });
  }

  await registrarAjustes(supabase, registros);
  return { ok: true, data: { periodizationId, copied, progresados, ejerciciosDeFuerza, semanas: informe } };
}

/** «No hemos podido… (ya se pegaron 2 semanas: 13 jul, 20 jul).» */
function errorAMitad(msg: string, informe: readonly InformeSemanaDuplicada[]): string {
  const hechas = informe.filter((s) => s.estado === "copiada");
  if (hechas.length === 0) return msg;
  return `${msg} Antes de fallar se pegaron ${hechas.length} semana${hechas.length === 1 ? "" : "s"} (${hechas
    .map((s) => s.weekStart)
    .join(", ")}).`;
}

/* -------------------------------------------------------------------------- */
/* UNA sesión — el «Poner» del sugeridor                                       */
/* -------------------------------------------------------------------------- */

/**
 * Copia UNA sesión de una semana a otra del mismo plan, con el peldaño que le
 * toca a la semana destino — exactamente «Duplicar y progresar» con una sola
 * fila: misma guarda del pasado, misma proyección (`proyectarDestinos`), misma
 * re-dosificación de la fuerza y `is_manual_override: true` (lo pone él).
 *
 * Lo usa el «Poner» de la regla «semana anterior» del sugeridor
 * (lib/periodization/sugeridor-de-huecos.ts): lo que el panel enseña es lo que
 * se escribe, porque las dos cosas salen de la misma proyección.
 *
 * El día destino es el MISMO día de la semana que el de la sesión origen
 * (`buildDuplicatedAssignmentRows` mapea por día). Si ese día ya pasó, no se
 * escribe nada y se dice.
 */
export async function copiarSesionConProgresion(
  supabase: SupabaseLike,
  sourceAssignmentId: string,
  targetMicrocycleId: string,
  opts: { today?: string } = {},
): Promise<Resultado<{ periodizationId: string; ids: string[]; progresada: boolean }>> {
  const { data: origenRow, error: oErr } = await supabase
    .from("workout_assignments")
    .select(
      "id, microcycle_id, scheduled_date, scheduled_time, workout_id, session_id, custom_description, override_warmup_session_id, override_cooldown_session_id, planned_duration_s, planned_distance_m, planned_tss",
    )
    .eq("id", sourceAssignmentId)
    .maybeSingle();
  if (oErr) {
    console.error("[copiarSesionConProgresion] leer la sesión origen", oErr);
    return { ok: false, error: "No he podido leer la sesión que querías copiar." };
  }
  if (!origenRow) return { ok: false, error: "Esa sesión ya no existe." };
  const fila = origenRow as CopyableAssignmentFields & { microcycle_id: string };

  const leidas = await leerSemanas(supabase, fila.microcycle_id, [targetMicrocycleId]);
  if (!leidas.ok) return leidas;
  const { source, targets, periodizationId } = leidas.data;
  const target = targets[0]!;

  const today = opts.today ?? todayIso();
  if (isWeekLived(target.week_start, today)) return { ok: false, error: MSG_VIVIDA };

  const estructura = await cargarEstructuraDelPlan(supabase, periodizationId);
  const index = estructura ? await cargarIndiceDelCatalogo(supabase) : [];

  let filas: CopyableAssignmentFields[] = [fila];
  let progresada = false;
  let semana: SemanaDestino | null = null;
  if (estructura && index.length > 0) {
    const p = proyectarDestinos(filas, source, [target], today, estructura, index, new Map()).get(target.id);
    if (p) {
      semana = p.semana;
      filas = p.filas;
      progresada = p.progresados > 0;
    }
  }
  const rows = buildDuplicatedAssignmentRows({
    sourceWeekStart: source.week_start,
    targetWeekStart: target.week_start,
    targetMicrocycleId: target.id,
    assignments: filas,
    minDate: today,
  });
  if (rows.length === 0) {
    return { ok: false, error: "Ese día ya pasó: no se escribe en lo que el atleta ya ha vivido." };
  }

  const insertadas = await insertarCopias(supabase, rows.map((r) => r.row));
  if (!insertadas.ok) return { ok: false, error: "No he podido poner la sesión." };
  await duplicarEjerciciosDeFuerza(
    supabase,
    rows,
    insertadas.data,
    semana?.weekInBlock ?? null,
    semana ? opcionesDePasoDeFuerzaDeLaSemana(semana) : undefined,
  );

  return {
    ok: true,
    data: { periodizationId, ids: insertadas.data.map((r) => r.id), progresada },
  };
}

/** Fila devuelta por el `INSERT … SELECT` de las copias. */
interface InsertedAssignmentRow {
  id: string;
  microcycle_id: string;
  scheduled_date: string;
  scheduled_time: string | null;
  workout_id: number | null;
  session_id: string | null;
  custom_description: string | null;
  override_warmup_session_id: string | null;
  override_cooldown_session_id: string | null;
}

/**
 * Las columnas que se piden de vuelta para correlacionar origen → copia: las
 * de `assignmentNaturalKey`, ninguna de las columnas nuevas, así que pedirlas
 * no depende de la migración. Mismo contrato que el clonado.
 */
const CORRELATION_SELECT =
  "id, microcycle_id, scheduled_date, scheduled_time, workout_id, session_id, custom_description, override_warmup_session_id, override_cooldown_session_id";

/**
 * INSERT con `generated_status: null` + `is_manual_override: true` (pegar es
 * autoría suya: ni «pendiente de validar» ni algo que «Rellenar» pueda borrar
 * y recrear). Si la BD no tiene esas columnas todavía (42703), se reintenta
 * sin ellas — mismo patrón que el motor.
 */
async function insertarCopias(
  supabase: SupabaseLike,
  rows: readonly DuplicatedAssignmentRow[],
): Promise<Resultado<InsertedAssignmentRow[]>> {
  const first = await supabase
    .from("workout_assignments")
    .insert(rows.map((r) => ({ ...r, generated_status: null, is_manual_override: true })))
    .select(CORRELATION_SELECT);
  let error = first.error;
  let data = first.data;
  if (error && isMissingColumnError(error)) {
    console.warn(
      "[duplicarSemanas] workout_assignments.generated_status o is_manual_override no existe todavía (migración sin aplicar) — reintentando sin esos campos",
    );
    const retry = await supabase.from("workout_assignments").insert([...rows]).select(CORRELATION_SELECT);
    error = retry.error;
    data = retry.data;
  }
  if (error) {
    console.error("[duplicarSemanas] insert", error);
    return { ok: false, error: "insert" };
  }
  return { ok: true, data: (data ?? []) as InsertedAssignmentRow[] };
}

/**
 * Recuelga los `strength_session_items` de la semana ORIGEN en las copias.
 *
 * NO FATAL en todos sus pasos (mismo criterio que el clonado): la semana ya
 * está pegada cuando esto corre, y perder los ejercicios es estrictamente
 * mejor que tumbar el pegado. Devuelve cuántos ítems se escribieron.
 *
 * Si `weekInBlockDestino` no es `null`, la dosis del movimiento PRINCIPAL se
 * RE-DERIVA para esa semana (`redosificarFuerza`), y SOLO en las sesiones de
 * gimnasio NUESTRAS (sin workout, sin sesión, con título de dosis) — el mismo
 * portero que el título: una sesión con título propio del entrenador conserva
 * título y dosis.
 */
async function duplicarEjerciciosDeFuerza(
  supabase: SupabaseLike,
  plan: ReadonlyArray<{ sourceId: string; row: DuplicatedAssignmentRow }>,
  inserted: readonly InsertedAssignmentRow[],
  weekInBlockDestino: number | null,
  opcionesDePaso?: OpcionesDePasoDeFuerza,
): Promise<number> {
  if (plan.length === 0 || inserted.length === 0) return 0;

  const { data: itemRows, error: itemsErr } = await supabase
    .from("strength_session_items")
    .select("assignment_id, exercise_id, ord, sets, reps, duration_s, pct_1rm, rest_s, principal, note")
    .in(
      "assignment_id",
      plan.map((p) => p.sourceId),
    );
  if (itemsErr) {
    console.error("[duplicarSemanas] leer strength_session_items (no fatal)", itemsErr);
    return 0;
  }
  const items = (itemRows ?? []) as Array<ItemDeFuerza & { assignment_id: string }>;
  if (items.length === 0) return 0;

  const idNuevoPorOrigen = correlateInsertedRows(
    plan.map((p) => ({ sourceId: p.sourceId, key: assignmentNaturalKey(p.row) })),
    inserted,
    (r) => assignmentNaturalKey(r),
    (r) => r.id,
  );
  if (idNuevoPorOrigen.size === 0) return 0;

  const conDosisNuestra = new Set(
    plan
      .filter(
        (p) =>
          p.row.workout_id == null &&
          p.row.session_id == null &&
          isStrengthDoseTitle(p.row.custom_description),
      )
      .map((p) => p.sourceId),
  );

  // El RÉGIMEN de cada ejercicio decide si un `principal` puede tomar la
  // escalera (solo `carga`). NO FATAL: sin el mapa se decide por la forma del dato.
  const regimenPorEjercicio = new Map<number, RegimenDeEjercicio>();
  {
    const ids = [...new Set(items.map((it) => it.exercise_id))];
    const { data: exRows, error: exErr } = await supabase
      .from("strength_exercises")
      .select("id, regimen")
      .in("id", ids);
    if (exErr) console.error("[duplicarSemanas] leer el régimen de los ejercicios (no fatal)", exErr);
    for (const r of (exRows ?? []) as Array<{ id: number; regimen: RegimenDeEjercicio }>) {
      regimenPorEjercicio.set(r.id, r.regimen);
    }
  }

  const porOrigen = new Map<string, ItemDeFuerza[]>();
  for (const it of items) {
    const item: ItemDeFuerza = {
      exercise_id: it.exercise_id,
      ord: it.ord,
      sets: it.sets,
      reps: it.reps,
      duration_s: it.duration_s,
      pct_1rm: it.pct_1rm,
      rest_s: it.rest_s,
      principal: it.principal,
      note: it.note,
    };
    const arr = porOrigen.get(it.assignment_id);
    if (arr) arr.push(item);
    else porOrigen.set(it.assignment_id, [item]);
  }

  const filas: Array<ItemDeFuerza & { assignment_id: string }> = [];
  let sinEscalera = 0;
  for (const [sourceId, propios] of porOrigen) {
    const nuevoId = idNuevoPorOrigen.get(sourceId);
    if (!nuevoId) continue;
    let finales: ItemDeFuerza[] = propios;
    if (weekInBlockDestino != null && conDosisNuestra.has(sourceId)) {
      const re = redosificarFuerza(propios, weekInBlockDestino, regimenPorEjercicio, opcionesDePaso);
      finales = re.items;
      sinEscalera += re.principalesSinEscalera;
    }
    for (const it of finales) filas.push({ ...it, assignment_id: nuevoId });
  }
  if (sinEscalera > 0) {
    console.warn(
      `[duplicarSemanas] ${sinEscalera} movimiento(s) marcados principal no se prescriben en series × repeticiones @ %1RM: viajan con la dosis que escribió el entrenador, sin escalera`,
    );
  }
  if (filas.length === 0) return 0;

  let escritos = 0;
  for (let i = 0; i < filas.length; i += 500) {
    const lote = filas.slice(i, i + 500);
    const { error } = await supabase.from("strength_session_items").insert(lote);
    if (error) {
      console.error("[duplicarSemanas] insertar strength_session_items (no fatal)", error);
      return escritos;
    }
    escritos += lote.length;
  }
  return escritos;
}

/* -------------------------------------------------------------------------- */
/* El resumen previo — QUÉ VA A PASAR, antes de escribir                       */
/* -------------------------------------------------------------------------- */

/** Lo que el diálogo enseña de UNA semana destino antes de pegar. */
export interface PrevisualizacionSemana {
  microcycleId: string;
  weekStart: string;
  vivida: boolean;
  /** Tiene entrenos que puso el entrenador. */
  delEntrenador: boolean;
  /** Filas que ya hay en la semana (cualquier estado). */
  existentes: number;
  /** Las que «Reemplazar» borraría (planificadas, desde hoy). */
  borrables: number;
  /** Lo que se escribe en ella con «Progresar», sesión a sesión. */
  proyeccion: ResumenPrevioDeProyeccion | null;
  /** Las copias que cambia su lesión (plan de un atleta), con lo que se enseña. */
  porLesion: CopiaPorLesion[];
}

/** Una copia «por lesión» en el resumen. */
export interface CopiaPorLesion {
  /** `claveDeCopia`: la de su decisión. */
  clave: string;
  fecha: string;
  /** Lo que se copiaría sin la lesión. */
  original: string | null;
  vista: VistaPorLesion;
}

/**
 * Las escaleras que salen en el resumen (las de las filas con selector) y los
 * entrenos fuera de escalera, leídos con LA lectura del selector
 * (`cargarEscalerasParaElegir`, escaleras-para-elegir.ts).
 */
function cargarEscalerasDelResumen(
  supabase: SupabaseLike,
  index: readonly CatalogBlockRow[],
  proyectadas: ReadonlyMap<string, DestinoProyectado>,
) {
  const escaleras: CatalogBlockRow[][] = [];
  const ids = new Set<number>();
  for (const d of proyectadas.values()) {
    for (const p of d.proyeccion) {
      if (p.workoutIdOrigen == null) continue;
      ids.add(p.workoutIdOrigen);
      if (p.escalera.length > 0) escaleras.push(escaleraDelNivel(index, p.workoutIdOrigen));
    }
  }
  return cargarEscalerasParaElegir(supabase, escaleras, ids);
}

/**
 * Las líneas de UNA semana destino: una por sesión que se va a escribir, con
 * el peldaño elegido y la escalera de la que se puede elegir otro.
 */
function lineasDeLaSemana(
  d: DestinoProyectado,
  source: SemanaLeida,
  target: SemanaLeida,
  index: readonly CatalogBlockRow[],
  textos: ReadonlyMap<number, string>,
): LineaDeProyeccion[] {
  const tituloFuerza = tituloDeDosisDeFuerza(d.semana.weekInBlock, opcionesDePasoDeFuerzaDeLaSemana(d.semana));
  return d.proyeccion.map((p, i) => {
    const fila = d.vigentes[i]!;
    const delIndice = p.workoutIdOrigen == null ? undefined : index.find((r) => r.workoutId === p.workoutIdOrigen);
    const escalera = p.escalera.length > 0 && delIndice ? claveDelNivel(delIndice) : null;
    let titulo: string | null = null;
    if (escalera == null) {
      if (esFuerzaNuestra(fila)) titulo = tituloFuerza;
      else if (fila.workout_id != null) titulo = textos.get(fila.workout_id) || fila.custom_description;
      else titulo = fila.custom_description;
    }
    return {
      sourceId: p.sourceId,
      fecha: mapDateToTargetWeek(source.week_start, target.week_start, fila.scheduled_date),
      motivo: p.motivo,
      workoutId: p.workoutIdDestino,
      escalera,
      titulo,
    };
  });
}

/**
 * Qué pasaría al pegar `sourceId` en `destinos`. **NO ESCRIBE NADA.** Repite
 * las guardas del pegado (mismo plan, semanas vividas, semanas suyas) y, con
 * `progresar`, la MISMA proyección (`proyectarDestinos`, con sus mismas
 * `elecciones`), para que el resumen nunca prometa un peldaño distinto del que
 * se escribe.
 */
export async function previsualizarDuplicado(
  supabase: SupabaseLike,
  sourceId: string,
  destinos: string | readonly string[],
  opts: {
    progresar?: boolean;
    elecciones?: readonly EleccionDeSesion[];
    today?: string;
    porLesion?: Readonly<Record<string, DecisionPorLesion>>;
  } = {},
): Promise<Resultado<{ semanas: PrevisualizacionSemana[]; escaleras: EscalerasParaElegir }>> {
  const norm = normalizarDestinos(sourceId, destinos);
  if (!norm.ok) return norm;
  const leidas = await leerSemanas(supabase, sourceId, norm.data);
  if (!leidas.ok) return leidas;
  const { source, targets, periodizationId } = leidas.data;

  const today = opts.today ?? todayIso();
  const minDate = today;
  const vivas = targets.filter((t) => !isWeekLived(t.week_start, today));
  if (vivas.length === 0) return { ok: false, error: MSG_VIVIDA };

  const suyas = await cargarSemanasDelEntrenador(
    supabase,
    vivas.map((t) => t.id),
  );
  if (!suyas.ok) return { ok: false, error: "No he podido comprobar qué semanas tienen entrenos tuyos." };
  const ocupacion = await leerOcupacionDestinos(
    supabase,
    vivas.map((t) => t.id),
    minDate,
  );
  if (!ocupacion.ok) return ocupacion;

  let proyectadas = new Map<string, DestinoProyectado>();
  let index: CatalogBlockRow[] = [];
  let escaleras: EscalerasParaElegir = {};
  let textos = new Map<number, string>();
  if (opts.progresar) {
    const origen = await leerFilasOrigen(supabase, sourceId);
    if (!origen.ok) return origen;
    const estructura = await cargarEstructuraDelPlan(supabase, periodizationId);
    index = estructura ? await cargarIndiceDelCatalogo(supabase) : [];
    if (!estructura || index.length === 0) {
      return { ok: false, error: "No hemos podido leer la escalera del catálogo para esas semanas." };
    }
    proyectadas = proyectarDestinos(
      origen.data,
      source,
      targets,
      today,
      estructura,
      index,
      eleccionesPorSemana(opts.elecciones),
    );
    const detalle = await cargarEscalerasDelResumen(supabase, index, proyectadas);
    if (!detalle.ok) return detalle;
    escaleras = detalle.data.escaleras;
    textos = detalle.data.textos;
  }

  // Sus lesiones (L3): la MISMA cuenta que el pegado, con la etapa de cada semana.
  let indiceLeido: readonly CatalogBlockRow[] | null = index.length > 0 ? index : null;
  const leerIndice = async () => (indiceLeido ??= await cargarIndiceDelCatalogo(supabase));
  const lesion = await lesionDelPlan(supabase, periodizationId, vivas, today, leerIndice, opts.porLesion);
  if (!lesion.ok) return lesion;
  const porLesionDe = new Map<string, Array<{ clave: string; fecha: string; linea: LineaPorLesion }>>();
  if (lesion.data) {
    const origen = await leerFilasOrigen(supabase, sourceId);
    if (!origen.ok) return origen;
    for (const t of vivas) {
      const filas = proyectadas.get(t.id)?.filas ?? origen.data;
      const lineas = lineasDeLasCopias(filas, source, t, lesion.data.catalogo.index, lesion.data);
      porLesionDe.set(
        t.id,
        [...lineas].map(([clave, linea]) => {
          const fila = filas.find((x) => claveDeCopia(t.id, x.id) === clave)!;
          return { clave, fecha: mapDateToTargetWeek(source.week_start, t.week_start, fila.scheduled_date), linea };
        }),
      );
    }
  }
  const todasPorLesion = [...porLesionDe.values()].flat().map((x) => x.linea);
  const titulos = todasPorLesion.length > 0 ? await titulosDeEntrenos(supabase, idsDeEntrenosPorLesion(todasPorLesion)) : new Map<number, string>();
  const nombre = (id: number | null, t: string | null) => (id != null ? (titulos.get(id) ?? textos.get(id) ?? null) : t);

  const semanas: PrevisualizacionSemana[] = targets.map((t) => {
    const vivida = isWeekLived(t.week_start, today);
    const occ = ocupacion.data.get(t.id) ?? { total: 0, borrables: 0 };
    const d = vivida ? undefined : proyectadas.get(t.id);
    return {
      microcycleId: t.id,
      weekStart: t.week_start,
      vivida,
      delEntrenador: !vivida && suyas.ids.has(t.id),
      existentes: occ.total,
      borrables: occ.borrables,
      proyeccion: d
        ? {
            lineas: lineasDeLaSemana(d, source, t, index, textos),
            semanaDelBloque: d.semana.weekInBlock,
            semanasDeCarga: d.semana.loadWeeksInBlock,
            esDescarga: d.semana.deload,
            pasosDesdeLaBase: pasosDesdeElAncla(d.semana),
          }
        : null,
      porLesion: (porLesionDe.get(t.id) ?? []).map(({ clave, fecha, linea }) => ({
        clave,
        fecha,
        original: nombre(linea.original.workoutId, linea.original.titulo),
        vista: vistaPorLesion(linea.ajuste, linea.decision, linea.elegida, linea.resultado, nombre),
      })),
    };
  });

  return { ok: true, data: { semanas, escaleras } };
}
