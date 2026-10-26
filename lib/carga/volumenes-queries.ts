/**
 * volumenes-queries.ts — LA LECTURA de la tabla de volúmenes de un atleta
 * (`volumenes.ts`): lo hecho, las correcciones del entrenador y lo puesto en
 * sus planes, en la ventana que pide `ventanaDeVolumenes`. Cada cosa por su
 * lectura única:
 *   · lo hecho → `leerActividades` (lib/actividades/leer.ts), UNA lectura que
 *     cubre el anterior y las filas (pagina: «todo» no se corta en mil);
 *   · las correcciones → `leerCorreccionesDeCarga` (metrics-sql.ts), la misma
 *     del PMC y TODAS las del atleta (ver la llamada): el TSS de la tabla es
 *     el suyo también en los bordes;
 *   · lo puesto → los planes del atleta que tocan la ventana, sus semanas por
 *     `leerEstructurasGuardadas` y sus asignaciones por `leerLoPuestoDeAtletas`
 *     (carga-del-plan-queries.ts, por trozos de 40 semanas: los periodos largos
 *     no tocan el tope de mil filas). Lo de CUALQUIER plan suyo, como la forma
 *     prevista.
 *
 * Estados: lo hecho que no se pudo leer (o cualquier excepción) es
 * `ok: false` (nunca una tabla a ceros, y nunca un 500 de la ficha); el plan
 * que no se pudo leer deja la tabla con lo hecho y el motivo en
 * `errorDelPlan` (nunca «sin plan» en silencio).
 *
 * La llama `app/(app)/athletes/[id]/carga/page.tsx`. Y lo HECHO de las
 * semanas del mes abierto del calendario del atleta (`leerLoHechoDeLasSemanas`,
 * las mismas dos lecturas), lo llama `semanas-del-atleta-queries.ts`.
 */
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { leerActividades } from "@/lib/actividades/leer";
import type { AsignacionConCarga } from "@/lib/periodization/carga-del-plan";
import { leerLoPuestoDeAtletas } from "@/lib/periodization/carga-del-plan-queries";
import { leerEstructurasGuardadas } from "@/lib/periodization/mapa-temporada/estructura-guardada-queries";
import { shiftIso } from "@/lib/periodization/utils";
import { leerCorreccionesDeCarga } from "@/lib/actividades/metrics-sql";
import { segunLoPlanificadoDeLasMarcadas } from "@/lib/actividades/hecho-del-dia";
import { leerSesionesMarcadas } from "@/lib/actividades/hecho-del-dia-queries";
import type { PeriodoCurva } from "./periodo-curva";
import {
  hechoDeLasSemanas,
  tablaDeVolumenes,
  ventanaDeVolumenes,
  type Agrupacion,
  type TablaDeVolumenes,
  type Volumenes,
} from "./volumenes";

export type LecturaDeVolumenes =
  | { ok: true; tabla: TablaDeVolumenes; errorDelPlan: string | null }
  | { ok: false; error: string };

/** Lo puesto al atleta en sus planes que tocan `[desde, hasta]` (`desde: null` = sin límite). */
async function leerLoPuestoDelAtleta(
  supabase: SupabaseClient<Database>,
  athleteId: string,
  ventana: { desde: string | null; hasta: string },
): Promise<{ ok: true; asignaciones: AsignacionConCarga[] } | { ok: false; error: string }> {
  let q = supabase.from("periodizations").select("id, start_date, end_date").eq("athlete_id", athleteId).lte("start_date", ventana.hasta);
  if (ventana.desde) q = q.gte("end_date", ventana.desde);
  const { data, error } = await q;
  if (error) return { ok: false, error: error.message };
  const planes = (data ?? []) as Array<{ id: string; start_date: string; end_date: string }>;
  if (planes.length === 0) return { ok: true, asignaciones: [] };

  const sinContar = async () => ({ porSemana: new Map<string, number>(), error: null });
  const estructuras = await leerEstructurasGuardadas(supabase, planes, sinContar);
  const semanas: Array<{ id: string; planId: string }> = [];
  for (const plan of planes) {
    const est = estructuras.get(plan.id);
    if (!est || !est.ok) return { ok: false, error: est && !est.ok ? est.error : "No se pudieron leer las semanas del plan." };
    for (const s of est.data.guardado.semanas) {
      if (s.lunes <= ventana.hasta && (!ventana.desde || shiftIso(s.lunes, 6) >= ventana.desde)) {
        semanas.push({ id: s.id, planId: plan.id });
      }
    }
  }
  if (semanas.length === 0) return { ok: true, asignaciones: [] };

  const leido = (
    await leerLoPuestoDeAtletas([{ athleteId, semanas, desde: ventana.desde ?? "", hasta: ventana.hasta }])
  ).get(athleteId);
  if (!leido) return { ok: false, error: "No se pudieron leer los entrenos puestos." };
  if (!leido.ok) return { ok: false, error: leido.error };
  return { ok: true, asignaciones: [...leido.porPlan.values()].flatMap((ss) => ss.flatMap((s) => s.assignments)) };
}

/**
 * La tabla de volúmenes del atleta para el periodo de la URL. NUNCA lanza:
 * corre dentro del `Promise.all` de la página de análisis, y una excepción
 * aquí tumbaba la ficha entera (500). Cualquier fallo es `ok: false` con su
 * motivo, y la tarjeta lo dice; nunca una tabla vacía como si no hubiera datos.
 */
export async function leerVolumenes(
  supabase: SupabaseClient<Database>,
  athleteId: string,
  periodo: PeriodoCurva,
  agrupacion: Agrupacion,
  hoy: string,
): Promise<LecturaDeVolumenes> {
  try {
    return await leerVolumenesOLanzar(supabase, athleteId, periodo, agrupacion, hoy);
  } catch (err) {
    console.error("[leerVolumenes]", err);
    return { ok: false, error: err instanceof Error ? err.message : "Error de lectura" };
  }
}

async function leerVolumenesOLanzar(
  supabase: SupabaseClient<Database>,
  athleteId: string,
  periodo: PeriodoCurva,
  agrupacion: Agrupacion,
  hoy: string,
): Promise<LecturaDeVolumenes> {
  const ventana = ventanaDeVolumenes(periodo, agrupacion, hoy);
  const [act, cor, mar, plan] = await Promise.all([
    leerActividades(supabase, { athleteIds: [athleteId], desde: ventana.hecho.desde ?? undefined, hasta: ventana.hecho.hasta }),
    // TODAS las del atleta, sin ventana: una corrección cuenta en el día de su
    // SESIÓN y descarta la actividad emparejada, que puede caer en otro día
    // (la del 13-jul de una sesión del 12-jul; la de hoy de una sesión de
    // mañana). Con la ventana de lo hecho, esa actividad contaba su TSS aquí y
    // no en el PMC. Son pocas (las pone el entrenador a mano) y la lectura
    // pagina; `cargaDiaria` solo suma las de los días de las filas.
    leerCorreccionesDeCarga(supabase, [athleteId]),
    // Lo marcado hecho sin actividad cuenta con lo planificado (`hecho-del-dia.ts`, caso (b)).
    leerSesionesMarcadas(supabase, [athleteId], { desde: ventana.hecho.desde, hasta: ventana.hecho.hasta }),
    leerLoPuestoDelAtleta(supabase, athleteId, ventana.plan).catch((err: unknown) => ({
      ok: false as const,
      error: err instanceof Error ? err.message : "Error de lectura",
    })),
  ]);
  if (!act.ok) return { ok: false, error: act.error };
  if (!cor.ok) {
    console.error("[leerVolumenes] correcciones", cor.error);
    return { ok: false, error: cor.error };
  }
  if (!mar.ok) {
    console.error("[leerVolumenes] marcadas", mar.error);
    return { ok: false, error: mar.error };
  }
  if (!plan.ok) console.error("[leerVolumenes] plan", plan.error);

  return {
    ok: true,
    tabla: tablaDeVolumenes({
      periodo,
      agrupacion,
      hoy,
      actividades: [...act.actividades, ...segunLoPlanificadoDeLasMarcadas(mar.porAtleta.get(athleteId) ?? [], act.actividades)],
      correcciones: cor.porAtleta.get(athleteId) ?? [],
      asignaciones: plan.ok ? plan.asignaciones : null,
    }),
    errorDelPlan: plan.ok ? null : plan.error,
  };
}

export type LoHechoDeLasSemanas =
  | { estado: "ok"; porLunes: Record<string, Volumenes> }
  | { estado: "error"; mensaje: string };

/**
 * LO HECHO de unas semanas (sus lunes) de un atleta, hasta `hoy`: sus
 * actividades fundidas y las correcciones de su entrenador (TODAS, por lo
 * mismo que la tabla: una corrección cuenta en el día de su sesión), con
 * `hechoDeLasSemanas`. NUNCA lanza: un fallo es `error` con su motivo, y quien
 * lo pinta dice que no se pudo leer — nunca ceros.
 */
export async function leerLoHechoDeLasSemanas(
  supabase: SupabaseClient<Database>,
  athleteId: string,
  lunes: readonly string[],
  hoy: string,
): Promise<LoHechoDeLasSemanas> {
  if (lunes.length === 0) return { estado: "ok", porLunes: {} };
  try {
    const orden = [...lunes].sort();
    const desde = orden[0]!;
    const finDeLaUltima = shiftIso(orden[orden.length - 1]!, 6);
    const hasta = finDeLaUltima < hoy ? finDeLaUltima : hoy;
    if (desde > hoy) return { estado: "ok", porLunes: hechoDeLasSemanas({ lunes, hoy, actividades: [], correcciones: [] }) };
    const [act, cor, mar] = await Promise.all([
      leerActividades(supabase, { athleteIds: [athleteId], desde, hasta }),
      leerCorreccionesDeCarga(supabase, [athleteId]),
      leerSesionesMarcadas(supabase, [athleteId], { desde, hasta }),
    ]);
    if (!act.ok) return { estado: "error", mensaje: act.error };
    if (!cor.ok) return { estado: "error", mensaje: cor.error };
    if (!mar.ok) return { estado: "error", mensaje: mar.error };
    const actividades = [...act.actividades, ...segunLoPlanificadoDeLasMarcadas(mar.porAtleta.get(athleteId) ?? [], act.actividades)];
    return {
      estado: "ok",
      porLunes: hechoDeLasSemanas({ lunes, hoy, actividades, correcciones: cor.porAtleta.get(athleteId) ?? [] }),
    };
  } catch (err) {
    console.error("[leerLoHechoDeLasSemanas]", err);
    return { estado: "error", mensaje: err instanceof Error ? err.message : "Error de lectura" };
  }
}
