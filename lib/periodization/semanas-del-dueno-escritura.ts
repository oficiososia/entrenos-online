/**
 * semanas-del-dueno-escritura.ts — EL ÚNICO CAMINO para «una semana que
 * falta» en la temporada continua (23-oct-2026,
 * docs/specs/temporada-continua/propuesta.md): `asegurarSemanas(dueño,
 * fechas)` deja creada la semana de cada fecha en el calendario de un grupo o
 * de un atleta y devuelve su `microcycle_id`. El entrenador no ve planes: pasa
 * de mes o pone algo en un día, y la semana está.
 *
 * Qué contenedor (plan) recibe cada semana lo decide `contenedorDeLaSemana`
 * (puro, semanas-del-dueno.ts): el que ya la tiene; si no, el de la misma
 * temporada (corte 1-nov) que queda justo antes o después, que se alarga con
 * semanas VACÍAS y SIN BLOQUE (`conSemanasEnBlanco`); si no, uno nuevo de esa
 * temporada que nace con esa semana. Al cruzar el 1-nov nace el de la temporada
 * siguiente solo.
 *
 * No hay un segundo escritor: alargar es «guardar los bloques» con un gesto
 * sobre lo guardado (`guardarBloquesDelPlan` del grupo, `guardarBloquesDelAtleta`
 * con `confirmarVinculo` —añadir semanas vacías no cambia nada de lo que vino
 * del grupo—), que escriben con `escribirCambiosDeBloques`; y nacer es
 * `crearPlanDelGrupo` / `crearPlanDelAtleta`. Nunca quita nada.
 *
 * Lo llaman las server actions de la temporada (pasar de mes, poner en un día
 * sin semana, «Duplicar semana» del atleta más allá del fin —
 * `asegurarSemanasDelDuenoDe`: `app/(app)/periodization/semanas-actions.ts`), «Aplicar» del
 * grupo (las semanas de sus huecos en el plan de cada atleta) y la importación
 * de lo planificado de TP. Cliente estructural; RLS decide qué es del
 * entrenador. Lo prueba `semanas-del-dueno-escritura.test.ts`.
 */

import { crearPlanDelGrupo } from "@/lib/grupos/plan-del-grupo-escritura";
import { guardarBloquesDelPlan } from "@/lib/grupos/bloques-del-plan-escritura";
import type { SupabaseLike } from "@/lib/grupos/pertenencia";
import { crearPlanDelAtleta, guardarBloquesDelAtleta } from "@/lib/periodization/mapa-temporada/plan-del-atleta-escritura";
import { nombreDeFicha } from "@/lib/periodization/mapa-temporada/fuente-del-atleta";
import { shiftIso } from "@/lib/periodization/utils";
import {
  borradorDeContenedorNuevo,
  conSemanasEnBlanco,
  contenedorDeLaSemana,
  lunesDeLasFechas,
  nombreDelContenedor,
  type ContenedorDelDueno,
} from "./semanas-del-dueno";

/** De quién es el calendario. */
export type DuenoDelCalendario = { tipo: "grupo"; id: string } | { tipo: "atleta"; id: string };

export interface SemanaAsegurada {
  lunes: string;
  microcycleId: string;
  planId: string;
}

export type ResultadoDeSemanas = { ok: true; data: { semanas: SemanaAsegurada[]; creadas: number } } | { ok: false; error: string };

type ErrorBD = { code?: string; message?: string } | null | undefined;

function fallo(error: ErrorBD, donde: string): { ok: false; error: string } {
  console.error(`[semanas del dueño] ${donde}`, error);
  return { ok: false, error: `No se pudo ${donde}: ${error?.message ?? "error"}` };
}

async function leerContenedores(supabase: SupabaseLike, d: DuenoDelCalendario): Promise<{ ok: true; data: ContenedorDelDueno[] } | { ok: false; error: string }> {
  const { data, error } = await supabase
    .from("periodizations")
    .select("id, start_date, end_date")
    .eq(d.tipo === "grupo" ? "group_id" : "athlete_id", d.id);
  if (error) return fallo(error, "leer su calendario");
  return {
    ok: true,
    data: ((data ?? []) as Array<{ id: string; start_date: string; end_date: string }>).map((p) => ({
      id: p.id,
      inicio: String(p.start_date).slice(0, 10),
      fin: String(p.end_date).slice(0, 10),
    })),
  };
}

async function nombreDelDueno(supabase: SupabaseLike, d: DuenoDelCalendario): Promise<string> {
  if (d.tipo === "grupo") {
    const { data } = await supabase.from("athlete_groups").select("id, name").eq("id", d.id).maybeSingle();
    return ((data as { name?: string } | null)?.name ?? "").trim() || "Grupo";
  }
  const { data } = await supabase.from("athletes").select("id, first_name, last_name").eq("id", d.id).maybeSingle();
  return nombreDeFicha(data as { first_name?: string | null; last_name?: string | null } | null);
}

/** Los `microcycle_id` de esos lunes en el plan `planId`. */
async function semanasDelPlan(supabase: SupabaseLike, planId: string, lunes: readonly string[]): Promise<{ ok: true; data: Map<string, string> } | { ok: false; error: string }> {
  const { data: mesos, error: mErr } = await supabase.from("mesocycles").select("id").eq("periodization_id", planId);
  if (mErr) return fallo(mErr, "leer los bloques");
  const ids = ((mesos ?? []) as Array<{ id: string }>).map((m) => m.id);
  const out = new Map<string, string>();
  if (ids.length === 0) return { ok: true, data: out };
  const { data, error } = await supabase.from("microcycles").select("id, week_start").in("mesocycle_id", ids).in("week_start", [...lunes]);
  if (error) return fallo(error, "leer las semanas");
  for (const m of (data ?? []) as Array<{ id: string; week_start: string }>) out.set(String(m.week_start).slice(0, 10), m.id);
  return { ok: true, data: out };
}

/**
 * Deja creada la semana de cada fecha en el calendario del dueño y devuelve,
 * por lunes, su semana y su contenedor. `creadas` = cuántas semanas nuevas.
 * Lo que ya existe no se toca.
 */
export async function asegurarSemanas(supabase: SupabaseLike, dueno: DuenoDelCalendario, fechas: readonly string[]): Promise<ResultadoDeSemanas> {
  const lista = lunesDeLasFechas(fechas);
  if (lista.length === 0) return { ok: true, data: { semanas: [], creadas: 0 } };
  const leidos = await leerContenedores(supabase, dueno);
  if (!leidos.ok) return leidos;
  const contenedores = leidos.data;
  const planDeLunes = new Map<string, string>();
  let creadas = 0;
  let nombre: string | null = null;

  for (const lunes of lista) {
    if (planDeLunes.has(lunes)) continue;
    const d = contenedorDeLaSemana(contenedores, lunes);
    if (d.tipo === "cubre") {
      planDeLunes.set(lunes, d.planId);
      continue;
    }
    if (d.tipo === "alargar") {
      const c = contenedores.find((x) => x.id === d.planId)!;
      // Hacia delante, de una vez hasta el último lunes pedido que va al mismo
      // contenedor (las de en medio entran solas: se rellena sin huecos).
      const hasta =
        lunes > c.fin
          ? lista.filter((l) => l >= lunes && (() => {
              const x = contenedorDeLaSemana(contenedores, l);
              return x.tipo === "alargar" && x.planId === c.id;
            })()).at(-1)!
          : lunes;
      const gesto = (antes: Parameters<typeof conSemanasEnBlanco>[0]) => conSemanasEnBlanco(antes, hasta);
      const r =
        dueno.tipo === "grupo"
          ? await guardarBloquesDelPlan(supabase, c.id, gesto)
          : await guardarBloquesDelAtleta(supabase, c.id, gesto, { confirmarVinculo: true });
      if (!r.ok) return { ok: false, error: r.error };
      if (hasta > c.fin) {
        creadas += Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${shiftIso(c.fin, 1)}T00:00:00Z`)) / (7 * 86_400_000)) + 1;
        c.fin = shiftIso(hasta, 6);
      } else {
        creadas += Math.round((Date.parse(`${c.inicio}T00:00:00Z`) - Date.parse(`${hasta}T00:00:00Z`)) / (7 * 86_400_000));
        c.inicio = hasta;
      }
      for (const l of lista) if (l >= c.inicio && l <= c.fin) planDeLunes.set(l, c.id);
      continue;
    }
    nombre ??= await nombreDelDueno(supabase, dueno);
    const args = { borrador: borradorDeContenedorNuevo(lunes), nombre: nombreDelContenedor(nombre, d.temporada) };
    const r = dueno.tipo === "grupo" ? await crearPlanDelGrupo(supabase, dueno.id, args) : await crearPlanDelAtleta(supabase, dueno.id, args);
    if (!r.ok) return { ok: false, error: r.error };
    contenedores.push({ id: r.data.planId, inicio: lunes, fin: shiftIso(lunes, 6) });
    planDeLunes.set(lunes, r.data.planId);
    creadas += 1;
  }

  // Las semanas, plan a plan.
  const porPlan = new Map<string, string[]>();
  for (const [l, p] of planDeLunes) porPlan.set(p, [...(porPlan.get(p) ?? []), l]);
  const semanas: SemanaAsegurada[] = [];
  for (const [planId, lunes] of porPlan) {
    const s = await semanasDelPlan(supabase, planId, lunes);
    if (!s.ok) return s;
    for (const l of lunes) {
      const microcycleId = s.data.get(l);
      if (!microcycleId) return { ok: false, error: `La semana del ${l} no ha quedado creada: recarga y vuelve a intentarlo.` };
      semanas.push({ lunes: l, microcycleId, planId });
    }
  }
  semanas.sort((a, b) => a.lunes.localeCompare(b.lunes));
  return { ok: true, data: { semanas, creadas } };
}

/** La de UNA fecha (`asegurarSemanas` con una sola). */
export async function asegurarSemana(
  supabase: SupabaseLike,
  dueno: DuenoDelCalendario,
  fecha: string,
): Promise<{ ok: true; data: SemanaAsegurada & { creada: boolean } } | { ok: false; error: string }> {
  const r = await asegurarSemanas(supabase, dueno, [fecha]);
  if (!r.ok) return r;
  return { ok: true, data: { ...r.data.semanas[0]!, creada: r.data.creadas > 0 } };
}

/** De quién es el calendario de la semana `microcycleId` (su plan es de un grupo o de un atleta). */
export async function duenoDeLaSemana(
  supabase: SupabaseLike,
  microcycleId: string,
): Promise<{ ok: true; data: DuenoDelCalendario | null } | { ok: false; error: string }> {
  const { data: mc, error: e1 } = await supabase.from("microcycles").select("id, mesocycle_id").eq("id", microcycleId).maybeSingle();
  if (e1) return fallo(e1, "leer la semana");
  const mesoId = (mc as { mesocycle_id?: string } | null)?.mesocycle_id;
  if (!mesoId) return { ok: true, data: null };
  const { data: meso, error: e2 } = await supabase.from("mesocycles").select("id, periodization_id").eq("id", mesoId).maybeSingle();
  if (e2) return fallo(e2, "leer el bloque");
  const planId = (meso as { periodization_id?: string } | null)?.periodization_id;
  if (!planId) return { ok: true, data: null };
  const { data: plan, error: e3 } = await supabase.from("periodizations").select("id, athlete_id, group_id").eq("id", planId).maybeSingle();
  if (e3) return fallo(e3, "leer el plan");
  const p = plan as { athlete_id?: string | null; group_id?: string | null } | null;
  if (p?.group_id) return { ok: true, data: { tipo: "grupo", id: p.group_id } };
  if (p?.athlete_id) return { ok: true, data: { tipo: "atleta", id: p.athlete_id } };
  return { ok: true, data: null };
}

/**
 * `asegurarSemanas` en el calendario del dueño de la semana `microcycleId`:
 * «Duplicar semana» del atleta, cuyas semanas destino pasan del fin (la
 * pantalla no tiene a mano el dueño, solo la semana origen).
 */
export async function asegurarSemanasDelDuenoDe(
  supabase: SupabaseLike,
  microcycleId: string,
  fechas: readonly string[],
): Promise<ResultadoDeSemanas> {
  const d = await duenoDeLaSemana(supabase, microcycleId);
  if (!d.ok) return d;
  if (!d.data) return { ok: false, error: "No se encontró la semana (o no es tuya)." };
  return asegurarSemanas(supabase, d.data, fechas);
}
