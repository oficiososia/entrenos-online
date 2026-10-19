/**
 * day-preferences.ts — Patrón semanal del coach (F1 autoría-directa-entrenador,
 * docs/specs/autoria-directa-entrenador/diseno-plantilla-adaptador.md §L1):
 * "la larga de bici va el domingo, la calidad de carrera martes Y jueves".
 * Persistido en `periodization_day_preferences` (migración 20260731120000 +
 * 20260803150000_day_preferences_multi_quality).
 *
 * MODELO MULTI-CALIDAD (mismo contrato en las 3 tablas hermanas —
 * periodization_day_preferences / coach_week_pattern / template_week_pattern):
 *
 *  - 'larga'   → lo normal es UNA por disciplina, pero admite hasta
 *                MAX_LONG_PINS_PER_DISCIPLINE (2, decisión del entrenador
 *                19-oct-2026: «por si acaso en algún momento»). Fijar otro día
 *                AÑADE un pin, como en la calidad; con el tope, quita uno antes.
 *                Hasta 20261019120000_larga_hasta_dos el índice único parcial
 *                `periodization_day_preferences_larga_unica_idx` la limitaba a
 *                1: sin esa migración la 2ª larga se rechaza con
 *                LARGA_DOBLE_MIGRATION_PENDING_MESSAGE (fail-soft).
 *  - 'calidad' → hasta MAX_QUALITY_PINS_PER_DISCIPLINE días por disciplina
 *                (UNIQUE por …+day_of_week). Fijar otro día AÑADE un pin; el
 *                tope de 3 lo imponen zod/estas funciones, no SQL (un CHECK
 *                por-fila no puede contar filas hermanas).
 *
 * FAIL-SOFT (la migración 20260803150000 puede NO estar aplicada aún en
 * producción): con la tabla vieja (UNIQUE de 3 columnas), el 2º pin de calidad
 * de una disciplina choca con 23505. Ese choque se detecta de forma
 * DETERMINISTA sin mirar nombres de constraint: con el modelo nuevo un 23505
 * solo puede venir de repetir el MISMO día (y eso se corta antes, idempotente),
 * así que "23505 habiendo ya pines de otros días" ⇒ esquema viejo → mensaje
 * claro pidiendo la migración (la página degrada a 1 pin, nunca rompe).
 *
 * La semana tipo del GRUPO (18-oct-2026) usa esta misma tabla en el plan del
 * grupo, con estos mismos escritores (lib/grupos/semana-tipo-del-grupo-queries.ts),
 * y el «＋» del calendario la lee (`leerDayPreferences` →
 * `cargarSemanaTipoDelDia`, sugeridor-de-huecos-datos.ts).
 *
 * Dos superficies:
 *  - CRUD (fetch/upsert/delete): las usa la server action
 *    (app/(app)/periodization/[id]/day-preferences-actions.ts), que solo
 *    añade auth + validación + revalidate. Los núcleos genéricos
 *    (`addOrMovePinCore` / `removePinCore`) reciben tabla y scope porque los
 *    compartía la semana tipo del coach, cuyo editor se retiró el 16-oct-2026
 *    (lib/periodization/coach-week-pattern.ts): hoy solo los usa el plan.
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

/**
 * Tope de pines de CALIDAD por (scope, disciplina). El tope duro vive aquí y
 * en los zod (no en SQL): contar filas hermanas exigiría un trigger, y el
 * dominio real ("martes y jueves", como mucho tres duras/semana de una misma
 * disciplina que además el scheduler separa ≥48h) no da para más de 3.
 */
export const MAX_QUALITY_PINS_PER_DISCIPLINE = 3;

/**
 * Tope de días de LARGA por (scope, disciplina). Lo normal sigue siendo 1; el
 * entrenador pidió poder marcar 2 «por si acaso» (19-oct-2026). Parámetro con
 * nombre, no un 2 suelto: el tope vive aquí y en los zod, no en SQL (mismo
 * criterio que la calidad). Qué hace el motor con la 2ª larga: ver la cabecera
 * de `ScheduleConstraints.pinnedDays` (session-scheduler.ts).
 */
export const MAX_LONG_PINS_PER_DISCIPLINE = 2;

/** Tope de días marcados de un tipo de slot por disciplina (la única fuente). */
export function maxPinsPorTipo(slotKind: SlotKind): number {
  return slotKind === "larga" ? MAX_LONG_PINS_PER_DISCIPLINE : MAX_QUALITY_PINS_PER_DISCIPLINE;
}

/** Nombre humano del tipo para los mensajes («larga» / «calidad»). */
const NOMBRE_DEL_TIPO: Record<SlotKind, string> = { larga: "larga", calidad: "calidad" };

/** Mensaje de tope alcanzado, el mismo para el servidor y para la tarjeta. */
export function mensajeDeTope(slotKind: SlotKind): string {
  return `Máximo ${maxPinsPorTipo(slotKind)} días de ${NOMBRE_DEL_TIPO[slotKind]} por disciplina. Quita uno antes de fijar otro.`;
}

/**
 * Mensaje honesto cuando el INSERT de la 2ª larga choca con el índice único
 * VIEJO (BD sin la migración 20261019120000_larga_hasta_dos aplicada). La
 * página nunca rompe: la 2ª larga no se guarda y el aviso dice por qué.
 */
export const LARGA_DOBLE_MIGRATION_PENDING_MESSAGE =
  "Este entorno aún permite una sola larga por disciplina: falta aplicar la migración pendiente (20261019120000_larga_hasta_dos). Quita la larga actual para moverla, o aplica la migración para marcar hasta 2 días.";

/**
 * Mensaje honesto cuando el INSERT del 2º pin de calidad choca con el UNIQUE
 * VIEJO (tabla del plan sin la migración 20260803150000 aplicada). La página
 * nunca rompe: el pin nuevo no se guarda, el aviso dice exactamente por qué.
 */
export const MULTI_QUALITY_MIGRATION_PENDING_MESSAGE =
  "Este entorno aún permite un solo día de calidad por disciplina: falta aplicar la migración pendiente (20260803150000_day_preferences_multi_quality). Quita el pin actual para moverlo, o aplica la migración para fijar hasta 3 días.";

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
 * Multi-calidad: una disciplina puede aportar VARIOS pins `kind: "hard"` (uno
 * por día fijado); el scheduler los coloca en orden — de ahí que el orden de
 * salida incluya `dayOfWeek` como tercer criterio (el primer pin del array se
 * queda el empate de día, ver contrato de `scheduleWeek`).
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
  // Orden determinista (disciplina, slot, día): `scheduleWeek` resuelve un
  // empate de día por orden de array ("primero-en-la-lista gana"), así que el
  // caller (aquí) es quien debe garantizar que ese orden no dependa del orden
  // de llegada de PostgREST.
  out.sort(
    (a, b) =>
      a.discipline.localeCompare(b.discipline) ||
      a.kind.localeCompare(b.kind) ||
      a.dayOfWeek - b.dayOfWeek,
  );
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

/** Lectura del patrón de un plan que DISTINGUE el fallo del vacío. */
export type DayPreferencesLeidas = { ok: true; prefs: DayPreferenceItem[] } | { ok: false; error: string };

/**
 * Lee el patrón semanal completo de un plan (una fila por pin activo) y dice
 * si falló: un fallo de lectura NO es «sin pines» (la semana tipo del grupo,
 * `lib/grupos/semana-tipo-del-grupo-queries.ts`, y el sugeridor de huecos lo
 * necesitan para no pintar ni proponer sobre un vacío inventado).
 */
export async function leerDayPreferences(
  supabase: SupabaseLike,
  periodizationId: string,
): Promise<DayPreferencesLeidas> {
  const { data, error } = await supabase
    .from("periodization_day_preferences")
    .select("slot_kind, day_of_week, disciplines(code)")
    .eq("periodization_id", periodizationId);
  if (error) return { ok: false, error: error.message ?? "Error de lectura" };
  type Row = {
    slot_kind: string;
    day_of_week: number;
    disciplines: { code: string } | Array<{ code: string }> | null;
  };
  const out: DayPreferenceItem[] = [];
  for (const row of (data ?? []) as Row[]) {
    const disc = Array.isArray(row.disciplines) ? (row.disciplines[0] ?? null) : row.disciplines;
    if (!disc?.code) continue;
    if (!(SLOT_KINDS as readonly string[]).includes(row.slot_kind)) continue;
    out.push({ disciplineCode: disc.code, slotKind: row.slot_kind as SlotKind, dayOfWeek: row.day_of_week });
  }
  // Mismo orden determinista que toPinnedDays: la rejilla y la siembra no
  // deben depender del orden de llegada de PostgREST.
  out.sort(
    (a, b) =>
      a.disciplineCode.localeCompare(b.disciplineCode) ||
      a.slotKind.localeCompare(b.slotKind) ||
      a.dayOfWeek - b.dayOfWeek,
  );
  return { ok: true, prefs: out };
}

/**
 * Lee el patrón semanal completo de un plan; ante error, `[]` (contrato de
 * la siembra y de la rejilla de la reserva). Quien deba distinguir el fallo
 * del vacío usa `leerDayPreferences`.
 */
export async function fetchDayPreferences(
  supabase: SupabaseLike,
  periodizationId: string,
): Promise<DayPreferenceItem[]> {
  const r = await leerDayPreferences(supabase, periodizationId);
  return r.ok ? r.prefs : [];
}

/**
 * `disciplines.code` → `disciplines.id`. Exportada para que la semana tipo del
 * coach (lib/periodization/coach-week-pattern.ts) resuelva la disciplina con la
 * MISMA consulta que los pines por plan, en vez de duplicarla.
 */
export async function resolveDisciplineId(supabase: SupabaseLike, code: string): Promise<number | null> {
  const { data, error } = await supabase.from("disciplines").select("id").eq("code", code).maybeSingle();
  if (error || !data) return null;
  return (data as { id: number }).id;
}

/** `code` = el SQLSTATE crudo, si lo hubo (p. ej. 42501: la RLS no deja escribir). */
export type DayPreferenceWriteResult = { ok: true } | { ok: false; error: string; code?: string };

/**
 * Resultado de los núcleos genéricos de escritura: como
 * `DayPreferenceWriteResult` pero conservando el `code` SQLSTATE del error
 * crudo — la semana tipo del coach lo necesita para distinguir "tabla sin
 * desplegar" (42P01/PGRST205 → mensaje deploy-gated) sin re-consultar.
 */
export type PinWriteOutcome = { ok: true } | { ok: false; error: string; code?: string };

/**
 * Núcleo genérico "fijar pin" sobre cualquiera de las tablas hermanas de
 * patrón semanal. `scope` son las columnas de dueño (`{periodization_id}` en
 * la tabla del plan, `{mesocycle_id}` en la del mesociclo). Semántica, igual
 * para los dos tipos de slot (la larga dejó de ser «mover» el 19-oct-2026):
 * AÑADE un día hasta `maxPinsPorTipo(slotKind)`.
 *
 *  - día ya fijado → `{ok: true}` idempotente (la rejilla resuelve el
 *    toggle-off con `removePinCore`, no aquí);
 *  - tope alcanzado → error legible sin tocar la BD;
 *  - 23505 con OTROS días ya fijados → esquema VIEJO: `legacyUniqueMessage`
 *    (calidad: UNIQUE de 3 columnas) o `legacyLargaMessage` (larga: índice
 *    único parcial). Con el esquema nuevo ese 23505 es imposible porque el
 *    día repetido se corta antes.
 */
export async function addOrMovePinCore(
  supabase: SupabaseLike,
  args: {
    table: string;
    scope: Record<string, string>;
    disciplineId: number;
    slotKind: SlotKind;
    dayOfWeek: number;
    /** Mensaje para el choque con el UNIQUE viejo de la calidad (solo alcanzable en la tabla del plan). */
    legacyUniqueMessage: string;
    /** Ídem para el índice único viejo de la larga; por defecto `legacyUniqueMessage`. */
    legacyLargaMessage?: string;
  },
): Promise<PinWriteOutcome> {
  const baseRow = {
    ...args.scope,
    discipline_id: args.disciplineId,
    slot_kind: args.slotKind,
  };

  // Leer los días ya fijados — sirve para el toggle idempotente, para el tope
  // y para interpretar un 23505 sin mirar constraints.
  let query = supabase.from(args.table).select("day_of_week");
  for (const [col, val] of Object.entries(args.scope)) query = query.eq(col, val);
  query = query.eq("discipline_id", args.disciplineId).eq("slot_kind", args.slotKind);
  const { data: existing, error: readError } = await query;
  if (readError) return { ok: false, error: readError.message, code: readError.code };

  const days = ((existing ?? []) as Array<{ day_of_week: number }>).map((r) => r.day_of_week);
  if (days.includes(args.dayOfWeek)) return { ok: true };
  if (days.length >= maxPinsPorTipo(args.slotKind)) {
    return { ok: false, error: mensajeDeTope(args.slotKind) };
  }

  const { error: insertError } = await supabase
    .from(args.table)
    .insert({ ...baseRow, day_of_week: args.dayOfWeek });
  if (insertError) {
    if (insertError.code === "23505" && days.length > 0) {
      // Esquema VIEJO: el modelo nuevo no puede producir este 23505 (día
      // repetido → salida idempotente de arriba).
      const legacy =
        args.slotKind === "larga" ? (args.legacyLargaMessage ?? args.legacyUniqueMessage) : args.legacyUniqueMessage;
      return { ok: false, error: legacy, code: insertError.code };
    }
    return { ok: false, error: insertError.message, code: insertError.code };
  }
  return { ok: true };
}

/**
 * Núcleo genérico "quitar pin". `dayOfWeek` acota el borrado a UN día (el
 * toggle-off de un pin concreto); sin él cae el par (disciplina, slot)
 * completo — el botón "limpiar disciplina" si algún día existe.
 */
export async function removePinCore(
  supabase: SupabaseLike,
  args: {
    table: string;
    scope: Record<string, string>;
    disciplineId: number;
    slotKind: SlotKind;
    dayOfWeek?: number;
  },
): Promise<PinWriteOutcome> {
  let query = supabase.from(args.table).delete();
  for (const [col, val] of Object.entries(args.scope)) query = query.eq(col, val);
  query = query.eq("discipline_id", args.disciplineId).eq("slot_kind", args.slotKind);
  if (args.dayOfWeek != null) query = query.eq("day_of_week", args.dayOfWeek);
  const { error } = await query;
  if (error) return { ok: false, error: error.message, code: error.code };
  return { ok: true };
}

/**
 * Fija el pin de `disciplineCode`+`slotKind` en el día indicado: AÑADE un
 * día (larga hasta 2, calidad hasta 3 por disciplina; ver `addOrMovePinCore`
 * para la semántica completa y el fail-soft del esquema viejo).
 */
export async function upsertDayPreference(
  supabase: SupabaseLike,
  input: { periodizationId: string; disciplineCode: string; slotKind: SlotKind; dayOfWeek: number },
): Promise<DayPreferenceWriteResult> {
  const disciplineId = await resolveDisciplineId(supabase, input.disciplineCode);
  if (disciplineId === null) {
    return { ok: false, error: `Disciplina '${input.disciplineCode}' no encontrada.` };
  }
  const result = await addOrMovePinCore(supabase, {
    table: "periodization_day_preferences",
    scope: { periodization_id: input.periodizationId },
    disciplineId,
    slotKind: input.slotKind,
    dayOfWeek: input.dayOfWeek,
    legacyUniqueMessage: MULTI_QUALITY_MIGRATION_PENDING_MESSAGE,
    legacyLargaMessage: LARGA_DOBLE_MIGRATION_PENDING_MESSAGE,
  });
  return result.ok ? { ok: true } : { ok: false, error: result.error, code: result.code };
}

/**
 * Quita el pin de `disciplineCode`+`slotKind` (vuelve a la heurística del
 * scheduler). Con `dayOfWeek` borra SOLO ese día (multi-calidad: quitar el
 * pin del jueves no toca el del martes); sin él, el par completo.
 */
export async function deleteDayPreference(
  supabase: SupabaseLike,
  input: {
    periodizationId: string;
    disciplineCode: string;
    slotKind: SlotKind;
    dayOfWeek?: number;
  },
): Promise<DayPreferenceWriteResult> {
  const disciplineId = await resolveDisciplineId(supabase, input.disciplineCode);
  if (disciplineId === null) {
    return { ok: false, error: `Disciplina '${input.disciplineCode}' no encontrada.` };
  }
  const result = await removePinCore(supabase, {
    table: "periodization_day_preferences",
    scope: { periodization_id: input.periodizationId },
    disciplineId,
    slotKind: input.slotKind,
    dayOfWeek: input.dayOfWeek,
  });
  return result.ok ? { ok: true } : { ok: false, error: result.error, code: result.code };
}

/**
 * Escribe de una vez varios pines en un plan SIN PISAR nada (ON CONFLICT DO
 * NOTHING: lo que el plan ya tenga gana). La usan la siembra del alta
 * (`seedDayPreferencesFromCoachPattern`, coach-week-pattern.ts) y la semana
 * tipo del grupo al guardar la propuesta del entrenador
 * (lib/grupos/semana-tipo-del-grupo-queries.ts). No filtra ni deduplica: el
 * caller trae los pines ya normalizados (`mergeDefaultsIntoPlan`).
 *
 * Árbitro del ON CONFLICT = el UNIQUE multi-calidad
 * (…,slot_kind,day_of_week; migración 20260803150000). Si esa migración AÚN no
 * está aplicada, Postgres responde 42P10 ("no matching constraint") y se
 * reintenta con el árbitro VIEJO de 3 columnas: el DO NOTHING degrada entonces
 * a UN pin por par (el primero), avisado por consola.
 */
export async function sembrarPinesEnElPlan(
  supabase: SupabaseLike,
  periodizationId: string,
  items: readonly DayPreferenceItem[],
): Promise<{ ok: true; seeded: number } | { ok: false; error: string; code?: string }> {
  if (items.length === 0) return { ok: true, seeded: 0 };

  // discipline code → id en UNA consulta (la siembra es por lote).
  const codes = [...new Set(items.map((r) => r.disciplineCode))];
  const { data: discRows, error: discErr } = await supabase
    .from("disciplines")
    .select("id, code")
    .in("code", codes);
  if (discErr || !discRows) {
    return { ok: false, error: discErr?.message ?? "No se pudieron leer las disciplinas.", code: discErr?.code };
  }
  const idByCode = new Map((discRows as Array<{ id: number; code: string }>).map((d) => [d.code, d.id]));

  const rows = items.flatMap((r) => {
    const disciplineId = idByCode.get(r.disciplineCode);
    if (disciplineId == null) return [];
    return [
      {
        periodization_id: periodizationId,
        discipline_id: disciplineId,
        slot_kind: r.slotKind,
        day_of_week: r.dayOfWeek,
      },
    ];
  });
  if (rows.length === 0) return { ok: true, seeded: 0 };

  const { error: insertErr } = await supabase.from("periodization_day_preferences").upsert(rows, {
    onConflict: "periodization_id,discipline_id,slot_kind,day_of_week",
    ignoreDuplicates: true, // ON CONFLICT DO NOTHING: lo explícito gana
  });
  if (!insertErr) return { ok: true, seeded: rows.length };
  if (insertErr.code === "23505") {
    // Índice único VIEJO de la larga (sin 20261019120000_larga_hasta_dos): una
    // 2ª larga de la misma disciplina choca. Se reintenta con SOLO la primera
    // larga (por día) de cada disciplina; lo demás se siembra igual.
    console.warn(
      "[sembrarPinesEnElPlan] migración de la 2ª larga pendiente: la siembra se queda con 1 larga por disciplina.",
    );
    const vistas = new Set<number>();
    const unaLarga = [...rows]
      .sort((a, b) => a.day_of_week - b.day_of_week)
      .filter((r) => {
        if (r.slot_kind !== "larga") return true;
        if (vistas.has(r.discipline_id)) return false;
        vistas.add(r.discipline_id);
        return true;
      });
    const { error: retryErr } = await supabase.from("periodization_day_preferences").upsert(unaLarga, {
      onConflict: "periodization_id,discipline_id,slot_kind,day_of_week",
      ignoreDuplicates: true,
    });
    if (retryErr) return { ok: false, error: retryErr.message, code: retryErr.code };
    return { ok: true, seeded: unaLarga.length };
  }
  if (insertErr.code !== "42P10") return { ok: false, error: insertErr.message, code: insertErr.code };

  console.warn(
    "[sembrarPinesEnElPlan] migración multi-calidad pendiente: siembra degradada a 1 pin de calidad por disciplina (árbitro UNIQUE viejo).",
  );
  const { error: legacyErr } = await supabase.from("periodization_day_preferences").upsert(rows, {
    onConflict: "periodization_id,discipline_id,slot_kind",
    ignoreDuplicates: true,
  });
  if (legacyErr) return { ok: false, error: legacyErr.message, code: legacyErr.code };
  return { ok: true, seeded: rows.length };
}
