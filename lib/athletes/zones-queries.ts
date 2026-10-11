/**
 * `getAthleteZones`: lee los umbrales del atleta (o los de su nivel) y devuelve
 * sus zonas calculadas por disciplina; el cálculo puro está en `lib/zones`.
 *
 * Lo llaman `app/(app)/periodization/[id]/page.tsx`,
 * `components/periodization/add-assignment-sheet.tsx` y
 * `lib/athletes/zone-lookup.ts`.
 */
import "server-only";

import { createClient } from "@/lib/supabase/server";
import {
  computeAthleteZones,
  DISCIPLINE_KIND_BY_ID,
  type DisciplineKind,
  type ThresholdSource,
  type ZoneRange,
} from "@/lib/zones";

/** Zonas calculadas de una disciplina concreta de un atleta. */
export interface AthleteDisciplineZones {
  disciplineId: number;
  disciplineKind: DisciplineKind;
  /** Umbral EFECTIVO en seg (natación/carrera) o null. */
  thresholdPaceSeconds: number | null;
  /** Umbral EFECTIVO en W/kg (ciclismo) o null. */
  thresholdCyclingDecimal: number | null;
  /**
   * De dónde sale el umbral efectivo de esta disciplina:
   *   - "athlete": fila en `athlete_thresholds`.
   *   - "level": derivado del nivel (level_thresholds.z4_*).
   *   - "none": ni umbral ni nivel → sin zonas.
   *
   * Opcional para no romper consumidores que solo leen zones/threshold
   * (p.ej. TP-export). `getAthleteZones` siempre lo rellena.
   */
  thresholdSource?: ThresholdSource;
  /**
   * Cuándo se actualizó por última vez el umbral MANUAL del atleta
   * (`athlete_thresholds.updated_at`). `null` si el umbral efectivo viene del
   * nivel (no hay medición propia que fechar) o si no hay umbral. Opcional
   * por el mismo motivo que `thresholdSource` arriba (no romper consumidores
   * existentes que solo leen zones/threshold).
   */
  thresholdUpdatedAt?: string | null;
  /** Los 8 ZoneRange ya calculados ([] si no hay umbral para la disciplina). */
  zones: ZoneRange[];
}

interface ThresholdRow {
  discipline_id: number;
  threshold_pace_seconds: number | null;
  threshold_cycling_decimal: number | null;
  updated_at: string;
}

interface LevelRow {
  discipline_id: number;
  level_id: number;
}

interface LevelThresholdRow {
  discipline_id: number;
  level_id: number;
  z4_pace_seconds: number | null;
  z4_cycling_decimal: number | null;
}

interface ZoneDefRow {
  discipline_id: number;
  zone_code: string;
  label: string | null;
  pct_low: number;
  pct_high: number;
  order_index: number;
}

interface OverrideRow {
  discipline_id: number;
  zone_code: string;
  low_value: number | null;
  high_value: number | null;
}

/** Umbral efectivo resuelto por la cascada para una disciplina. */
interface EffectiveThreshold {
  paceSeconds: number | null;
  cyclingDecimal: number | null;
  source: ThresholdSource;
  /** `athlete_thresholds.updated_at` cuando `source === "athlete"`; si no, `null`. */
  updatedAt: string | null;
}

/**
 * Cascada de precedencia para resolver las zonas de un atleta:
 *
 *   1. Datos por nivel  — si el atleta tiene nivel (athlete_discipline_levels)
 *      usamos el Z4 de `level_thresholds` (z4_pace_seconds / z4_cycling_decimal)
 *      como umbral base.
 *   2. Umbral por atleta — si hay fila en `athlete_thresholds`, MANDA sobre el
 *      nivel.
 *   3. Override manual por zona — si hay fila en `athlete_zone_overrides`,
 *      su low/high MANDA sobre el rango calculado de esa zona concreta.
 *
 * Devuelve todas las disciplinas conocidas (natación, ciclismo, carrera) con su
 * umbral efectivo + las 8 zonas. Si una disciplina no tiene ni umbral ni nivel,
 * sus `zones` quedan vacías (thresholdSource = "none"). RLS limita a los atletas
 * del coach.
 *
 * Compatibilidad: el campo `zones: ZoneRange[]` con low/high se mantiene tal
 * cual; solo se añaden campos nuevos (source por zona, thresholdSource por
 * disciplina), así que TP-export y otros consumidores no se rompen.
 */
export async function getAthleteZones(
  athleteId: string,
): Promise<AthleteDisciplineZones[]> {
  const supabase = await createClient();

  const [
    { data: thresholds, error: thErr },
    { data: levels, error: lvlErr },
    { data: levelThresholds, error: ltErr },
    { data: defs, error: defErr },
    { data: overrides, error: ovErr },
  ] = await Promise.all([
    supabase
      .from("athlete_thresholds")
      .select(
        "discipline_id, threshold_pace_seconds, threshold_cycling_decimal, updated_at",
      )
      .eq("athlete_id", athleteId),
    supabase
      .from("athlete_discipline_levels")
      .select("discipline_id, level_id")
      .eq("athlete_id", athleteId),
    supabase
      .from("level_thresholds")
      .select("discipline_id, level_id, z4_pace_seconds, z4_cycling_decimal"),
    supabase
      .from("zone_definitions")
      .select("discipline_id, zone_code, label, pct_low, pct_high, order_index")
      .order("order_index", { ascending: true }),
    supabase
      .from("athlete_zone_overrides")
      .select("discipline_id, zone_code, low_value, high_value")
      .eq("athlete_id", athleteId),
  ]);

  if (thErr) {
    console.error("[getAthleteZones] thresholds", thErr);
    return [];
  }
  if (lvlErr) {
    console.error("[getAthleteZones] athlete_discipline_levels", lvlErr);
    return [];
  }
  if (ltErr) {
    console.error("[getAthleteZones] level_thresholds", ltErr);
    return [];
  }
  if (defErr) {
    console.error("[getAthleteZones] zone_definitions", defErr);
    return [];
  }
  if (ovErr) {
    console.error("[getAthleteZones] athlete_zone_overrides", ovErr);
    return [];
  }

  // --- Indexar zone_definitions por disciplina -----------------------------
  const defsByDiscipline = new Map<number, ZoneDefRow[]>();
  for (const d of (defs ?? []) as ZoneDefRow[]) {
    const arr = defsByDiscipline.get(d.discipline_id) ?? [];
    arr.push(d);
    defsByDiscipline.set(d.discipline_id, arr);
  }

  // --- Umbral manual por atleta (nivel 2 — máxima precedencia de umbral) ----
  const athleteThresholdByDiscipline = new Map<number, ThresholdRow>();
  for (const t of (thresholds ?? []) as ThresholdRow[]) {
    athleteThresholdByDiscipline.set(t.discipline_id, t);
  }

  // --- Nivel del atleta por disciplina -------------------------------------
  const levelIdByDiscipline = new Map<number, number>();
  for (const l of (levels ?? []) as LevelRow[]) {
    levelIdByDiscipline.set(l.discipline_id, l.level_id);
  }

  // --- level_thresholds indexados por (discipline_id, level_id) ------------
  const levelThresholdByKey = new Map<string, LevelThresholdRow>();
  for (const lt of (levelThresholds ?? []) as LevelThresholdRow[]) {
    levelThresholdByKey.set(`${lt.discipline_id}:${lt.level_id}`, lt);
  }

  // --- Overrides por (discipline_id, zone_code) (nivel 3) ------------------
  const overrideByKey = new Map<string, OverrideRow>();
  for (const o of (overrides ?? []) as OverrideRow[]) {
    overrideByKey.set(`${o.discipline_id}:${o.zone_code}`, o);
  }

  /**
   * Resuelve el umbral efectivo de una disciplina aplicando la cascada
   * nivel → umbral atleta. El umbral del atleta gana si existe.
   */
  function resolveThreshold(
    disciplineId: number,
    kind: DisciplineKind,
  ): EffectiveThreshold {
    const athleteRow = athleteThresholdByDiscipline.get(disciplineId);
    if (athleteRow != null) {
      const pace = athleteRow.threshold_pace_seconds;
      const cycling = athleteRow.threshold_cycling_decimal;
      const hasValue =
        kind === "ciclismo"
          ? cycling != null && cycling > 0
          : pace != null && pace > 0;
      if (hasValue) {
        return {
          paceSeconds: pace,
          cyclingDecimal: cycling,
          source: "athlete",
          updatedAt: athleteRow.updated_at,
        };
      }
    }

    // Sin umbral manual válido → caer al nivel (z4 = umbral del nivel).
    const levelId = levelIdByDiscipline.get(disciplineId);
    if (levelId != null) {
      const lt = levelThresholdByKey.get(`${disciplineId}:${levelId}`);
      if (lt != null) {
        const pace = lt.z4_pace_seconds;
        const cycling = lt.z4_cycling_decimal;
        const hasValue =
          kind === "ciclismo"
            ? cycling != null && cycling > 0
            : pace != null && pace > 0;
        if (hasValue) {
          return {
            paceSeconds: pace,
            cyclingDecimal: cycling,
            source: "level",
            updatedAt: null,
          };
        }
      }
    }

    return {
      paceSeconds: null,
      cyclingDecimal: null,
      source: "none",
      updatedAt: null,
    };
  }

  const result: AthleteDisciplineZones[] = [];

  // Recorremos todas las disciplinas conocidas (las que tienen zone_definitions)
  // para devolver siempre las 3 con su origen, no solo las que tienen umbral.
  for (const disciplineId of defsByDiscipline.keys()) {
    const kind = DISCIPLINE_KIND_BY_ID[disciplineId];
    if (!kind) continue;

    const effective = resolveThreshold(disciplineId, kind);
    const definitions = defsByDiscipline.get(disciplineId) ?? [];

    // Origen base de cada zona = origen del umbral efectivo (level | athlete).
    const baseSource =
      effective.source === "athlete" ? "athlete_threshold" : "level";

    let zones = computeAthleteZones({
      discipline: kind,
      thresholdPaceSeconds: effective.paceSeconds,
      thresholdCyclingDecimal: effective.cyclingDecimal,
      definitions,
    }).map<ZoneRange>((z) => ({ ...z, source: baseSource }));

    // Aplicar overrides manuales por zona (nivel 3 — máxima precedencia).
    if (overrideByKey.size > 0) {
      zones = zones.map((z) => {
        const ov = overrideByKey.get(`${disciplineId}:${z.zoneCode}`);
        if (ov == null) return z;
        return {
          ...z,
          low: ov.low_value ?? z.low,
          high: ov.high_value ?? z.high,
          source: "override",
        };
      });
    }

    result.push({
      disciplineId,
      disciplineKind: kind,
      thresholdPaceSeconds: effective.paceSeconds,
      thresholdCyclingDecimal: effective.cyclingDecimal,
      thresholdSource: effective.source,
      thresholdUpdatedAt: effective.updatedAt,
      zones,
    });
  }

  // Orden estable por discipline_id (natación, ciclismo, carrera).
  result.sort((a, b) => a.disciplineId - b.disciplineId);
  return result;
}
