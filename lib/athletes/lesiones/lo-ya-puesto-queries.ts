/**
 * lo-ya-puesto-queries.ts — EL BANNER DE LESIÓN, «REVISAR» Y «DEVOLVER»
 * contra la BD (gestión de lesiones L4, propuesta §6). Recibe el cliente.
 * Las reglas son de `lo-ya-puesto.ts` (puro): aquí se lee, se escribe lo que
 * él decidió y se registra.
 *
 *  · `leerLoYaPuesto`: sus sesiones de hoy en adelante (de todos sus planes),
 *    sus ajustes vivos, sus lesiones y sus reportes de dolor; con eso, el
 *    banner (cuántas a revisar, cuántas a devolver, los avisos de dolor) y
 *    las filas de los dos diálogos. Fail-soft sin las migraciones.
 *  · `aplicarRevision`: lo decidido sobre lo ya puesto (cambiar el entreno en
 *    su sitio, quitarlo o dejarlo), con su registro. Si la fila venía del
 *    grupo, queda como su cambio (`registrarCambioIndividual`): el grupo no lo
 *    vuelve a pisar.
 *  · `devolver`: lo de antes, fila a fila; lo del grupo, con «Volver a lo del
 *    grupo» (`volverALoDelGrupo`). El ajuste queda como revertido.
 *  · `marcarDolorVisto`: «Visto» en un aviso de dolor.
 *
 * Lo llaman las acciones de `app/(app)/athletes/[id]/lo-ya-puesto-actions.ts`.
 */

import { disciplinaDelLibre } from "@/lib/periodization/disciplina-del-libre";
import { isMissingRelationError, leerLesionesConEtapas } from "@/lib/athletes/injuries-queries";
import { zonaYLado, type AthleteInjuryRow } from "@/lib/athletes/injuries";
import { avisosDeDolor, COLUMNAS_DE_REPORTE, type AvisoDeDolor, type ReporteDeDolor } from "@/lib/athletes/lesiones/dolor";
import { ETAPA_LABEL, etapaActual } from "@/lib/athletes/lesiones/etapas";
import { leerRecuperacionesPedidas } from "@/lib/athletes/lesiones/recuperacion-queries";
import { datosDelResumen, rangoDeLaSemana, resumenDeDolor, type Tendencia } from "@/lib/athletes/lesiones/resumen-de-dolor";
import { entradaDeLesionDelAtleta, fasesDelPlan, registrarAjustes } from "@/lib/athletes/lesiones/lesiones-para-adaptar-queries";
import { filasParaDevolver, lineasParaRevisar, type AjusteVivo, type FilaParaDevolver, type SesionYaPuesta } from "@/lib/athletes/lesiones/lo-ya-puesto";
import {
  idsDeEntrenosPorLesion,
  registroDeLinea,
  vistaPorLesion,
  type DecisionPorLesion,
  type FaseDeLaSemana,
  type FotoDeSesion,
  type LineaPorLesion,
  type RegistroDeAjuste,
  type VistaPorLesion,
} from "@/lib/athletes/lesiones/por-lesion";
import { antesDeTocarFila, registrarCambioIndividual, volverALoDelGrupo } from "@/lib/grupos/plan-del-grupo-escritura";
import { titulosDeEntrenos } from "@/lib/grupos/plan-del-grupo-queries";
import { cargarIndiceDelCatalogo } from "@/lib/periodization/duplicar-semanas";
import { isStrengthDoseTitle } from "@/lib/periodization/strength-volume";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SupabaseLike = any;

type Resultado<T> = { ok: true; data: T } | { ok: false; error: string };

/** Una lesión en el banner: «Rodilla derecho · Aguda». */
export interface LesionDelBanner {
  id: string;
  zona: string;
  etapa: string | null;
  /** Cuándo dijo «Me he recuperado» y espera respuesta (`null` = no lo ha dicho). */
  recuperacionPedidaEn: string | null;
  /** El resumen semanal de su dolor (`resumen-de-dolor.ts`); `null` = sin partes. */
  resumen: { rango: string; datos: string[]; tendencia: Tendencia | null } | null;
}

/** Una fila de «Revisar», lista para pintar. */
export interface FilaParaRevisar {
  assignmentId: string;
  fecha: string;
  original: string | null;
  vista: VistaPorLesion;
}

/** Una fila de «Devolver», lista para pintar. */
export interface FilaDevolverVista {
  ajusteId: string;
  fecha: string;
  ahora: string | null;
  antes: string | null;
  porque: string;
}

export interface LoYaPuesto {
  lesiones: LesionDelBanner[];
  revisar: FilaParaRevisar[];
  devolver: FilaDevolverVista[];
  dolor: AvisoDeDolor[];
}

const VACIO: LoYaPuesto = { lesiones: [], revisar: [], devolver: [], dolor: [] };

interface Leido {
  sesiones: SesionYaPuesta[];
  ajustes: AjusteVivo[];
  lesiones: AthleteInjuryRow[];
  lineas: Map<string, LineaPorLesion>;
  paraDevolver: FilaParaDevolver[];
  dolor: AvisoDeDolor[];
  reportes: ReporteDeDolor[];
  /** injuryId → cuándo dijo «Me he recuperado». */
  pedidas: Map<string, string>;
}

/** Sus planes → sus semanas → lo de hoy en adelante. */
interface SemanaDeSusPlanes {
  planId: string;
  weekStart: string;
  mesocycleId: string;
}

async function sesionesDesdeHoy(
  supabase: SupabaseLike,
  athleteId: string,
  hoy: string,
): Promise<Resultado<{ filas: Array<Record<string, unknown>>; semanas: SemanaDeSusPlanes[] }>> {
  const vacio = { ok: true as const, data: { filas: [], semanas: [] } };
  const { data: planes, error: pErr } = await supabase.from("periodizations").select("id").eq("athlete_id", athleteId);
  if (pErr) return { ok: false, error: "No he podido leer sus planes." };
  const planIds = ((planes ?? []) as Array<{ id: string }>).map((p) => p.id);
  if (planIds.length === 0) return vacio;
  const { data: mesos, error: mErr } = await supabase.from("mesocycles").select("id, periodization_id").in("periodization_id", planIds);
  if (mErr) return { ok: false, error: "No he podido leer sus bloques." };
  const planDelMeso = new Map(((mesos ?? []) as Array<{ id: string; periodization_id: string }>).map((m) => [m.id, m.periodization_id] as const));
  const mesoIds = [...planDelMeso.keys()];
  if (mesoIds.length === 0) return vacio;
  const { data: micros, error: cErr } = await supabase
    .from("microcycles")
    .select("id, week_start, mesocycle_id")
    .in("mesocycle_id", mesoIds)
    .gte("week_start", shiftDays(hoy, -6));
  if (cErr) return { ok: false, error: "No he podido leer sus semanas." };
  const lasSemanas = (micros ?? []) as Array<{ id: string; week_start: string; mesocycle_id: string }>;
  const semanas = lasSemanas.map((m) => ({ planId: planDelMeso.get(m.mesocycle_id)!, weekStart: m.week_start, mesocycleId: m.mesocycle_id }));
  const microIds = lasSemanas.map((m) => m.id);
  const out: Array<Record<string, unknown>> = [];
  for (let i = 0; i < microIds.length; i += 100) {
    const { data, error } = await supabase
      .from("workout_assignments")
      .select("id, microcycle_id, scheduled_date, workout_id, session_id, custom_description, planned_duration_s, status, group_slot_id")
      .in("microcycle_id", microIds.slice(i, i + 100))
      .gte("scheduled_date", hoy);
    if (error) return { ok: false, error: "No he podido leer su calendario." };
    out.push(...((data ?? []) as Array<Record<string, unknown>>));
  }
  return { ok: true, data: { filas: out, semanas } };
}

function shiftDays(iso: string, d: number): string {
  const x = new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)));
  x.setUTCDate(x.getUTCDate() + d);
  return x.toISOString().slice(0, 10);
}

async function leer(supabase: SupabaseLike, athleteId: string, hoy: string, decisiones?: ReadonlyMap<string, DecisionPorLesion>): Promise<Resultado<Leido | null>> {
  const todas = await leerLesionesConEtapas(supabase, (q: SupabaseLike) => q.eq("athlete_id", athleteId));
  if (todas.error) return todas.noDesplegada ? { ok: true, data: null } : { ok: false, error: "No he podido leer sus lesiones." };
  if (todas.rows.length === 0) return { ok: true, data: null };

  const [ajRes, repRes, ses, pedidas] = await Promise.all([
    supabase.from("injury_adjustments").select("id, injury_id, assignment_id, slot_id, accion, antes, despues, porque").eq("athlete_id", athleteId).is("revertido_en", null),
    supabase.from("injury_reports").select(COLUMNAS_DE_REPORTE).eq("athlete_id", athleteId).gte("fecha", shiftDays(hoy, -60)),
    sesionesDesdeHoy(supabase, athleteId, hoy),
    leerRecuperacionesPedidas(supabase, [athleteId]),
  ]);
  if (!pedidas.ok) return pedidas;
  if (ajRes.error && !isMissingRelationError(ajRes.error)) return { ok: false, error: "No he podido leer lo adaptado por lesión." };
  if (!ses.ok) return ses;
  const ajustes: AjusteVivo[] = ((ajRes.data ?? []) as Array<Record<string, unknown>>).map((a) => ({
    id: a.id as string,
    injuryId: a.injury_id as string,
    assignmentId: (a.assignment_id as string | null) ?? null,
    slotId: (a.slot_id as string | null) ?? null,
    accion: a.accion as string,
    antes: (a.antes as FotoDeSesion | null) ?? null,
    despues: (a.despues as FotoDeSesion | null) ?? null,
    porque: (a.porque as string) ?? "",
  }));
  // Sin la tabla de dolor (migración 20261024130000 sin aplicar): sin avisos de dolor.
  const reportes = repRes.error ? [] : ((repRes.data ?? []) as ReporteDeDolor[]);

  const index = await cargarIndiceDelCatalogo(supabase);
  const porWorkout = new Map(index.map((r) => [r.workoutId, r] as const));
  const entrada = await entradaDeLesionDelAtleta(supabase, { athleteId, planId: "", semanas: [], index, hoy, ...(decisiones ? { decisiones } : {}) });
  if (!entrada.ok) return entrada;
  // La fase de cada semana, plan a plan (puede tener la temporada en varios contenedores).
  if (entrada.entrada) {
    const fases = new Map<string, FaseDeLaSemana>();
    const porPlan = new Map<string, SemanaDeSusPlanes[]>();
    for (const s of ses.data.semanas) porPlan.set(s.planId, [...(porPlan.get(s.planId) ?? []), s]);
    for (const [planId, semanas] of porPlan) for (const [k, v] of await fasesDelPlan(supabase, planId, semanas)) fases.set(k, v);
    entrada.entrada.fases = fases;
  }
  const codigo = entrada.entrada?.catalogo.discCodigoPorId ?? new Map<number, string>();
  const sesiones: SesionYaPuesta[] = ses.data.filas.map((a) => {
    const b = a.workout_id != null ? porWorkout.get(a.workout_id as number) : undefined;
    const fuerza = a.workout_id == null && a.session_id == null && isStrengthDoseTitle(a.custom_description as string | null);
    // Un Libre de resistencia (lo que deja «Aplicar» con su cabecera «Carrera»): su deporte, el de la cabecera.
    const delLibre = !b && !fuerza && a.workout_id == null && a.session_id == null ? disciplinaDelLibre(a.custom_description as string | null) : null;
    return {
      id: a.id as string,
      fecha: a.scheduled_date as string,
      microcycleId: a.microcycle_id as string,
      disciplina: fuerza ? "gimnasio" : b ? (codigo.get(b.disciplineId) ?? null) : delLibre && delLibre !== "gimnasio" ? delLibre : null,
      zona: b?.zoneCode ?? null,
      workoutId: (a.workout_id as number | null) ?? null,
      titulo: (a.custom_description as string | null) ?? null,
      duracionS: (a.planned_duration_s as number | null) ?? b?.targetDurationS ?? null,
      peldano: b?.variationIndex ?? null,
      groupSlotId: (a.group_slot_id as string | null) ?? null,
      status: a.status as SesionYaPuesta["status"],
    };
  });
  const lineas = entrada.entrada ? lineasParaRevisar(sesiones, ajustes, entrada.entrada) : new Map<string, LineaPorLesion>();
  const deAlta = new Set(todas.rows.filter((l) => l.status === "historica").map((l) => l.id));
  return {
    ok: true,
    data: {
      sesiones,
      ajustes,
      lesiones: todas.rows,
      lineas,
      paraDevolver: filasParaDevolver(ajustes, deAlta, sesiones, hoy),
      dolor: avisosDeDolor(reportes, todas.rows, hoy),
      reportes,
      pedidas: new Map(pedidas.data.map((p) => [p.injuryId, p.pedidaEn] as const)),
    },
  };
}

/** El banner y las filas de «Revisar» y «Devolver». `VACIO` = nada que decir. */
export async function leerLoYaPuesto(
  supabase: SupabaseLike,
  athleteId: string,
  hoy: string,
  decisiones?: ReadonlyMap<string, DecisionPorLesion>,
): Promise<Resultado<LoYaPuesto>> {
  const r = await leer(supabase, athleteId, hoy, decisiones);
  if (!r.ok) return r;
  if (!r.data) return { ok: true, data: VACIO };
  const d = r.data;
  const ids = new Set<number>(idsDeEntrenosPorLesion(d.lineas.values()));
  for (const f of d.paraDevolver) {
    if (f.antes?.workoutId != null) ids.add(f.antes.workoutId);
    if (f.despues?.workoutId != null) ids.add(f.despues.workoutId);
  }
  const titulos = ids.size > 0 ? await titulosDeEntrenos(supabase, [...ids]) : new Map<number, string>();
  const nombre = (id: number | null, t: string | null) => (id != null ? (titulos.get(id) ?? null) : t);
  const porId = new Map(d.sesiones.map((s) => [s.id, s] as const));
  return {
    ok: true,
    data: {
      lesiones: d.lesiones
        .filter((l) => l.status !== "historica")
        .map((l) => {
          const e = etapaActual({ etapas: l.etapas ?? [], etapa_actual_id: l.etapa_actual_id ?? null });
          const r = resumenDeDolor(
            d.reportes.filter((x) => x.injury_id === l.id),
            hoy,
          );
          return {
            id: l.id,
            zona: zonaYLado(l),
            etapa: e ? ETAPA_LABEL[e.etapa] : null,
            recuperacionPedidaEn: d.pedidas.get(l.id) ?? null,
            resumen: r ? { rango: rangoDeLaSemana(r.semana), datos: datosDelResumen(r), tendencia: r.tendencia } : null,
          };
        }),
      revisar: [...d.lineas.values()]
        .map((l) => ({
          assignmentId: l.clave,
          fecha: porId.get(l.clave)?.fecha ?? "",
          original: nombre(l.original.workoutId, l.original.titulo),
          vista: vistaPorLesion(l.ajuste, l.decision, l.elegida, l.resultado, nombre),
        }))
        .sort((a, b) => a.fecha.localeCompare(b.fecha)),
      devolver: d.paraDevolver.map((f) => ({
        ajusteId: f.ajusteId,
        fecha: f.fecha,
        ahora: f.accion === "quitar" ? null : nombre(f.despues?.workoutId ?? null, f.despues?.titulo ?? null),
        antes: f.slotId ? null : nombre(f.antes?.workoutId ?? null, f.antes?.titulo ?? null),
        porque: f.porque,
      })),
      dolor: d.dolor,
    },
  };
}

/** Lo decidido en «Revisar»: cambia en su sitio, quita o deja, y lo registra. Recalcula: nunca se fía del navegador. */
export async function aplicarRevision(
  supabase: SupabaseLike,
  athleteId: string,
  hoy: string,
  decisiones: ReadonlyMap<string, DecisionPorLesion>,
): Promise<Resultado<{ cambiadas: number; quitadas: number; dejadas: number }>> {
  const r = await leer(supabase, athleteId, hoy, decisiones);
  if (!r.ok) return r;
  if (!r.data) return { ok: true, data: { cambiadas: 0, quitadas: 0, dejadas: 0 } };
  const porId = new Map(r.data.sesiones.map((s) => [s.id, s] as const));
  const registros: RegistroDeAjuste[] = [];
  let cambiadas = 0;
  let quitadas = 0;
  let dejadas = 0;
  for (const l of r.data.lineas.values()) {
    const res = l.resultado;
    const s = porId.get(l.clave);
    if (!res || !s) continue;
    const base = { athleteId, fecha: s.fecha, microcycleId: s.microcycleId };
    if (res.tipo === "poner" && res.accion === "sin_adaptar") {
      const foto: FotoDeSesion = { fecha: s.fecha, ...l.original, microcycleId: s.microcycleId };
      registros.push({
        injury_id: l.ajuste.lesion.injuryId,
        athlete_id: athleteId,
        stage_id: l.ajuste.lesion.stageId,
        assignment_id: s.id,
        slot_id: s.groupSlotId,
        accion: "como_el_grupo",
        antes: foto,
        despues: foto,
        porque: l.ajuste.porque.slice(0, 500),
      });
      dejadas += 1;
      continue;
    }
    const delGrupo = s.groupSlotId ? await antesDeTocarFila(supabase, s.id) : null;
    if (res.tipo === "quitar") {
      const { error } = await supabase.from("workout_assignments").delete().eq("id", s.id).eq("status", "planned");
      if (error) return { ok: false, error: "No he podido quitar una sesión." };
      await registrarCambioIndividual(supabase, delGrupo, "quitar");
      quitadas += 1;
    } else if (res.accion === "reducir" && res.workoutId === s.workoutId && (res.workoutId != null || (res.titulo ?? null) === (s.titulo ?? null))) {
      // Recortada por la carga de la etapa: la MISMA sesión (su texto, su marco), más corta.
      const { error } = await supabase
        .from("workout_assignments")
        .update({ planned_duration_s: res.duracionS, planned_tss: null, is_manual_override: true })
        .eq("id", s.id)
        .eq("status", "planned");
      if (error) return { ok: false, error: "No he podido cambiar una sesión." };
      await registrarCambioIndividual(supabase, delGrupo, "editar");
      cambiadas += 1;
    } else {
      const { error } = await supabase
        .from("workout_assignments")
        .update({
          workout_id: res.workoutId,
          planned_duration_s: res.duracionS,
          session_id: null,
          // Su sesión de texto trasladada o recortada: el texto nuevo ES la sesión.
          custom_description: res.workoutId == null ? res.titulo : null,
          planned_tss: null,
          override_warmup_session_id: null,
          override_cooldown_session_id: null,
          is_manual_override: true,
        })
        .eq("id", s.id)
        .eq("status", "planned");
      if (error) return { ok: false, error: "No he podido cambiar una sesión." };
      await registrarCambioIndividual(supabase, delGrupo, "editar");
      cambiadas += 1;
    }
    const reg = registroDeLinea(l, { ...base, assignmentId: res.tipo === "quitar" ? null : s.id });
    if (reg) registros.push({ ...reg, slot_id: s.groupSlotId });
  }
  await registrarAjustes(supabase, registros);
  return { ok: true, data: { cambiadas, quitadas, dejadas } };
}

/** «Devolver» lo elegido: lo de antes, o lo del grupo. El ajuste queda revertido. */
export async function devolver(
  supabase: SupabaseLike,
  athleteId: string,
  hoy: string,
  ajusteIds: readonly string[],
): Promise<Resultado<{ devueltas: number; errores: string[] }>> {
  const r = await leer(supabase, athleteId, hoy);
  if (!r.ok) return r;
  if (!r.data) return { ok: true, data: { devueltas: 0, errores: [] } };
  const elegidas = new Set(ajusteIds);
  const errores: string[] = [];
  let devueltas = 0;
  for (const f of r.data.paraDevolver.filter((x) => elegidas.has(x.ajusteId))) {
    let ok = true;
    if (f.slotId) {
      const v = await volverALoDelGrupo(supabase, athleteId, f.slotId, hoy);
      if (!v.ok) {
        ok = false;
        errores.push(v.error);
      }
    } else if (f.accion === "quitar") {
      const { error } = await supabase.from("workout_assignments").insert({
        microcycle_id: f.antes!.microcycleId,
        scheduled_date: f.antes!.fecha,
        workout_id: f.antes!.workoutId,
        planned_duration_s: f.antes!.duracionS,
        status: "planned",
        is_manual_override: true,
      });
      if (error) {
        ok = false;
        errores.push("No he podido volver a poner una sesión quitada.");
      }
    } else if (f.assignmentId && f.antes) {
      const { error } = await supabase
        .from("workout_assignments")
        .update({
          workout_id: f.antes.workoutId,
          custom_description: f.antes.workoutId == null ? f.antes.titulo : null,
          planned_duration_s: f.antes.duracionS,
          session_id: null,
          planned_tss: null,
        })
        .eq("id", f.assignmentId)
        .eq("status", "planned");
      if (error) {
        ok = false;
        errores.push("No he podido devolver una sesión.");
      }
    }
    if (!ok) continue;
    const { error } = await supabase.from("injury_adjustments").update({ revertido_en: new Date().toISOString() }).eq("id", f.ajusteId);
    if (error && !isMissingRelationError(error)) console.error("[lesiones] marcar devuelto:", error.message);
    devueltas += 1;
  }
  return { ok: true, data: { devueltas, errores } };
}

/** «Visto» en un aviso de dolor. */
export async function marcarDolorVisto(supabase: SupabaseLike, athleteId: string, reporteId: string): Promise<Resultado<null>> {
  const { error } = await supabase.from("injury_reports").update({ visto_en: new Date().toISOString() }).eq("id", reporteId).eq("athlete_id", athleteId);
  if (error) return { ok: false, error: isMissingRelationError(error) ? "Falta la migración del dolor." : "No he podido marcarlo." };
  return { ok: true, data: null };
}
