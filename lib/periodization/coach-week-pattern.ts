/**
 * coach-week-pattern.ts — Semana tipo del COACH como default reutilizable
 * (autoría-directa-entrenador). Hasta ahora el patrón de días ("la larga de
 * bici va el domingo, la calidad de carrera martes y jueves") se declaraba
 * PLAN A PLAN en `periodization_day_preferences`; esta pieza permite
 * declararlo UNA vez por coach (`coach_week_pattern`, migración
 * 20260803110000) y que cada plan nuevo NAZCA con él sembrado. Modelo
 * MULTI-CALIDAD (el de day-preferences.ts): larga única por disciplina,
 * calidad hasta MAX_QUALITY_PINS_PER_DISCIPLINE días por disciplina.
 *
 * Contrato default → plan:
 *  - El default se COPIA al crear el plan (createPeriodization →
 *    `seedDayPreferencesFromCoachPattern`); a partir de ahí cada plan es dueño
 *    de sus pines. Editar el default NO toca planes existentes y viceversa.
 *  - La siembra NUNCA pisa una preferencia explícita del plan:
 *    `mergeDefaultsIntoPlan` (pura) rellena solo los pares disciplina×tipo que
 *    el plan no tenga, y el INSERT va con ON CONFLICT DO NOTHING.
 *
 * DEPLOY-GATED (fail-soft): este código llega a producción ANTES de aplicar la
 * migración. Toda query a `coach_week_pattern` degrada ante 42P01/PGRST205
 * (`isMissingRelationError`): la lectura devuelve null (la UI oculta la
 * feature) y la siembra se omite en silencio — jamás rompe /nueva ni el alta.
 *
 * Mismo reparto de superficies que day-preferences.ts: lo puro separado del
 * CRUD (SupabaseLike inyectable), la server action fina en
 * app/(app)/periodization/coach-week-pattern-actions.ts solo añade
 * auth + zod.
 */

import {
  MAX_QUALITY_PINS_PER_DISCIPLINE,
  SLOT_KINDS,
  addOrMovePinCore,
  fetchDayPreferences,
  removePinCore,
  resolveDisciplineId,
  type DayPreferenceItem,
  type SlotKind,
} from "@/lib/periodization/day-preferences";
import { isMissingRelationError } from "@/lib/periodization/validation-queue";
import type { Modality } from "@/lib/periodization/discipline-volume";

/**
 * Un pin del default del coach. MISMA forma que `DayPreferenceItem` (el pin
 * por plan) a propósito: la rejilla `WeeklyPatternGrid` y la siembra trabajan
 * con ambas sin traducción.
 */
export type CoachWeekPatternItem = DayPreferenceItem;

export type CoachWeekPatternWriteResult = { ok: true } | { ok: false; error: string };

/** Texto que ve el coach si escribe con la tabla aún sin desplegar (no debería pasar: la UI se oculta si la lectura devuelve null). */
export const COACH_WEEK_PATTERN_UNAVAILABLE_MESSAGE =
  "La semana tipo estará disponible tras la próxima actualización.";

/* -------------------------------------------------------------------------- */
/* Puro                                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Disciplinas de resistencia que entrena un plan según su modalidad (la que
 * `createPeriodization` ya resuelve con `resolveModality`). Es el criterio de
 * filtro de la siembra: el default de un coach triatleta puede tener pines de
 * las 3 disciplinas, pero un plan SOLO-carrera no debe nacer con el pin de la
 * larga de bici. Mismos códigos que `ENDURANCE_DISCIPLINES` (foto-fill.ts);
 * `getEnduranceDisciplines` de ese módulo no sirve aquí porque habla códigos
 * de DEPORTE ('run'/'bike'…) y en createPeriodization lo fiable en TODOS los
 * caminos (borrador Y fallback por eventos) es la modalidad ya resuelta.
 */
export function disciplinesForModality(modality: Modality): readonly string[] {
  switch (modality) {
    case "running":
      return ["carrera"] as const;
    case "cycling":
      return ["ciclismo"] as const;
    case "swimming":
      return ["natacion"] as const;
    case "duathlon":
      return ["ciclismo", "carrera"] as const;
    case "triathlon":
      return ["natacion", "ciclismo", "carrera"] as const;
  }
}

/**
 * Qué filas sembrar en `periodization_day_preferences` dado el default del
 * coach y las disciplinas del plan. PURA (sin DB) para poder testear el
 * contrato "propone, no pisa" sin mocks:
 *
 *  - Solo pines de disciplinas que el plan entrena (`planDisciplines`).
 *  - Un par (disciplina, slot_kind) con CUALQUIER pin explícito en el plan
 *    (`existingPlanPreferences`) NUNCA se pisa — el default de ese par entero
 *    se omite (si el coach ya clavó "calidad de carrera el jueves" en este
 *    plan, la siembra no le añade más días de calidad de carrera: la
 *    preferencia explícita gana el par completo).
 *  - MULTI-CALIDAD: la larga sigue única por disciplina (primera aparición
 *    gana); la calidad admite hasta MAX_QUALITY_PINS_PER_DISCIPLINE días por
 *    disciplina — se deduplican días repetidos y se recorta al tope
 *    conservando el orden de aparición.
 *  - Defensivo con datos crudos: slot_kind fuera de dominio o día fuera de
 *    1-7 se descartan.
 *  - Orden determinista (disciplina, slot_kind, día), mismo criterio que
 *    `toPinnedDays`: que el resultado no dependa del orden de PostgREST.
 */
export function mergeDefaultsIntoPlan(args: {
  coachDefaults: readonly CoachWeekPatternItem[];
  planDisciplines: readonly string[];
  existingPlanPreferences?: readonly DayPreferenceItem[];
}): CoachWeekPatternItem[] {
  const planDiscs = new Set(args.planDisciplines);
  const takenPairs = new Set(
    (args.existingPlanPreferences ?? []).map((p) => `${p.disciplineCode}::${p.slotKind}`),
  );

  const seenLarga = new Set<string>(); // disciplina — la larga sigue única
  const seenQualityDay = new Set<string>(); // disciplina::día — sin días repetidos
  const qualityCount = new Map<string, number>(); // disciplina → nº de pines de calidad

  const out: CoachWeekPatternItem[] = [];
  for (const d of args.coachDefaults) {
    if (!planDiscs.has(d.disciplineCode)) continue;
    if (!(SLOT_KINDS as readonly string[]).includes(d.slotKind)) continue;
    if (!Number.isInteger(d.dayOfWeek) || d.dayOfWeek < 1 || d.dayOfWeek > 7) continue;
    if (takenPairs.has(`${d.disciplineCode}::${d.slotKind}`)) continue;

    if (d.slotKind === "larga") {
      if (seenLarga.has(d.disciplineCode)) continue;
      seenLarga.add(d.disciplineCode);
    } else {
      const dayKey = `${d.disciplineCode}::${d.dayOfWeek}`;
      if (seenQualityDay.has(dayKey)) continue;
      const count = qualityCount.get(d.disciplineCode) ?? 0;
      if (count >= MAX_QUALITY_PINS_PER_DISCIPLINE) continue;
      seenQualityDay.add(dayKey);
      qualityCount.set(d.disciplineCode, count + 1);
    }
    out.push({ disciplineCode: d.disciplineCode, slotKind: d.slotKind, dayOfWeek: d.dayOfWeek });
  }

  out.sort(
    (a, b) =>
      a.disciplineCode.localeCompare(b.disciplineCode) ||
      a.slotKind.localeCompare(b.slotKind) ||
      a.dayOfWeek - b.dayOfWeek,
  );
  return out;
}

/* -------------------------------------------------------------------------- */
/* CRUD — usado por la server action y por la siembra                          */
/* -------------------------------------------------------------------------- */

interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

/**
 * Lee el patrón del coach AUTENTICADO (RLS `coach_id = auth.uid()` filtra; no
 * hace falta pasar el id para leer). Devuelve:
 *  - `CoachWeekPatternItem[]` (posiblemente vacío) si la tabla existe;
 *  - `null` si la tabla aún no está desplegada (42P01/PGRST205) o ante
 *    cualquier otro error — la UI solo muestra la feature con un estado
 *    POSITIVO, nunca sobre un error transitorio.
 */
export async function fetchCoachWeekPattern(
  supabase: SupabaseLike,
): Promise<CoachWeekPatternItem[] | null> {
  const { data, error } = await supabase
    .from("coach_week_pattern")
    .select("slot_kind, day_of_week, disciplines(code)");
  if (error) {
    if (!isMissingRelationError(error)) {
      console.error("[fetchCoachWeekPattern]", error);
    }
    return null;
  }
  if (!data) return null;

  type Row = {
    slot_kind: string;
    day_of_week: number;
    disciplines: { code: string } | Array<{ code: string }> | null;
  };
  const out: CoachWeekPatternItem[] = [];
  for (const row of data as Row[]) {
    // PostgREST puede dar el embed como objeto o como array según la relación.
    const disc = Array.isArray(row.disciplines) ? (row.disciplines[0] ?? null) : row.disciplines;
    if (!disc?.code) continue;
    if (!(SLOT_KINDS as readonly string[]).includes(row.slot_kind)) continue;
    out.push({
      disciplineCode: disc.code,
      slotKind: row.slot_kind as SlotKind,
      dayOfWeek: row.day_of_week,
    });
  }
  return out;
}

/**
 * Fija un pin del default del coach — misma semántica multi-calidad que el
 * pin por plan (`addOrMovePinCore`, day-preferences.ts): la 'larga' MUEVE su
 * día único; la 'calidad' AÑADE un día (hasta MAX_QUALITY_PINS_PER_DISCIPLINE,
 * con salida idempotente si el día ya estaba). `coachId` viene de
 * `requireUser` en la action (el INSERT necesita el valor; RLS with check lo
 * verifica igualmente). La tabla nace ya con el modelo multi-calidad
 * (20260803110000 editada antes de aplicarse), así que aquí no hay esquema
 * viejo con el que chocar — el mensaje legacy es solo el genérico.
 */
export async function upsertCoachWeekPatternPin(
  supabase: SupabaseLike,
  input: { coachId: string; disciplineCode: string; slotKind: SlotKind; dayOfWeek: number },
): Promise<CoachWeekPatternWriteResult> {
  const disciplineId = await resolveDisciplineId(supabase, input.disciplineCode);
  if (disciplineId === null) {
    return { ok: false, error: `Disciplina '${input.disciplineCode}' no encontrada.` };
  }
  const result = await addOrMovePinCore(supabase, {
    table: "coach_week_pattern",
    scope: { coach_id: input.coachId },
    disciplineId,
    slotKind: input.slotKind,
    dayOfWeek: input.dayOfWeek,
    legacyUniqueMessage: "No se pudo guardar el pin (conflicto con otro ya existente).",
  });
  if (!result.ok) {
    if (isMissingRelationError({ code: result.code ?? "", message: result.error })) {
      return { ok: false, error: COACH_WEEK_PATTERN_UNAVAILABLE_MESSAGE };
    }
    return { ok: false, error: result.error };
  }
  return { ok: true };
}

/**
 * Quita un pin del default del coach (los planes ya sembrados no se tocan).
 * Con `dayOfWeek` borra SOLO ese día (multi-calidad); sin él, el par
 * (disciplina, slot) completo.
 */
export async function deleteCoachWeekPatternPin(
  supabase: SupabaseLike,
  input: { coachId: string; disciplineCode: string; slotKind: SlotKind; dayOfWeek?: number },
): Promise<CoachWeekPatternWriteResult> {
  const disciplineId = await resolveDisciplineId(supabase, input.disciplineCode);
  if (disciplineId === null) {
    return { ok: false, error: `Disciplina '${input.disciplineCode}' no encontrada.` };
  }
  const result = await removePinCore(supabase, {
    table: "coach_week_pattern",
    scope: { coach_id: input.coachId },
    disciplineId,
    slotKind: input.slotKind,
    dayOfWeek: input.dayOfWeek,
  });
  if (!result.ok) {
    if (isMissingRelationError({ code: result.code ?? "", message: result.error })) {
      return { ok: false, error: COACH_WEEK_PATTERN_UNAVAILABLE_MESSAGE };
    }
    return { ok: false, error: result.error };
  }
  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/* Siembra al crear el plan                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Copia el default del coach autenticado a `periodization_day_preferences` del
 * plan recién creado. La llama `createPeriodization` DESPUÉS de insertar la
 * periodización. NUNCA lanza ni bloquea el alta (fail-soft integral):
 *
 *  - default inexistente/vacío o tabla `coach_week_pattern` sin desplegar
 *    (42P01) → `{seeded: 0}` sin ruido;
 *  - tabla destino `periodization_day_preferences` sin desplegar u otro fallo
 *    de escritura → `{seeded: 0}` con console.warn;
 *  - preferencias explícitas ya presentes en el plan → se respetan
 *    (mergeDefaultsIntoPlan las omite) y, por si aparecieran ENTRE la lectura
 *    y la escritura, el upsert va con ignoreDuplicates (ON CONFLICT DO
 *    NOTHING sobre el UNIQUE del plan): la explícita gana siempre.
 */
export async function seedDayPreferencesFromCoachPattern(
  supabase: SupabaseLike,
  input: { periodizationId: string; planDisciplines: readonly string[] },
): Promise<{ seeded: number }> {
  try {
    // fetchCoachWeekPattern (tabla `coach_week_pattern`) y fetchDayPreferences
    // (tabla `periodization_day_preferences`) leen tablas DISTINTAS y ninguna
    // necesita el resultado de la otra — antes iban en serie sin motivo real.
    // Se disparan a la vez (antes: 2 de las hasta 4 consultas de esta función
    // en serie). Si coachDefaults sale vacío, el resultado de `existing` se
    // tira sin usar — un SELECT barato de más, aceptable a cambio de no
    // bloquear el camino común (coach CON default, que sí sigue hasta el
    // final). fetchDayPreferences devuelve [] ante error, incluida la tabla
    // destino ausente — en ese caso el upsert de abajo fallará con 42P01 y
    // saldrá por el warn, sin romper nada.
    const [coachDefaults, existing] = await Promise.all([
      fetchCoachWeekPattern(supabase),
      fetchDayPreferences(supabase, input.periodizationId),
    ]);
    if (!coachDefaults || coachDefaults.length === 0) return { seeded: 0 };

    const toSeed = mergeDefaultsIntoPlan({
      coachDefaults,
      planDisciplines: input.planDisciplines,
      existingPlanPreferences: existing,
    });
    if (toSeed.length === 0) return { seeded: 0 };

    // discipline code → id en UNA consulta (la siembra es por lote).
    const codes = [...new Set(toSeed.map((r) => r.disciplineCode))];
    const { data: discRows, error: discErr } = await supabase
      .from("disciplines")
      .select("id, code")
      .in("code", codes);
    if (discErr || !discRows) {
      console.warn("[seedDayPreferencesFromCoachPattern] disciplinas (non-fatal)", discErr);
      return { seeded: 0 };
    }
    const idByCode = new Map(
      (discRows as Array<{ id: number; code: string }>).map((d) => [d.code, d.id]),
    );

    const rows = toSeed.flatMap((r) => {
      const disciplineId = idByCode.get(r.disciplineCode);
      if (disciplineId == null) return [];
      return [
        {
          periodization_id: input.periodizationId,
          discipline_id: disciplineId,
          slot_kind: r.slotKind,
          day_of_week: r.dayOfWeek,
        },
      ];
    });
    if (rows.length === 0) return { seeded: 0 };

    // Árbitro del ON CONFLICT = el UNIQUE multi-calidad
    // (…,slot_kind,day_of_week; migración 20260803150000). Si esa migración
    // AÚN no está aplicada, Postgres responde 42P10 ("no matching constraint")
    // y se reintenta con el árbitro VIEJO de 3 columnas: el DO NOTHING degrada
    // entonces los defaults multi-calidad a UN pin por par (el primero) — el
    // fail-soft acordado, avisado por consola, jamás rompe el alta.
    const { error: insertErr } = await supabase
      .from("periodization_day_preferences")
      .upsert(rows, {
        onConflict: "periodization_id,discipline_id,slot_kind,day_of_week",
        ignoreDuplicates: true, // ON CONFLICT DO NOTHING: lo explícito gana
      });
    if (insertErr) {
      if (insertErr.code === "42P10") {
        console.warn(
          "[seedDayPreferencesFromCoachPattern] migración multi-calidad pendiente: siembra degradada a 1 pin de calidad por disciplina (árbitro UNIQUE viejo).",
        );
        const { error: legacyErr } = await supabase
          .from("periodization_day_preferences")
          .upsert(rows, {
            onConflict: "periodization_id,discipline_id,slot_kind",
            ignoreDuplicates: true,
          });
        if (legacyErr) {
          console.warn("[seedDayPreferencesFromCoachPattern] siembra (non-fatal)", legacyErr);
          return { seeded: 0 };
        }
        return { seeded: rows.length };
      }
      console.warn("[seedDayPreferencesFromCoachPattern] siembra (non-fatal)", insertErr);
      return { seeded: 0 };
    }
    return { seeded: rows.length };
  } catch (err) {
    console.warn("[seedDayPreferencesFromCoachPattern] fallo inesperado (non-fatal)", err);
    return { seeded: 0 };
  }
}
