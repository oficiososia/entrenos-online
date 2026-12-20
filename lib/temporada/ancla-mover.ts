/**
 * lib/temporada/ancla-mover.ts — LAS ESCRITURAS del ancla a la carrera A
 * (decisión 11, fase 8):
 *   · `anclarLaTemporada` — elige (o quita) la carrera A de la temporada y
 *     guarda la fecha con la que se anclan los bloques;
 *   · `dejarLosBloquesDondeEstan` — «Dejarlos donde están»: la fecha del ancla
 *     pasa a ser la de ahora, sin mover nada;
 *   · `moverLosBloques` — «Mover»: corre N semanas las semanas, sus sesiones y
 *     los bloques de `planDeMover` (lib/temporada/ancla.ts), y re-ancla.
 *
 * Seguridad: cada una comprueba que el plan es de un atleta de ESTE entrenador
 * (además de la RLS). «Mover» vuelve a leerlo todo en el servidor (no se fía
 * de la vista previa), no escribe si hay choques, y antes de escribir mira que
 * ninguna sesión de las semanas que se mueven esté hecha: solo se corren
 * sesiones `planned` sin completar. Las semanas protegidas
 * (`fn_protected_microcycle_ids`) no se tocan. Hacia atrás, solo se quitan
 * semanas que siguen VACÍAS justo antes de quitarlas, y ninguna sesión
 * planificada cae en un día ya pasado. Un plan que recibe el del grupo
 * (`group_plan_id`) no se mueve: «muévelo en el grupo».
 *
 * En UNA transacción si está la migración 20261221110000 (NO aplicada):
 * `mover_bloques` (temporada-transaccional.ts) lo re-comprueba todo en SQL
 * —también que el ancla sigue siendo la leída, así un reintento no mueve dos
 * veces— y guarda la instantánea del historial en la misma transacción. Sin
 * ella (PGRST202 / 42883), paso a paso por PostgREST: el orden evita los
 * choques del `unique (mesocycle_id, week_start)` (hacia delante, de la
 * última a la primera) y, si algo falla a medias, se dice. Lo llaman las actions de
 * `app/(app)/temporada/ancla-actions.ts`; lo prueba `ancla-mover.test.ts`
 * sobre un Postgres de verdad (PGlite).
 */

import { apuntarAntesDe, historialDisponible, temporadaVisible } from "./ultimos-cambios-queries";
import { apunteDeCambio, type ApunteDeUltimoCambio } from "./ultimos-cambios";
import { instantaneaDe, type ContenidoDeInstantanea } from "./instantanea";
import { leerTemporada } from "./instantanea-queries";
import { moverEnUnaTransaccion } from "./temporada-transaccional";
import { sumarDias } from "./semana";
import { semanasQueSeMovio, type PlanDeMover } from "./ancla";
import {
  faltaLaMigracionDelAncla,
  fechaActualDeLaCarrera,
  leerCarrerasDelAtleta,
  leerLoQueSeMueve,
  leerPlanAnclado,
  MENSAJE_PLAN_DEL_GRUPO,
  vieneDelGrupo,
  type ClienteDelAncla,
  type PlanAnclado,
} from "./ancla-queries";

export type ResultadoDelAncla<T = null> = { ok: true; data: T } | { ok: false; error: string };

const SIN_MIGRACION = "Anclar la temporada a su carrera A aún no está disponible.";
const TANDA = 20;

/** El plan, si es de un atleta de este entrenador. */
export async function planDelEntrenador(
  supabase: ClienteDelAncla,
  planId: string,
  coachId: string,
): Promise<ResultadoDelAncla<PlanAnclado & { athleteId: string }>> {
  const p = await leerPlanAnclado(supabase, planId);
  if (p.estado === "apagado") return { ok: false, error: SIN_MIGRACION };
  if (p.estado === "error") return { ok: false, error: `No se pudo leer la temporada: ${p.mensaje}` };
  if (p.estado === "no_existe" || !p.plan.athleteId) return { ok: false, error: "Temporada no encontrada." };
  const a = await supabase.from("athletes").select("id").eq("id", p.plan.athleteId).eq("coach_id", coachId).maybeSingle();
  if (a.error) return { ok: false, error: `No se pudo comprobar el atleta: ${a.error.message ?? "error"}` };
  if (!a.data) return { ok: false, error: "Temporada no encontrada." };
  return { ok: true, data: { ...p.plan, athleteId: p.plan.athleteId } };
}

function errorDeEscritura(e: { code?: string | null; message?: string | null } | null | undefined, donde: string): string {
  if (faltaLaMigracionDelAncla(e)) return SIN_MIGRACION;
  return `No se pudo ${donde}: ${e?.message ?? "error"}`;
}

/* -------------------------------------------------------------------------- */
/* Anclar / dejar donde están                                                  */
/* -------------------------------------------------------------------------- */

/** Ancla la temporada a una de las carreras A del atleta (null = sin ancla). */
export async function anclarLaTemporada(
  supabase: ClienteDelAncla,
  args: { planId: string; coachId: string; carreraId: string | null },
): Promise<ResultadoDelAncla<{ carreraId: string | null; fecha: string | null }>> {
  const p = await planDelEntrenador(supabase, args.planId, args.coachId);
  if (!p.ok) return p;
  let fecha: string | null = null;
  if (args.carreraId) {
    const { carreras, error } = await leerCarrerasDelAtleta(supabase, p.data.athleteId);
    if (error) return { ok: false, error: `No se pudieron leer sus carreras: ${error}` };
    const c = carreras.find((x) => x.carreraId === args.carreraId);
    if (!c) return { ok: false, error: "Esa carrera no es de este atleta." };
    if (c.prioridad !== "A") return { ok: false, error: "Solo se ancla a una carrera A." };
    fecha = c.fecha;
  }
  const { error } = await supabase
    .from("periodizations")
    .update({ carrera_ancla_id: args.carreraId, carrera_ancla_fecha: fecha })
    .eq("id", args.planId);
  if (error) return { ok: false, error: errorDeEscritura(error, "anclar la temporada") };
  return { ok: true, data: { carreraId: args.carreraId, fecha } };
}

/** La fecha de hoy de la carrera anclada y cuántas semanas se movió. */
async function cuantoSeMovio(
  supabase: ClienteDelAncla,
  plan: PlanAnclado & { athleteId: string },
): Promise<ResultadoDelAncla<{ fecha: string; semanas: number }>> {
  if (!plan.carreraAnclaId || !plan.carreraAnclaFecha) return { ok: false, error: "La temporada no está anclada a una carrera A." };
  const { carreras } = await leerCarrerasDelAtleta(supabase, plan.athleteId);
  const actual = await fechaActualDeLaCarrera(supabase, plan.carreraAnclaId, carreras);
  if (!actual) return { ok: false, error: "No se encuentra la carrera A de la temporada." };
  return { ok: true, data: { fecha: actual.fecha, semanas: semanasQueSeMovio(plan.carreraAnclaFecha, actual.fecha) } };
}

/** «Dejarlos donde están»: re-ancla a la fecha de ahora sin mover nada. */
export async function dejarLosBloquesDondeEstan(
  supabase: ClienteDelAncla,
  args: { planId: string; coachId: string },
): Promise<ResultadoDelAncla<{ fecha: string }>> {
  const p = await planDelEntrenador(supabase, args.planId, args.coachId);
  if (!p.ok) return p;
  const c = await cuantoSeMovio(supabase, p.data);
  if (!c.ok) return c;
  const { error } = await supabase.from("periodizations").update({ carrera_ancla_fecha: c.data.fecha }).eq("id", args.planId);
  if (error) return { ok: false, error: errorDeEscritura(error, "guardar la fecha de la carrera") };
  return { ok: true, data: { fecha: c.data.fecha } };
}

/* -------------------------------------------------------------------------- */
/* Mover                                                                        */
/* -------------------------------------------------------------------------- */

export interface BloquesMovidos {
  semanas: number;
  movidas: number;
  respetadas: number;
  quitadas: number;
  nuevas: number;
  sesiones: number;
}

type Asignacion = { id: string; microcycle_id: string; scheduled_date: string; status: string; completed_at: string | null };

async function leerSesiones(supabase: ClienteDelAncla, ids: readonly string[]): Promise<Asignacion[] | null> {
  const out: Asignacion[] = [];
  for (let i = 0; i < ids.length; i += TANDA) {
    const { data, error } = await supabase
      .from("workout_assignments")
      .select("id, microcycle_id, scheduled_date, status, completed_at")
      .in("microcycle_id", ids.slice(i, i + TANDA));
    if (error) return null;
    out.push(...((data ?? []) as Asignacion[]));
  }
  return out;
}

/**
 * Corre la fecha de las filas de `tabla` de esas semanas N semanas, una
 * fecha cada vez y en el orden que no pisa (hacia delante, de la última a la
 * primera), solo las que cumplen `filtro`.
 */
async function correrFechas(
  supabase: ClienteDelAncla,
  tabla: "workout_assignments" | "ai_workout_proposals",
  semanas: number,
  ids: readonly string[],
  fechas: readonly string[],
  filtro: { columna: string; valor: string },
): Promise<{ ok: true; filas: number } | { ok: false; error: string }> {
  const orden = [...new Set(fechas)].sort((a, b) => (semanas > 0 ? b.localeCompare(a) : a.localeCompare(b)));
  let filas = 0;
  for (const d of orden) {
    for (let i = 0; i < ids.length; i += TANDA) {
      const { data, error } = await supabase
        .from(tabla)
        .update({ scheduled_date: sumarDias(d, 7 * semanas) })
        .in("microcycle_id", ids.slice(i, i + TANDA))
        .eq("scheduled_date", d)
        .eq(filtro.columna, filtro.valor)
        .select("id");
      if (error) return { ok: false, error: error.message ?? "error" };
      filas += (data ?? []).length;
    }
  }
  return { ok: true, filas };
}

/**
 * La instantánea y el apunte que `mover_bloques` guarda en su transacción, si
 * el historial está activado y la temporada es de un atleta (como
 * `apuntarAntesDe`). Nunca lanza: sin historial, los dos a null.
 */
async function historialDelMover(
  supabase: ClienteDelAncla,
  planId: string,
): Promise<{ instantanea: ContenidoDeInstantanea | null; apunte: ApunteDeUltimoCambio | null }> {
  const nada = { instantanea: null, apunte: null };
  try {
    if (!(await historialDisponible(supabase))) return nada;
    const visible = await temporadaVisible(supabase, planId);
    if (!visible || visible.group_id) return nada;
    const temporada = await leerTemporada(supabase, planId);
    if (!temporada) return nada;
    // `deshacer` lo rellena la base con el id de la instantánea que guarda.
    const apunte = apunteDeCambio({ tipo: "mover_bloques", donde: null, deshacer: { instantanea_id: "", periodization_id: planId } });
    return { instantanea: instantaneaDe(temporada), apunte };
  } catch {
    return nada;
  }
}

/**
 * «Mover»: corre los bloques las semanas que se movió la carrera A.
 * `semanasEsperadas` es lo que vio el entrenador en la vista previa: si la
 * carrera ha vuelto a cambiar, no se mueve nada.
 */
export async function moverLosBloques(
  supabase: ClienteDelAncla,
  args: { planId: string; coachId: string; hoy: string; semanasEsperadas: number },
): Promise<ResultadoDelAncla<BloquesMovidos>> {
  const p = await planDelEntrenador(supabase, args.planId, args.coachId);
  if (!p.ok) return p;
  // El plan que recibe el del grupo: el siguiente «Aplicar» del grupo desharía el movimiento.
  const delGrupo = await vieneDelGrupo(supabase, args.planId);
  if (delGrupo === null) return { ok: false, error: "No se pudo comprobar si el plan viene del grupo." };
  if (delGrupo) return { ok: false, error: MENSAJE_PLAN_DEL_GRUPO };
  const c = await cuantoSeMovio(supabase, p.data);
  if (!c.ok) return c;
  const N = c.data.semanas;
  if (N === 0) return { ok: false, error: "La carrera A está donde se anclaron los bloques: no hay nada que mover." };
  if (N !== args.semanasEsperadas) return { ok: false, error: "La carrera A ha vuelto a cambiar de fecha: recarga y revisa la vista previa." };

  const leido = await leerLoQueSeMueve(supabase, { planId: args.planId, plan: { inicio: p.data.inicio, fin: p.data.fin }, semanas: N, hoy: args.hoy });
  if (!leido.ok) return leido;
  const plan: PlanDeMover = leido.data.plan;
  if (!plan.puedeMover) {
    return { ok: false, error: plan.choques.length > 0 ? `No se puede mover: ${plan.choques.join(" ")}` : "No hay semanas que mover." };
  }

  // Antes de escribir: ninguna sesión de lo que se mueve está hecha.
  const idsMovidas = plan.mover.map((m) => m.id);
  const sesiones = await leerSesiones(supabase, idsMovidas);
  if (!sesiones) return { ok: false, error: "No se pudieron leer las sesiones de las semanas que se mueven." };
  if (sesiones.some((s) => s.status !== "planned" || s.completed_at)) {
    return { ok: false, error: "Una semana que iba a moverse tiene sesiones hechas: recarga y revisa la vista previa." };
  }
  // Ni una sesión planificada a un día ya pasado (hacia atrás, en la semana en curso).
  if (sesiones.some((s) => sumarDias(s.scheduled_date, 7 * N) < args.hoy)) {
    return { ok: false, error: "Alguna sesión quedaría en un día ya pasado: muévelas a mano." };
  }

  // Con la migración 20261221110000: todo en UNA transacción, re-comprobado en SQL.
  const t = await moverEnUnaTransaccion(supabase, {
    planId: args.planId,
    hoy: args.hoy,
    semanas: N,
    anclaAntes: p.data.carreraAnclaFecha!,
    anclaNueva: c.data.fecha,
    plan,
    ...(await historialDelMover(supabase, args.planId)),
  });
  if (t.estado === "error") return { ok: false, error: t.error };
  if (t.estado === "hecho") {
    return {
      ok: true,
      data: {
        semanas: N,
        movidas: t.data.movidas,
        respetadas: plan.conRastro.length,
        quitadas: t.data.quitadas,
        nuevas: t.data.nuevas,
        sesiones: t.data.sesiones,
      },
    };
  }

  // Sin ella (PGRST202 / 42883): paso a paso, como hasta ahora.
  const aMedias = (que: string, e: string): ResultadoDelAncla<BloquesMovidos> => ({
    ok: false,
    error: `No se pudo ${que} (${e}). Puede haber quedado a medias: recarga y revisa la temporada.`,
  });

  await apuntarAntesDe(supabase, { planId: args.planId, tipo: "mover_bloques" });

  // 1. Hacia atrás, las vacías que no caben: se quitan, si SIGUEN vacías.
  if (plan.quitadas.length > 0) {
    const idsQ = plan.quitadas.map((s) => s.id);
    const siguen = await leerSesiones(supabase, idsQ);
    if (!siguen) return { ok: false, error: "No se pudo comprobar que las semanas que se quitan siguen vacías." };
    if (siguen.length > 0) return { ok: false, error: "Una semana que se iba a quitar ya tiene sesiones: recarga y revisa la vista previa." };
    const { error } = await supabase.from("microcycles").delete().in("id", idsQ);
    if (error) return { ok: false, error: errorDeEscritura(error, "quitar las semanas vacías") };
  }

  // 2. Las semanas, en el orden que no pisa el lunes de otra del mismo bloque.
  const orden = [...plan.mover].sort((a, b) => (N > 0 ? b.de.localeCompare(a.de) : a.de.localeCompare(b.de)));
  for (const m of orden) {
    const { data, error } = await supabase.from("microcycles").update({ week_start: m.a }).eq("id", m.id).eq("week_start", m.de).select("id");
    if (error) return aMedias("mover las semanas", error.message ?? "error");
    if ((data ?? []).length !== 1) return aMedias("mover las semanas", "una semana cambió mientras tanto");
  }

  // 3. Sus sesiones (solo las planificadas) y las propuestas de la IA pendientes.
  const corridas = await correrFechas(
    supabase,
    "workout_assignments",
    N,
    idsMovidas,
    sesiones.map((s) => s.scheduled_date),
    { columna: "status", valor: "planned" },
  );
  if (!corridas.ok) return aMedias("mover las sesiones", corridas.error);
  try {
    const fechas: string[] = [];
    for (let i = 0; i < idsMovidas.length; i += TANDA) {
      const prop = await supabase
        .from("ai_workout_proposals")
        .select("scheduled_date")
        .in("microcycle_id", idsMovidas.slice(i, i + TANDA))
        .eq("status", "pending");
      if (prop.error) break;
      fechas.push(...((prop.data ?? []) as Array<{ scheduled_date: string }>).map((x) => x.scheduled_date));
    }
    if (fechas.length > 0) await correrFechas(supabase, "ai_workout_proposals", N, idsMovidas, fechas, { columna: "status", valor: "pending" });
  } catch {
    /* fail-soft: las propuestas pendientes se pueden rechazar a mano */
  }

  // 4. Las semanas vacías del hueco de un bloque que se estira.
  if (plan.nuevas.length > 0) {
    const { error } = await supabase.from("microcycles").insert(plan.nuevas.map((n) => ({ mesocycle_id: n.bloqueId, week_start: n.lunes })));
    if (error) return aMedias("crear las semanas nuevas", error.message ?? "error");
  }

  // 5. Los bloques.
  for (const b of plan.bloques) {
    const { error } = await supabase.from("mesocycles").update({ start_date: b.despues.inicio, end_date: b.despues.fin }).eq("id", b.id);
    if (error) return aMedias("cambiar las fechas de los bloques", error.message ?? "error");
  }

  // 6. El plan, re-anclado a la fecha de ahora.
  const { error } = await supabase
    .from("periodizations")
    .update({ start_date: plan.plan.inicio, end_date: plan.plan.fin, carrera_ancla_fecha: c.data.fecha })
    .eq("id", args.planId);
  if (error) return aMedias("guardar las fechas de la temporada", error.message ?? "error");

  return {
    ok: true,
    data: {
      semanas: N,
      movidas: plan.mover.length,
      respetadas: plan.conRastro.length,
      quitadas: plan.quitadas.length,
      nuevas: plan.nuevas.length,
      sesiones: corridas.filas,
    },
  };
}
