/**
 * DE UN ALTA A UNA FICHA: qué va a cada columna cuando el entrenador pulsa
 * «Crear atleta» al verificar un alta. PURO: solo decide; escribe
 * `crearAtletaDesdeAlta` (`app/(app)/athletes/altas-actions.ts`) por los
 * caminos de escritura que YA existen, uno por concepto:
 *
 *   · `datosAlta`     → `crearAtleta` (`lib/athletes/alta.ts`), el único alta.
 *   · `piscina`       → `guardarPiscinaNatacion` (`athletes.pool_length_m`).
 *   · `equipamiento`  → `saveAthleteEquipmentProfile` (`athletes.equipment_profile`).
 *   · `fc`            → `upsertAthleteHeartRates` → `guardarFc`.
 *   · `umbrales`      → `upsertAthleteThreshold` (`athlete_thresholds`, con su
 *                       espejo a `athlete_physiology`).
 *   · `lesiones`      → `createAthleteInjury` (`athlete_injuries`).
 *   · `anos`          → `athlete_discipline_levels.years_experience`, que
 *                       cuelga de la fila de nivel: solo de las disciplinas a
 *                       las que el entrenador le pone nivel al crear.
 *   · `notas`         → `saveCoachNotes` (`athletes.coach_notes`): lo que no
 *                       tiene columna (marcas, reloj, plataformas, notas de
 *                       salud y material) y lo que no se pudo colocar (años sin
 *                       nivel, FTP fuera de 0,5-8 W/kg).
 *
 * El FTP: el umbral de bici se guarda en W/kg (ancla de zonas) con los vatios
 * para el TSS (`upsertAthleteThreshold` espeja los vatios a
 * `athlete_physiology.ftp_watts`); el peso es obligatorio en el cuestionario.
 * Fuera de 0,5-8 W/kg (lo que admite `athleteThresholdSchema`) no se guarda
 * como umbral: va a las notas, y la ficha de revisión lo avisa ANTES de crear
 * (`avisosAntesDeCrear`).
 *
 * Con grupo, los días y las horas del GRUPO mandan (`quienManda`); lo que dijo
 * el atleta se guarda igual en su ficha.
 */

import { DISCIPLINAS_ALTA, DISCIPLINA_ETIQUETA, PLATAFORMA_ETIQUETA, type Cuestionario, type DisciplinaAlta } from "./cuestionario";
import { fechaCorta } from "./campos-del-alta";

/** `disciplines.id` (`DISCIPLINE_KIND_BY_ID`, `lib/zones.ts`). */
export const ID_DISCIPLINA: Record<DisciplinaAlta, number> = { natacion: 1, ciclismo: 2, carrera: 3 };

/** Lo que el entrenador decide en la ficha de revisión antes de crear. */
export interface DecisionesAlCrear {
  /** Nivel 1-10 por disciplina; `null` = sin nivel todavía. */
  niveles: Record<DisciplinaAlta, number | null>;
  /** El correo, si el entrenador lo corrigió en la revisión. */
  email?: string;
}

/** W/kg admitidos como umbral de bici (`optionalThresholdCycling`, `lib/schemas.ts`). */
export const WKG_MIN = 0.5;
export const WKG_MAX = 8;

export function wkgDe(c: Cuestionario): number | null {
  const ftp = c.umbrales.ftp_watts;
  return ftp == null ? null : Math.round((ftp / c.body_weight_kg) * 100) / 100;
}

/** Lo que el entrenador debe mirar ANTES de pulsar «Crear atleta». */
export function avisosAntesDeCrear(c: Cuestionario): string[] {
  const wkg = wkgDe(c);
  const avisos: string[] = [];
  if (wkg != null && (wkg < WKG_MIN || wkg > WKG_MAX)) {
    avisos.push(
      `FTP ${c.umbrales.ftp_watts} W con ${String(c.body_weight_kg).replace(".", ",")} kg = ${String(wkg).replace(".", ",")} W/kg: no se guarda como umbral, va a las notas.`,
    );
  }
  return avisos;
}

export interface UmbralAGuardar {
  disciplineId: number;
  thresholdPaceSeconds?: number;
  thresholdCyclingDecimal?: number;
  cyclingWatts?: number;
}

export interface LesionAGuardar {
  body_zone: string;
  side: string | null;
  status: string;
  started_on: string | null;
  resolved_on: string | null;
  notes: string | null;
}

export interface PlanDeCreacion {
  datosAlta: {
    first_name: string;
    last_name: string;
    email: string;
    birthdate: string;
    gender: string;
    body_weight_kg: number;
    modality: string;
    intervals_icu_athlete_id: string | null;
    available_days: number[];
    weekly_hours_target: number | null;
    min_weekly_hours: number | null;
    max_weekly_hours: number | null;
    includes_gym: boolean;
    menstrual_cycle_tracking: boolean;
    level_natacion: number | null;
    level_ciclismo: number | null;
    level_carrera: number | null;
  };
  piscina: 25 | 50 | null;
  equipamiento: Record<string, boolean | number[]> | null;
  fc: { thresholdHr: number | null; maxHr: number | null } | null;
  umbrales: UmbralAGuardar[];
  lesiones: LesionAGuardar[];
  anos: Array<{ disciplineId: number; years: number }>;
  notas: string | null;
}

export function planDeCreacion(c: Cuestionario, decisiones: DecisionesAlCrear, hoyIso: string): PlanDeCreacion {
  const u = c.umbrales;
  const notas: string[] = [];

  const umbrales: UmbralAGuardar[] = [];
  if (u.css_swim_s_per_100m != null) {
    umbrales.push({ disciplineId: ID_DISCIPLINA.natacion, thresholdPaceSeconds: u.css_swim_s_per_100m });
  }
  const wkg = wkgDe(c);
  if (u.ftp_watts != null && wkg != null) {
    if (wkg >= WKG_MIN && wkg <= WKG_MAX) {
      umbrales.push({ disciplineId: ID_DISCIPLINA.ciclismo, thresholdCyclingDecimal: wkg, cyclingWatts: u.ftp_watts });
    } else {
      notas.push(`FTP: ${u.ftp_watts} W (${String(wkg).replace(".", ",")} W/kg, fuera de rango)`);
    }
  }
  if (u.threshold_pace_s_per_km != null) {
    umbrales.push({ disciplineId: ID_DISCIPLINA.carrera, thresholdPaceSeconds: u.threshold_pace_s_per_km });
  }

  const anos: PlanDeCreacion["anos"] = [];
  const anosSinNivel: string[] = [];
  for (const d of DISCIPLINAS_ALTA) {
    const years = c.anos[d];
    if (years == null) continue;
    if (decisiones.niveles[d] != null) anos.push({ disciplineId: ID_DISCIPLINA[d], years });
    else anosSinNivel.push(`${DISCIPLINA_ETIQUETA[d].toLowerCase()} ${years}`);
  }
  if (anosSinNivel.length > 0) notas.push(`Años: ${anosSinNivel.join(" · ")}`);
  if (c.marcas) notas.push(`Marcas: ${c.marcas}`);
  if (c.reloj) notas.push(`Reloj: ${c.reloj}`);
  if (c.plataformas.length > 0) notas.push(`Plataformas: ${c.plataformas.map((p) => PLATAFORMA_ETIQUETA[p]).join(", ")}`);
  if (c.tutor) notas.push(`Tutor: ${c.tutor.nombre}`);
  if (c.salud_notas) notas.push(`Salud: ${c.salud_notas}`);
  if (c.material_notas) notas.push(`Material: ${c.material_notas}`);

  const equipamiento: Record<string, boolean | number[]> = {};
  for (const k of c.material) equipamiento[k] = true;
  for (const k of c.material_gym) equipamiento[k] = true;
  if (c.pool_days.length > 0) equipamiento.pool_days = [...c.pool_days].sort((a, b) => a - b);

  const fc =
    u.threshold_hr != null || u.max_hr != null ? { thresholdHr: u.threshold_hr, maxHr: u.max_hr } : null;

  return {
    datosAlta: {
      first_name: c.first_name,
      last_name: c.last_name,
      email: decisiones.email?.trim() || c.email,
      birthdate: c.birthdate,
      gender: c.gender,
      body_weight_kg: c.body_weight_kg,
      modality: c.modality,
      intervals_icu_athlete_id: c.plataformas.includes("intervals_icu") ? c.intervals_icu_athlete_id : null,
      available_days: [...c.available_days].sort((a, b) => a - b),
      weekly_hours_target: c.weekly_hours_target,
      min_weekly_hours: c.min_weekly_hours,
      max_weekly_hours: c.max_weekly_hours,
      includes_gym: c.includes_gym,
      menstrual_cycle_tracking: c.gender === "female" && c.menstrual_cycle_tracking,
      level_natacion: decisiones.niveles.natacion,
      level_ciclismo: decisiones.niveles.ciclismo,
      level_carrera: decisiones.niveles.carrera,
    },
    piscina: c.pool_length_m,
    equipamiento: Object.keys(equipamiento).length > 0 ? equipamiento : null,
    fc,
    umbrales,
    lesiones: c.lesiones.map((l) => ({
      body_zone: l.body_zone,
      side: l.side,
      status: l.status,
      started_on: l.desde,
      resolved_on: l.status === "historica" ? l.hasta : null,
      notes: l.notas,
    })),
    anos,
    notas: notas.length > 0 ? [`Cuestionario de alta (${fechaCorta(hoyIso)})`, ...notas].join("\n") : null,
  };
}
