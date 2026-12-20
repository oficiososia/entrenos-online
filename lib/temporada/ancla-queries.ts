/**
 * lib/temporada/ancla-queries.ts — LA LECTURA de los bloques anclados a la
 * carrera A (decisión 11, fase 8): qué carrera A tiene la temporada
 * (`periodizations.carrera_ancla_id` / `carrera_ancla_fecha`), si se ha movido
 * desde que se anclaron los bloques y, si se movió, la vista previa entera de
 * «Mover» (`planDeMover`, lib/temporada/ancla.ts).
 *
 * FAIL-SOFT: sin la migración 20261220150000 (42703 / 42P01 / PGRST204 /
 * PGRST205) la lectura devuelve `apagado` y la Temporada se pinta como hoy.
 * Las carreras se leen como en todo el motor (`leerObjetivosEfectivos`: las
 * del grupo ∪ las suyas, sin bajas); la fecha que cuenta es la de su
 * participación, y si no la encuentra, la de la carrera.
 *
 * Las semanas protegidas salen de `fn_protected_microcycle_ids` (la misma
 * guarda que el orquestador): si no se puede leer, no se propone mover
 * (fail-closed). Un plan que recibe el del grupo (`group_plan_id`) no ofrece
 * «Mover»: lo desharía el siguiente «Aplicar» del grupo. Lo usan la Temporada del atleta (vía
 * `components/temporada/ancla-de-la-temporada.tsx`), la Nueva temporada y
 * `ancla-mover.ts`. Cliente estructural; lo prueba `ancla-queries.test.ts`.
 */

import { leerObjetivosEfectivos } from "@/lib/carreras/leer-carreras";
import { lunesDe } from "@/lib/periodization/mapa-temporada/temporada";
import {
  afinamientosQueOfrecer,
  carrerasAElegibles,
  planDeMover,
  propuestaDeMover,
  semanasQueSeMovio,
  type BloqueParaMover,
  type CarreraParaElAncla,
  type PlanDeMover,
  type SemanaDelBloque,
} from "./ancla";

export interface ClienteDelAncla {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  rpc?: (fn: string, args: Record<string, unknown>) => any;
}

type ErrorBD = { code?: string | null; message?: string | null } | null | undefined;

/** ¿Este error es «la migración del ancla aún no está»? */
export function faltaLaMigracionDelAncla(e: ErrorBD): boolean {
  if (!e) return false;
  if (e.code === "42703" || e.code === "42P01" || e.code === "PGRST204" || e.code === "PGRST205") return true;
  return /carrera_ancla/.test(e.message ?? "") && /does not exist|could not find/i.test(e.message ?? "");
}

const prioridad = (p: unknown): "A" | "B" | "C" => (p === "A" || p === "B" ? p : "C");

/* -------------------------------------------------------------------------- */
/* Las carreras del atleta, con su id                                          */
/* -------------------------------------------------------------------------- */

interface FilaDeCarrera {
  carrera_id: string | null;
  event_date: string;
  name: string | null;
  priority: string | null;
}

/**
 * Las carreras que cuentan para el atleta con su `carrera_id` (las de antes
 * del catálogo, sin id, no se pueden anclar). Una por carrera, por fecha.
 */
export async function leerCarrerasDelAtleta(
  supabase: ClienteDelAncla,
  athleteId: string,
): Promise<{ carreras: CarreraParaElAncla[]; error: string | null }> {
  try {
    const r = await leerObjetivosEfectivos<FilaDeCarrera>(supabase, athleteId, "carrera_id, event_date, name, priority");
    if (r.error) return { carreras: [], error: r.error.message };
    const vistas = new Set<string>();
    const carreras: CarreraParaElAncla[] = [];
    for (const f of r.data ?? []) {
      if (!f.carrera_id || vistas.has(f.carrera_id)) continue;
      vistas.add(f.carrera_id);
      carreras.push({ carreraId: f.carrera_id, nombre: f.name?.trim() || "Carrera", fecha: f.event_date, prioridad: prioridad(f.priority) });
    }
    carreras.sort((a, b) => a.fecha.localeCompare(b.fecha));
    return { carreras, error: null };
  } catch (e) {
    return { carreras: [], error: e instanceof Error ? e.message : "Error de lectura" };
  }
}

/** La clave con la que se casa una carrera de la tabla del equipo (sin id) con la suya. */
export const claveDeCarreraSinId = (c: { fecha: string; nombre: string }) => `${c.fecha}|${c.nombre.trim().toLowerCase()}`;

/* -------------------------------------------------------------------------- */
/* El ancla del plan                                                           */
/* -------------------------------------------------------------------------- */

export interface PlanAnclado {
  id: string;
  athleteId: string | null;
  inicio: string;
  fin: string;
  carreraAnclaId: string | null;
  carreraAnclaFecha: string | null;
}

/** El plan con su ancla. `apagado` = la migración no está. */
export async function leerPlanAnclado(
  supabase: ClienteDelAncla,
  planId: string,
): Promise<{ estado: "ok"; plan: PlanAnclado } | { estado: "apagado" } | { estado: "no_existe" } | { estado: "error"; mensaje: string }> {
  const { data, error } = await supabase
    .from("periodizations")
    .select("id, athlete_id, start_date, end_date, carrera_ancla_id, carrera_ancla_fecha")
    .eq("id", planId)
    .maybeSingle();
  if (error) return faltaLaMigracionDelAncla(error) ? { estado: "apagado" } : { estado: "error", mensaje: error.message ?? "Error de lectura" };
  if (!data) return { estado: "no_existe" };
  return {
    estado: "ok",
    plan: {
      id: data.id,
      athleteId: data.athlete_id ?? null,
      inicio: data.start_date,
      fin: data.end_date,
      carreraAnclaId: data.carrera_ancla_id ?? null,
      carreraAnclaFecha: data.carrera_ancla_fecha ?? null,
    },
  };
}

export const MENSAJE_PLAN_DEL_GRUPO = "Este plan viene del grupo: muévelo en el grupo.";

/**
 * ¿Recibe este plan el plan de un grupo (`periodizations.group_plan_id`)? Sus
 * semanas y sesiones las vuelve a poner cada «Aplicar» del grupo (casa por
 * hueco y fecha, `lib/grupos/aplicar-plan.ts`): moverlas aquí lo deshace la
 * siguiente aplicación. Sin la columna (base anterior al plan del grupo) no
 * hay plan del grupo: `false`. Cualquier otro fallo, `null` (no se mueve).
 */
export async function vieneDelGrupo(supabase: ClienteDelAncla, planId: string): Promise<boolean | null> {
  try {
    const { data, error } = await supabase.from("periodizations").select("group_plan_id").eq("id", planId).maybeSingle();
    if (error) return error.code === "42703" || error.code === "PGRST204" ? false : null;
    return !!(data as { group_plan_id?: string | null } | null)?.group_plan_id;
  } catch {
    return null;
  }
}

/** La fecha de hoy de la carrera anclada: la de su participación; si no, la de la carrera. */
export async function fechaActualDeLaCarrera(
  supabase: ClienteDelAncla,
  carreraId: string,
  carreras: readonly CarreraParaElAncla[],
): Promise<{ nombre: string; fecha: string } | null> {
  const suya = carreras.find((c) => c.carreraId === carreraId);
  if (suya) return { nombre: suya.nombre, fecha: suya.fecha };
  const { data, error } = await supabase.from("carreras").select("nombre, fecha").eq("id", carreraId).maybeSingle();
  if (error || !data) return null;
  return { nombre: data.nombre ?? "Carrera", fecha: data.fecha };
}

/* -------------------------------------------------------------------------- */
/* Lo que se mueve                                                             */
/* -------------------------------------------------------------------------- */

const TANDA = 20;

/** Las semanas con rastro humano, por la guarda de la BD. null = no se pudo saber (no se mueve). */
export async function semanasProtegidas(supabase: ClienteDelAncla, ids: readonly string[]): Promise<Set<string> | null> {
  if (ids.length === 0) return new Set();
  if (!supabase.rpc) return null;
  try {
    const { data, error } = await supabase.rpc("fn_protected_microcycle_ids", { p_microcycle_ids: [...ids] });
    if (error) {
      console.error("[ancla] fn_protected_microcycle_ids", error);
      return null;
    }
    return new Set(Array.isArray(data) ? (data as string[]) : []);
  } catch (e) {
    console.error("[ancla] fn_protected_microcycle_ids", e);
    return null;
  }
}

/** De esas semanas, las que tienen alguna sesión. null = no se pudo saber. */
export async function semanasConSesiones(supabase: ClienteDelAncla, ids: readonly string[]): Promise<Set<string> | null> {
  const out = new Set<string>();
  for (let i = 0; i < ids.length; i += TANDA) {
    const { data, error } = await supabase
      .from("workout_assignments")
      .select("microcycle_id")
      .in("microcycle_id", ids.slice(i, i + TANDA));
    if (error) return null;
    for (const f of (data ?? []) as Array<{ microcycle_id: string }>) out.add(f.microcycle_id);
  }
  return out;
}

/**
 * Las fechas de las sesiones planificadas de esas semanas, por semana. null =
 * no se pudo saber.
 */
export async function fechasDeLasSesiones(supabase: ClienteDelAncla, ids: readonly string[]): Promise<Map<string, string[]> | null> {
  const out = new Map<string, string[]>();
  for (let i = 0; i < ids.length; i += TANDA) {
    const { data, error } = await supabase
      .from("workout_assignments")
      .select("microcycle_id, scheduled_date")
      .in("microcycle_id", ids.slice(i, i + TANDA))
      .eq("status", "planned");
    if (error) return null;
    for (const f of (data ?? []) as Array<{ microcycle_id: string; scheduled_date: string }>) {
      out.set(f.microcycle_id, [...(out.get(f.microcycle_id) ?? []), f.scheduled_date]);
    }
  }
  return out;
}

export interface LoQueSeMueve {
  bloques: BloqueParaMover[];
  semanas: SemanaDelBloque[];
  plan: PlanDeMover;
}

/** Lee los bloques y las semanas del plan y arma `planDeMover`. Fail-closed: sin protegidas no hay plan. */
export async function leerLoQueSeMueve(
  supabase: ClienteDelAncla,
  args: { planId: string; plan: { inicio: string; fin: string }; semanas: number; hoy: string },
): Promise<{ ok: true; data: LoQueSeMueve } | { ok: false; error: string }> {
  const m = await supabase
    .from("mesocycles")
    .select("id, start_date, end_date, coach_block_objective")
    .eq("periodization_id", args.planId)
    .order("start_date", { ascending: true });
  if (m.error) return { ok: false, error: `No se pudieron leer los bloques: ${m.error.message ?? "error"}` };
  const filasM = (m.data ?? []) as Array<{ id: string; start_date: string; end_date: string; coach_block_objective: string | null }>;
  const bloques: BloqueParaMover[] = filasM.map((b, i) => ({
    id: b.id,
    nombre: b.coach_block_objective?.trim() || `Bloque ${i + 1}`,
    inicio: b.start_date,
    fin: b.end_date,
  }));
  const semanas: SemanaDelBloque[] = [];
  const idsM = bloques.map((b) => b.id);
  for (let i = 0; i < idsM.length; i += TANDA) {
    const s = await supabase.from("microcycles").select("id, mesocycle_id, week_start").in("mesocycle_id", idsM.slice(i, i + TANDA));
    if (s.error) return { ok: false, error: `No se pudieron leer las semanas: ${s.error.message ?? "error"}` };
    for (const f of (s.data ?? []) as Array<{ id: string; mesocycle_id: string; week_start: string }>) {
      semanas.push({ id: f.id, bloqueId: f.mesocycle_id, lunes: f.week_start });
    }
  }
  const protegidas = await semanasProtegidas(
    supabase,
    semanas.map((s) => s.id),
  );
  if (!protegidas) return { ok: false, error: "No se pudo comprobar qué semanas tienen sesiones hechas o cambios a mano." };
  // Solo hace falta saber si tienen sesiones las que no caben (hacia atrás).
  const base = propuestaDeMover({ semanas: args.semanas, todas: semanas, protegidas, hoy: args.hoy });
  const conSesiones = await semanasConSesiones(
    supabase,
    base.alPasado.map((s) => s.id),
  );
  if (!conSesiones) return { ok: false, error: "No se pudo comprobar qué semanas tienen sesiones." };
  // Hacia atrás, las que caen en la semana en curso: que ninguna sesión quede en un día ya pasado.
  const enCurso = base.mover.filter((m) => m.a === lunesDe(args.hoy)).map((m) => m.id);
  const fechasDeSesiones = await fechasDeLasSesiones(supabase, enCurso);
  if (!fechasDeSesiones) return { ok: false, error: "No se pudieron leer las sesiones de las semanas que se mueven." };
  const plan = planDeMover({
    semanas: args.semanas,
    bloques,
    semanasDelPlan: semanas,
    protegidas,
    conSesiones,
    fechasDeSesiones,
    plan: args.plan,
    hoy: args.hoy,
  });
  return { ok: true, data: { bloques, semanas, plan } };
}

/* -------------------------------------------------------------------------- */
/* Lo que enseña la Temporada                                                  */
/* -------------------------------------------------------------------------- */

export interface AnclaDeLaTemporada {
  planId: string;
  /** La carrera A anclada (null = sin anclar). */
  ancla: { carreraId: string; nombre: string; fechaAnclada: string; fechaActual: string } | null;
  /** Las A que se pueden elegir. */
  elegibles: CarreraParaElAncla[];
  /** Si la A se movió: cuántas semanas y la vista previa (o por qué no hay). */
  movida: { semanas: number; vista: PlanDeMover | null; error: string | null } | null;
  /** B y C próximas: solo el aviso de «Añadir afinamiento». */
  afinamientos: Array<CarreraParaElAncla & { lunes: string }>;
}

export type LecturaDelAncla = { estado: "apagado" } | { estado: "ok"; ancla: AnclaDeLaTemporada };

/** Todo lo del ancla para la Temporada de un atleta. Nunca lanza: ante cualquier fallo, `apagado`. */
export async function leerAnclaDeLaTemporada(
  supabase: ClienteDelAncla,
  args: { planId: string; athleteId: string; hoy: string },
): Promise<LecturaDelAncla> {
  try {
    const p = await leerPlanAnclado(supabase, args.planId);
    if (p.estado !== "ok") {
      if (p.estado === "error") console.warn("[ancla] no se pudo leer el plan:", p.mensaje);
      return { estado: "apagado" };
    }
    const plan = p.plan;
    const { carreras } = await leerCarrerasDelAtleta(supabase, args.athleteId);
    const elegibles = carrerasAElegibles(carreras, args.hoy, plan.carreraAnclaId);
    const afinamientos = afinamientosQueOfrecer({ carreras, plan: { inicio: plan.inicio, fin: plan.fin }, hoy: args.hoy });

    let ancla: AnclaDeLaTemporada["ancla"] = null;
    let movida: AnclaDeLaTemporada["movida"] = null;
    if (plan.carreraAnclaId && plan.carreraAnclaFecha) {
      const actual = await fechaActualDeLaCarrera(supabase, plan.carreraAnclaId, carreras);
      if (actual) {
        ancla = { carreraId: plan.carreraAnclaId, nombre: actual.nombre, fechaAnclada: plan.carreraAnclaFecha, fechaActual: actual.fecha };
        const semanas = semanasQueSeMovio(plan.carreraAnclaFecha, actual.fecha);
        if (semanas !== 0) {
          // Un plan que viene del grupo no se mueve aquí (sin vista previa no hay «Mover»).
          const delGrupo = await vieneDelGrupo(supabase, plan.id);
          if (delGrupo !== false) {
            movida = { semanas, vista: null, error: delGrupo ? MENSAJE_PLAN_DEL_GRUPO : "No se pudo comprobar si el plan viene del grupo." };
          } else {
            const r = await leerLoQueSeMueve(supabase, { planId: plan.id, plan: { inicio: plan.inicio, fin: plan.fin }, semanas, hoy: args.hoy });
            movida = r.ok ? { semanas, vista: r.data.plan, error: null } : { semanas, vista: null, error: r.error };
          }
        }
      }
    }
    return { estado: "ok", ancla: { planId: plan.id, ancla, elegibles, movida, afinamientos } };
  } catch (e) {
    console.warn("[ancla] lectura", e);
    return { estado: "apagado" };
  }
}
