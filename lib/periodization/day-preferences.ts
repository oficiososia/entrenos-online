/**
 * day-preferences.ts — Patrón semanal del coach (F1 autoría-directa-entrenador,
 * docs/specs/autoria-directa-entrenador/diseno-plantilla-adaptador.md §L1):
 * "la larga de bici va el domingo, la calidad de carrera el martes". Persistido en
 * `periodization_day_preferences` (migración 20260731120000), un pin por
 * (periodización, disciplina, slot_kind).
 *
 * Dos superficies:
 *  - CRUD (fetch/upsert/delete): las usa la server action
 *    (app/(app)/periodization/[id]/day-preferences-actions.ts), que solo
 *    añade auth + validación + revalidate.
 *  - `toPinnedDays` (pura, sin DB): traduce las filas crudas (discipline_id
 *    numérico, slot_kind en español) a los `pinnedDays` que entiende el
 *    scheduler puro (`ScheduleConstraints.pinnedDays` en session-scheduler.ts,
 *    discipline como CÓDIGO de texto). La usa `assignCatalogWorkouts`, que ya
 *    carga el mapa id→código de `disciplines` para todo lo demás.
 *
 * Guardar un pin NO regenera nada: se aplica en el siguiente Rellenar/
 * Regenerar de la foto (el motor "propone, no pisa").
 */

export const SLOT_KINDS = ["larga", "calidad"] as const;
export type SlotKind = (typeof SLOT_KINDS)[number];

/** `slot_kind` (BD, español) → `kind` que entiende `session-scheduler.ts`. */
export function schedulerKindFromSlotKind(slotKind: string): "long" | "hard" | null {
  if (slotKind === "larga") return "long";
  if (slotKind === "calidad") return "hard";
  return null;
}

/** Fila cruda de `periodization_day_preferences` (id de disciplina, sin resolver). */
export interface DayPreferenceRow {
  discipline_id: number;
  slot_kind: string;
  day_of_week: number;
}

/** Un pin tal cual lo entiende `ScheduleConstraints.pinnedDays`. */
export interface PinnedDay {
  discipline: string;
  kind: "long" | "hard";
  dayOfWeek: number;
}

/**
 * Traduce filas crudas (discipline_id numérico) a los pins del scheduler puro
 * (discipline como CÓDIGO, igual que `PrescribedSession.discipline` /
 * `ZoneCount.discipline` / `LongSessionTarget.discipline` en todo
 * lib/periodization). Pura: el caller resuelve discipline_id → code.
 *
 * Filas con disciplina desconocida o `slot_kind` inesperado se descartan en
 * silencio (defensivo: un pin huérfano no debe tumbar el reparto de la
 * semana) — no debería ocurrir con el CHECK de la tabla + la FK a
 * `disciplines`, pero el mapa `discCodeById` lo trae el caller y podría no
 * cubrir el id si la fila es de una disciplina borrada/renombrada.
 */
export function toPinnedDays(
  rows: readonly DayPreferenceRow[],
  discCodeById: ReadonlyMap<number, string>,
): PinnedDay[] {
  const out: PinnedDay[] = [];
  for (const r of rows) {
    const discipline = discCodeById.get(r.discipline_id);
    const kind = schedulerKindFromSlotKind(r.slot_kind);
    if (!discipline || !kind) continue;
    out.push({ discipline, kind, dayOfWeek: r.day_of_week });
  }
  // Orden determinista (disciplina, luego slot_kind): `scheduleWeek` resuelve
  // un empate de día por orden de array ("primero-en-la-lista gana"), así que
  // el caller (aquí) es quien debe garantizar que ese orden no dependa del
  // orden de llegada de PostgREST.
  out.sort((a, b) => a.discipline.localeCompare(b.discipline) || a.kind.localeCompare(b.kind));
  return out;
}

/* -------------------------------------------------------------------------- */
/* CRUD — usado por la server action                                          */
/* -------------------------------------------------------------------------- */

interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

/** Un pin ya resuelto a código de disciplina, para pintar la rejilla del coach. */
export interface DayPreferenceItem {
  disciplineCode: string;
  slotKind: SlotKind;
  dayOfWeek: number;
}

/** Lee el patrón semanal completo de un plan (una fila por pin activo). */
export async function fetchDayPreferences(
  supabase: SupabaseLike,
  periodizationId: string,
): Promise<DayPreferenceItem[]> {
  const { data, error } = await supabase
    .from("periodization_day_preferences")
    .select("slot_kind, day_of_week, disciplines(code)")
    .eq("periodization_id", periodizationId);
  if (error || !data) return [];
  type Row = {
    slot_kind: string;
    day_of_week: number;
    disciplines: { code: string } | Array<{ code: string }> | null;
  };
  const out: DayPreferenceItem[] = [];
  for (const row of data as Row[]) {
    const disc = Array.isArray(row.disciplines) ? (row.disciplines[0] ?? null) : row.disciplines;
    if (!disc?.code) continue;
    if (!(SLOT_KINDS as readonly string[]).includes(row.slot_kind)) continue;
    out.push({ disciplineCode: disc.code, slotKind: row.slot_kind as SlotKind, dayOfWeek: row.day_of_week });
  }
  return out;
}

async function resolveDisciplineId(supabase: SupabaseLike, code: string): Promise<number | null> {
  const { data, error } = await supabase.from("disciplines").select("id").eq("code", code).maybeSingle();
  if (error || !data) return null;
  return (data as { id: number }).id;
}

export type DayPreferenceWriteResult = { ok: true } | { ok: false; error: string };

/**
 * Fija (o mueve) el pin de `disciplineCode`+`slotKind` al día indicado.
 * Upsert por (periodization_id, discipline_id, slot_kind) — el UNIQUE de la
 * tabla: fijar un día nuevo para el mismo par REEMPLAZA el anterior en vez de
 * duplicar filas.
 */
export async function upsertDayPreference(
  supabase: SupabaseLike,
  input: { periodizationId: string; disciplineCode: string; slotKind: SlotKind; dayOfWeek: number },
): Promise<DayPreferenceWriteResult> {
  const disciplineId = await resolveDisciplineId(supabase, input.disciplineCode);
  if (disciplineId === null) {
    return { ok: false, error: `Disciplina '${input.disciplineCode}' no encontrada.` };
  }
  const { error } = await supabase.from("periodization_day_preferences").upsert(
    {
      periodization_id: input.periodizationId,
      discipline_id: disciplineId,
      slot_kind: input.slotKind,
      day_of_week: input.dayOfWeek,
    },
    { onConflict: "periodization_id,discipline_id,slot_kind" },
  );
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

/** Quita el pin de `disciplineCode`+`slotKind` (vuelve a la heurística del scheduler). */
export async function deleteDayPreference(
  supabase: SupabaseLike,
  input: { periodizationId: string; disciplineCode: string; slotKind: SlotKind },
): Promise<DayPreferenceWriteResult> {
  const disciplineId = await resolveDisciplineId(supabase, input.disciplineCode);
  if (disciplineId === null) {
    return { ok: false, error: `Disciplina '${input.disciplineCode}' no encontrada.` };
  }
  const { error } = await supabase
    .from("periodization_day_preferences")
    .delete()
    .eq("periodization_id", input.periodizationId)
    .eq("discipline_id", disciplineId)
    .eq("slot_kind", input.slotKind);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}
