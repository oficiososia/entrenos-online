/**
 * grupos-escritura.ts — Las escrituras de los grupos: crear, renombrar,
 * recolorear y borrar un grupo; lo que el grupo decide (ciclo, días, horas);
 * mover atletas entre grupos (devolviendo cómo estaban, para «Deshacer»);
 * la excepción de un atleta; y las carreras A/B/C del grupo.
 *
 * Reciben el cliente de Supabase (RLS decide qué es del entrenador) y validan
 * con las reglas puras de `grupos.ts` y `goal-event-form.ts`. Las llaman las
 * server actions finas de `app/(app)/athletes/grupos-actions.ts`.
 *
 * Sin la migración (42P01/PGRST205/42703) devuelven un error claro —«los
 * grupos están pendientes de activar»— en vez de un mensaje de Postgres.
 */

import {
  readGoalEventForm,
  validateGoalEvent,
} from "@/lib/periodization/goal-event-form";
import {
  CAMPOS_DE_EXCEPCION,
  planDeMovimiento,
  validarColor,
  validarHerencia,
  validarNombreGrupo,
  type CampoDeExcepcion,
  type HerenciaCruda,
  type PertenenciaCruda,
} from "./grupos";
import { esGruposSinActivar, faltaElRangoDelGrupo, MIGRACION_RANGO_DEL_GRUPO, type SupabaseLike } from "./pertenencia";
import { desvincularDelPlanDelGrupo, planDelGrupoVigente } from "./plan-del-grupo-escritura";

export type Resultado = { ok: true } | { ok: false; error: string };
export type ResultadoCon<T> = { ok: true; data: T } | { ok: false; error: string };

export const MENSAJE_PENDIENTE =
  "Los grupos están pendientes de activar: falta aplicar la migración de grupos en la base de datos.";

function fallo(error: { code?: string; message?: string } | null | undefined, donde: string): { ok: false; error: string } {
  if (esGruposSinActivar(error)) return { ok: false, error: MENSAJE_PENDIENTE };
  if (error?.code === "23505") return { ok: false, error: "Ya tienes un grupo con ese nombre." };
  console.error(`[grupos] ${donde}`, error);
  return { ok: false, error: error?.message ?? "No se pudo guardar." };
}

/* -------------------------------------------------------------------------- */
/* El grupo                                                                    */
/* -------------------------------------------------------------------------- */

export async function crearGrupo(
  supabase: SupabaseLike,
  coachId: string,
  entrada: { nombre: unknown; color: unknown },
): Promise<ResultadoCon<{ id: string }>> {
  const n = validarNombreGrupo(entrada.nombre);
  if (!n.ok) return n;
  const c = validarColor(entrada.color ?? "azul");
  if (!c.ok) return c;
  const { data, error } = await supabase
    .from("athlete_groups")
    .insert({ coach_id: coachId, name: n.nombre, color: c.color })
    .select("id")
    .single();
  if (error || !data) return fallo(error, "crear grupo");
  return { ok: true, data: { id: (data as { id: string }).id } };
}

export async function actualizarGrupo(
  supabase: SupabaseLike,
  grupoId: string,
  cambios: { nombre?: unknown; color?: unknown },
): Promise<Resultado> {
  const patch: Record<string, unknown> = {};
  if (cambios.nombre !== undefined) {
    const n = validarNombreGrupo(cambios.nombre);
    if (!n.ok) return n;
    patch.name = n.nombre;
  }
  if (cambios.color !== undefined) {
    const c = validarColor(cambios.color);
    if (!c.ok) return c;
    patch.color = c.color;
  }
  if (Object.keys(patch).length === 0) return { ok: true };
  const { error } = await supabase.from("athlete_groups").update(patch).eq("id", grupoId);
  if (error) return fallo(error, "actualizar grupo");
  return { ok: true };
}

export const FALTA_MIGRACION_RANGO_DEL_GRUPO =
  `Falta aplicar la migración del mínimo y el máximo del grupo (${MIGRACION_RANGO_DEL_GRUPO}): sin ella el grupo solo guarda las horas/semana.`;

/**
 * Lo que el grupo decide y sus atletas heredan (ciclo, días y horas: referencia,
 * mínimo y máximo). Sin la migración del rango, guarda lo demás si no se fija
 * mínimo ni máximo; si se fija alguno, lo niega diciendo qué falta.
 */
export async function guardarHerenciaDelGrupo(
  supabase: SupabaseLike,
  grupoId: string,
  raw: HerenciaCruda,
): Promise<Resultado> {
  const v = validarHerencia(raw);
  if (!v.ok) return v;
  const { error } = await supabase.from("athlete_groups").update(v.herencia).eq("id", grupoId);
  if (error && faltaElRangoDelGrupo(error)) {
    const { min_weekly_hours, max_weekly_hours, ...sinRango } = v.herencia;
    if (min_weekly_hours != null || max_weekly_hours != null) return { ok: false, error: FALTA_MIGRACION_RANGO_DEL_GRUPO };
    const r = await supabase.from("athlete_groups").update(sinRango).eq("id", grupoId);
    if (r.error) return fallo(r.error, "guardar lo que decide el grupo");
    return { ok: true };
  }
  if (error) return fallo(error, "guardar lo que decide el grupo");
  return { ok: true };
}

/**
 * Borra el grupo. Sus atletas quedan sin grupo (manda su ficha) y sus
 * carreras de grupo se van con él (`on delete cascade`). Las carreras
 * PROPIAS de cada atleta no se tocan. Devuelve cuántos atletas lo dejan.
 */
export async function borrarGrupo(supabase: SupabaseLike, grupoId: string): Promise<ResultadoCon<{ atletas: number }>> {
  const { data: miembros, error: mErr } = await supabase
    .from("athlete_group_members")
    .select("athlete_id")
    .eq("group_id", grupoId);
  if (mErr) return fallo(mErr, "contar atletas del grupo");
  const { error } = await supabase.from("athlete_groups").delete().eq("id", grupoId);
  if (error) return fallo(error, "borrar grupo");
  return { ok: true, data: { atletas: ((miembros ?? []) as unknown[]).length } };
}

/* -------------------------------------------------------------------------- */
/* Mover atletas                                                               */
/* -------------------------------------------------------------------------- */

const COLUMNAS_PERTENENCIA_CRUDA = "athlete_id, group_id, ciclo_propio, dias_horas_propios";

/**
 * Mueve `ids` a `destino` (null = sin grupo). Devuelve las pertenencias que
 * tenían ANTES, para que «Deshacer» las restaure tal cual (con sus
 * excepciones).
 *
 * Plan del grupo (fase 2): quien SALE de un grupo con plan se queda con sus
 * entrenos futuros como suyos, desvinculados (D9; `desvinculados` los cuenta
 * para decirlo). Quien ENTRA en un grupo con plan no recibe nada todavía:
 * `planDelDestino` permite a la pantalla ofrecer la vista previa del alta
 * (nada se escribe sin ver qué entra).
 */
export async function moverAtletas(
  supabase: SupabaseLike,
  ids: readonly string[],
  destino: string | null,
): Promise<
  ResultadoCon<{
    anteriores: PertenenciaCruda[];
    idsMovidos: string[];
    desvinculados: number;
    planDelDestino: string | null;
  }>
> {
  const unicos = [...new Set(ids)].filter((id) => typeof id === "string" && id.length > 0);
  if (unicos.length === 0) return { ok: false, error: "Elige al menos un atleta." };
  if (unicos.length > 200) return { ok: false, error: "Como mucho 200 atletas de una vez." };

  const { data: actualesRaw, error: lErr } = await supabase
    .from("athlete_group_members")
    .select(COLUMNAS_PERTENENCIA_CRUDA)
    .in("athlete_id", unicos);
  if (lErr) return fallo(lErr, "leer pertenencias");
  const anteriores = (actualesRaw ?? []) as PertenenciaCruda[];
  const plan = planDeMovimiento(unicos, destino, anteriores);

  if (plan.borrar.length > 0) {
    const { error } = await supabase.from("athlete_group_members").delete().in("athlete_id", plan.borrar);
    if (error) return fallo(error, "sacar del grupo");
  }
  if (plan.escribir.length > 0) {
    const { error } = await supabase
      .from("athlete_group_members")
      .upsert(plan.escribir, { onConflict: "athlete_id" });
    if (error) return fallo(error, "mover al grupo");
  }
  const idsMovidos = [...plan.borrar, ...plan.escribir.map((p) => p.athlete_id)];

  // D9: los que dejan su grupo anterior se quedan con lo suyo, desvinculado.
  let desvinculados = 0;
  const porGrupoAnterior = new Map<string, string[]>();
  for (const a of anteriores) {
    if (!idsMovidos.includes(a.athlete_id) || a.group_id === destino) continue;
    porGrupoAnterior.set(a.group_id, [...(porGrupoAnterior.get(a.group_id) ?? []), a.athlete_id]);
  }
  for (const [grupo, atletas] of porGrupoAnterior) {
    desvinculados += (await desvincularDelPlanDelGrupo(supabase, atletas, grupo)).entrenos;
  }
  const planDelDestino = destino && idsMovidos.length > 0 ? await planDelGrupoVigente(supabase, destino) : null;
  return { ok: true, data: { anteriores, idsMovidos, desvinculados, planDelDestino } };
}

/**
 * «Deshacer» de `moverAtletas`: deja a `ids` exactamente como estaban
 * (`anteriores`; quien no aparece ahí, no tenía grupo).
 */
export async function restaurarPertenencias(
  supabase: SupabaseLike,
  ids: readonly string[],
  anteriores: readonly PertenenciaCruda[],
): Promise<Resultado> {
  const unicos = [...new Set(ids)].filter((id) => typeof id === "string" && id.length > 0);
  if (unicos.length === 0) return { ok: true };
  const conGrupo = new Set(anteriores.map((p) => p.athlete_id));
  const sinGrupo = unicos.filter((id) => !conGrupo.has(id));
  if (sinGrupo.length > 0) {
    const { error } = await supabase.from("athlete_group_members").delete().in("athlete_id", sinGrupo);
    if (error) return fallo(error, "deshacer (sacar)");
  }
  const restaurar = anteriores.filter((p) => unicos.includes(p.athlete_id));
  if (restaurar.length > 0) {
    const { error } = await supabase
      .from("athlete_group_members")
      // Campo a campo: una foto de antes del 14-oct puede traer
      // `objetivos_propios` (retirada) y no debe volver a escribirse.
      .upsert(
        restaurar.map((p) => ({
          athlete_id: p.athlete_id,
          group_id: p.group_id,
          ciclo_propio: p.ciclo_propio === true,
          dias_horas_propios: p.dias_horas_propios === true,
        })),
        { onConflict: "athlete_id" },
      );
    if (error) return fallo(error, "deshacer (restaurar)");
  }
  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/* Excepción de un atleta                                                      */
/* -------------------------------------------------------------------------- */

/** Fija o quita la excepción de un atleta en un campo (true = manda su ficha). */
export async function fijarExcepcion(
  supabase: SupabaseLike,
  athleteId: string,
  campo: CampoDeExcepcion,
  valor: boolean,
): Promise<Resultado> {
  const columna = CAMPOS_DE_EXCEPCION[campo];
  const { data, error } = await supabase
    .from("athlete_group_members")
    .update({ [columna]: valor })
    .eq("athlete_id", athleteId)
    .select("athlete_id");
  if (error) return fallo(error, "fijar excepción");
  if (((data ?? []) as unknown[]).length === 0) {
    return { ok: false, error: "Este atleta no está en ningún grupo." };
  }
  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/* Carreras del grupo (mismo formulario y mismas reglas que las del atleta)    */
/* -------------------------------------------------------------------------- */

function filaDeCarrera(formData: FormData): { ok: true; fila: Record<string, unknown> } | { ok: false; error: string } {
  const input = readGoalEventForm(formData);
  const err = validateGoalEvent(input);
  if (err) return { ok: false, error: err };
  return {
    ok: true,
    fila: {
      name: input.name,
      event_date: input.event_date,
      priority: input.priority,
      sport: input.sport,
      distance: input.distance,
      notes: input.notes,
      target_ctl: input.target_ctl,
      tsb_target_race_day: input.tsb_target_race_day,
    },
  };
}

export async function crearCarreraDeGrupo(
  supabase: SupabaseLike,
  coachId: string,
  grupoId: string,
  formData: FormData,
): Promise<Resultado> {
  const f = filaDeCarrera(formData);
  if (!f.ok) return f;
  const { error } = await supabase.from("athlete_goal_events").insert({
    ...f.fila,
    group_id: grupoId,
    athlete_id: null,
    periodization_id: null,
    created_by: coachId,
  });
  if (error) return fallo(error, "crear carrera del grupo");
  return { ok: true };
}

export async function actualizarCarreraDeGrupo(
  supabase: SupabaseLike,
  grupoId: string,
  carreraId: string,
  formData: FormData,
): Promise<Resultado> {
  const f = filaDeCarrera(formData);
  if (!f.ok) return f;
  const { error } = await supabase
    .from("athlete_goal_events")
    .update(f.fila)
    .eq("id", carreraId)
    .eq("group_id", grupoId);
  if (error) return fallo(error, "editar carrera del grupo");
  return { ok: true };
}

export async function borrarCarreraDeGrupo(
  supabase: SupabaseLike,
  grupoId: string,
  carreraId: string,
): Promise<Resultado> {
  const { error } = await supabase
    .from("athlete_goal_events")
    .delete()
    .eq("id", carreraId)
    .eq("group_id", grupoId);
  if (error) return fallo(error, "borrar carrera del grupo");
  return { ok: true };
}
