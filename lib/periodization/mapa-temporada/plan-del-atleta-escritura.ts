/**
 * plan-del-atleta-escritura.ts — Crear el plan de UN ATLETA desde el borrador
 * del mapa de temporada y cambiar los bloques de uno que ya existe (vista
 * previa → guardar → deshacer), deshacer la creación de uno recién creado, y
 * lo único del plan que el mapa no edita: su nombre y borrarlo entero
 * (`renombrarPlanDelAtleta`, `borrarPlanDelAtleta`; hasta el 15-oct-2026 lo
 * hacía el diálogo «Editar» de la pantalla del plan).
 * El gemelo de `lib/grupos/bloques-del-plan-escritura.ts` para el atleta.
 *
 * Reglas del entrenador (14-oct-2026) y dónde se cumplen:
 *   · crear un plan NUNCA escribe de un clic: `vistaPreviaDeCreacion` dice lo
 *     que se va a escribir sin escribir nada, y `crearPlanDelAtleta` escribe
 *     EXACTAMENTE los bloques del borrador (sus límites, nombre, horas y
 *     casillas). Lo único calculado es lo que la BD exige y no es una decisión
 *     suya: el `phase_id` (`faseParaGuardar`) y el tipo de cada semana con SU
 *     ciclo (la misma cuenta del motor);
 *   · vista previa y deshacer: `vistaPreviaDeBloquesDelAtleta` no escribe;
 *     `guardarBloquesDelAtleta` devuelve el borrador de ANTES, y deshacer es
 *     guardarlo con esta misma función (las semanas conservan su id);
 *   · nunca pisa lo tocado a mano: ningún entreno se toca; quitar una semana
 *     con entrenos o un bloque con ajustes a mano es un bloqueo
 *     (`planificarCambios` + `revisarCambiosDelAtleta`), y justo antes de
 *     borrar semanas se vuelve a mirar que sigan vacías;
 *   · si viene del plan de un grupo, no escribe sin `confirmarVinculo`.
 *
 * La lógica pura es la del grupo (`borrador.ts`, `cambios-de-bloques.ts`,
 * `descargas.ts`) y la escritura la de `escribir-cambios.ts`, el mismo escritor
 * que el grupo: la descarga de cada bloque (`loading_pattern`) y el tipo de
 * cada semana se guardan igual. Crear es escribir los cambios desde un plan
 * vacío: no hay un segundo escritor.
 *
 * Lo llaman las server actions de `app/(app)/periodization/temporada-actions.ts`
 * y `plan-del-atleta-escritura.test.ts`. Cliente estructural.
 */

import { fetchPertenencia } from "@/lib/grupos/pertenencia";
import { resolverCicloDeRecuperacion } from "@/lib/periodization/ciclo-de-recuperacion";
import { formatShortDate } from "@/lib/periodization/utils";
import { erroresDelBorrador, finDelBorrador, semanasTotales, type BorradorDelMapa } from "./borrador";
import { borradorDesdeGuardado, planificarCambios, resolverBorrador, type BorradorOGesto, type PlanDeCambios } from "./cambios-de-bloques";
import type { SupabaseLike } from "./casillas-queries";
import { escribirCambiosDeBloques, estructuraVacia } from "./escribir-cambios";
import { nombreDeFicha, type PlanDelAtletaEnElMapa, type VinculoConElGrupo } from "./fuente-del-atleta";
import { revisarCambiosDelAtleta } from "./plan-del-atleta";
import { COLUMNAS_PLAN_DEL_ATLETA, leerPlanDelAtleta, type FilaDePlanDelAtleta } from "./plan-del-atleta-queries";

export type ResultadoDelAtleta<T = null> =
  | { ok: true; data: T }
  | { ok: false; error: string; /** El plan viene del de un grupo: hay que confirmarlo. */ confirmar?: "vinculo" };

type ErrorBD = { code?: string; message?: string } | null | undefined;

function fallo(error: ErrorBD, donde: string): { ok: false; error: string } {
  console.error(`[plan del atleta] ${donde}`, error);
  return { ok: false, error: `No se pudo ${donde}: ${error?.message ?? "error"}` };
}

const TANDA = 50;

/** El ciclo del atleta para un plan: override del plan → excepción → grupo → ficha. */
async function cicloDelAtleta(supabase: SupabaseLike, athleteId: string, override: number | null): Promise<number | null> {
  const [{ data }, pertenencia] = await Promise.all([
    supabase.from("athletes").select("id, recovery_cycle_weeks").eq("id", athleteId).maybeSingle(),
    fetchPertenencia(supabase, athleteId),
  ]);
  const a = data as { recovery_cycle_weeks?: number | null } | null;
  return (
    resolverCicloDeRecuperacion(
      { recovery_cycle_weeks_override: override },
      { recovery_cycle_weeks: a?.recovery_cycle_weeks ?? null },
      pertenencia,
    )?.semanasDeCarga ?? null
  );
}

type FilaDePlan = FilaDePlanDelAtleta & { recovery_cycle_weeks_override?: number | null };

async function leerFilaDelPlan(supabase: SupabaseLike, planId: string): Promise<ResultadoDelAtleta<FilaDePlan & { athlete_id: string }>> {
  const { data, error } = await supabase.from("periodizations").select(COLUMNAS_PLAN_DEL_ATLETA).eq("id", planId).maybeSingle();
  if (error) return fallo(error, "leer el plan");
  const p = data as FilaDePlan | null;
  if (!p) return { ok: false, error: "No encuentro ese plan." };
  if (!p.athlete_id) return { ok: false, error: "Ese plan no es de un atleta." };
  return { ok: true, data: p as FilaDePlan & { athlete_id: string } };
}

/* -------------------------------------------------------------------------- */
/* Cambiar los bloques de un plan que ya existe                                */
/* -------------------------------------------------------------------------- */

export interface VistaPreviaDelAtleta {
  frases: string[];
  bloqueos: string[];
  sinCambios: boolean;
  /** Si viene del plan de un grupo: guardar pide `confirmarVinculo`. */
  vinculo: VinculoConElGrupo | null;
  confirmarVinculo: boolean;
}

interface Planeado {
  plan: PlanDelAtletaEnElMapa;
  cambios: PlanDeCambios;
  antes: BorradorDelMapa;
  vista: VistaPreviaDelAtleta;
}

async function planearDesdeBD(supabase: SupabaseLike, planId: string, pedido: BorradorOGesto): Promise<ResultadoDelAtleta<Planeado>> {
  if (typeof pedido !== "function") {
    const errores = erroresDelBorrador(pedido);
    if (errores.length > 0) return { ok: false, error: errores.join(" ") };
  }
  const fila = await leerFilaDelPlan(supabase, planId);
  if (!fila.ok) return fila;
  const [leido, ciclo] = await Promise.all([
    leerPlanDelAtleta(supabase, fila.data),
    cicloDelAtleta(supabase, fila.data.athlete_id, fila.data.recovery_cycle_weeks_override ?? null),
  ]);
  if (!leido.ok) return leido;
  const plan = leido.data;
  const antes = borradorDesdeGuardado(plan.guardado, ciclo);
  const borrador = resolverBorrador(pedido, antes);
  if (typeof pedido === "function") {
    const errores = erroresDelBorrador(borrador);
    if (errores.length > 0) return { ok: false, error: errores.join(" ") };
  }
  const cambios = planificarCambios(plan.guardado, borrador, ciclo, { de: "atleta" });
  const revision = revisarCambiosDelAtleta(plan, cambios);
  const vista: VistaPreviaDelAtleta = {
    frases: [...cambios.frases, ...revision.frases],
    bloqueos: [...cambios.bloqueos, ...revision.bloqueos],
    sinCambios: cambios.sinCambios,
    vinculo: plan.vinculo,
    confirmarVinculo: revision.confirmarVinculo,
  };
  return { ok: true, data: { plan, cambios, antes, vista } };
}

/** Lo que cambiaría en los bloques del plan del atleta, sin escribir nada. */
export async function vistaPreviaDeBloquesDelAtleta(
  supabase: SupabaseLike,
  planId: string,
  borrador: BorradorDelMapa,
): Promise<ResultadoDelAtleta<VistaPreviaDelAtleta>> {
  const r = await planearDesdeBD(supabase, planId, borrador);
  return r.ok ? { ok: true, data: r.data.vista } : r;
}

export interface BloquesDelAtletaGuardados {
  /** El borrador de antes: guardarlo con esta función es «Deshacer». */
  antes: BorradorDelMapa;
  frases: string[];
  aviso: string | null;
}

/** Comprueba, justo antes de borrarlas, que las semanas que salen siguen sin entrenos. */
function semanasSiguenVacias(supabase: SupabaseLike) {
  return async (ids: readonly string[]): Promise<string | null> => {
    for (let i = 0; i < ids.length; i += TANDA) {
      const { count, error } = await supabase
        .from("workout_assignments")
        .select("id", { count: "exact", head: true })
        .in("microcycle_id", ids.slice(i, i + TANDA));
      if (error) return `No se pudo comprobar que las semanas que salen estén vacías: ${error.message ?? "error"}`;
      if ((count ?? 0) > 0) return "Mientras mirabas la vista previa se puso algún entreno en una semana que sale del plan: no se ha quitado. Vuelve a mirarlo.";
    }
    return null;
  };
}

/**
 * Escribe los cambios. Devuelve el borrador de antes para deshacer. `borrador`
 * puede ser un gesto sobre el guardado (`BorradorOGesto`).
 */
export async function guardarBloquesDelAtleta(
  supabase: SupabaseLike,
  planId: string,
  borrador: BorradorOGesto,
  opts: { confirmarVinculo?: boolean } = {},
): Promise<ResultadoDelAtleta<BloquesDelAtletaGuardados>> {
  const r = await planearDesdeBD(supabase, planId, borrador);
  if (!r.ok) return r;
  const { cambios, antes, vista } = r.data;
  if (vista.bloqueos.length > 0) return { ok: false, error: vista.bloqueos.join(" ") };
  if (cambios.sinCambios) return { ok: true, data: { antes, frases: [], aviso: null } };
  if (vista.confirmarVinculo && !opts.confirmarVinculo) {
    return {
      ok: false,
      confirmar: "vinculo",
      error: "Este plan viene del plan de su grupo: confirma que quieres cambiar sus bloques.",
    };
  }

  const escrito = await escribirCambiosDeBloques(supabase, planId, cambios, { antesDeQuitarSemanas: semanasSiguenVacias(supabase) });
  if (!escrito.ok) {
    // Volver a como estaba (mejor esfuerzo, con la misma función).
    const vuelta = await planearDesdeBD(supabase, planId, antes);
    const restaurado =
      vuelta.ok && vuelta.data.vista.bloqueos.length === 0
        ? await escribirCambiosDeBloques(supabase, planId, vuelta.data.cambios, { antesDeQuitarSemanas: semanasSiguenVacias(supabase) })
        : null;
    return {
      ok: false,
      error:
        restaurado?.ok === true
          ? `${escrito.error} No se ha cambiado nada: el plan está como antes.`
          : `${escrito.error} Puede haber quedado a medias: recarga y revisa el mapa.`,
    };
  }
  return { ok: true, data: { antes, frases: vista.frases, aviso: escrito.data.aviso } };
}

/* -------------------------------------------------------------------------- */
/* Crear el plan desde el borrador                                             */
/* -------------------------------------------------------------------------- */

export interface VistaPreviaDeCreacion {
  frases: string[];
  bloqueos: string[];
  semanas: number;
}

interface CreacionPlaneada {
  nombreAtleta: string;
  cambios: PlanDeCambios;
  vista: VistaPreviaDeCreacion;
}

async function planearCreacion(
  supabase: SupabaseLike,
  athleteId: string,
  borrador: BorradorDelMapa,
): Promise<ResultadoDelAtleta<CreacionPlaneada>> {
  const errores = erroresDelBorrador(borrador);
  if (errores.length > 0) return { ok: false, error: errores.join(" ") };
  const { data: a, error: aErr } = await supabase.from("athletes").select("id, first_name, last_name").eq("id", athleteId).maybeSingle();
  if (aErr) return fallo(aErr, "leer el atleta");
  if (!a) return { ok: false, error: "No encuentro ese atleta." };
  const inicio = borrador.inicio;
  const fin = finDelBorrador(borrador);
  const { data: ya, error: yaErr } = await supabase
    .from("periodizations")
    .select("id, name, start_date, end_date")
    .eq("athlete_id", athleteId)
    .lte("start_date", fin)
    .gte("end_date", inicio)
    .limit(1);
  if (yaErr) return fallo(yaErr, "comprobar si ya tiene plan");
  const bloqueos: string[] = [];
  const solapado = ((ya ?? []) as Array<{ name: string; start_date: string; end_date: string }>)[0];
  if (solapado) {
    bloqueos.push(
      `Se solapa con «${solapado.name}» (${formatShortDate(solapado.start_date)} – ${formatShortDate(solapado.end_date)}): ábrelo en el mapa y cambia sus bloques.`,
    );
  }
  const ciclo = await cicloDelAtleta(supabase, athleteId, null);
  const cambios = planificarCambios(estructuraVacia(inicio, fin), borrador, ciclo, { de: "atleta" });
  return {
    ok: true,
    data: {
      nombreAtleta: nombreDeFicha(a as { first_name?: string | null; last_name?: string | null }),
      cambios,
      vista: { frases: cambios.frases, bloqueos: [...cambios.bloqueos, ...bloqueos], semanas: semanasTotales(borrador) },
    },
  };
}

/** Lo que se escribiría al crear el plan, sin escribir nada. */
export async function vistaPreviaDeCreacion(
  supabase: SupabaseLike,
  athleteId: string,
  borrador: BorradorDelMapa,
): Promise<ResultadoDelAtleta<VistaPreviaDeCreacion>> {
  const r = await planearCreacion(supabase, athleteId, borrador);
  return r.ok ? { ok: true, data: r.data.vista } : r;
}

/**
 * Crea el plan del atleta con los bloques del borrador. No crea un plan que
 * se solape con otro suyo (ese se abre en el mapa). Si algo falla a medias,
 * borra lo creado. Se deshace con `deshacerCreacionDelAtleta`.
 */
export async function crearPlanDelAtleta(
  supabase: SupabaseLike,
  athleteId: string,
  args: { borrador: BorradorDelMapa; nombre?: string | null },
): Promise<ResultadoDelAtleta<{ planId: string; semanas: number; aviso: string | null }>> {
  const r = await planearCreacion(supabase, athleteId, args.borrador);
  if (!r.ok) return r;
  if (r.data.vista.bloqueos.length > 0) return { ok: false, error: r.data.vista.bloqueos.join(" ") };
  const nombre = ((args.nombre ?? "").trim() || `${r.data.nombreAtleta} · temporada`).slice(0, 120);
  const { data: p, error: pErr } = await supabase
    .from("periodizations")
    .insert({ athlete_id: athleteId, name: nombre, start_date: r.data.cambios.inicio, end_date: r.data.cambios.fin })
    .select("id")
    .single();
  if (pErr || !p) return fallo(pErr, "crear el plan");
  const planId = (p as { id: string }).id;
  const escrito = await escribirCambiosDeBloques(supabase, planId, r.data.cambios);
  if (!escrito.ok) {
    await supabase.from("periodizations").delete().eq("id", planId);
    return escrito;
  }
  return { ok: true, data: { planId, semanas: r.data.vista.semanas, aviso: escrito.data.aviso } };
}

/* -------------------------------------------------------------------------- */
/* Deshacer la creación                                                        */
/* -------------------------------------------------------------------------- */

/**
 * ¿Se puede deshacer la creación? Solo si el plan aún no tiene ningún entreno
 * (nada que se pierda) y no viene del plan de un grupo (ese se deshace desde
 * el grupo).
 */
export async function antesDeDeshacerCreacionDelAtleta(
  supabase: SupabaseLike,
  planId: string,
): Promise<ResultadoDelAtleta<{ nombre: string }>> {
  const fila = await leerFilaDelPlan(supabase, planId);
  if (!fila.ok) return fila.error === "No encuentro ese plan." ? { ok: false, error: "Ese plan ya no existe." } : fila;
  if (fila.data.group_plan_id) {
    return { ok: false, error: "Este plan viene del plan de su grupo: no lo borro desde aquí. Deshaz la aplicación desde el plan del grupo." };
  }
  const { data: mesos, error: mErr } = await supabase.from("mesocycles").select("id").eq("periodization_id", planId);
  if (mErr) return fallo(mErr, "comprobar el plan");
  const mesoIds = ((mesos ?? []) as Array<{ id: string }>).map((m) => m.id);
  if (mesoIds.length > 0) {
    const { data: semanas, error: sErr } = await supabase.from("microcycles").select("id").in("mesocycle_id", mesoIds);
    if (sErr) return fallo(sErr, "comprobar el plan");
    const ids = ((semanas ?? []) as Array<{ id: string }>).map((s) => s.id);
    const ocupadas = await semanasSiguenVacias(supabase)(ids);
    if (ocupadas) {
      return {
        ok: false,
        error: ocupadas.startsWith("No se pudo")
          ? ocupadas
          : "Este plan ya tiene entrenos puestos: no lo borro. Quítalos antes o bórralo desde el plan.",
      };
    }
  }
  return { ok: true, data: { nombre: fila.data.name } };
}

/** Borra el plan del atleta recién creado (sus bloques y semanas van con él). */
export async function deshacerCreacionDelAtleta(supabase: SupabaseLike, planId: string): Promise<ResultadoDelAtleta<{ nombre: string }>> {
  const antes = await antesDeDeshacerCreacionDelAtleta(supabase, planId);
  if (!antes.ok) return antes;
  const { error } = await supabase.from("periodizations").delete().eq("id", planId);
  if (error) return fallo(error, "borrar el plan");
  return { ok: true, data: { nombre: antes.data.nombre } };
}

/** Cambia el nombre de un plan: lo único del plan, además de borrarlo, que el mapa no edita. */
export async function renombrarPlanDelAtleta(
  supabase: SupabaseLike,
  planId: string,
  nombre: string,
): Promise<ResultadoDelAtleta<{ nombre: string }>> {
  const limpio = nombre.trim();
  if (limpio.length === 0) return { ok: false, error: "El nombre no puede quedar vacío." };
  if (limpio.length > 120) return { ok: false, error: "El nombre es demasiado largo (120 como mucho)." };
  const { data, error } = await supabase.from("periodizations").update({ name: limpio }).eq("id", planId).select("id");
  if (error) return fallo(error, "cambiar el nombre del plan");
  if (!data || (data as unknown[]).length === 0) return { ok: false, error: "No se encontró el plan (o no es tuyo)." };
  return { ok: true, data: { nombre: limpio } };
}

/**
 * Borra un plan entero: sus bloques, semanas y entrenos van con él (cascada de
 * la BD). Sin vista previa: la confirmación la pide la pantalla.
 */
export async function borrarPlanDelAtleta(
  supabase: SupabaseLike,
  planId: string,
): Promise<ResultadoDelAtleta<{ athleteId: string | null }>> {
  const { data, error } = await supabase.from("periodizations").delete().eq("id", planId).select("id, athlete_id");
  if (error) return fallo(error, "borrar el plan");
  const filas = (data ?? []) as Array<{ athlete_id: string | null }>;
  if (filas.length === 0) return { ok: false, error: "No se encontró el plan (o no es tuyo)." };
  return { ok: true, data: { athleteId: filas[0]!.athlete_id } };
}
