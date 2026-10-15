/**
 * fuente-del-atleta-queries.ts — LA LECTURA del mapa de temporada de UN
 * ATLETA (`/athletes/[id]/temporada`): lo mismo que
 * `leerMapaDelGrupo` (lib/grupos/mapa-del-grupo-queries.ts) da para un grupo,
 * pero desde el plan del atleta, todo ya RESUELTO para que la pantalla
 * recalcule el mapa en el navegador a cada gesto.
 *
 * Cada cosa en su fuente única, las mismas que el grupo:
 *   · horas → `horasDelAtleta`; ciclo → `resolverCicloDeRecuperacion` (con el
 *     override del plan abierto); ambas dentro de `atletaDelMapa`;
 *   · el ancla de la forma → `formaDeHoy` (hoy, su CTL y su ATL y lo real
 *     desde el plan; `null` = no hay ancla);
 *   · lo puesto en el plan, en TSS por día → `leerCargaColocada` (la forma
 *     de las semanas con sesiones sale de ellas);
 *   · carreras → `leerCarrerasEfectivasDeVarios` (lib/carreras/leer-carreras.ts,
 *     el ÚNICO resolvedor: las de su grupo ∪ las suyas, con su ventana);
 *   · niveles → `cargarTraducciones` + `nivelesDeAtletas` (lib/grupos);
 *   · mezclas de zonas → `leerMezclasDeZonas` (la metodología del plan, o la
 *     de andamiaje);
 *   · el plan → `leerPlanDelAtleta`: bloques, semanas, casillas
 *     (`mesocycle_discipline_intent`), entrenos por semana y vínculo con el
 *     plan del grupo.
 *
 * Estados explícitos: no_existe, error y ok. Sin plan, `plan` es null y la
 * pantalla abre un borrador. Lo llaman las páginas
 * `app/(app)/athletes/[id]/temporada/page.tsx` (el mapa) y
 * `app/(app)/periodization/[id]/temporada/page.tsx` (`duenoDelPlan`, para ir a él).
 */

import "server-only";

import { leerCarrerasEfectivasDeVarios } from "@/lib/carreras/leer-carreras";
import type { ParticipacionLeida } from "@/lib/grupos/mapa-del-grupo";
import { fetchPertenencia } from "@/lib/grupos/pertenencia";
import { cargarTraducciones, nivelesDeAtletas } from "@/lib/grupos/plan-del-grupo-queries";
import { formaDeHoy } from "@/lib/periodization/ctl-de-hoy";
import { leerCargaColocada } from "@/lib/periodization/carga-del-plan-queries";
import { shiftIso, todayIso } from "@/lib/periodization/utils";
import type { SupabaseLike } from "./casillas-queries";
import {
  atletaDelMapa,
  carrerasDelAtletaParaPintar,
  COLUMNAS_FICHA_DEL_MAPA,
  planElegido,
  type FichaParaElMapa,
  type MapaDelAtletaLeido,
  type PlanDelAtletaEnElMapa,
} from "./fuente-del-atleta";
import { leerMezclasDeZonas } from "./mezclas-queries";
import { COLUMNAS_PLAN_DEL_ATLETA, leerPlanDelAtleta, type FilaDePlanDelAtleta } from "./plan-del-atleta-queries";

const COLUMNAS_CARRERA = "name, event_date, priority, distance, sport";

type FilaDePlan = FilaDePlanDelAtleta & { methodology_id: string | null; recovery_cycle_weeks_override: number | null };

/**
 * El dueño de un plan (para abrir su mapa desde `/periodization/[id]/temporada`):
 * un atleta o un grupo. `null` si el plan no existe o no es de ninguno.
 */
export async function duenoDelPlan(
  supabase: SupabaseLike,
  planId: string,
): Promise<{ athleteId: string } | { grupoId: string } | null | "error"> {
  const { data, error } = await supabase.from("periodizations").select("id, athlete_id, group_id").eq("id", planId).maybeSingle();
  if (error) return "error";
  const p = data as { athlete_id: string | null; group_id: string | null } | null;
  if (p?.athlete_id) return { athleteId: p.athlete_id };
  if (p?.group_id) return { grupoId: p.group_id };
  return null;
}

/** El mapa de temporada del atleta, con el plan `planId` (o el vigente, o el más reciente). */
export async function leerMapaDelAtleta(
  supabase: SupabaseLike,
  athleteId: string,
  opts: { planId?: string | null; hoy?: string } = {},
): Promise<MapaDelAtletaLeido> {
  const hoy = opts.hoy ?? todayIso();
  const avisosDeLectura: string[] = [];
  try {
    const [aRes, pRes] = await Promise.all([
      supabase.from("athletes").select(COLUMNAS_FICHA_DEL_MAPA).eq("id", athleteId).maybeSingle(),
      supabase
        .from("periodizations")
        .select(COLUMNAS_PLAN_DEL_ATLETA)
        .eq("athlete_id", athleteId)
        .order("start_date", { ascending: false }),
    ]);
    if (aRes.error || pRes.error) {
      const e = aRes.error ?? pRes.error;
      return { estado: "error", mensaje: e?.message ?? "Error de lectura" };
    }
    if (!aRes.data) return { estado: "no_existe" };
    const ficha = aRes.data as FichaParaElMapa;
    const planes = (pRes.data ?? []) as FilaDePlan[];
    const elegido = planElegido(planes, opts.planId, hoy);
    if (opts.planId && !elegido) return { estado: "no_existe" };
    const desde = elegido && elegido.start_date < hoy ? elegido.start_date : shiftIso(hoy, -7);

    // Lo real que se pinta: desde una semana antes del plan (o de hoy, si
    // empieza después): sus semanas pasadas son las de la serie, no proyectadas.
    const pasadoDesde = shiftIso(elegido && elegido.start_date < hoy ? elegido.start_date : hoy, -7);

    const [pertenencia, efectivas, forma, t, mezclas, planLeido] = await Promise.all([
      fetchPertenencia(supabase, athleteId),
      leerCarrerasEfectivasDeVarios<ParticipacionLeida>(supabase, [athleteId], COLUMNAS_CARRERA, { desde }),
      formaDeHoy(supabase, athleteId, { pasadoDesde }),
      cargarTraducciones(supabase),
      leerMezclasDeZonas(supabase, elegido?.methodology_id ?? null),
      elegido ? leerPlanDelAtleta(supabase, elegido) : Promise.resolve(null),
    ]);
    const niveles = await nivelesDeAtletas(supabase, [athleteId], t);
    if (efectivas.error) avisosDeLectura.push(`No se pudieron leer las carreras del atleta (${efectivas.error.message}).`);

    let plan: PlanDelAtletaEnElMapa | null = null;
    if (planLeido) {
      if (planLeido.ok) {
        plan = planLeido.data;
        avisosDeLectura.push(...planLeido.avisos);
      } else {
        avisosDeLectura.push(planLeido.error);
      }
    }
    if (plan) {
      const colocada = await leerCargaColocada(plan.id, plan.guardado.bloques.map((b) => b.id));
      if (colocada.ok) plan = { ...plan, colocada: colocada.colocada };
      else avisosDeLectura.push(`No se pudieron leer los entrenos puestos: la forma se estima con los bloques (${colocada.error}).`);
    }

    const eventos = efectivas.porAtleta.get(athleteId) ?? [];
    const atleta = atletaDelMapa({
      id: athleteId,
      ficha,
      pertenencia,
      cicloDelPlan: elegido?.recovery_cycle_weeks_override ?? null,
      ctl: forma?.ctl ?? null,
      forma,
      niveles: niveles.get(athleteId) ?? {},
      carreras: eventos,
      hoy,
    });

    return {
      estado: "ok",
      hoy,
      atleta,
      plan,
      otrosPlanes: planes
        .filter((p) => p.id !== elegido?.id)
        .map((p) => ({ id: p.id, nombre: p.name, inicio: p.start_date, fin: p.end_date })),
      carreras: carrerasDelAtletaParaPintar({ id: athleteId, nombre: atleta.nombre }, eventos),
      mezclasPorBanda: mezclas.mezclasPorBanda,
      metodologia: mezclas.metodologia,
      grupo: pertenencia ? { id: pertenencia.grupo.id, nombre: pertenencia.grupo.nombre } : null,
      avisosDeLectura,
    };
  } catch (err) {
    console.error("[leerMapaDelAtleta]", err);
    return { estado: "error", mensaje: err instanceof Error ? err.message : "Error de lectura" };
  }
}
