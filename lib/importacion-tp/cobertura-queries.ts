/**
 * LO IMPORTADO Y LO QUE FALTA — la lectura de la tabla de cobertura de la
 * pantalla de importar (`cobertura.ts` decide; aquí solo se lee).
 *
 * Por cada atleta del entrenador lee tres cosas y se las pasa a
 * `coberturaDeAtleta`:
 *   · su última sesión importada de TrainingPeaks (`trainingpeaks_activities`,
 *     una consulta por atleta con `limit 1`: no trae filas, el corte de 1.000
 *     de PostgREST no la toca);
 *   · los días con entreno planificado de las últimas `SEMANAS_MIRADAS`
 *     (`workout_assignments` de sus semanas: `periodizations` → semanas → asignaciones,
 *     en consultas planas como `roster-queries.ts`), y cuáles están marcados
 *     como hechos;
 *   · los días con alguna actividad, de CUALQUIER fuente, por la única puerta
 *     de lectura de actividades (`leerActividades`, ya fundidas).
 *
 * Si una lectura falla, la tabla entera dice que no se pudo leer (`ok: false`):
 * nunca una semana «con hueco» por una consulta caída, ni «nada importado» por
 * un error.
 *
 * Lo llama `app/(app)/athletes/importar/page.tsx`. Recibe el cliente del
 * entrenador (la RLS decide qué es suyo).
 */
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { leerActividades, leerTodas } from "@/lib/actividades/leer";
import type { Database } from "@/lib/database.types";
import { registrarError } from "@/lib/errores-registro";
import { coberturaDeAtleta, lunesDe, SEMANAS_MIRADAS, sumarDias, type CoberturaDeAtleta } from "./cobertura";

export interface CoberturaEnLaTabla extends CoberturaDeAtleta {
  atletaId: string;
  nombre: string;
  /** Tiene algo planificado en las semanas que se miran. */
  conPlan: boolean;
}

export type LecturaDeCobertura =
  | { ok: true; hoy: string; atletas: CoberturaEnLaTabla[] }
  | { ok: false; error: string };

/** Hoy en Madrid, `AAAA-MM-DD` (el servidor corre en UTC). */
export function hoyEnMadrid(ahora: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(ahora);
}

const LOTE = 100;
const EN_PARALELO = 8;

type Fallo = { message: string; code?: string } | null;

function anadir(m: Map<string, string[]>, clave: string, dia: string): void {
  const lista = m.get(clave);
  if (lista) lista.push(dia);
  else m.set(clave, [dia]);
}

async function ultimasDeTp(
  supabase: SupabaseClient<Database>,
  ids: readonly string[],
): Promise<{ porAtleta: Map<string, string>; error: Fallo }> {
  const porAtleta = new Map<string, string>();
  for (let i = 0; i < ids.length; i += EN_PARALELO) {
    const tanda = ids.slice(i, i + EN_PARALELO);
    const respuestas = await Promise.all(
      tanda.map((id) =>
        supabase
          .from("trainingpeaks_activities")
          .select("workout_day")
          .eq("athlete_id", id)
          .order("workout_day", { ascending: false })
          .limit(1),
      ),
    );
    for (let k = 0; k < tanda.length; k++) {
      const { data, error } = respuestas[k];
      if (error) return { porAtleta, error };
      const dia = (data?.[0] as { workout_day?: string } | undefined)?.workout_day;
      if (dia) porAtleta.set(tanda[k], dia.slice(0, 10));
    }
  }
  return { porAtleta, error: null };
}

async function planDeLasSemanas(
  supabase: SupabaseClient<Database>,
  ids: readonly string[],
  desde: string,
  hoy: string,
): Promise<{ planificados: Map<string, string[]>; hechos: Map<string, string[]>; error: Fallo }> {
  const planificados = new Map<string, string[]>();
  const hechos = new Map<string, string[]>();

  const atletaDelPlan = new Map<string, string>();
  for (let i = 0; i < ids.length; i += LOTE) {
    const planes = await leerTodas<{ id: string; athlete_id: string | null }>((a, b) =>
      supabase.from("periodizations").select("id, athlete_id").in("athlete_id", ids.slice(i, i + LOTE)).order("id").range(a, b),
    );
    if (planes.error) return { planificados, hechos, error: planes.error };
    for (const p of planes.filas) if (p.athlete_id) atletaDelPlan.set(p.id, p.athlete_id);
  }
  const planIds = [...atletaDelPlan.keys()];

  const atletaDeLaSemana = new Map<string, string>();
  for (let i = 0; i < planIds.length; i += LOTE) {
    const parte = planIds.slice(i, i + LOTE);
    const bloques = await leerTodas<{ id: string; periodization_id: string }>((a, b) =>
      supabase.from("mesocycles").select("id, periodization_id").in("periodization_id", parte).order("id").range(a, b),
    );
    if (bloques.error) return { planificados, hechos, error: bloques.error };
    const atletaDelBloque = new Map(bloques.filas.map((m) => [m.id, atletaDelPlan.get(m.periodization_id)!]));
    const bloqueIds = [...atletaDelBloque.keys()];
    for (let j = 0; j < bloqueIds.length; j += LOTE) {
      const semanas = await leerTodas<{ id: string; mesocycle_id: string }>((a, b) =>
        supabase
          .from("microcycles")
          .select("id, mesocycle_id")
          .in("mesocycle_id", bloqueIds.slice(j, j + LOTE))
          // Una semana que empieza 6 días antes de `desde` aún tiene días dentro.
          .gte("week_start", sumarDias(desde, -6))
          .lte("week_start", hoy)
          .order("id")
          .range(a, b),
      );
      if (semanas.error) return { planificados, hechos, error: semanas.error };
      for (const s of semanas.filas) atletaDeLaSemana.set(s.id, atletaDelBloque.get(s.mesocycle_id)!);
    }
  }

  const semanaIds = [...atletaDeLaSemana.keys()];
  for (let i = 0; i < semanaIds.length; i += LOTE) {
    const entrenos = await leerTodas<{ microcycle_id: string; scheduled_date: string; status: string | null }>((a, b) =>
      supabase
        .from("workout_assignments")
        .select("microcycle_id, scheduled_date, status")
        .in("microcycle_id", semanaIds.slice(i, i + LOTE))
        .gte("scheduled_date", desde)
        .lte("scheduled_date", hoy)
        .order("id")
        .range(a, b),
    );
    if (entrenos.error) return { planificados, hechos, error: entrenos.error };
    for (const e of entrenos.filas) {
      const atleta = atletaDeLaSemana.get(e.microcycle_id);
      if (!atleta) continue;
      const dia = e.scheduled_date.slice(0, 10);
      anadir(planificados, atleta, dia);
      if (e.status === "completed") anadir(hechos, atleta, dia);
    }
  }
  return { planificados, hechos, error: null };
}

/** La cobertura de los atletas del entrenador, ordenada: primero los que tienen semanas con hueco. */
export async function leerCobertura(
  supabase: SupabaseClient<Database>,
  coachId: string,
  atletas: ReadonlyArray<{ id: string; nombre: string; apellidos: string }>,
  hoy: string = hoyEnMadrid(),
): Promise<LecturaDeCobertura> {
  if (atletas.length === 0) return { ok: true, hoy, atletas: [] };
  const ids = atletas.map((a) => a.id);
  const desde = sumarDias(lunesDe(hoy), -7 * (SEMANAS_MIRADAS - 1));

  const [tp, plan, actividades] = await Promise.all([
    ultimasDeTp(supabase, ids),
    planDeLasSemanas(supabase, ids, desde, hoy),
    leerActividades(supabase, { athleteIds: ids, desde, hasta: hoy }),
  ]);
  const error = tp.error ?? plan.error ?? (actividades.ok ? null : { message: actividades.error });
  if (error) {
    return {
      ok: false,
      error: registrarError("importacion_tp.leer_cobertura", error, {
        userId: coachId,
        queIntentaba: "Leer qué tiene importado cada atleta y qué semanas le faltan",
      }).mensaje,
    };
  }

  const hechos = plan.hechos;
  if (actividades.ok) {
    for (const a of actividades.actividades) {
      const dia = a.start_date_local.slice(0, 10);
      anadir(hechos, a.athlete_id, dia);
    }
  }

  const filas = atletas.map((a): CoberturaEnLaTabla => {
    const planificados = plan.planificados.get(a.id) ?? [];
    return {
      atletaId: a.id,
      nombre: `${a.nombre} ${a.apellidos}`.trim(),
      conPlan: planificados.length > 0,
      ...coberturaDeAtleta({ ultimaDeTp: tp.porAtleta.get(a.id) ?? null, planificados, hechos: hechos.get(a.id) ?? [] }, hoy),
    };
  });

  return {
    ok: true,
    hoy,
    // Solo los que tienen algo que ver: algo importado de TP o plan en las semanas que se miran.
    atletas: filas
      .filter((f) => f.ultimaDeTp !== null || f.conPlan)
      .sort((x, y) => y.semanasConHueco.length - x.semanasConHueco.length || x.nombre.localeCompare(y.nombre, "es")),
  };
}
