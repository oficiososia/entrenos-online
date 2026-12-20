/**
 * lib/temporada/ultimos-cambios-queries.ts — «ÚLTIMOS CAMBIOS» DE UNA
 * TEMPORADA contra la base: apuntar un cambio ANTES de escribirlo
 * (`apuntarAntesDe`: instantánea + fila de la lista), leer la lista de 7 días
 * y deshacer uno.
 *
 * La lista va en la tabla GENÉRICA `ultimos_cambios` (la crea la biblioteca,
 * migración 20261220120000 de su rama) con `ambito = 'periodizacion'`; aquí se
 * lee y se escribe directamente detrás de esta interfaz pequeña, sin importar
 * `lib/ultimos-cambios/`, para unificarlo cuando las dos estén en `main`.
 *
 * Fail-soft: sin `ultimos_cambios` o sin `temporada_instantaneas`,
 * `apuntarAntesDe` devuelve `null` sin leer la temporada y la escritura que
 * venga después va como hoy; la lista dice que el historial no está activado.
 * NUNCA lanza al apuntar: un fallo del historial no tumba una escritura.
 *
 * Solo temporadas de ATLETA: la de un grupo vive en `group_plan_slots` (con
 * revisiones que viajan a cada atleta) y su instantánea queda por diseñar.
 *
 * Lo llaman las actions de `app/(app)/temporada/ultimos-cambios-actions.ts`;
 * lo prueba `ultimos-cambios-queries.test.ts` (PGlite).
 */

import { isMissingRelationError } from "@/lib/periodization/validation-queue";

import { instantaneaDe } from "./instantanea";
import {
  TABLA_INSTANTANEAS,
  borrarInstantanea,
  leerInstantanea,
  leerTemporada,
  purgarInstantaneas,
  restaurarInstantanea,
  guardarInstantanea,
  type RestauracionHecha,
  type SupabaseLike,
} from "./instantanea-queries";
import {
  DIAS_QUE_SE_GUARDAN,
  aMarcarAlDeshacer,
  apunteDeCambio,
  cambiosDeLaTemporada,
  desdeCuando,
  esDeshacerDeTemporada,
  type CambioDeTemporada,
  type FilaDeUltimoCambio,
  type TipoDeCambioDeTemporada,
} from "./ultimos-cambios";

export const TABLA_CAMBIOS = "ultimos_cambios";
const COLUMNAS = "id, ambito, created_at, que, donde, deshacer, deshecho_at";

/** ¿Están las dos tablas? Sin ellas, el historial está apagado. */
export async function historialDisponible(supabase: SupabaseLike): Promise<boolean> {
  try {
    for (const t of [TABLA_CAMBIOS, TABLA_INSTANTANEAS]) {
      const { error } = await supabase.from(t).select("id").limit(1);
      if (error) {
        if (!isMissingRelationError(error)) console.error(`[ultimos-cambios] comprobar ${t}:`, error.message);
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

/** La temporada, si este entrenador la ve (la RLS decide). */
export async function temporadaVisible(supabase: SupabaseLike, planId: string): Promise<{ id: string; group_id: string | null } | null> {
  const { data, error } = await supabase.from("periodizations").select("id, group_id").eq("id", planId).maybeSingle();
  if (error || !data) return null;
  return data as { id: string; group_id: string | null };
}

/**
 * Guarda la temporada ENTERA como está y apunta el cambio que viene. Devuelve
 * el id de la fila de la lista, o `null` si el historial está apagado, la
 * temporada no es de un atleta o algo falla (nunca lanza).
 */
export async function apuntarAntesDe(
  supabase: SupabaseLike,
  args: { planId: string; tipo: TipoDeCambioDeTemporada; donde?: string | null; detalle?: string | null },
): Promise<string | null> {
  try {
    if (!(await historialDisponible(supabase))) return null;
    const plan = await temporadaVisible(supabase, args.planId);
    if (!plan || plan.group_id) return null;
    const temporada = await leerTemporada(supabase, args.planId);
    if (!temporada) return null;
    const instantaneaId = await guardarInstantanea(supabase, args.planId, instantaneaDe(temporada));
    if (!instantaneaId) return null;
    const apunte = apunteDeCambio({
      tipo: args.tipo,
      donde: args.donde ?? null,
      detalle: args.detalle ?? null,
      deshacer: { instantanea_id: instantaneaId, periodization_id: args.planId },
    });
    const { data, error } = await supabase.from(TABLA_CAMBIOS).insert(apunte).select("id").maybeSingle();
    const id = (data as { id?: string } | null)?.id ?? null;
    if (error || !id) {
      if (error) console.error("[ultimos-cambios] apuntar:", error.message);
      await borrarInstantanea(supabase, instantaneaId);
      return null;
    }
    return id;
  } catch (err) {
    console.error("[ultimos-cambios] apuntar:", err);
    return null;
  }
}

export type LecturaDeCambios = { ok: true; sinTabla: boolean; data: CambioDeTemporada[] } | { ok: false; error: string };

/** Los cambios de la temporada de los últimos 7 días. Purga de paso lo de más de 30. */
export async function listarCambios(supabase: SupabaseLike, planId: string, ahora = new Date()): Promise<LecturaDeCambios> {
  if (!(await historialDisponible(supabase))) return { ok: true, sinTabla: true, data: [] };
  const { data, error } = await supabase
    .from(TABLA_CAMBIOS)
    .select(COLUMNAS)
    .eq("ambito", "periodizacion")
    .gte("created_at", desdeCuando(ahora))
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) return { ok: false, error: "No he podido leer los últimos cambios." };

  const viejo = desdeCuando(ahora, DIAS_QUE_SE_GUARDAN);
  try {
    await supabase.from(TABLA_CAMBIOS).delete().eq("ambito", "periodizacion").lte("created_at", viejo);
  } catch {
    /* no fatal */
  }
  await purgarInstantaneas(supabase, planId, viejo);

  return { ok: true, sinTabla: false, data: cambiosDeLaTemporada((data ?? []) as FilaDeUltimoCambio[], planId, ahora) };
}

export interface CambioDeshecho extends RestauracionHecha {
  planId: string;
  /** Filas marcadas deshechas: este cambio y los posteriores. */
  deshechos: number;
}

/**
 * Deshace un cambio: vuelve la temporada a la instantánea de antes de él y
 * marca deshechos él y los posteriores de la misma temporada (por qué, en la
 * cabecera de `ultimos-cambios.ts`). Lo hecho por el atleta no se toca.
 */
export async function deshacerCambio(
  supabase: SupabaseLike,
  cambioId: string,
): Promise<{ ok: true; data: CambioDeshecho } | { ok: false; error: string }> {
  const { data, error } = await supabase.from(TABLA_CAMBIOS).select(COLUMNAS).eq("id", cambioId).maybeSingle();
  if (error) {
    return { ok: false, error: isMissingRelationError(error) ? "El historial aún no está activado en la base." : "No he podido leer ese cambio." };
  }
  const cambio = data as FilaDeUltimoCambio | null;
  if (!cambio || cambio.ambito !== "periodizacion" || !esDeshacerDeTemporada(cambio.deshacer)) return { ok: false, error: "No encuentro ese cambio." };
  if (cambio.deshecho_at) return { ok: false, error: "Ese cambio ya estaba deshecho." };
  const planId = cambio.deshacer.periodization_id;

  const plan = await temporadaVisible(supabase, planId);
  if (!plan) return { ok: false, error: "No encuentro esa temporada." };
  const inst = await leerInstantanea(supabase, cambio.deshacer.instantanea_id);
  if (!inst || inst.periodization_id !== planId) return { ok: false, error: "Ya no está guardado cómo era la temporada antes de ese cambio." };

  const r = await restaurarInstantanea(supabase, planId, inst.contenido);
  if (!r.ok) return r;

  const vivos = await supabase.from(TABLA_CAMBIOS).select(COLUMNAS).eq("ambito", "periodizacion").gte("created_at", cambio.created_at).is("deshecho_at", null);
  const ids = aMarcarAlDeshacer(vivos.error ? [] : ((vivos.data ?? []) as FilaDeUltimoCambio[]), cambio);
  const { error: mErr } = await supabase.from(TABLA_CAMBIOS).update({ deshecho_at: new Date().toISOString() }).in("id", ids);
  if (mErr) console.error("[ultimos-cambios] marcar deshecho:", mErr.message);

  return { ok: true, data: { ...r.data, planId, deshechos: mErr ? 0 : ids.length } };
}

/** Minutos en que varios cambios a mano seguidos cuentan como UNO (una sola instantánea, la de antes del primero). */
export const MINUTOS_DE_UN_CAMBIO_A_MANO = 10;

/**
 * Antes de un cambio A MANO en una sesión (crear, editar, mover, quitar):
 * busca su temporada y apunta el cambio. Varios cambios a mano seguidos en
 * la misma temporada (menos de `MINUTOS_DE_UN_CAMBIO_A_MANO` desde el último
 * apunte a mano sin deshacer) son uno solo: arrastrar cinco sesiones no deja
 * cinco filas ni lee la temporada cinco veces. Nunca lanza.
 */
export async function apuntarCambioAMano(
  supabase: SupabaseLike,
  donde: { assignmentId: string } | { microcycleId: string },
  ahora = new Date(),
): Promise<string | null> {
  try {
    if (!(await historialDisponible(supabase))) return null;
    const res =
      "assignmentId" in donde
        ? await supabase
            .from("workout_assignments")
            .select("microcycles ( mesocycles ( periodization_id ) )")
            .eq("id", donde.assignmentId)
            .maybeSingle()
        : await supabase.from("microcycles").select("mesocycles ( periodization_id )").eq("id", donde.microcycleId).maybeSingle();
    if (res.error || !res.data) return null;
    const d = res.data as {
      microcycles?: { mesocycles?: { periodization_id?: string } | null } | null;
      mesocycles?: { periodization_id?: string } | null;
    };
    const planId = d.microcycles?.mesocycles?.periodization_id ?? d.mesocycles?.periodization_id ?? null;
    if (!planId) return null;

    const desde = new Date(ahora.getTime() - MINUTOS_DE_UN_CAMBIO_A_MANO * 60_000).toISOString();
    const reciente = await supabase
      .from(TABLA_CAMBIOS)
      .select("id")
      .eq("ambito", "periodizacion")
      .eq("tipo", "a_mano")
      .is("deshecho_at", null)
      .gte("created_at", desde)
      .contains("deshacer", { periodization_id: planId })
      .limit(1)
      .maybeSingle();
    const yaHay = (reciente.data as { id?: string } | null)?.id;
    if (!reciente.error && yaHay) return yaHay;

    return await apuntarAntesDe(supabase, { planId, tipo: "a_mano" });
  } catch (err) {
    console.error("[ultimos-cambios] apuntar a mano:", err);
    return null;
  }
}
