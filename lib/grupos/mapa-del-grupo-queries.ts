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
 *   · la forma de cada atleta → `formaDeHoyDeLaSerie` sobre su PMC (en tanda,
 *     `leerCargaDeAtletas`) y lo puesto A ÉL en cualquier plan, con la
 *     estimación del plan suyo que cubra los días hasta este
 *     (`leerCargaDeVentanas`, la MISMA lectura que su propio mapa): «ver como»
 *     un atleta da exactamente su forma;
 *   · la forma del GRUPO → la mediana de las de sus atletas el mismo día
 *     (`formaDelGrupo`), con lo puesto en sus huecos (`cargaDeLosHuecos`: la
 *     duración de cada hueco, `duracionDelHueco` —la pedida si la hay—, con
 *     la estructura de su entreno de referencia) — «ver como» el grupo;
 *   · carreras → `leerCarrerasEfectivasDeVarios` y `leerParticipaciones`
 *     (lib/carreras/leer-carreras.ts, el ÚNICO resolvedor), agrupadas para
 *     pintar por `carrerasDelMapa` (mapa-del-grupo.ts);
 *   · mezclas de zonas → `leerMezclasDeZonas` (mapa-temporada/mezclas-queries.ts);
 *     si no se pudieron leer, el mapa sigue (rodaje aeróbico) y lo dice;
 *   · el plan del grupo que ya exista → `leerPlanDelMapa` (sus mesociclos,
 *     semanas, huecos por semana y casillas).
 *
 * Estados explícitos: pendiente (sin la migración de grupos), no_existe,
 * error y ok. Un plan que no se pudo leer es `error`, nunca «sin plan» (que
 * abriría un borrador en blanco). Lo llama `app/(app)/athletes/grupos/[id]/page.tsx`.
 */

import "server-only";

import { leerCarrerasEfectivasDeVarios, leerParticipaciones, leerPertenenciasDeVarios, type ConVentana } from "@/lib/carreras/leer-carreras";
import { ventanaDeCarrera } from "@/lib/carreras/ventana-de-carrera";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import type { CargaColocada } from "@/lib/periodization/carga-del-plan";
import { resolveWarmupCooldown } from "@/lib/library/warmup-cooldown-resolver";
import type { SerieDePieza } from "@/lib/workouts/marco-compuesto";
import { anclaDe, formaDeHoyDeLaSerie } from "@/lib/periodization/ctl-de-hoy";
import type { EstructuraGuardada } from "@/lib/periodization/mapa-temporada/cambios-de-bloques";
import { leerEstructurasGuardadas } from "@/lib/periodization/mapa-temporada/estructura-guardada-queries";
import {
  leerCargaDeVentanas,
  pasadoDesdeConLaAnterior,
  ventanaDeCarga,
  type PlanDeLaVentana,
} from "@/lib/periodization/mapa-temporada/fuente-del-atleta-queries";
import { leerMiniSemanasParaElMapa } from "@/lib/periodization/mini-semana-queries";
import { COLUMNAS_PLAN_DEL_ATLETA } from "@/lib/periodization/mapa-temporada/plan-del-atleta-queries";
import { arranqueDelPmc, type AnclaDeForma } from "@/lib/actividades/metrics";
import { leerCargaDeAtletas, pmcCompletoDeLaCarga } from "@/lib/actividades/metrics-sql";
import type { CarreraMapa } from "@/lib/periodization/mapa-temporada/tipos";
import { shiftIso, todayIso } from "@/lib/periodization/utils";
import { atletaDelMapa, COLUMNAS_FICHA_DEL_MAPA, nombreDeFicha, num, type FichaParaElMapa } from "@/lib/periodization/mapa-temporada/fuente-del-atleta";
import { leerMezclasDeZonas, mezclasParaElMapa } from "@/lib/periodization/mapa-temporada/mezclas-queries";
import {
  cargaDeLosHuecos,
  carrerasDelMapa,
  carrerasParaElMotor,
  formaDelGrupo,
  type CarreraDelMapa,
  type EntrenoDeReferencia,
  type ParticipacionLeida,
} from "./mapa-del-grupo";
import type { AtletaDelMapa, MezclasPorBanda } from "@/lib/periodization/mapa-temporada/fuente";
import { columnasDelGrupo, conRangoDelGrupo, esGruposSinActivar, type SupabaseLike } from "./pertenencia";
import { aHueco, cargarTraducciones, leerHuecosDelGrupo, nivelesDeAtletas } from "./plan-del-grupo-queries";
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
      grupo: {
        id: string;
        nombre: string;
        ciclo: number | null;
        horas: number | null;
        /** Su máximo de horas/semana (null = no lo fija): el techo del aviso del mapa «ver como» el grupo. */
        horasMaximas: number | null;
        /** La forma del grupo: la mediana de la de sus atletas (`formaDelGrupo`); `null` = ninguno tiene ancla. */
        forma: AnclaDeForma | null;
        /** Lo puesto en sus huecos (`cargaDeLosHuecos`); `null` = no se pudo leer o no hay plan. */
        colocada: CargaColocada | null;
      };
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
      conRangoDelGrupo((conRango) =>
        supabase.from("athlete_groups").select(columnasDelGrupo(conRango)).eq("id", grupoId).maybeSingle(),
      ),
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
    const g = gRes.data as {
      id: string;
      name: string;
      recovery_cycle_weeks: number | null;
      weekly_hours_target: unknown;
      max_weekly_hours?: unknown;
    };
    const grupo = {
      id: g.id,
      nombre: g.name,
      ciclo: g.recovery_cycle_weeks ?? null,
      horas: num(g.weekly_hours_target),
      horasMaximas: num(g.max_weekly_hours),
    };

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

    const empezado = elegido != null && elegido.start_date < hoy;
    // Con la temporada de antes, su serie real también (el CTL real de sus semanas en el mapa).
    const pasadoDesde = pasadoDesdeConLaAnterior(shiftIso(empezado ? elegido!.start_date : hoy, -7), planes, elegido);

    const [pertenencias, efectivas, delGrupoRes, cargaLeida, t, planesRes, plan] = await Promise.all([
      leerPertenenciasDeVarios(supabase, ids),
      leerCarrerasEfectivasDeVarios<ParticipacionLeida>(supabase, ids, COLUMNAS_CARRERA, { desde }),
      leerParticipaciones<ParticipacionLeida>(supabase, COLUMNAS_CARRERA, (q) =>
        q.eq("group_id", grupoId).gte("event_date", desde).order("event_date", { ascending: true }),
      ),
      // El PMC de todos sus atletas en UNA lectura (antes, una por atleta).
      ids.length > 0 ? leerCargaDeAtletas(supabase as SupabaseClient<Database>, ids, arranqueDelPmc(hoy)) : Promise.resolve(new Map()),
      cargarTraducciones(supabase),
      // Los planes de sus atletas: lo puesto a cada uno, en cualquier plan suyo.
      elegido && ids.length > 0
        ? supabase.from("periodizations").select(COLUMNAS_PLAN_DEL_ATLETA).in("athlete_id", ids)
        : Promise.resolve({ data: [], error: null }),
      elegido ? leerPlanDelMapa(supabase, elegido, avisosDeLectura) : Promise.resolve(null),
    ]);
    // El plan abierto que no se pudo leer NO es «sin plan».
    if (elegido && !plan) return { estado: "error", mensaje: avisosDeLectura.at(-1) ?? "No se pudo leer el plan del grupo." };
    const niveles = await nivelesDeAtletas(supabase, ids, t);
    if (efectivas.error) avisosDeLectura.push(`No se pudieron leer las carreras de los atletas (${efectivas.error.message}).`);
    if (delGrupoRes.error) avisosDeLectura.push("No se pudieron leer las carreras del grupo.");
    if (!cargaLeida) avisosDeLectura.push("No se pudo leer la carga de los atletas: sin su forma.");
    if (planesRes.error) avisosDeLectura.push(`No se pudieron leer los planes de los atletas: su forma sale sin lo puesto (${planesRes.error.message ?? "error"}).`);

    // Cada atleta: su ancla (la misma compuerta que su mapa) y su ventana de carga.
    const planesDe = new Map<string, PlanDeLaVentana[]>();
    for (const p of ((planesRes.error ? [] : planesRes.data) ?? []) as Array<PlanDeLaVentana & { athlete_id: string | null }>) {
      if (!p.athlete_id) continue;
      (planesDe.get(p.athlete_id) ?? planesDe.set(p.athlete_id, []).get(p.athlete_id)!).push(p);
    }
    const formas = new Map(
      ids.map((id) => {
        const leida = cargaLeida?.get(id);
        return [id, formaDeHoyDeLaSerie(leida ? pmcCompletoDeLaCarga(leida, hoy) : null, { pasadoDesde })] as const;
      }),
    );
    const ventanas = new Map(ids.map((id) => [id, ventanaDeCarga(planesDe.get(id) ?? [], elegido, hoy)] as const));
    const aEstructurar = new Map<string, PlanDeLaVentana>();
    const metodologias = new Set<string | null>([elegido?.methodology_id ?? null]);
    for (const v of ventanas.values()) {
      for (const p of [...v.deLaVentana, ...v.delHueco]) aEstructurar.set(p.id, p);
      for (const p of v.delHueco) metodologias.add(p.methodology_id ?? null);
    }
    const [estructuras, mezclasLeidas] = await Promise.all([
      leerEstructurasGuardadas(supabase, [...aEstructurar.values()], async () => ({ porSemana: new Map<string, number>(), error: null })),
      Promise.all([...metodologias].map(async (m) => [m, await leerMezclasDeZonas(supabase, m)] as const)),
    ]);
    const mezclas = new Map(mezclasLeidas);

    const bases = miembrosCrudos.map((m) => ({
      id: m.athleteId,
      ficha: m.a as FichaParaElMapa,
      pertenencia: pertenencias.get(m.athleteId) ?? null,
      cicloDelPlan: elegido?.recovery_cycle_weeks_override ?? null,
      ctl: null,
      niveles: niveles.get(m.athleteId) ?? {},
      carreras: efectivas.porAtleta.get(m.athleteId) ?? [],
      hoy,
    }));
    // Las mini semanas de los planes del hueco (fail-soft): el TSS de esos días cuadra con el mapa de ese plan.
    const planesDelHueco = new Set<string>();
    for (const v of ventanas.values()) for (const p of v.delHueco) planesDelHueco.add(p.id);
    const [cargas, huecos] = await Promise.all([
      leerMiniSemanasParaElMapa(supabase, [...planesDelHueco]).then((miniSemanas) =>
        leerCargaDeVentanas(
          bases.map((b) => ({ athleteId: b.id, ventana: ventanas.get(b.id)!, base: b })),
          estructuras,
          mezclas,
          miniSemanas,
        ),
      ),
      plan && elegido ? leerCargaDeLosHuecos(supabase, elegido.id, plan) : Promise.resolve(null),
    ]);

    const atletas: AtletaDelMapa[] = bases
      .map((b) => {
        const forma = formas.get(b.id)!;
        const carga = cargas.get(b.id);
        const nombre = nombreDeFicha(b.ficha);
        if (forma.estado === "error") avisosDeLectura.push(`No se pudo leer la forma de ${nombre}.`);
        for (const aviso of carga?.avisos ?? []) avisosDeLectura.push(`${nombre}: ${aviso}`);
        const ancla = anclaDe(forma);
        return atletaDelMapa({
          ...b,
          ctl: ancla?.ctl ?? null,
          forma: ancla,
          colocada: carga?.colocada ?? null,
          estimacionPrevia: carga?.estimacionPrevia ?? null,
        });
      })
      .sort((x, y) => x.nombre.localeCompare(y.nombre, "es"));
    if (huecos && !huecos.ok) avisosDeLectura.push(huecos.error);
    const formaGrupo = formaDelGrupo(atletas.map((a) => a.forma).filter((f): f is AnclaDeForma => f != null));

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
    // (el mismo criterio que la siembra de objetivos de zona). Si no se
    // pudieron leer, se dice: la carga sale como rodaje aeróbico.
    const { mezclasPorBanda, metodologia, aviso: avisoDeMezclas } = mezclasParaElMapa(mezclas.get(elegido?.methodology_id ?? null));
    if (avisoDeMezclas) avisosDeLectura.push(avisoDeMezclas);

    return {
      estado: "ok",
      hoy,
      grupo: { ...grupo, forma: formaGrupo, colocada: huecos?.ok ? huecos.colocada : null },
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

type Embebido<T> = T | T[] | null | undefined;
const uno = <T,>(v: Embebido<T>): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));

/**
 * Lo puesto en los huecos vivos del plan del grupo (`cargaDeLosHuecos`): los
 * huecos y sus entrenos de referencia (estructura, principal, y duración, zona
 * y nivel de su bloque), en dos lecturas. `ok: false` si alguna falla: el grupo se proyecta
 * entonces solo con la estimación y se dice.
 */
async function leerCargaDeLosHuecos(
  supabase: SupabaseLike,
  planId: string,
  plan: { guardado: EstructuraGuardada },
): Promise<{ ok: true; colocada: CargaColocada } | { ok: false; error: string }> {
  const r = await leerHuecosDelGrupo(supabase, (q) => q.eq("periodization_id", planId).is("borrado_en", null));
  if (r.error) return { ok: false, error: `No se pudieron leer los huecos del grupo: su forma sale sin ellos (${r.error.message ?? "error"}).` };
  const lunesDe = new Map(plan.guardado.semanas.map((s) => [s.id, s.lunes] as const));
  const huecos = ((r.data ?? []) as Parameters<typeof aHueco>[0][]).map((f) => aHueco(f, lunesDe)).filter((h) => h != null);
  const ids = [...new Set(huecos.map((h) => h.workoutId).filter((x): x is number => x != null))];
  const entrenos = new Map<number, EntrenoDeReferencia>();
  /** Entreno → [calentamiento, vuelta] (ids de sesión-pieza de su bloque). */
  const idsDePieza = new Map<number, [string | null, string | null]>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await supabase
      .from("workouts")
      .select(
        "id, description, structure, workout_blocks ( target_duration_seconds, target_volume_meters, default_warmup_session_id, default_cooldown_session_id, is_whole_workout, zones ( code ), athlete_levels ( n ) )",
      )
      .in("id", ids.slice(i, i + 200));
    if (error) return { ok: false, error: `No se pudieron leer los entrenos de los huecos: la forma del grupo sale sin ellos (${error.message ?? "error"}).` };
    for (const w of (data ?? []) as Array<{
      id: number;
      description: string | null;
      structure: unknown;
      workout_blocks: Embebido<{
        target_duration_seconds: number | null;
        target_volume_meters: number | null;
        default_warmup_session_id: string | null;
        default_cooldown_session_id: string | null;
        is_whole_workout: boolean | null;
        zones: Embebido<{ code: string }>;
        athlete_levels: Embebido<{ n: number }>;
      }>;
    }>) {
      const b = uno(w.workout_blocks);
      const r = resolveWarmupCooldown(null, null, b?.default_warmup_session_id, b?.default_cooldown_session_id, b?.is_whole_workout);
      entrenos.set(w.id, {
        estructura: w.structure,
        duracionS: b?.target_duration_seconds ?? null,
        zona: uno(b?.zones)?.code ?? null,
        principal: w.description ?? null,
        nivel: uno(b?.athlete_levels)?.n ?? null,
        metros: b?.target_volume_meters ?? null,
        piezas: { origenCalentamiento: r.warmup_source, origenVuelta: r.cooldown_source, calentamiento: null, vuelta: null },
      });
      if (r.warmup_session_id || r.cooldown_session_id) idsDePieza.set(w.id, [r.warmup_session_id, r.cooldown_session_id]);
    }
  }
  // Las SERIES de esas piezas (`session_segments`): el marco del hueco se
  // cuenta con ellas, como se copia (`componerElMarco`).
  const sesiones = [...new Set([...idsDePieza.values()].flat().filter((x): x is string => x != null))];
  const series = new Map<string, SerieDePieza[]>();
  for (let i = 0; i < sesiones.length; i += 200) {
    const { data, error } = await supabase
      .from("session_segments")
      .select("session_id, position, custom_description, duration_seconds, volume_meters, swim_role, workouts ( structure, description )")
      .in("session_id", sesiones.slice(i, i + 200));
    if (error) return { ok: false, error: `No se pudieron leer los calentamientos de los huecos: la forma del grupo sale sin ellos (${error.message ?? "error"}).` };
    for (const f of (data ?? []) as Array<{
      session_id: string;
      position: number;
      custom_description: string | null;
      duration_seconds: number | null;
      volume_meters: number | null;
      swim_role: string | null;
      workouts: Embebido<{ structure: unknown; description: string | null }>;
    }>) {
      const lista = series.get(f.session_id) ?? series.set(f.session_id, []).get(f.session_id)!;
      lista.push({
        position: f.position,
        texto: f.custom_description,
        duracionS: f.duration_seconds,
        metros: f.volume_meters,
        swimRole: f.swim_role,
        entreno: uno(f.workouts),
      });
    }
  }
  for (const [id, [cal, vuelta]] of idsDePieza) {
    const e = entrenos.get(id);
    if (!e?.piezas) continue;
    e.piezas = { ...e.piezas, calentamiento: cal ? (series.get(cal) ?? []) : null, vuelta: vuelta ? (series.get(vuelta) ?? []) : null };
  }
  return { ok: true, colocada: cargaDeLosHuecos(huecos, entrenos) };
}
