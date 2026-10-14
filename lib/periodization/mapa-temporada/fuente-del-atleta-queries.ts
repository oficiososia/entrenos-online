/**
 * fuente-del-atleta-queries.ts — LA LECTURA del mapa de temporada de UN
 * ATLETA (`/periodization/[id]/temporada`): lo mismo que
 * `leerMapaDelGrupo` (lib/grupos/mapa-del-grupo-queries.ts) da para un grupo,
 * pero desde el plan del atleta, todo ya RESUELTO para que la pantalla
 * recalcule el mapa en el navegador a cada gesto.
 *
 * Cada cosa en su fuente única, las mismas que el grupo:
 *   · horas → `horasDelAtleta`; ciclo → `resolverCicloDeRecuperacion` (con el
 *     override del plan abierto); ambas dentro de `atletaDelMapa`;
 *   · CTL de partida → `ctlAnclaDeHoy` (`null` = no hay ancla);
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
 * pantalla abre un borrador. Lo llama la página
 * `app/(app)/periodization/[id]/temporada/page.tsx`.
 */

import "server-only";

import { leerCarrerasEfectivasDeVarios } from "@/lib/carreras/leer-carreras";
import type { ParticipacionLeida } from "@/lib/grupos/mapa-del-grupo";
import { fetchPertenencia } from "@/lib/grupos/pertenencia";
import { cargarTraducciones, nivelesDeAtletas } from "@/lib/grupos/plan-del-grupo-queries";
import { ctlAnclaDeHoy } from "@/lib/periodization/ctl-de-hoy";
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

/** El atleta dueño de un plan (para abrir el mapa desde `/periodization/[id]`). `null` si no es de un atleta. */
export async function atletaDelPlan(supabase: SupabaseLike, planId: string): Promise<{ athleteId: string } | null | "error"> {
  const { data, error } = await supabase.from("periodizations").select("id, athlete_id").eq("id", planId).maybeSingle();
  if (error) return "error";
  const p = data as { athlete_id: string | null } | null;
  return p?.athlete_id ? { athleteId: p.athlete_id } : null;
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

    const [pertenencia, efectivas, ctl, t, mezclas, planLeido] = await Promise.all([
      fetchPertenencia(supabase, athleteId),
      leerCarrerasEfectivasDeVarios<ParticipacionLeida>(supabase, [athleteId], COLUMNAS_CARRERA, { desde }),
      ctlAnclaDeHoy(supabase, athleteId),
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

    const eventos = efectivas.porAtleta.get(athleteId) ?? [];
    const atleta = atletaDelMapa({
      id: athleteId,
      ficha,
      pertenencia,
      cicloDelPlan: elegido?.recovery_cycle_weeks_override ?? null,
      ctl,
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
