/**
 * por-mesociclo-queries.ts — LA TÉCNICA DEL GRUPO POR MESOCICLO, su lectura y
 * su escritura (decisión del entrenador, 18-oct-2026; el modelo, puro, en
 * `por-mesociclo.ts`). Vive en `mesocycles.tecnica_natacion` (NULL = hereda la
 * del grupo). La BASE no se toca nunca desde aquí.
 *
 * La semana tipo por mesociclo que se leía y escribía aquí se sustituyó el
 * 19-oct-2026 por la MINI SEMANA del bloque (lib/periodization/mini-semana-queries.ts).
 *
 *   · `leerMesociclosDelPlan` — los mesociclos del plan del grupo con su
 *     técnica propia si la tienen, para el selector de la tarjeta;
 *   · `leerTecnicaDelMesocicloVigente` — la técnica propia del mesociclo del
 *     plan del grupo en el que cae una fecha, o `null` si hereda (Swim Pro);
 *   · `usarLaTecnicaDeLaTemporada` — quitar la propia y volver a heredar;
 *   · `guardarTecnicaDelMesociclo` — la técnica propia (vacía = propia vacía,
 *     `{"carencias": [], "nota": null}`, no «hereda»).
 *
 * FAIL-SOFT sin la migración 20261018190000 (42703 de la columna): la lectura
 * dice `pendiente` y todos los mesociclos heredan (todo funciona como hasta
 * hoy, solo la base); las escrituras devuelven `MENSAJE_POR_MESOCICLO_PENDIENTE`
 * sin tocar nada. Un fallo de lectura es `error`, nunca «hereda» inventado.
 * Nunca lanza.
 *
 * Lo llaman `app/(app)/athletes/grupos/[id]/page.tsx` (lectura), las acciones
 * de `app/(app)/athletes/grupos-actions.ts` y Swim Pro
 * (lib/athletes/tecnica-natacion-queries.ts). Cliente estructural.
 */

import { leerTecnica, tecnicaParaGuardar, type TecnicaNatacion } from "@/lib/athletes/tecnica-natacion";
import { isMissingColumnError, isMissingRelationError } from "@/lib/periodization/validation-queue";
import type { SupabaseLike } from "./pertenencia";
import type { MesocicloDelGrupo } from "./por-mesociclo";

export const MIGRACION_POR_MESOCICLO = "20261018190000_semana_tipo_y_tecnica_por_mesociclo";

export const MENSAJE_POR_MESOCICLO_PENDIENTE =
  `Falta aplicar un cambio en la base (migración ${MIGRACION_POR_MESOCICLO}) para guardar por mesociclo.`;

const BASICAS = "id, order_index, start_date, end_date, coach_block_objective";

type ErrorBD = { code?: string; message?: string } | null | undefined;

/** ¿Falta la migración (columna o tabla)? */
function faltaLaMigracion(e: ErrorBD): boolean {
  if (!e) return false;
  const err = { code: e.code ?? "", message: e.message ?? "" };
  return isMissingColumnError(err) || isMissingRelationError(err);
}

function mensajeDeEscritura(e: { message?: string; code?: string }): string {
  if (faltaLaMigracion(e)) return MENSAJE_POR_MESOCICLO_PENDIENTE;
  return e.message ?? "No se pudo guardar.";
}

/** La técnica guardada en el mesociclo: `null` = hereda; si no, la suya (`valor` null = propia vacía). */
function tecnicaDeLaFila(raw: unknown): MesocicloDelGrupo["tecnica"] {
  if (raw == null) return null;
  return { valor: leerTecnica(raw) };
}

export type MesociclosLeidos =
  | {
      estado: "ok";
      mesos: MesocicloDelGrupo[];
      /** Falta la migración: todos heredan y guardar por mesociclo lo dirá. */
      pendiente: boolean;
    }
  | { estado: "error"; mensaje: string };

/** Los mesociclos del plan `planId`, ordenados, con su técnica propia si la tienen. */
export async function leerMesociclosDelPlan(supabase: SupabaseLike, planId: string): Promise<MesociclosLeidos> {
  try {
    let pendiente = false;
    let r = await supabase.from("mesocycles").select(`${BASICAS}, tecnica_natacion`).eq("periodization_id", planId);
    if (r.error && faltaLaMigracion(r.error)) {
      pendiente = true;
      r = await supabase.from("mesocycles").select(BASICAS).eq("periodization_id", planId);
    }
    if (r.error) return { estado: "error", mensaje: r.error.message ?? "Error de lectura" };
    type Fila = {
      id: string;
      order_index: number;
      start_date: string;
      end_date: string;
      coach_block_objective: string | null;
      tecnica_natacion?: unknown;
    };
    const filas = ((r.data ?? []) as Fila[]).sort((a, b) => a.start_date.localeCompare(b.start_date) || a.order_index - b.order_index);

    const mesos: MesocicloDelGrupo[] = filas.map((f, i) => ({
      id: f.id,
      orden: i,
      nombre: f.coach_block_objective?.trim() || null,
      inicio: f.start_date,
      fin: f.end_date,
      tecnica: tecnicaDeLaFila(f.tecnica_natacion),
    }));
    return { estado: "ok", mesos, pendiente };
  } catch (e) {
    return { estado: "error", mensaje: e instanceof Error ? e.message : "Error de lectura" };
  }
}

/**
 * La técnica PROPIA del mesociclo del plan del grupo en el que cae `fecha`
 * (el plan del grupo que abarca la fecha, el más reciente si hay varios), o
 * `null` si hereda la del grupo. FAIL-SOFT: sin la migración, sin plan o si
 * algo no se puede leer, `null` (rige la del grupo, como hasta hoy).
 */
export async function leerTecnicaDelMesocicloVigente(
  supabase: SupabaseLike,
  grupoId: string,
  fecha: string,
): Promise<{ tecnica: TecnicaNatacion | null; mesocicloId: string } | null> {
  try {
    const pRes = await supabase
      .from("periodizations")
      .select("id")
      .eq("group_id", grupoId)
      .lte("start_date", fecha)
      .gte("end_date", fecha)
      .order("start_date", { ascending: false })
      .limit(1);
    const plan = ((pRes.data ?? []) as Array<{ id: string }>)[0];
    if (pRes.error || !plan) return null;
    const mRes = await supabase
      .from("mesocycles")
      .select("id, tecnica_natacion")
      .eq("periodization_id", plan.id)
      .lte("start_date", fecha)
      .gte("end_date", fecha)
      .limit(1);
    if (mRes.error) {
      if (!faltaLaMigracion(mRes.error)) console.error("[leerTecnicaDelMesocicloVigente]", mRes.error.message);
      return null;
    }
    const meso = ((mRes.data ?? []) as Array<{ id: string; tecnica_natacion?: unknown }>)[0];
    const propia = meso ? tecnicaDeLaFila(meso.tecnica_natacion) : null;
    return propia && meso ? { tecnica: propia.valor, mesocicloId: meso.id } : null;
  } catch (e) {
    console.error("[leerTecnicaDelMesocicloVigente]", e instanceof Error ? e.message : e);
    return null;
  }
}

type Comprobado = { ok: true } | { ok: false; error: string };

/** Que el plan es de ESE grupo y el mesociclo de ESE plan. */
async function comprobarMesociclo(
  supabase: SupabaseLike,
  input: { grupoId: string; planId: string; mesocicloId: string },
): Promise<Comprobado> {
  const { data: plan, error: planErr } = await supabase
    .from("periodizations")
    .select("id")
    .eq("id", input.planId)
    .eq("group_id", input.grupoId)
    .maybeSingle();
  if (planErr) return { ok: false, error: "No se pudo leer el plan del grupo." };
  if (!plan) return { ok: false, error: "Ese plan no es de este grupo." };
  const { data: meso, error: mesoErr } = await supabase
    .from("mesocycles")
    .select("id")
    .eq("id", input.mesocicloId)
    .eq("periodization_id", input.planId)
    .maybeSingle();
  if (mesoErr) return { ok: false, error: faltaLaMigracion(mesoErr) ? MENSAJE_POR_MESOCICLO_PENDIENTE : "No se pudo leer el mesociclo." };
  if (!meso) return { ok: false, error: "Ese mesociclo no es de este plan." };
  return { ok: true };
}

export type VueltaATemporada = { ok: true } | { ok: false; error: string };

export type TecnicaDelMesocicloGuardada = { ok: true; tecnica: TecnicaNatacion | null } | { ok: false; error: string };

/** Guarda la técnica PROPIA del mesociclo (vacía = propia vacía, no «hereda»). */
export async function guardarTecnicaDelMesociclo(
  supabase: SupabaseLike,
  input: { grupoId: string; planId: string; mesocicloId: string; entrada: { carencias?: unknown; nota?: unknown } },
): Promise<TecnicaDelMesocicloGuardada> {
  const v = tecnicaParaGuardar(input.entrada);
  if (!v.ok) return v;
  try {
    const c = await comprobarMesociclo(supabase, input);
    if (!c.ok) return c;
    const valor = v.valor ?? { carencias: [], nota: null };
    const { error } = await supabase.from("mesocycles").update({ tecnica_natacion: valor }).eq("id", input.mesocicloId);
    if (error) return { ok: false, error: faltaLaMigracion(error) ? MENSAJE_POR_MESOCICLO_PENDIENTE : `No se ha podido guardar la técnica: ${error.message ?? "error"}` };
    return { ok: true, tecnica: v.valor };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "No se ha podido guardar la técnica." };
  }
}

/** Quita la técnica propia del mesociclo: vuelve a heredar la del grupo. */
export async function usarLaTecnicaDeLaTemporada(
  supabase: SupabaseLike,
  input: { grupoId: string; planId: string; mesocicloId: string },
): Promise<VueltaATemporada> {
  try {
    const c = await comprobarMesociclo(supabase, input);
    if (!c.ok) return c;
    const { error } = await supabase.from("mesocycles").update({ tecnica_natacion: null }).eq("id", input.mesocicloId);
    if (error) return { ok: false, error: mensajeDeEscritura(error) };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "No se pudo guardar." };
  }
}
