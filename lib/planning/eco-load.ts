/**
 * eco-load.ts — Carga ECO semanal multidisciplina (Cejuela & Esteve-Lanao 2011).
 *
 * Funciones PURAS (sin DB ni red) que agregan la carga ECO de una semana
 * completa, desglosada por disciplina y por zona. Amplía las primitivas de
 * zone-distribution.ts para el nivel de semana / comparativa ECO-vs-horas.
 *
 * El modelo ECO pondera la carga REAL de estrés fisiológico distinto al reparto
 * de horas: 1h carrera (factor 1.0) equivale a 2h ciclismo (factor 0.5). Esto
 * hace que una semana con mucha bici y poca carrera tenga un reparto de horas
 * muy diferente al reparto de ECO — algo que estas funciones evidencian.
 *
 * Referencia: ver scripts/cejuela-doc.md + lib/planning/zone-distribution.ts.
 */

import {
  zoneDistributionFromStructure,
  zoneSecondsScaled,
  ecoLoad,
} from "@/lib/planning/zone-distribution"
import { ECO_DISCIPLINE_FACTOR, ECO_ZONE_VALUE } from "@/lib/planning/doctrina-carga"
import type { WorkoutStructure } from "@/lib/workouts/structure"

/* -------------------------------------------------------------------------- */
/* Tipos públicos                                                               */
/* -------------------------------------------------------------------------- */

/** Entrada de una sesión para el cálculo ECO semanal. */
export interface EcoSession {
  /** Estructura parseable del entreno. Puede ser null (se ignora). */
  structure: WorkoutStructure | null | undefined
  /** Código de disciplina: "carrera" | "natacion" | "ciclismo" | "gimnasio" */
  disciplineCode: string | null | undefined
  /** Zona de fallback para pasos sin zona explícita (opcional). */
  fallbackZone?: string | null
  /**
   * Duración REAL planificada de la sesión (segundos). Si se proporciona, el
   * tiempo-en-zona se reparte sobre esta duración (corrige el sesgo de la
   * natación, modelada por metros sin `duration_s`). Si se omite, se usa la
   * duración intrínseca de la estructura.
   */
  plannedDurationSeconds?: number | null
}

/* -------------------------------------------------------------------------- */
/* Helpers internos                                                            */
/* -------------------------------------------------------------------------- */

/** Segundos por zona de una sesión, escalados a su duración real si se da. */
function sessionZoneSeconds(session: EcoSession): Record<string, number> {
  const dist = zoneDistributionFromStructure(session.structure, session.fallbackZone)
  if (session.plannedDurationSeconds != null && session.plannedDurationSeconds > 0) {
    return zoneSecondsScaled(dist, session.plannedDurationSeconds)
  }
  return dist.bySeconds
}

/** Segundos totales de una sesión (duración real si se da, si no la intrínseca). */
function sessionTotalSeconds(session: EcoSession): number {
  if (session.plannedDurationSeconds != null && session.plannedDurationSeconds > 0) {
    return session.plannedDurationSeconds
  }
  return zoneDistributionFromStructure(session.structure, session.fallbackZone).totalSeconds
}

/** ECO a partir de un reparto de segundos por zona + factor de disciplina. */
function ecoFromZoneSeconds(
  zoneSeconds: Record<string, number>,
  disciplineCode: string | null | undefined,
): number {
  const factor = ECO_DISCIPLINE_FACTOR[disciplineCode ?? ""] ?? 1.0
  let eco = 0
  for (const [zone, seconds] of Object.entries(zoneSeconds)) {
    eco += (seconds / 60) * (ECO_ZONE_VALUE[zone] ?? 0) * factor
  }
  return Math.round(eco)
}

/** Resultado agregado de la carga ECO de una semana. */
export interface WeeklyEcoResult {
  /** ECO total de la semana (suma de todas las sesiones). */
  totalEco: number
  /** ECO por código de disciplina. */
  byDiscipline: Record<string, number>
  /** ECO por zona (aplicando factor de disciplina a cada zona). */
  byZone: Record<string, number>
}

/** Resultado de la comparativa ECO vs horas por disciplina. */
export interface EcoVsHoursResult {
  /** Reparto porcentual de HORAS por disciplina (0–100). */
  hourShare: Record<string, number>
  /** Reparto porcentual de CARGA ECO por disciplina (0–100). */
  ecoShare: Record<string, number>
  /** ECO absoluto por disciplina. */
  ecoByDiscipline: Record<string, number>
  /** Segundos totales por disciplina. */
  secondsByDiscipline: Record<string, number>
}

/* -------------------------------------------------------------------------- */
/* Funciones públicas                                                           */
/* -------------------------------------------------------------------------- */

/**
 * Helper: carga ECO de una sesión individual.
 *
 * Computa la distribución de tiempo-en-zona y la multiplica por el valor de
 * zona y el factor de disciplina.
 *
 * @returns ECO de la sesión (entero redondeado), o 0 si la estructura es nula.
 */
export function ecoForStructure(
  structure: WorkoutStructure | null | undefined,
  disciplineCode: string | null | undefined,
  fallbackZone?: string | null,
): number {
  if (!structure) return 0
  const dist = zoneDistributionFromStructure(structure, fallbackZone)
  return ecoLoad(dist, disciplineCode)
}

/**
 * Carga ECO total de una semana de entrenamiento.
 *
 * Agrega las sesiones proporcionadas y devuelve el ECO total, por disciplina y
 * por zona. Las sesiones con estructura nula se ignoran (aportan 0 a todo).
 *
 * @param sessions Array de sesiones de la semana.
 * @returns { totalEco, byDiscipline, byZone }
 */
export function weeklyEcoLoad(sessions: EcoSession[]): WeeklyEcoResult {
  const byDiscipline: Record<string, number> = {}
  const byZone: Record<string, number> = {}
  let totalEco = 0

  for (const session of sessions) {
    const discipline = session.disciplineCode ?? "unknown"
    const zoneSeconds = sessionZoneSeconds(session)

    // ECO total de esta sesión
    const sessionEco = ecoFromZoneSeconds(zoneSeconds, session.disciplineCode)
    byDiscipline[discipline] = (byDiscipline[discipline] ?? 0) + sessionEco
    totalEco += sessionEco

    // Desglose por zona: aplicamos factor de disciplina a cada zona
    const factor = ECO_DISCIPLINE_FACTOR[discipline] ?? 1.0
    for (const [zone, seconds] of Object.entries(zoneSeconds)) {
      const zoneEcoValue = (seconds / 60) * (ECO_ZONE_VALUE[zone] ?? 0) * factor
      byZone[zone] = (byZone[zone] ?? 0) + zoneEcoValue
    }
  }

  // Redondear byZone a enteros
  const byZoneRounded: Record<string, number> = {}
  for (const [zone, val] of Object.entries(byZone)) {
    byZoneRounded[zone] = Math.round(val)
  }

  return { totalEco, byDiscipline, byZone: byZoneRounded }
}

/**
 * Porcentaje de carga ECO por disciplina (0–100).
 *
 * El reparto por ECO difiere del reparto por horas porque la disciplina importa:
 * 1h carrera pesa el doble que 1h en bici. Esta función hace explícita esa
 * ponderación para mostrarla en el dashboard del entrenador.
 *
 * @param byDiscipline Record de ECO absoluto por disciplina (de weeklyEcoLoad).
 * @returns Record<string, number> con el % de ECO por disciplina (suma ≈ 100).
 */
export function ecoDisciplineShare(
  byDiscipline: Record<string, number>,
): Record<string, number> {
  const total = Object.values(byDiscipline).reduce((a, b) => a + b, 0)
  if (total <= 0) return {}
  const share: Record<string, number> = {}
  for (const [disc, eco] of Object.entries(byDiscipline)) {
    share[disc] = (eco / total) * 100
  }
  return share
}

/* -------------------------------------------------------------------------- */
/* ECO planificado desde % de zona + horas por disciplina                      */
/* -------------------------------------------------------------------------- */

/** Resultado de plannedEcoFromZonePct. */
export interface PlannedEcoResult {
  /** ECO total estimado de la semana (entero). */
  totalEco: number;
  /** ECO por codigo de disciplina (entero por disciplina). */
  byDiscipline: Record<string, number>;
  /**
   * ECO por zona, SIN factor de disciplina (zona pura ponderada por horas).
   * Util para comprender el peso de cada zona independientemente de la
   * disciplina.  Se redondea al entero mas cercano.
   */
  byZone: Record<string, number>;
}

/**
 * ECO planificado desde porcentajes de zona y horas por disciplina.
 *
 * Permite estimar la carga ECO de un mesociclo/semana cuando solo se conocen
 * las horas totales por disciplina y el reparto de zonas deseado (TID objetivo),
 * sin tener una estructura concreta de entreno.
 *
 * Coherente con `ecoFromZoneSeconds`: mismas constantes ECO_ZONE_VALUE y
 * ECO_DISCIPLINE_FACTOR, misma formula de calculo. El reparto de zonas
 * (zonePct) es DISCIPLINE-AGNOSTICO: se aplica identico a todas las disciplinas.
 *
 * Ejemplo tipico: fase base cejuela (Z1 18%, Z2 70%, Z3 7%, Z4 3%, Z5 2%) con
 * un triatlon M → 8h bici + 3h carrera + 4h natacion.
 *
 * Formula por cada disciplina `d` y zona `z`:
 *   segundos_zona = hoursByDisciplineSeconds[d] * zonePct[z] / 100
 *   aporte_eco    = (segundos_zona / 60) * ECO_ZONE_VALUE[z] * ECO_DISCIPLINE_FACTOR[d]
 *
 * @param hoursByDisciplineSeconds  Segundos totales por codigo de disciplina
 *                                  (p.ej. { carrera: 10800, ciclismo: 28800 }).
 * @param zonePct                   % de tiempo por zona, sumando 100 aprox.
 *                                  (p.ej. { Z1: 18, Z2: 70, Z3: 7, Z4: 3, Z5: 2 }).
 * @returns { totalEco, byDiscipline, byZone }
 */
export function plannedEcoFromZonePct(
  hoursByDisciplineSeconds: Record<string, number>,
  zonePct: Record<string, number>,
): PlannedEcoResult {
  const byDiscipline: Record<string, number> = {};
  const byZoneRaw: Record<string, number> = {};
  let totalEco = 0;

  for (const [discipline, totalSeconds] of Object.entries(hoursByDisciplineSeconds)) {
    if (!totalSeconds || totalSeconds <= 0) continue;
    const factor = ECO_DISCIPLINE_FACTOR[discipline] ?? 1.0;
    let discEco = 0;

    for (const [zone, pct] of Object.entries(zonePct)) {
      if (!pct || pct <= 0) continue;
      const zoneValue = ECO_ZONE_VALUE[zone] ?? 0;
      if (zoneValue === 0) continue;

      const zoneSeconds = totalSeconds * (pct / 100);
      const contribution = (zoneSeconds / 60) * zoneValue * factor;
      discEco += contribution;

      // byZone: aporte sin factor de disciplina (zona pura × minutos)
      const zonePureContrib = (zoneSeconds / 60) * zoneValue;
      byZoneRaw[zone] = (byZoneRaw[zone] ?? 0) + zonePureContrib;
    }

    byDiscipline[discipline] = Math.round(discEco);
    totalEco += discEco;
  }

  const byZone: Record<string, number> = {};
  for (const [zone, val] of Object.entries(byZoneRaw)) {
    byZone[zone] = Math.round(val);
  }

  return { totalEco: Math.round(totalEco), byDiscipline, byZone };
}

/**
 * Contraste ECO vs. horas por disciplina.
 *
 * Computa en paralelo el reparto de HORAS y el reparto de CARGA ECO por
 * disciplina, evidenciando que el ECO pondera distinto:
 * - Por horas: 3h bici domina sobre 1h carrera (75% bici / 25% carrera).
 * - Por ECO: 3h bici × 0.5 = X, 1h carrera × 1.0 = Y → los pesos se invierten.
 *
 * @param sessions Array de sesiones de la semana.
 * @returns { hourShare, ecoShare, ecoByDiscipline, secondsByDiscipline }
 */
export function compareEcoVsHours(sessions: EcoSession[]): EcoVsHoursResult {
  const secondsByDiscipline: Record<string, number> = {}
  const ecoByDiscipline: Record<string, number> = {}

  for (const session of sessions) {
    const discipline = session.disciplineCode ?? "unknown"

    // Horas: duración real de la sesión (o la intrínseca de la estructura)
    secondsByDiscipline[discipline] =
      (secondsByDiscipline[discipline] ?? 0) + sessionTotalSeconds(session)

    // ECO de esta sesión
    const sessionEco = ecoFromZoneSeconds(sessionZoneSeconds(session), session.disciplineCode)
    ecoByDiscipline[discipline] = (ecoByDiscipline[discipline] ?? 0) + sessionEco
  }

  // Calcular repartos porcentuales
  const totalSeconds = Object.values(secondsByDiscipline).reduce((a, b) => a + b, 0)
  const totalEco = Object.values(ecoByDiscipline).reduce((a, b) => a + b, 0)

  const hourShare: Record<string, number> = {}
  const ecoShare: Record<string, number> = {}

  if (totalSeconds > 0) {
    for (const [disc, seconds] of Object.entries(secondsByDiscipline)) {
      hourShare[disc] = (seconds / totalSeconds) * 100
    }
  }

  if (totalEco > 0) {
    for (const [disc, eco] of Object.entries(ecoByDiscipline)) {
      ecoShare[disc] = (eco / totalEco) * 100
    }
  }

  return { hourShare, ecoShare, ecoByDiscipline, secondsByDiscipline }
}
