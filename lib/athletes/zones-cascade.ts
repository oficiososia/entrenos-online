/**
 * La CASCADA de zonas de un atleta, pura: filas de la base → umbral efectivo y
 * las 8 zonas por disciplina. Es LA ÚNICA: la usan las zonas del entrenador
 * (`lib/athletes/zones-queries.ts`) y, como copia literal, las del atleta
 * (`entrenos-atleta/lib/athlete/zones-cascade.ts`, cabecera ESPEJO idéntico).
 *
 * POR QUÉ EXISTE (2026-10-11). Había dos cascadas con el MISMO código de zonas
 * (`lib/zones.ts`) y entradas distintas: el entrenador resolvía
 * `athlete_thresholds` → nivel → retoques, y el atleta leía su propia
 * `athlete_physiology`. En el único atleta real con datos (f9c8…) el
 * entrenador pintaba la bici a 5,20 W/kg (≈377 W, el Z4 de su nivel N8) y la
 * carrera a 3:20/km, y el atleta veía 193 W y 3:40/km. Mismo atleta, mismo
 * día, dos tablas de zonas.
 *
 * LA FUENTE ÚNICA es `athlete_thresholds` (la escribe el entrenador, o la
 * adopta de una propuesta del atleta). `athlete_physiology` es su espejo de un
 * solo sentido para el TSS (`buildPhysiologyMirror`, threshold-sync.ts) y el
 * atleta ya no escribe ahí ni ritmo, ni CSS, ni FTP: los PROPONE.
 *
 * LA BICI VA EN VATIOS (decisión del entrenador, 21-oct). El umbral efectivo de
 * ciclismo es el FTP en W y las zonas salen en W; el peso NO es requisito (un
 * atleta con FTP 283 W y sin peso tiene sus 8 zonas). Los W/kg son un dato
 * SECUNDARIO (`wkgZones`, solo si hay peso). El FTP en W sale de:
 *   a. `athlete_physiology.ftp_watts` (`ftpWatts`; es el valor con el que
 *      también se calcula el TSS: un concepto, un sitio);
 *   b. si no hay, el W/kg del atleta (o el Z4 de su nivel) × peso;
 *   c. si no hay peso, un ancla de nivel en W/kg no se puede pasar a vatios y
 *      las zonas quedan en W/kg (`zones[].unit` lo dice).
 * Un retoque de bici está guardado en W/kg: solo se aplica a las zonas en W si
 * hay peso para convertirlo.
 *
 * Cascada, de menos a más precedencia:
 *   1. Nivel — `level_thresholds.z4_*` del nivel del atleta en esa disciplina.
 *   2. Umbral del atleta — fila de `athlete_thresholds`; manda sobre el nivel.
 *   3. Retoque por zona — `athlete_zone_overrides`; su low/high manda sobre el
 *      rango calculado de ESA zona, campo a campo. Un retoque con los dos
 *      extremos a null no dice nada y no se marca como retoque.
 *
 * Sin imports de servidor ni de cliente: lo importan una consulta de servidor
 * de cada app y sus tests.
 */
import {
  computeAthleteZones,
  DISCIPLINE_KIND_BY_ID,
  type DisciplineKind,
  type ThresholdSource,
  type ZoneRange,
} from "@/lib/zones";

/** Fila de `athlete_thresholds` (una por disciplina). */
export interface ThresholdRow {
  discipline_id: number;
  threshold_pace_seconds: number | null;
  threshold_cycling_decimal: number | null;
  updated_at: string;
}

/** Fila de `athlete_discipline_levels`. */
export interface LevelRow {
  discipline_id: number;
  level_id: number;
}

/** Fila de `level_thresholds` (el Z4 de cada nivel es su umbral). */
export interface LevelThresholdRow {
  discipline_id: number;
  level_id: number;
  z4_pace_seconds: number | null;
  z4_cycling_decimal: number | null;
}

/** Fila de `zone_definitions` (los % son fracción del umbral). */
export interface ZoneDefRow {
  discipline_id: number;
  zone_code: string;
  label: string | null;
  pct_low: number;
  pct_high: number;
  order_index: number;
}

/**
 * Fila de `athlete_zone_overrides`, en la moneda de `zones`: segundos en
 * natación y carrera, W/kg en ciclismo.
 */
export interface OverrideRow {
  discipline_id: number;
  zone_code: string;
  low_value: number | null;
  high_value: number | null;
}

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
   */
  thresholdSource: ThresholdSource;
  /**
   * `athlete_thresholds.updated_at` cuando el umbral es del atleta; `null` si
   * viene del nivel (no hay medición propia que fechar) o si no hay umbral.
   */
  thresholdUpdatedAt: string | null;
  /**
   * Los 8 ZoneRange ya calculados ([] si no hay umbral para la disciplina). En
   * ciclismo van en VATIOS (`unit: "W"`) siempre que haya FTP en W.
   */
  zones: ZoneRange[];
  /** Ciclismo: el FTP EFECTIVO en vatios (null sin FTP en W ni forma de derivarlo). */
  thresholdCyclingWatts: number | null;
  /** Ciclismo: las mismas zonas en W/kg, SOLO si hay peso y FTP en W. Si no, []. */
  wkgZones: ZoneRange[];
  /** Ciclismo: el W/kg del FTP efectivo, solo si hay peso. */
  wattsPerKg: number | null;
  /** Peso del atleta (kg) con el que se hizo la conversión; null si no hay. */
  bodyWeightKg: number | null;
}

export interface ZonesCascadeInput {
  thresholds: ReadonlyArray<ThresholdRow>;
  levels: ReadonlyArray<LevelRow>;
  levelThresholds: ReadonlyArray<LevelThresholdRow>;
  definitions: ReadonlyArray<ZoneDefRow>;
  overrides: ReadonlyArray<OverrideRow>;
  /** `athlete_physiology.ftp_watts`: el FTP en vatios, si lo hay. */
  ftpWatts?: number | null;
  /** `athletes.body_weight_kg`: solo para el W/kg secundario y los retoques. */
  bodyWeightKg?: number | null;
}

/** Umbral efectivo resuelto por la cascada para una disciplina. */
interface EffectiveThreshold {
  paceSeconds: number | null;
  cyclingDecimal: number | null;
  source: ThresholdSource;
  updatedAt: string | null;
}

function positivo(n: number | null | undefined): number | null {
  return n != null && Number.isFinite(n) && n > 0 ? n : null;
}

function tieneValor(
  kind: DisciplineKind,
  pace: number | null,
  cycling: number | null,
): boolean {
  return kind === "ciclismo"
    ? cycling != null && cycling > 0
    : pace != null && pace > 0;
}

/**
 * Las disciplinas que tienen `zone_definitions`, cada una con su umbral
 * efectivo y sus 8 zonas, ordenadas por `discipline_id` (natación, ciclismo,
 * carrera). Una disciplina sin umbral ni nivel sale con `zones: []` y
 * `thresholdSource: "none"`: quien pinta necesita saber que existe y que le
 * falta el dato.
 */
export function resolveAthleteZones(
  input: ZonesCascadeInput,
): AthleteDisciplineZones[] {
  const defsByDiscipline = new Map<number, ZoneDefRow[]>();
  for (const d of input.definitions) {
    const arr = defsByDiscipline.get(d.discipline_id) ?? [];
    arr.push(d);
    defsByDiscipline.set(d.discipline_id, arr);
  }

  const thresholdByDiscipline = new Map<number, ThresholdRow>();
  for (const t of input.thresholds) thresholdByDiscipline.set(t.discipline_id, t);

  const levelIdByDiscipline = new Map<number, number>();
  for (const l of input.levels) levelIdByDiscipline.set(l.discipline_id, l.level_id);

  const levelThresholdByKey = new Map<string, LevelThresholdRow>();
  for (const lt of input.levelThresholds) {
    levelThresholdByKey.set(`${lt.discipline_id}:${lt.level_id}`, lt);
  }

  const overrideByKey = new Map<string, OverrideRow>();
  for (const o of input.overrides) {
    if (o.low_value == null && o.high_value == null) continue;
    overrideByKey.set(`${o.discipline_id}:${o.zone_code}`, o);
  }

  function resolveThreshold(
    disciplineId: number,
    kind: DisciplineKind,
  ): EffectiveThreshold {
    const own = thresholdByDiscipline.get(disciplineId);
    if (
      own != null &&
      tieneValor(kind, own.threshold_pace_seconds, own.threshold_cycling_decimal)
    ) {
      return {
        paceSeconds: own.threshold_pace_seconds,
        cyclingDecimal: own.threshold_cycling_decimal,
        source: "athlete",
        updatedAt: own.updated_at,
      };
    }

    const levelId = levelIdByDiscipline.get(disciplineId);
    const lt =
      levelId != null
        ? levelThresholdByKey.get(`${disciplineId}:${levelId}`)
        : undefined;
    if (lt != null && tieneValor(kind, lt.z4_pace_seconds, lt.z4_cycling_decimal)) {
      return {
        paceSeconds: lt.z4_pace_seconds,
        cyclingDecimal: lt.z4_cycling_decimal,
        source: "level",
        updatedAt: null,
      };
    }

    return { paceSeconds: null, cyclingDecimal: null, source: "none", updatedAt: null };
  }

  const result: AthleteDisciplineZones[] = [];

  for (const [disciplineId, definitions] of defsByDiscipline) {
    const kind = DISCIPLINE_KIND_BY_ID[disciplineId];
    if (!kind) continue;

    let effective = resolveThreshold(disciplineId, kind);

    // Bici: el FTP efectivo en VATIOS. El de `athlete_physiology` manda (es el
    // mismo con el que se calcula el TSS); sin él, W/kg × peso.
    const peso = positivo(input.bodyWeightKg);
    let watts: number | null = null;
    if (kind === "ciclismo") {
      const espejo = positivo(input.ftpWatts);
      if (espejo != null) {
        watts = Math.round(espejo);
        // Un FTP en vatios es SU umbral aunque no haya fila en athlete_thresholds;
        // el ancla del nivel (W/kg) no es suyo y no se arrastra.
        if (effective.source !== "athlete") {
          effective = {
            paceSeconds: null,
            cyclingDecimal: null,
            source: "athlete",
            updatedAt: null,
          };
        }
      } else if (peso != null && positivo(effective.cyclingDecimal) != null) {
        watts = Math.round((effective.cyclingDecimal as number) * peso);
      }
    }
    const wattsPerKg =
      watts != null && peso != null ? Math.round((watts / peso) * 100) / 100 : null;

    const baseSource =
      effective.source === "athlete" ? "athlete_threshold" : "level";

    // Un retoque es un RETOQUE de un rango: si no hay rango calculado (falta
    // el umbral) no hay nada sobre lo que aplicarlo. Los de bici están en
    // W/kg: en vatios solo valen con peso para convertirlos.
    const aplicar = (z: ZoneRange, aVatios: boolean): ZoneRange => {
      const ov = overrideByKey.get(`${disciplineId}:${z.zoneCode}`);
      if (ov == null) return { ...z, source: baseSource };
      const k = aVatios ? (peso ?? null) : 1;
      if (k == null) return { ...z, source: baseSource };
      return {
        ...z,
        low: ov.low_value != null ? ov.low_value * k : z.low,
        high: ov.high_value != null ? ov.high_value * k : z.high,
        source: "override",
      };
    };
    const zones = computeAthleteZones({
      discipline: kind,
      thresholdPaceSeconds: effective.paceSeconds,
      thresholdCyclingDecimal: effective.cyclingDecimal,
      thresholdCyclingWatts: watts,
      definitions,
    }).map((z) => aplicar(z, z.unit === "W"));
    const wkgZones =
      kind === "ciclismo" && watts != null && peso != null
        ? computeAthleteZones({
            discipline: kind,
            thresholdCyclingDecimal: watts / peso,
            definitions,
          }).map((z) => aplicar(z, false))
        : [];

    result.push({
      disciplineId,
      disciplineKind: kind,
      thresholdPaceSeconds: effective.paceSeconds,
      thresholdCyclingDecimal: effective.cyclingDecimal,
      thresholdSource: effective.source,
      thresholdUpdatedAt: effective.updatedAt,
      zones,
      thresholdCyclingWatts: watts,
      wkgZones,
      wattsPerKg,
      bodyWeightKg: peso,
    });
  }

  result.sort((a, b) => a.disciplineId - b.disciplineId);
  return result;
}
