/**
 * mapa-del-grupo-queries.ts — LA LECTURA del mapa de temporada de un grupo
 * (la pestaña Temporada de `/athletes/grupos/[id]`): todo lo que el motor del mapa
 * (`calcularMapaTemporada`, puro) necesita ya RESUELTO, para que la pantalla
 * lo recalcule en el navegador a cada gesto sin volver al servidor.
 *
 * Lo que resuelve, cada cosa en su fuente única (la cabecera de
 * `lib/periodization/mapa-temporada/mapa-temporada.ts` dice qué pide):
 *   · cada atleta → `atletaDelMapa` (mapa-temporada/fuente-del-atleta.ts, la
 *     misma cuenta que el plan de un atleta): horas por `horasDelAtleta`
 *     (grupo → ficha), ciclo por `resolverCicloDeRecuperacion` (excepción →
 *     grupo → ficha) y sus carreras;
 *   · CTL de partida → `ctlAnclaDeHoy` (ctl-de-hoy.ts; `null` = no hay ancla);
 *   · carreras → `leerCarrerasEfectivasDeVarios` y `leerParticipaciones`
 *     (lib/carreras/leer-carreras.ts, el ÚNICO resolvedor), agrupadas para
 *     pintar por `carrerasDelMapa` (mapa-del-grupo.ts);
 *   · mezclas de zonas → `leerMezclasDeZonas` (mapa-temporada/mezclas-queries.ts);
 *   · el plan del grupo que ya exista → `leerPlanDelMapa` (sus mesociclos,
 *     semanas, huecos por semana y casillas).
 *
 * El grupo no tiene CTL propio: cada atleta trae el suyo y la pantalla deja
 * elegir «ver como …».
 *
 * Estados explícitos: pendiente (sin la migración de grupos), no_existe,
 * error y ok. Lo llama `app/(app)/athletes/grupos/[id]/page.tsx`.
 */

import "server-only";

import { leerCarrerasEfectivasDeVarios, leerParticipaciones, leerPertenenciasDeVarios, type ConVentana } from "@/lib/carreras/leer-carreras";
import { ventanaDeCarrera } from "@/lib/carreras/ventana-de-carrera";
import { ctlAnclaDeHoy } from "@/lib/periodization/ctl-de-hoy";
import type { CarreraMapa } from "@/lib/periodization/mapa-temporada/tipos";
import { shiftIso, todayIso } from "@/lib/periodization/utils";
import { atletaDelMapa, COLUMNAS_FICHA_DEL_MAPA, num, type FichaParaElMapa } from "@/lib/periodization/mapa-temporada/fuente-del-atleta";
import { leerMezclasDeZonas } from "@/lib/periodization/mapa-temporada/mezclas-queries";
import { carrerasDelMapa, carrerasParaElMotor, type CarreraDelMapa, type ParticipacionLeida } from "./mapa-del-grupo";
import type { AtletaDelMapa, MezclasPorBanda } from "@/lib/periodization/mapa-temporada/fuente";
import { esGruposSinActivar, type SupabaseLike } from "./pertenencia";
import { cargarTraducciones, nivelesDeAtletas } from "./plan-del-grupo-queries";
import { leerPlanDelMapa, type PlanDelMapa } from "./bloques-del-plan-queries";

export type { PlanDelMapa };

export type { AtletaDelMapa, BandaDeDistancia } from "@/lib/periodization/mapa-temporada/fuente";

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
      mezclasPorBanda: MezclasPorBanda;
      metodologia: string | null;
      /** Avisos de lectura que no tumban la pantalla. */
      avisosDeLectura: string[];
    };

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
        .select(`athlete_id, athletes ( ${COLUMNAS_FICHA_DEL_MAPA} )`)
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
      .map((m, i) =>
        atletaDelMapa({
          id: m.athleteId,
          ficha: m.a as FichaParaElMapa,
          pertenencia: pertenencias.get(m.athleteId) ?? null,
          cicloDelPlan: elegido?.recovery_cycle_weeks_override ?? null,
          ctl: ctls[i] ?? null,
          niveles: niveles.get(m.athleteId) ?? {},
          carreras: efectivas.porAtleta.get(m.athleteId) ?? [],
          hoy,
        }),
      )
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
    const { mezclasPorBanda, metodologia } = await leerMezclasDeZonas(supabase, elegido?.methodology_id ?? null);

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
