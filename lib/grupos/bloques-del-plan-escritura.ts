/**
 * bloques-del-plan-escritura.ts — Cambiar los BLOQUES de un plan del grupo que
 * ya existe desde el mapa de temporada (vista previa → guardar → deshacer), y
 * deshacer la creación de uno recién creado.
 *
 * Reglas del entrenador (14-oct-2026), y dónde se cumplen:
 *   · con VISTA PREVIA: `vistaPreviaDeBloques` no escribe nada; devuelve las
 *     frases de `planificarCambios` (mapa-temporada/cambios-de-bloques.ts) y
 *     lo que impediría guardar;
 *   · con DESHACER: `guardarBloquesDelPlan` devuelve el borrador de ANTES; y
 *     deshacer es guardar ese borrador con esta misma función (las semanas
 *     conservan su id, así que el viaje de ida y vuelta las deja en su sitio);
 *   · NUNCA pisa lo tocado a mano en los atletas: aquí no se toca ningún plan
 *     de atleta ni ningún entreno — solo los mesociclos, semanas y casillas
 *     del plan del GRUPO. Los huecos del grupo cuelgan de semanas que se
 *     conservan; quitar una semana con huecos es un bloqueo.
 *
 * Orden de escritura (para que ningún `on delete cascade` se lleve nada):
 * bloques nuevos → bloques que siguen → semanas que cambian de bloque →
 * semanas nuevas → tipos de semana → semanas vacías que salen → bloques que
 * salen (ya sin semanas) → fechas del plan → casillas. Si algo falla a medias,
 * se intenta volver al borrador de antes con la misma función.
 *
 * Lo llaman las server actions de `app/(app)/athletes/grupos/plan-del-grupo-actions.ts`.
 * Cliente estructural.
 */

import { erroresDelBorrador, type BorradorDelMapa } from "@/lib/periodization/mapa-temporada/borrador";
import { borradorDesdeGuardado, planificarCambios, type PlanDeCambios } from "@/lib/periodization/mapa-temporada/cambios-de-bloques";
import { guardarCasillas } from "@/lib/periodization/mapa-temporada/casillas-queries";
import { leerPlanDelMapa } from "./bloques-del-plan-queries";
import { esGruposSinActivar, type SupabaseLike } from "./pertenencia";
import { idsDeFase, MENSAJE_PLAN_PENDIENTE, type Resultado } from "./plan-del-grupo-escritura";

type ErrorBD = { code?: string; message?: string } | null | undefined;

function fallo(error: ErrorBD, donde: string): { ok: false; error: string } {
  if (esGruposSinActivar(error)) return { ok: false, error: MENSAJE_PLAN_PENDIENTE };
  console.error(`[bloques del plan] ${donde}`, error);
  return { ok: false, error: `No se pudo ${donde}: ${error?.message ?? "error"}` };
}

interface PlanLeido {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  ciclo: number | null;
}

async function leerPlan(supabase: SupabaseLike, planId: string): Promise<Resultado<PlanLeido>> {
  const { data, error } = await supabase
    .from("periodizations")
    .select("id, name, start_date, end_date, group_id, recovery_cycle_weeks_override, athlete_groups ( recovery_cycle_weeks )")
    .eq("id", planId)
    .maybeSingle();
  if (error) return fallo(error, "leer el plan");
  const p = data as {
    id: string;
    name: string;
    start_date: string;
    end_date: string;
    group_id: string | null;
    recovery_cycle_weeks_override: number | null;
    athlete_groups?: { recovery_cycle_weeks?: number | null } | Array<{ recovery_cycle_weeks?: number | null }> | null;
  } | null;
  if (!p) return { ok: false, error: "No encuentro ese plan." };
  if (!p.group_id) return { ok: false, error: "Ese plan no es de un grupo." };
  const g = Array.isArray(p.athlete_groups) ? p.athlete_groups[0] : p.athlete_groups;
  return {
    ok: true,
    data: {
      id: p.id,
      name: p.name,
      start_date: p.start_date,
      end_date: p.end_date,
      ciclo: p.recovery_cycle_weeks_override ?? g?.recovery_cycle_weeks ?? null,
    },
  };
}

export interface VistaPreviaDeBloques {
  frases: string[];
  bloqueos: string[];
  sinCambios: boolean;
}

async function planearDesdeBD(
  supabase: SupabaseLike,
  planId: string,
  borrador: BorradorDelMapa,
): Promise<Resultado<{ plan: PlanLeido; cambios: PlanDeCambios; antes: BorradorDelMapa }>> {
  const errores = erroresDelBorrador(borrador);
  if (errores.length > 0) return { ok: false, error: errores.join(" ") };
  const p = await leerPlan(supabase, planId);
  if (!p.ok) return p;
  const avisos: string[] = [];
  const actual = await leerPlanDelMapa(supabase, { id: p.data.id, name: p.data.name, start_date: p.data.start_date, end_date: p.data.end_date }, avisos);
  if (!actual) return { ok: false, error: avisos[0] ?? "No se pudieron leer los bloques del plan." };
  return {
    ok: true,
    data: {
      plan: p.data,
      cambios: planificarCambios(actual.guardado, borrador, p.data.ciclo),
      antes: borradorDesdeGuardado(actual.guardado, p.data.ciclo),
    },
  };
}

/** Lo que cambiaría, sin escribir nada. */
export async function vistaPreviaDeBloques(
  supabase: SupabaseLike,
  planId: string,
  borrador: BorradorDelMapa,
): Promise<Resultado<VistaPreviaDeBloques>> {
  const r = await planearDesdeBD(supabase, planId, borrador);
  if (!r.ok) return r;
  const { frases, bloqueos, sinCambios } = r.data.cambios;
  return { ok: true, data: { frases, bloqueos, sinCambios } };
}

export interface BloquesGuardados {
  /** El borrador de antes: guardarlo con esta función es «Deshacer». */
  antes: BorradorDelMapa;
  frases: string[];
  aviso: string | null;
}

/** Escribe los cambios. Devuelve el borrador de antes para deshacer. */
export async function guardarBloquesDelPlan(
  supabase: SupabaseLike,
  planId: string,
  borrador: BorradorDelMapa,
): Promise<Resultado<BloquesGuardados>> {
  const r = await planearDesdeBD(supabase, planId, borrador);
  if (!r.ok) return r;
  const { cambios, antes } = r.data;
  if (cambios.bloqueos.length > 0) return { ok: false, error: cambios.bloqueos.join(" ") };
  if (cambios.sinCambios) return { ok: true, data: { antes, frases: [], aviso: null } };

  const escrito = await escribirCambios(supabase, planId, cambios);
  if (!escrito.ok) {
    // Volver a como estaba (mejor esfuerzo, con la misma función).
    const vuelta = await planearDesdeBD(supabase, planId, antes);
    const restaurado = vuelta.ok && vuelta.data.cambios.bloqueos.length === 0 ? await escribirCambios(supabase, planId, vuelta.data.cambios) : null;
    return {
      ok: false,
      error:
        restaurado?.ok === true
          ? `${escrito.error} No se ha cambiado nada: el plan está como antes.`
          : `${escrito.error} Puede haber quedado a medias: recarga y revisa el mapa.`,
    };
  }
  return { ok: true, data: { antes, frases: cambios.frases, aviso: escrito.data.aviso } };
}

async function escribirCambios(
  supabase: SupabaseLike,
  planId: string,
  c: PlanDeCambios,
): Promise<Resultado<{ aviso: string | null }>> {
  const fases = await idsDeFase(supabase);
  if (!fases.ok) return fases;
  const idDeFase = (code: string) => fases.data.get(code) ?? fases.data.get("base")!;

  // 1 · Bloques nuevos.
  const idDe = new Map<string, string>();
  const nuevos = c.bloques.filter((b) => !b.existe);
  if (nuevos.length > 0) {
    const { data, error } = await supabase
      .from("mesocycles")
      .insert(
        nuevos.map((b) => ({
          periodization_id: planId,
          phase_id: idDeFase(b.phase_code),
          start_date: b.inicio,
          end_date: b.fin,
          order_index: b.order_index,
          loading_pattern: b.loading_pattern,
          coach_block_objective: b.objetivo,
          weekly_hours_target: b.horas,
        })),
      )
      .select("id, order_index");
    if (error) return fallo(error, "crear los bloques nuevos");
    const porOrden = new Map(((data ?? []) as Array<{ id: string; order_index: number }>).map((m) => [m.order_index, m.id] as const));
    for (const b of nuevos) {
      const id = porOrden.get(b.order_index);
      if (!id) return { ok: false, error: "No se pudieron crear los bloques nuevos." };
      idDe.set(b.clave, id);
    }
  }
  for (const b of c.bloques) if (b.existe) idDe.set(b.clave, b.clave);

  // 2 · Bloques que siguen: fechas, orden, fase, objetivo y horas.
  for (const b of c.bloques.filter((x) => x.existe)) {
    const { error } = await supabase
      .from("mesocycles")
      .update({
        start_date: b.inicio,
        end_date: b.fin,
        order_index: b.order_index,
        phase_id: idDeFase(b.phase_code),
        coach_block_objective: b.objetivo,
        weekly_hours_target: b.horas,
        loading_pattern: b.loading_pattern,
      })
      .eq("id", b.clave);
    if (error) return fallo(error, "cambiar un bloque");
  }

  const tipoDe = new Map(c.tiposDeSemana.map((t) => [t.lunes, t.tipo] as const));
  // 3 · Semanas que cambian de bloque (conservan su id: sus huecos van con ellas).
  const movidas = new Set<string>();
  for (const s of c.semanasQueSeMueven) {
    const cambios: Record<string, unknown> = { mesocycle_id: idDe.get(s.a) };
    if (tipoDe.has(s.lunes)) {
      cambios.microcycle_type = tipoDe.get(s.lunes);
      movidas.add(s.lunes);
    }
    const { error } = await supabase.from("microcycles").update(cambios).eq("id", s.id);
    if (error) return fallo(error, "mover una semana de bloque");
  }

  // 4 · Semanas nuevas.
  if (c.semanasNuevas.length > 0) {
    const { error } = await supabase.from("microcycles").insert(
      c.semanasNuevas.map((s) => ({ mesocycle_id: idDe.get(s.a), week_start: s.lunes, microcycle_type: tipoDe.get(s.lunes) ?? null })),
    );
    if (error) return fallo(error, "añadir semanas");
    for (const s of c.semanasNuevas) movidas.add(s.lunes);
  }

  // 5 · Tipo de semana de las que se quedan en su bloque pero cambian de carga/descarga.
  const restantes = c.tiposDeSemana.filter((t) => !movidas.has(t.lunes));
  if (restantes.length > 0) {
    const ids = [...idDe.values()];
    for (const t of restantes) {
      const { error } = await supabase
        .from("microcycles")
        .update({ microcycle_type: t.tipo })
        .eq("week_start", t.lunes)
        .in("mesocycle_id", ids);
      if (error) return fallo(error, "cambiar el tipo de una semana");
    }
  }

  // 6 · Semanas vacías que salen del plan.
  if (c.semanasQueSeQuitan.length > 0) {
    const { error } = await supabase.from("microcycles").delete().in("id", c.semanasQueSeQuitan);
    if (error) return fallo(error, "quitar semanas vacías");
  }

  // 7 · Bloques que salen (sus semanas ya se movieron o salieron).
  if (c.bloquesQueSeQuitan.length > 0) {
    const { error } = await supabase.from("mesocycles").delete().in("id", c.bloquesQueSeQuitan);
    if (error) return fallo(error, "quitar bloques");
  }

  // 8 · Fechas del plan.
  const { error: pErr } = await supabase.from("periodizations").update({ start_date: c.inicio, end_date: c.fin }).eq("id", planId);
  if (pErr) return fallo(pErr, "cambiar las fechas del plan");

  // 9 · Casillas.
  if (c.casillas.length > 0) {
    const g = await guardarCasillas(
      supabase,
      c.casillas.map((x) => ({ mesocycleId: idDe.get(x.clave)!, tipos: x.tipos })),
    );
    if (!g.ok) return g;
    return { ok: true, data: { aviso: g.aviso } };
  }
  return { ok: true, data: { aviso: null } };
}

/* -------------------------------------------------------------------------- */
/* Deshacer la creación                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Lo que se perdería al deshacer la creación de un plan del grupo. Se puede
 * solo si aún no ha llegado a nadie (ninguna aplicación, ningún plan de atleta
 * colgando); los huecos que tenga se cuentan para avisar.
 */
export async function antesDeDeshacerCreacion(
  supabase: SupabaseLike,
  planId: string,
): Promise<Resultado<{ huecos: number; nombre: string }>> {
  const { data, error } = await supabase.from("periodizations").select("id, name, group_id").eq("id", planId).maybeSingle();
  if (error) return fallo(error, "leer el plan");
  const p = data as { id: string; name: string; group_id: string | null } | null;
  if (!p) return { ok: false, error: "Ese plan ya no existe." };
  if (!p.group_id) return { ok: false, error: "Ese plan no es de un grupo." };
  const [a, v, h] = await Promise.all([
    supabase.from("group_plan_applications").select("id", { count: "exact", head: true }).eq("periodization_id", planId),
    supabase.from("periodizations").select("id", { count: "exact", head: true }).eq("group_plan_id", planId),
    supabase.from("group_plan_slots").select("id", { count: "exact", head: true }).eq("periodization_id", planId).is("borrado_en", null),
  ]);
  if (a.error || v.error || h.error) return fallo(a.error ?? v.error ?? h.error, "comprobar el plan");
  if ((a.count ?? 0) > 0 || (v.count ?? 0) > 0) {
    return {
      ok: false,
      error: "Este plan ya se aplicó a tus atletas: no lo borro. Deshaz antes la aplicación desde el plan del grupo.",
    };
  }
  return { ok: true, data: { huecos: h.count ?? 0, nombre: p.name } };
}

/** Borra el plan del grupo recién creado (sus bloques, semanas y huecos van con él). */
export async function deshacerCreacionDelPlan(supabase: SupabaseLike, planId: string): Promise<Resultado<{ nombre: string }>> {
  const antes = await antesDeDeshacerCreacion(supabase, planId);
  if (!antes.ok) return antes;
  const { error } = await supabase.from("periodizations").delete().eq("id", planId);
  if (error) return fallo(error, "borrar el plan");
  return { ok: true, data: { nombre: antes.data.nombre } };
}
