/**
 * por-mesociclo-queries.ts — LA SEMANA TIPO Y LA TÉCNICA DEL GRUPO POR
 * MESOCICLO, su lectura y su escritura (decisión del entrenador, 18-oct-2026;
 * el modelo, puro, en `por-mesociclo.ts`). Vive en el mesociclo:
 * `mesocycles.semana_tipo_propia` (la marca: propia, aunque esté vacía) +
 * `mesocycle_day_preferences` (sus días), y `mesocycles.tecnica_natacion`
 * (NULL = hereda la del grupo). La BASE no se toca nunca desde aquí.
 *
 *   · `leerMesociclosDelPlan` — los mesociclos del plan del grupo con lo que
 *     cada uno tenga propio, para el selector de las tarjetas;
 *   · `leerSemanaTipoDelMesociclo` — la propia de UN mesociclo o `null` si
 *     hereda (el «＋» del grupo, `cargarSemanaTipoDelDia`);
 *   · `leerTecnicaDelMesocicloVigente` — la técnica propia del mesociclo del
 *     plan del grupo en el que cae una fecha, o `null` si hereda (Swim Pro);
 *   · `cambiarDiaDeLaSemanaTipoDelMesociclo` — el gesto de un chip en un
 *     mesociclo: al PRIMER toque copia la base (la del plan, o la propuesta
 *     del entrenador si el plan aún no tiene la suya: lo que la tarjeta
 *     enseñaba) y aplica el gesto sobre la copia, con los MISMOS núcleos de
 *     escritura que la base (`addOrMovePinCore` / `removePinCore`);
 *   · `usarLaSemanaTipoDeLaTemporada` / `usarLaTecnicaDeLaTemporada` — quitar
 *     la propia y volver a heredar;
 *   · `guardarTecnicaDelMesociclo` — la técnica propia (vacía = propia vacía,
 *     `{"carencias": [], "nota": null}`, no «hereda»).
 *
 * FAIL-SOFT sin la migración 20261018190000 (42703 de las columnas, 42P01 de
 * la tabla): la lectura dice `pendiente` y todos los mesociclos heredan (todo
 * funciona como hasta hoy, solo la base); las escrituras devuelven
 * `MENSAJE_POR_MESOCICLO_PENDIENTE` sin tocar nada. Un fallo de lectura es
 * `error`, nunca «hereda» inventado. Nunca lanza.
 *
 * Lo llaman `app/(app)/athletes/grupos/[id]/page.tsx` (lectura), las acciones
 * `app/(app)/athletes/grupos/semana-tipo-actions.ts` y
 * `app/(app)/athletes/grupos-actions.ts`, el «＋»
 * (lib/periodization/sugeridor-de-huecos-datos.ts) y Swim Pro
 * (lib/athletes/tecnica-natacion-queries.ts). Cliente estructural.
 */

import { leerTecnica, tecnicaParaGuardar, type TecnicaNatacion } from "@/lib/athletes/tecnica-natacion";
import {
  SLOT_KINDS,
  addOrMovePinCore,
  removePinCore,
  resolveDisciplineId,
  type DayPreferenceItem,
  type SlotKind,
} from "@/lib/periodization/day-preferences";
import { isMissingColumnError, isMissingRelationError } from "@/lib/periodization/validation-queue";
import type { SupabaseLike } from "./pertenencia";
import type { MesocicloDelGrupo } from "./por-mesociclo";
import { leerSemanaTipoDelGrupo } from "./semana-tipo-del-grupo-queries";

export const MIGRACION_POR_MESOCICLO = "20261018190000_semana_tipo_y_tecnica_por_mesociclo";

export const MENSAJE_POR_MESOCICLO_PENDIENTE =
  `Falta aplicar un cambio en la base (migración ${MIGRACION_POR_MESOCICLO}) para guardar por mesociclo.`;

const TABLA = "mesocycle_day_preferences";
const BASICAS = "id, order_index, start_date, end_date, coach_block_objective";

type ErrorBD = { code?: string; message?: string } | null | undefined;

/** ¿Falta la migración (columna o tabla)? */
function faltaLaMigracion(e: ErrorBD): boolean {
  if (!e) return false;
  const err = { code: e.code ?? "", message: e.message ?? "" };
  return isMissingColumnError(err) || isMissingRelationError(err);
}

function mensajeDeEscritura(e: { error?: string; message?: string; code?: string }): string {
  if (faltaLaMigracion({ code: e.code, message: e.message ?? e.error })) return MENSAJE_POR_MESOCICLO_PENDIENTE;
  return e.error ?? e.message ?? "No se pudo guardar.";
}

/** Orden determinista (disciplina, tipo, día): el mismo de `leerDayPreferences`. */
function ordenar(prefs: DayPreferenceItem[]): DayPreferenceItem[] {
  return prefs.sort(
    (a, b) =>
      a.disciplineCode.localeCompare(b.disciplineCode) ||
      a.slotKind.localeCompare(b.slotKind) ||
      a.dayOfWeek - b.dayOfWeek,
  );
}

type PrefsLeidas = { ok: true; porMeso: Map<string, DayPreferenceItem[]> } | { ok: false; error: string; pendiente: boolean };

/** Los días de las semanas tipo propias de esos mesociclos (sin embebidos: dos lecturas). */
async function leerPrefsDeMesociclos(supabase: SupabaseLike, ids: readonly string[]): Promise<PrefsLeidas> {
  const porMeso = new Map<string, DayPreferenceItem[]>();
  if (ids.length === 0) return { ok: true, porMeso };
  const [pRes, dRes] = await Promise.all([
    supabase.from(TABLA).select("mesocycle_id, discipline_id, slot_kind, day_of_week").in("mesocycle_id", ids),
    supabase.from("disciplines").select("id, code"),
  ]);
  if (pRes.error) return { ok: false, error: pRes.error.message ?? "Error de lectura", pendiente: faltaLaMigracion(pRes.error) };
  if (dRes.error) return { ok: false, error: dRes.error.message ?? "Error de lectura", pendiente: false };
  const codigo = new Map(((dRes.data ?? []) as Array<{ id: number; code: string }>).map((d) => [d.id, d.code] as const));
  type Fila = { mesocycle_id: string; discipline_id: number; slot_kind: string; day_of_week: number };
  for (const f of (pRes.data ?? []) as Fila[]) {
    const disciplineCode = codigo.get(f.discipline_id);
    if (!disciplineCode || !(SLOT_KINDS as readonly string[]).includes(f.slot_kind)) continue;
    const lista = porMeso.get(f.mesocycle_id) ?? [];
    lista.push({ disciplineCode, slotKind: f.slot_kind as SlotKind, dayOfWeek: f.day_of_week });
    porMeso.set(f.mesocycle_id, lista);
  }
  for (const l of porMeso.values()) ordenar(l);
  return { ok: true, porMeso };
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

/** Los mesociclos del plan `planId`, ordenados, con lo que cada uno tenga propio. */
export async function leerMesociclosDelPlan(supabase: SupabaseLike, planId: string): Promise<MesociclosLeidos> {
  try {
    let pendiente = false;
    let r = await supabase.from("mesocycles").select(`${BASICAS}, semana_tipo_propia, tecnica_natacion`).eq("periodization_id", planId);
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
      semana_tipo_propia?: boolean | null;
      tecnica_natacion?: unknown;
    };
    const filas = ((r.data ?? []) as Fila[]).sort((a, b) => a.start_date.localeCompare(b.start_date) || a.order_index - b.order_index);

    const propias = filas.filter((f) => f.semana_tipo_propia === true).map((f) => f.id);
    let porMeso = new Map<string, DayPreferenceItem[]>();
    let sinTabla = false;
    if (propias.length > 0) {
      const p = await leerPrefsDeMesociclos(supabase, propias);
      if (!p.ok) {
        if (!p.pendiente) return { estado: "error", mensaje: p.error };
        pendiente = true;
        sinTabla = true;
      } else {
        porMeso = p.porMeso;
      }
    }

    const mesos: MesocicloDelGrupo[] = filas.map((f, i) => ({
      id: f.id,
      orden: i,
      nombre: f.coach_block_objective?.trim() || null,
      inicio: f.start_date,
      fin: f.end_date,
      semanaTipoPropia: !sinTabla && f.semana_tipo_propia === true,
      prefs: porMeso.get(f.id) ?? [],
      tecnica: tecnicaDeLaFila(f.tecnica_natacion),
    }));
    return { estado: "ok", mesos, pendiente };
  } catch (e) {
    return { estado: "error", mensaje: e instanceof Error ? e.message : "Error de lectura" };
  }
}

/**
 * La semana tipo PROPIA del mesociclo, o `prefs: null` si hereda (o si falta
 * la migración: entonces rige la base, como hasta hoy). Un fallo de lectura
 * es `ok: false`.
 */
export async function leerSemanaTipoDelMesociclo(
  supabase: SupabaseLike,
  mesocycleId: string,
): Promise<{ ok: true; prefs: DayPreferenceItem[] | null } | { ok: false; error: string }> {
  try {
    const { data, error } = await supabase.from("mesocycles").select("id, semana_tipo_propia").eq("id", mesocycleId).maybeSingle();
    if (error) return faltaLaMigracion(error) ? { ok: true, prefs: null } : { ok: false, error: error.message ?? "Error de lectura" };
    if (!(data as { semana_tipo_propia?: boolean } | null)?.semana_tipo_propia) return { ok: true, prefs: null };
    const p = await leerPrefsDeMesociclos(supabase, [mesocycleId]);
    if (!p.ok) return p.pendiente ? { ok: true, prefs: null } : { ok: false, error: p.error };
    return { ok: true, prefs: p.porMeso.get(mesocycleId) ?? [] };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Error de lectura" };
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

type Comprobado = { ok: true; semanaTipoPropia: boolean } | { ok: false; error: string };

/** Que el plan es de ESE grupo y el mesociclo de ESE plan. `conMarca` lee además `semana_tipo_propia`. */
async function comprobarMesociclo(
  supabase: SupabaseLike,
  input: { grupoId: string; planId: string; mesocicloId: string },
  conMarca: boolean,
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
    .select(conMarca ? "id, semana_tipo_propia" : "id")
    .eq("id", input.mesocicloId)
    .eq("periodization_id", input.planId)
    .maybeSingle();
  if (mesoErr) return { ok: false, error: faltaLaMigracion(mesoErr) ? MENSAJE_POR_MESOCICLO_PENDIENTE : "No se pudo leer el mesociclo." };
  if (!meso) return { ok: false, error: "Ese mesociclo no es de este plan." };
  return { ok: true, semanaTipoPropia: (meso as { semana_tipo_propia?: boolean }).semana_tipo_propia === true };
}

export type CambioDeLaSemanaTipoDelMesociclo = { ok: true; prefs: DayPreferenceItem[] } | { ok: false; error: string };

/**
 * Marca (`activar`) o quita un día de la semana tipo del mesociclo. Si el
 * mesociclo aún hereda, PRIMERO copia la base (lo que la tarjeta enseñaba:
 * la del plan o, si el plan aún no tiene la suya, la propuesta del
 * entrenador) y lo marca como propio; luego aplica el gesto sobre la copia.
 * La base y los otros mesociclos no se tocan.
 */
export async function cambiarDiaDeLaSemanaTipoDelMesociclo(
  supabase: SupabaseLike,
  input: {
    grupoId: string;
    planId: string;
    mesocicloId: string;
    disciplina: string;
    tipo: SlotKind;
    dia: number;
    activar: boolean;
  },
): Promise<CambioDeLaSemanaTipoDelMesociclo> {
  try {
    const c = await comprobarMesociclo(supabase, input, true);
    if (!c.ok) return c;

    if (!c.semanaTipoPropia) {
      const base = await leerSemanaTipoDelGrupo(supabase, input.planId);
      if (base.estado !== "ok") return { ok: false, error: "No se pudo leer la semana tipo de la temporada." };
      // Restos de una propia anterior que no llegó a marcarse: fuera antes de copiar.
      const limpia = await supabase.from(TABLA).delete().eq("mesocycle_id", input.mesocicloId);
      if (limpia.error) return { ok: false, error: mensajeDeEscritura(limpia.error) };
      if (base.prefs.length > 0) {
        const { data: disc, error: dErr } = await supabase.from("disciplines").select("id, code");
        if (dErr) return { ok: false, error: "No se pudieron leer las disciplinas." };
        const idDe = new Map(((disc ?? []) as Array<{ id: number; code: string }>).map((d) => [d.code, d.id] as const));
        const filas = base.prefs.flatMap((p) => {
          const discipline_id = idDe.get(p.disciplineCode);
          return discipline_id == null
            ? []
            : [{ mesocycle_id: input.mesocicloId, discipline_id, slot_kind: p.slotKind, day_of_week: p.dayOfWeek }];
        });
        if (filas.length > 0) {
          const ins = await supabase.from(TABLA).insert(filas);
          if (ins.error) return { ok: false, error: mensajeDeEscritura(ins.error) };
        }
      }
      const marca = await supabase.from("mesocycles").update({ semana_tipo_propia: true }).eq("id", input.mesocicloId);
      if (marca.error) return { ok: false, error: mensajeDeEscritura(marca.error) };
    }

    const disciplineId = await resolveDisciplineId(supabase, input.disciplina);
    if (disciplineId === null) return { ok: false, error: `Disciplina '${input.disciplina}' no encontrada.` };
    const pin = { table: TABLA, scope: { mesocycle_id: input.mesocicloId }, disciplineId, slotKind: input.tipo, dayOfWeek: input.dia };
    const r = input.activar
      ? await addOrMovePinCore(supabase, { ...pin, legacyUniqueMessage: MENSAJE_POR_MESOCICLO_PENDIENTE })
      : await removePinCore(supabase, pin);
    if (!r.ok) return { ok: false, error: mensajeDeEscritura(r) };

    const despues = await leerPrefsDeMesociclos(supabase, [input.mesocicloId]);
    if (!despues.ok) return { ok: false, error: "Guardado, pero no se pudo releer la semana tipo. Recarga la página." };
    return { ok: true, prefs: despues.porMeso.get(input.mesocicloId) ?? [] };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "No se pudo guardar." };
  }
}

export type VueltaATemporada = { ok: true } | { ok: false; error: string };

/** Quita la semana tipo propia del mesociclo: vuelve a heredar la de la temporada. */
export async function usarLaSemanaTipoDeLaTemporada(
  supabase: SupabaseLike,
  input: { grupoId: string; planId: string; mesocicloId: string },
): Promise<VueltaATemporada> {
  try {
    const c = await comprobarMesociclo(supabase, input, true);
    if (!c.ok) return c;
    // Primero la marca (desde ya hereda); los días que queden no cuentan sin ella.
    const marca = await supabase.from("mesocycles").update({ semana_tipo_propia: false }).eq("id", input.mesocicloId);
    if (marca.error) return { ok: false, error: mensajeDeEscritura(marca.error) };
    const borra = await supabase.from(TABLA).delete().eq("mesocycle_id", input.mesocicloId);
    if (borra.error && !faltaLaMigracion(borra.error)) console.error("[usarLaSemanaTipoDeLaTemporada]", borra.error.message);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "No se pudo guardar." };
  }
}

export type TecnicaDelMesocicloGuardada = { ok: true; tecnica: TecnicaNatacion | null } | { ok: false; error: string };

/** Guarda la técnica PROPIA del mesociclo (vacía = propia vacía, no «hereda»). */
export async function guardarTecnicaDelMesociclo(
  supabase: SupabaseLike,
  input: { grupoId: string; planId: string; mesocicloId: string; entrada: { carencias?: unknown; nota?: unknown } },
): Promise<TecnicaDelMesocicloGuardada> {
  const v = tecnicaParaGuardar(input.entrada);
  if (!v.ok) return v;
  try {
    const c = await comprobarMesociclo(supabase, input, false);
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
    const c = await comprobarMesociclo(supabase, input, false);
    if (!c.ok) return c;
    const { error } = await supabase.from("mesocycles").update({ tecnica_natacion: null }).eq("id", input.mesocicloId);
    if (error) return { ok: false, error: mensajeDeEscritura(error) };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "No se pudo guardar." };
  }
}
