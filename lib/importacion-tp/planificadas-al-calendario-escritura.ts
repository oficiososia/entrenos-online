/**
 * LO PLANIFICADO DEL CORPUS → EL CALENDARIO (escritura) — mete las sesiones
 * planificadas de TrainingPeaks de UN atleta (`corpus_sesiones`, por su
 * seudónimo) en SU plan como entrenos «Libre». Las reglas viven en
 * `planificadas-al-calendario.ts` (puro); aquí solo se lee y se escribe.
 *
 * Pasos:
 *   1 · Su plan. Si ya tiene uno colgado del plan del grupo (`group_plan_id`),
 *       ése. Si no, se crea COMO LO CREA «Aplicar» (plan-del-grupo-escritura.ts,
 *       `escribirAtleta`): colgado del grupo, con la estructura del grupo
 *       (`estructuraGuardadaDelPlan` + `estructuraParaElAtleta`) y, delante,
 *       un bloque de base desde su primera sesión (`estructuraConSemanasPrevias`);
 *       se escribe con `insertarEstructura` y copia la descarga y las horas a
 *       mano del grupo igual que «Aplicar». Si tiene OTRO plan suelto que se
 *       solapa, PARA: no se decide por él a cuál va.
 *   2 · Las filas: el Libre de cada sesión (`libreDeSesionPlanificada`), en la
 *       semana de su fecha, con los mismos campos que pone `assignWorkout`
 *       (app/(app)/periodization/actions.ts): `workout_id` null, el texto en
 *       `custom_description`, `planned_duration_s`, `is_manual_override: true`.
 *       Lo que ya está (misma fecha + mismo texto, `yaEsta`) no se toca.
 *
 * `dryRun` cuenta sin escribir. Devuelve lo creado (ids) para deshacer.
 * Cliente estructural: el script lo usa con service-role (como
 * scripts/reparse-workout-structures.ts); no hay pantalla que lo llame.
 */

import { estructuraParaElAtleta, lunesDe } from "@/lib/grupos/estructura-del-plan";
import { estructuraGuardadaDelPlan, idsDeFase, insertarEstructura } from "@/lib/grupos/plan-del-grupo-escritura";
import type { SupabaseLike } from "@/lib/grupos/pertenencia";
import { perfilDelAtleta } from "@/lib/corpus/perfil";
import { leerSesionesDelPerfil } from "@/lib/corpus/sesiones";
import { guardarFactoresDeDescarga, leerFactoresDeDescarga } from "@/lib/periodization/factor-de-descarga-queries";
import { copiarHorasAMano } from "@/lib/periodization/horas-a-mano-queries";
import {
  estructuraConSemanasPrevias,
  libreDeSesionPlanificada,
  yaEsta,
  type LibreDeTp,
  type SesionPlanificada,
} from "./planificadas-al-calendario";

export interface EncargoDeAtleta {
  athleteId: string;
  nombrePlan: string;
  /** El plan del grupo del que cuelga. */
  grupoPlanId: string;
  desde: string;
  hasta: string;
  dryRun: boolean;
}

export interface InformeDeAtleta {
  athleteId: string;
  planId: string | null;
  planCreado: boolean;
  /** Por lunes: nuevas / ya estaban / sin entrar. */
  porSemana: Record<string, { nuevas: number; yaEstaban: number; sinEntrar: number; rodajes: number; fuerza: number }>;
  creadas: string[];
  sinEntrar: Array<{ fecha: string; motivo: string }>;
  error?: string;
}

type Fila = { id: string; scheduled_date: string; custom_description: string | null };

export async function importarPlanificadasDelAtleta(supabase: SupabaseLike, e: EncargoDeAtleta): Promise<InformeDeAtleta> {
  const informe: InformeDeAtleta = { athleteId: e.athleteId, planId: null, planCreado: false, porSemana: {}, creadas: [], sinEntrar: [] };
  const cuenta = (fecha: string) => {
    const ws = lunesDe(fecha);
    return (informe.porSemana[ws] ??= { nuevas: 0, yaEstaban: 0, sinEntrar: 0, rodajes: 0, fuerza: 0 });
  };

  // 0 · Sus sesiones: el seudónimo por `perfilDelAtleta` y las filas por
  //     `leerSesionesDelPerfil` (los únicos pasos al corpus, paginados).
  type Cliente = Parameters<typeof perfilDelAtleta>[0];
  const db = supabase as unknown as Cliente;
  const perfil = await perfilDelAtleta(db, e.athleteId);
  if (!perfil.ok) return { ...informe, error: `leer su seudónimo: ${perfil.error.message ?? "error"}` };
  if (!perfil.perfilId) return informe;
  const { filas: ses, error: sErr } = await leerSesionesDelPerfil<SesionPlanificada>(
    db,
    perfil.perfilId,
    "workout_day, tipo, titulo, descripcion, duracion_planificada_h",
    { desde: e.desde, hasta: e.hasta },
  );
  if (sErr) return { ...informe, error: `leer sus sesiones: ${sErr.message ?? "error"}` };
  const libres: LibreDeTp[] = [];
  for (const s of ses) {
    const r = libreDeSesionPlanificada(s);
    if (r.ok) libres.push(r.libre);
    else {
      informe.sinEntrar.push({ fecha: r.fecha, motivo: r.motivo });
      cuenta(r.fecha).sinEntrar++;
    }
  }
  if (libres.length === 0) return informe;

  // 1 · Su plan.
  const { data: planes, error: pErr } = await supabase
    .from("periodizations")
    .select("id, start_date, end_date, group_plan_id")
    .eq("athlete_id", e.athleteId);
  if (pErr) return { ...informe, error: `leer sus planes: ${pErr.message}` };
  const lista = (planes ?? []) as Array<{ id: string; start_date: string; end_date: string; group_plan_id: string | null }>;
  const { data: g, error: gErr } = await supabase.from("periodizations").select("id, start_date, end_date").eq("id", e.grupoPlanId).single();
  if (gErr || !g) return { ...informe, error: `leer el plan del grupo: ${gErr?.message ?? "no está"}` };
  const grupo = g as { id: string; start_date: string; end_date: string };
  const primera = libres[0]!.fecha;
  const vinculado = lista.find((p) => p.group_plan_id === e.grupoPlanId);
  const inicio = lunesDe(primera) < grupo.start_date ? lunesDe(primera) : grupo.start_date;
  const solapado = lista.find((p) => p.group_plan_id == null && p.start_date <= grupo.end_date && p.end_date >= inicio);
  if (!vinculado && solapado) return { ...informe, error: `ya tiene otro plan (${solapado.id}) que se solapa: no decido a cuál va` };

  let semanaIdPorLunes: Record<string, string> = {};
  if (vinculado) {
    informe.planId = vinculado.id;
    const { data: mesos } = await supabase.from("mesocycles").select("id").eq("periodization_id", vinculado.id);
    const { data: micros } = await supabase
      .from("microcycles")
      .select("id, week_start")
      .in("mesocycle_id", ((mesos ?? []) as Array<{ id: string }>).map((m) => m.id));
    for (const m of (micros ?? []) as Array<{ id: string; week_start: string }>) semanaIdPorLunes[m.week_start] = m.id;
  } else if (!e.dryRun) {
    const fases = await idsDeFase(supabase);
    if (!fases.ok) return { ...informe, error: fases.error };
    const leida = await estructuraGuardadaDelPlan(supabase, grupo.id, grupo.start_date, grupo.end_date);
    const est = estructuraConSemanasPrevias(estructuraParaElAtleta(leida.estructura, null), primera, fases.data.get("base")!);
    const { data: p, error: cErr } = await supabase
      .from("periodizations")
      .insert({ athlete_id: e.athleteId, group_plan_id: grupo.id, name: e.nombrePlan, start_date: est.start_date, end_date: est.end_date })
      .select("id")
      .single();
    if (cErr || !p) return { ...informe, error: `crear su plan: ${cErr?.message ?? "sin id"}` };
    const planId = (p as { id: string }).id;
    const r = await insertarEstructura(supabase, planId, est.bloques, est.semanas);
    if (!r.ok) {
      await supabase.from("periodizations").delete().eq("id", planId);
      return { ...informe, error: r.error };
    }
    // Como «Aplicar»: la descarga de cada bloque del grupo y las horas a mano.
    // Los bloques del grupo van detrás del de base cuando lo hay.
    const desfase = est.bloques.length - leida.bloques.length;
    const factores = await leerFactoresDeDescarga(supabase, leida.bloques.map((b) => b.id));
    const copia = leida.bloques.flatMap((b, i) => {
      const f = factores.porBloque.get(b.id);
      const destino = r.data.mesoIdPorOrden[i + desfase];
      return f != null && destino ? [{ mesocycleId: destino, factor: f }] : [];
    });
    if (copia.length > 0) await guardarFactoresDeDescarga(supabase, copia);
    await copiarHorasAMano(supabase, leida.micros, r.data.semanaIdPorLunes);
    informe.planId = planId;
    informe.planCreado = true;
    semanaIdPorLunes = r.data.semanaIdPorLunes;
  }

  // 2 · Lo que ya hay.
  const existentes: Fila[] = [];
  const microIds = Object.values(semanaIdPorLunes);
  for (let i = 0; i < microIds.length; i += 100) {
    const { data, error } = await supabase
      .from("workout_assignments")
      .select("id, scheduled_date, custom_description")
      .in("microcycle_id", microIds.slice(i, i + 100));
    if (error) return { ...informe, error: `leer su calendario: ${error.message}` };
    existentes.push(...((data ?? []) as Fila[]));
  }

  // 3 · Las nuevas.
  const nuevas: Array<{ libre: LibreDeTp; microcycleId: string | null }> = [];
  for (const l of libres) {
    const c = cuenta(l.fecha);
    if (yaEsta(l, existentes)) {
      c.yaEstaban++;
      continue;
    }
    const microcycleId = semanaIdPorLunes[lunesDe(l.fecha)] ?? null;
    if (!microcycleId && !(e.dryRun && !vinculado)) {
      c.sinEntrar++;
      informe.sinEntrar.push({ fecha: l.fecha, motivo: "su plan no tiene esa semana" });
      continue;
    }
    c.nuevas++;
    if (l.rodaje) c.rodajes++;
    if (l.clase === "fuerza") c.fuerza++;
    nuevas.push({ libre: l, microcycleId });
  }
  if (e.dryRun || nuevas.length === 0) return informe;

  const filas = nuevas.map(({ libre, microcycleId }) => ({
    microcycle_id: microcycleId!,
    scheduled_date: libre.fecha,
    workout_id: null,
    custom_description: libre.texto,
    planned_duration_s: libre.duracionS,
    is_manual_override: true,
  }));
  const { data: ins, error: iErr } = await supabase.from("workout_assignments").insert(filas).select("id");
  if (iErr) return { ...informe, error: `crear las sesiones: ${iErr.message}` };
  informe.creadas = ((ins ?? []) as Array<{ id: string }>).map((r) => r.id);
  return informe;
}
