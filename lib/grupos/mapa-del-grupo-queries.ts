/**
 * mapa-del-grupo-queries.ts — LA LECTURA del mapa de temporada de un grupo
 * (`/athletes/grupos/[id]/temporada`): todo lo que el motor del mapa
 * (`calcularMapaTemporada`, puro) necesita ya RESUELTO, para que la pantalla
 * lo recalcule en el navegador a cada gesto sin volver al servidor.
 *
 * Lo que resuelve, cada cosa en su fuente única (la cabecera de
 * `lib/periodization/mapa-temporada/mapa-temporada.ts` dice qué pide):
 *   · horas de cada atleta → `horasDelAtleta` (horas-del-bloque.ts: grupo → ficha);
 *   · ciclo → `resolverCicloDeRecuperacion` (con la pertenencia: excepción → grupo → ficha);
 *   · CTL de partida → `ctlAnclaDeHoy` (ctl-de-hoy.ts; `null` = no hay ancla);
 *   · carreras → `leerCarrerasEfectivasDeVarios` y `leerParticipaciones`
 *     (lib/carreras/leer-carreras.ts, el ÚNICO resolvedor), agrupadas para
 *     pintar por `carrerasDelMapa` (mapa-del-grupo.ts);
 *   · mezclas de zonas → `methodology_zone_templates` de la metodología del
 *     plan (o la de andamiaje, como la siembra), por banda con
 *     `plantillasDeLaBanda`;
 *   · el plan del grupo que ya exista → sus mesociclos, semanas, huecos por
 *     semana y casillas (`leerCasillas`).
 *
 * El grupo no tiene CTL propio: cada atleta trae el suyo y la pantalla deja
 * elegir «ver como …».
 *
 * Estados explícitos: pendiente (sin la migración de grupos), no_existe,
 * error y ok. Lo llama `app/(app)/athletes/grupos/[id]/temporada/page.tsx`.
 */

import "server-only";

import { leerCarrerasEfectivasDeVarios, leerParticipaciones, leerPertenenciasDeVarios, type ConVentana } from "@/lib/carreras/leer-carreras";
import { ventanaDeCarrera } from "@/lib/carreras/ventana-de-carrera";
import { horasDelAtleta } from "@/lib/periodization/horas-del-bloque";
import { resolverCicloDeRecuperacion } from "@/lib/periodization/ciclo-de-recuperacion";
import { ctlAnclaDeHoy } from "@/lib/periodization/ctl-de-hoy";
import { modalidadDeFicha } from "@/lib/periodization/modalidad";
import type { Modality } from "@/lib/periodization/discipline-volume";
import type { FourPhase } from "@/lib/periodization/phase-map";
import type { CarreraMapa, MezclaDeZonas } from "@/lib/periodization/mapa-temporada/tipos";
import { plantillasDeLaBanda, SCAFFOLD_METHODOLOGY_CODE } from "@/lib/methodologies/seed-zone-targets";
import { shiftIso, todayIso } from "@/lib/periodization/utils";
import { carrerasDelMapa, carrerasParaElMotor, type CarreraDelMapa, type ParticipacionLeida } from "./mapa-del-grupo";
import { esGruposSinActivar, type SupabaseLike } from "./pertenencia";
import { cargarTraducciones, nivelesDeAtletas } from "./plan-del-grupo-queries";
import { leerPlanDelMapa, type PlanDelMapa } from "./bloques-del-plan-queries";

export type { PlanDelMapa };

export type BandaDeDistancia = "short" | "long" | "all";

export interface AtletaDelMapa {
  id: string;
  nombre: string;
  /** CTL de partida hoy (`ctlAnclaDeHoy`). `null` = no hay ancla. */
  ctl: number | null;
  horas: number | null;
  /** De dónde salen sus horas: «grupo», «excepcion», «atleta». */
  origenHoras: string | null;
  horasMaximas: number | null;
  incluyeGimnasio: boolean;
  modalidad: Modality;
  edad: number | null;
  ciclo: number | null;
  /** Nivel N por disciplina (natacion, ciclismo, carrera). */
  niveles: Partial<Record<string, number>>;
  /** Sus carreras (las del grupo ∪ las suyas), en la forma del motor. */
  carreras: CarreraMapa[];
}


export type MapaDelGrupoLeido =
  | { estado: "pendiente" }
  | { estado: "no_existe" }
  | { estado: "error"; mensaje: string }
  | {
      estado: "ok";
      hoy: string;
      grupo: { id: string; nombre: string; ciclo: number | null; horas: number | null };
      plan: PlanDelMapa | null;
      /** Otros planes del grupo (para abrirlos). */
      otrosPlanes: Array<{ id: string; nombre: string; inicio: string; fin: string }>;
      atletas: AtletaDelMapa[];
      /** Las carreras del grupo (las de todos), en la forma del motor: el «ver como» sin atletas. */
      carrerasDelGrupoParaMotor: CarreraMapa[];
      carreras: CarreraDelMapa[];
      mezclasPorBanda: Record<BandaDeDistancia, Partial<Record<FourPhase, MezclaDeZonas>>>;
      metodologia: string | null;
      /** Avisos de lectura que no tumban la pantalla. */
      avisosDeLectura: string[];
    };

function nombreDe(a: { first_name?: string | null; last_name?: string | null } | null | undefined): string {
  return `${a?.first_name ?? ""} ${a?.last_name ?? ""}`.trim() || "Atleta";
}

function edadEn(birthdate: string | null | undefined, hoy: string): number | null {
  if (!birthdate) return null;
  const n = Date.parse(`${birthdate}T00:00:00Z`);
  const h = Date.parse(`${hoy}T00:00:00Z`);
  if (!Number.isFinite(n) || !Number.isFinite(h) || h < n) return null;
  return Math.floor((h - n) / (365.2425 * 86_400_000));
}

function num(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

const COLUMNAS_CARRERA = "name, event_date, priority, distance, sport";

/** El mapa de temporada de un grupo, con el plan `planId` (o el más reciente). */
export async function leerMapaDelGrupo(
  supabase: SupabaseLike,
  grupoId: string,
  opts: { planId?: string | null; hoy?: string } = {},
): Promise<MapaDelGrupoLeido> {
  const hoy = opts.hoy ?? todayIso();
  const avisosDeLectura: string[] = [];
  try {
    const [gRes, mRes, pRes] = await Promise.all([
      supabase.from("athlete_groups").select("id, name, recovery_cycle_weeks, weekly_hours_target").eq("id", grupoId).maybeSingle(),
      supabase
        .from("athlete_group_members")
        .select(
          "athlete_id, athletes ( first_name, last_name, modality, weekly_hours_target, max_weekly_hours, includes_gym, birthdate, recovery_cycle_weeks )",
        )
        .eq("group_id", grupoId),
      supabase
        .from("periodizations")
        .select("id, name, start_date, end_date, methodology_id, recovery_cycle_weeks_override")
        .eq("group_id", grupoId)
        .order("start_date", { ascending: false }),
    ]);
    if (esGruposSinActivar(gRes.error) || esGruposSinActivar(mRes.error) || esGruposSinActivar(pRes.error)) {
      return { estado: "pendiente" };
    }
    if (gRes.error || mRes.error || pRes.error) {
      const e = gRes.error ?? mRes.error ?? pRes.error;
      return { estado: "error", mensaje: e?.message ?? "Error de lectura" };
    }
    if (!gRes.data) return { estado: "no_existe" };
    const g = gRes.data as { id: string; name: string; recovery_cycle_weeks: number | null; weekly_hours_target: unknown };
    const grupo = { id: g.id, nombre: g.name, ciclo: g.recovery_cycle_weeks ?? null, horas: num(g.weekly_hours_target) };

    const planes = (pRes.data ?? []) as Array<{
      id: string;
      name: string;
      start_date: string;
      end_date: string;
      methodology_id: string | null;
      recovery_cycle_weeks_override: number | null;
    }>;
    const elegido = (opts.planId ? planes.find((p) => p.id === opts.planId) : null) ?? planes[0] ?? null;
    const desde = elegido && elegido.start_date < hoy ? elegido.start_date : shiftIso(hoy, -7);

    const miembrosCrudos = ((mRes.data ?? []) as Array<{ athlete_id: string; athletes?: unknown }>).map((m) => {
      const a = (Array.isArray(m.athletes) ? m.athletes[0] : m.athletes) as Record<string, unknown> | null;
      return { athleteId: m.athlete_id, a: a ?? {} };
    });
    const ids = miembrosCrudos.map((m) => m.athleteId);

    const [pertenencias, efectivas, delGrupoRes, ctls, t] = await Promise.all([
      leerPertenenciasDeVarios(supabase, ids),
      leerCarrerasEfectivasDeVarios<ParticipacionLeida>(supabase, ids, COLUMNAS_CARRERA, { desde }),
      leerParticipaciones<ParticipacionLeida>(supabase, COLUMNAS_CARRERA, (q) =>
        q.eq("group_id", grupoId).gte("event_date", desde).order("event_date", { ascending: true }),
      ),
      Promise.all(ids.map((id) => ctlAnclaDeHoy(supabase, id))),
      cargarTraducciones(supabase),
    ]);
    const niveles = await nivelesDeAtletas(supabase, ids, t);
    if (efectivas.error) avisosDeLectura.push(`No se pudieron leer las carreras de los atletas (${efectivas.error.message}).`);
    if (delGrupoRes.error) avisosDeLectura.push("No se pudieron leer las carreras del grupo.");

    const atletas: AtletaDelMapa[] = miembrosCrudos
      .map((m, i) => {
        const a = m.a as {
          first_name?: string | null;
          last_name?: string | null;
          modality?: string | null;
          weekly_hours_target?: unknown;
          max_weekly_hours?: unknown;
          includes_gym?: boolean | null;
          birthdate?: string | null;
          recovery_cycle_weeks?: number | null;
        };
        const pertenencia = pertenencias.get(m.athleteId) ?? null;
        const horas = horasDelAtleta(num(a.weekly_hours_target), pertenencia);
        const ciclo = resolverCicloDeRecuperacion(
          { recovery_cycle_weeks_override: elegido?.recovery_cycle_weeks_override ?? null },
          { recovery_cycle_weeks: a.recovery_cycle_weeks ?? null },
          pertenencia,
        );
        return {
          id: m.athleteId,
          nombre: nombreDe(a),
          ctl: ctls[i] ?? null,
          horas: horas.horas,
          origenHoras: horas.origen,
          horasMaximas: num(a.max_weekly_hours),
          incluyeGimnasio: a.includes_gym !== false,
          modalidad: modalidadDeFicha(a.modality ?? null) ?? "triathlon",
          edad: edadEn(a.birthdate, hoy),
          ciclo: ciclo?.semanasDeCarga ?? null,
          niveles: niveles.get(m.athleteId) ?? {},
          carreras: carrerasParaElMotor(efectivas.porAtleta.get(m.athleteId) ?? []),
        };
      })
      .sort((x, y) => x.nombre.localeCompare(y.nombre, "es"));

    const delGrupo: Array<ConVentana<ParticipacionLeida>> = ((delGrupoRes.error ? [] : delGrupoRes.data) ?? []).map((f) => ({
      ...f,
      ventana: ventanaDeCarrera(f as Parameters<typeof ventanaDeCarrera>[0]),
    }));
    const carreras = carrerasDelMapa({
      delGrupo,
      porAtleta: efectivas.porAtleta,
      miembros: atletas.map((a) => ({ athleteId: a.id, nombre: a.nombre })),
    });

    // Mezclas de zonas: la metodología del plan o, sin ella, la de andamiaje
    // (el mismo criterio que la siembra de objetivos de zona).
    const { mezclasPorBanda, metodologia } = await leerMezclas(supabase, elegido?.methodology_id ?? null);

    const plan = elegido ? await leerPlanDelMapa(supabase, elegido, avisosDeLectura) : null;

    return {
      estado: "ok",
      hoy,
      grupo,
      plan,
      otrosPlanes: planes
        .filter((p) => p.id !== elegido?.id)
        .map((p) => ({ id: p.id, nombre: p.name, inicio: p.start_date, fin: p.end_date })),
      atletas,
      carrerasDelGrupoParaMotor: carrerasParaElMotor(delGrupo),
      carreras,
      mezclasPorBanda,
      metodologia,
      avisosDeLectura,
    };
  } catch (err) {
    console.error("[leerMapaDelGrupo]", err);
    return { estado: "error", mensaje: err instanceof Error ? err.message : "Error de lectura" };
  }
}

async function leerMezclas(
  supabase: SupabaseLike,
  methodologyId: string | null,
): Promise<{ mezclasPorBanda: Record<BandaDeDistancia, Partial<Record<FourPhase, MezclaDeZonas>>>; metodologia: string | null }> {
  const vacio = { mezclasPorBanda: { short: {}, long: {}, all: {} }, metodologia: null };
  try {
    let id = methodologyId;
    let nombre: string | null = null;
    const q = supabase.from("training_methodologies").select("id, name, code");
    const { data: met } = id ? await q.eq("id", id).maybeSingle() : await q.eq("code", SCAFFOLD_METHODOLOGY_CODE).maybeSingle();
    if (met) {
      id = (met as { id: string }).id;
      nombre = (met as { name?: string | null }).name ?? null;
    }
    if (!id) return vacio;
    const { data, error } = await supabase
      .from("methodology_zone_templates")
      .select("phase_code, zone_code, target_pct, distance_band")
      .eq("methodology_id", id);
    if (error || !data) return vacio;
    const filas = data as Array<{ phase_code: string; zone_code: string; target_pct: number; distance_band: string | null }>;
    const porBanda = (banda: BandaDeDistancia) => {
      const out: Partial<Record<FourPhase, MezclaDeZonas>> = {};
      for (const f of plantillasDeLaBanda(filas, banda)) {
        if (f.phase_code !== "base" && f.phase_code !== "build" && f.phase_code !== "peak" && f.phase_code !== "race") continue;
        (out[f.phase_code] ??= []).push({ zone_code: f.zone_code, target_pct: Number(f.target_pct) });
      }
      return out;
    };
    return { mezclasPorBanda: { short: porBanda("short"), long: porBanda("long"), all: porBanda("all") }, metodologia: nombre };
  } catch {
    return vacio;
  }
}
