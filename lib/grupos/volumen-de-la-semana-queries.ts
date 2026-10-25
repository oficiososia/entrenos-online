/**
 * volumen-de-la-semana-queries.ts — LAS HORAS DEL MAPA del grupo, semana a
 * semana y por disciplina: el objetivo del volumen de la semana de «Duplicar
 * y progresar» (`volumen-de-la-semana.ts`). No hay cuenta nueva: es el mapa de
 * temporada del grupo tal como lo pinta su pestaña (`leerMapaDelGrupo` +
 * `mapaDelBorrador`, «viendo como» el grupo).
 *
 * Es una lectura cara (lee el mapa entero, ~3 s contra la BD remota): la
 * vista previa la hace UNA vez y el diálogo devuelve lo leído en las
 * siguientes (`PeticionDeDuplicado.horasDelMapa`).
 *
 * Lo llama `duplicar-huecos-escritura.ts`.
 */

import "server-only";

import { borradorDesdeGuardado } from "@/lib/periodization/mapa-temporada/cambios-de-bloques";
import { mapaDelBorrador } from "@/lib/periodization/mapa-temporada/fuente";

import { lunesDe } from "@/lib/periodization/carga-del-plan";
import { shiftIso } from "@/lib/periodization/utils";

import { leerMapaDelGrupo } from "./mapa-del-grupo-queries";
import type { SupabaseLike } from "./pertenencia";
import { frecuenciaHabitual, type DisciplinaDelVolumen, type FrecuenciaHabitual, type HorasPorDisciplina } from "./volumen-de-la-semana";

/** Lunes → horas por disciplina del mapa. */
export type HorasDelMapa = Record<string, HorasPorDisciplina>;

/**
 * Las horas del mapa del grupo para el plan `planId` (null si el grupo no
 * tiene mapa legible o no declara horas: sin horas del grupo el mapa supone
 * unas y el objetivo no sería suyo).
 */
export async function horasDelMapaDelGrupo(supabase: SupabaseLike, grupoId: string, planId: string, hoy: string): Promise<HorasDelMapa | null> {
  try {
    const m = await leerMapaDelGrupo(supabase, grupoId, { planId, hoy });
    if (m.estado !== "ok" || !m.plan || m.grupo.horas == null) return null;
    const mapa = mapaDelBorrador({
      borrador: borradorDesdeGuardado(m.plan.guardado, m.grupo.ciclo),
      atleta: null,
      grupo: m.grupo,
      carrerasDelGrupo: m.carrerasDelGrupoParaMotor,
      mezclasPorBanda: m.mezclasPorBanda,
    });
    const out: HorasDelMapa = {};
    for (const s of mapa.semanas) {
      out[s.inicio] = { natacion: s.horas.natacion ?? 0, ciclismo: s.horas.ciclismo ?? 0, carrera: s.horas.carrera ?? 0 };
    }
    return out;
  } catch (e) {
    console.error("[volumen de la semana] leer el mapa del grupo", e);
    return null;
  }
}

/** ⚠️ PARÁMETRO — cuántas semanas de SU historia (lo planificado en TP) miran su frecuencia. */
export const SEMANAS_DE_FRECUENCIA = 12;

const TIPO_TP: Readonly<Record<string, DisciplinaDelVolumen>> = { Swim: "natacion", Bike: "ciclismo", Run: "carrera" };

/**
 * SU REPARTO EN SESIONES: cuántas sesiones de cada disciplina pone él en una
 * semana cargada, leído de lo que planificó en TrainingPeaks a los atletas del
 * grupo (`corpus_sesiones`, las últimas `SEMANAS_DE_FRECUENCIA`): por atleta y
 * semana, las semanas con al menos la mediana de sesiones (las cargadas; las
 * de descarga y las sueltas fuera), y de ellas el P75 de cada disciplina
 * (`frecuenciaHabitual`). null si no hay corpus (los atletas de prueba).
 */
export async function frecuenciaDelGrupo(supabase: SupabaseLike, grupoId: string, hasta: string): Promise<FrecuenciaHabitual | null> {
  try {
    const { data: miembros } = await supabase.from("athlete_group_members").select("athlete_id").eq("group_id", grupoId);
    const ids = ((miembros ?? []) as Array<{ athlete_id: string }>).map((m) => m.athlete_id);
    if (ids.length === 0) return null;
    // El seudónimo de cada atleta (`corpus_identidad`, la misma lectura que `perfilDelAtleta`).
    const { data: perfiles } = await supabase.from("corpus_identidad").select("perfil_id").in("athlete_id", ids);
    const perfilIds = ((perfiles ?? []) as Array<{ perfil_id: string | null }>).flatMap((p) => (p.perfil_id ? [p.perfil_id] : []));
    if (perfilIds.length === 0) return null;
    const desde = shiftIso(hasta, -7 * SEMANAS_DE_FRECUENCIA);
    // De 1.000 en 1.000: PostgREST corta ahí y `.limit()` no lo levanta.
    const filas: Array<{ perfil_id: string; workout_day: string; tipo: string | null }> = [];
    for (let d = 0; d < 20_000; d += 1000) {
      const { data, error } = await supabase
        .from("corpus_sesiones")
        .select("perfil_id, workout_day, tipo")
        .in("perfil_id", perfilIds)
        .gte("workout_day", desde)
        .lt("workout_day", hasta)
        .order("workout_day", { ascending: true })
        .order("huella", { ascending: true })
        .range(d, d + 999);
      if (error) return null;
      const tanda = (data ?? []) as typeof filas;
      filas.push(...tanda);
      if (tanda.length < 1000) break;
    }
    const semanas = new Map<string, Partial<Record<DisciplinaDelVolumen, number>>>();
    for (const f of filas) {
      const d = TIPO_TP[f.tipo ?? ""];
      if (!d) continue;
      const k = `${f.perfil_id}|${lunesDe(f.workout_day)}`;
      const s = semanas.get(k) ?? {};
      s[d] = (s[d] ?? 0) + 1;
      semanas.set(k, s);
    }
    return frecuenciaHabitual([...semanas.values()]);
  } catch (e) {
    console.error("[volumen de la semana] su frecuencia", e);
    return null;
  }
}
