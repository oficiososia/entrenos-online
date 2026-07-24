/**
 * Validación de proximidad entre eventos del atleta.
 *
 * Reglas aplicadas (doctrina universal):
 *   1. Mismo día (cualquier prioridad >= B): error "same_day_events".
 *   2. 2 A-races: mínimo 42 días entre ellas → error "two_a_races_too_close".
 *   3. B antes de A: mínimo 14 días entre fin de B (B.date + recovery_days)
 *      e inicio de taper A (A.date - taper_days) → warning
 *      "b_too_close_to_a_taper". Se usa `taper_days` (ventana en DÍAS del
 *      recorte fuerte), NO las semanas del mesociclo de descarga
 *      (`taperWeeksForEvent`): son dos preguntas distintas y ambas correctas
 *      — ver la cabecera de event-windows.ts. Una B a 3 semanas de la A puede
 *      caer dentro del mesociclo de descarga y aun así ser legítima; lo que
 *      no puede es comerse los últimos 14 días.
 *   4. C el mismo día de evento mayor: info "c_same_day_as_major".
 *
 * Las C nunca generan error/warning de proximidad (excepto info "mismo día").
 *
 * Función pura. Ordena la salida: error > warning > info.
 */

import type { EventDistance, EventPriority } from "./event-windows";

export type EventInput = {
  id: string | number;
  /** Fecha del evento en formato ISO YYYY-MM-DD. */
  date: string;
  priority: EventPriority;
  distance: EventDistance;
  athlete_age?: number | null;
};

export type ProximityWarning = {
  level: "error" | "warning" | "info";
  rule:
    | "same_day_events"
    | "two_a_races_too_close"
    | "b_too_close_to_a_taper"
    | "c_same_day_as_major";
  message_es: string;
  events: Array<string | number>;
  days_between?: number;
  min_required_days?: number;
};

/** Mínimo días entre dos A-races consecutivas (recovery 2 sem + rebuild 4 sem). */
const MIN_DAYS_BETWEEN_A = 42;

/** Mínimo días entre fin de B y inicio de taper A. */
const MIN_DAYS_B_BEFORE_A_TAPER = 14;

/**
 * Parsea YYYY-MM-DD a tupla [year, month, day] sin usar Date() para evitar
 * problemas de timezone. Throws si el formato no es válido.
 */
function parseISODate(iso: string): [number, number, number] {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) {
    throw new Error(
      `Fecha inválida: "${iso}". Formato esperado: YYYY-MM-DD.`,
    );
  }
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  return [year, month, day];
}

/**
 * Días entre dos fechas YYYY-MM-DD (b - a). Positivo si b > a.
 * Usa Date con UTC para evitar saltos por DST/timezone.
 */
function daysBetween(a: string, b: string): number {
  const [ay, am, ad] = parseISODate(a);
  const [by, bm, bd] = parseISODate(b);
  const aMs = Date.UTC(ay, am - 1, ad);
  const bMs = Date.UTC(by, bm - 1, bd);
  const MS_PER_DAY = 86400000;
  return Math.round((bMs - aMs) / MS_PER_DAY);
}

/** Prioridad ordinal para ordenar y comparar gravedad. */
function priorityRank(p: EventPriority): number {
  return p === "A" ? 3 : p === "B" ? 2 : 1;
}

function levelRank(l: ProximityWarning["level"]): number {
  return l === "error" ? 0 : l === "warning" ? 1 : 2;
}

export function validateEventProximity(
  events: EventInput[],
): ProximityWarning[] {
  if (events.length <= 1) return [];

  // Ordenamos por fecha ascendente para iterar pares cronológicos.
  // Comparator: negativo si a < b. daysBetween(b, a) = a - b, negativo si a < b.
  const sorted = [...events].sort((a, b) => daysBetween(b.date, a.date));

  const warnings: ProximityWarning[] = [];

  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      const e1 = sorted[i]!;
      const e2 = sorted[j]!;
      const delta = daysBetween(e1.date, e2.date); // >= 0

      // Regla 1 + 4: mismo día.
      if (delta === 0) {
        // Si alguno es C y el otro >= B, es info (C el mismo día de evento mayor).
        const ranks = [priorityRank(e1.priority), priorityRank(e2.priority)];
        const hasC = e1.priority === "C" || e2.priority === "C";
        const hasMajor = ranks.some((r) => r >= 2);

        if (hasC && hasMajor) {
          warnings.push({
            level: "info",
            rule: "c_same_day_as_major",
            message_es:
              "Evento C el mismo día que un evento mayor; sin conflicto pero considera mover el C.",
            events: [e1.id, e2.id],
            days_between: 0,
          });
        } else {
          warnings.push({
            level: "error",
            rule: "same_day_events",
            message_es:
              "Dos eventos están programados el mismo día; no es posible competir en ambos.",
            events: [e1.id, e2.id],
            days_between: 0,
          });
        }
        continue;
      }

      // Regla 2: dos A-races demasiado cerca.
      if (e1.priority === "A" && e2.priority === "A") {
        if (delta < MIN_DAYS_BETWEEN_A) {
          warnings.push({
            level: "error",
            rule: "two_a_races_too_close",
            message_es: `Dos carreras A muy cerca (solo ${delta} días); recomendado mínimo ${MIN_DAYS_BETWEEN_A} días (2 sem recovery + 4 sem rebuild).`,
            events: [e1.id, e2.id],
            days_between: delta,
            min_required_days: MIN_DAYS_BETWEEN_A,
          });
        }
        continue;
      }

      // Regla 3: B antes de A con poco margen.
      // Convención: <14 días entre fechas B→A genera warning. El umbral cubre
      // de forma agregada el fin del mini-recovery de la B (3d) más el inicio
      // del taper de la A; no descomponemos para evitar boundaries ambiguos.
      if (e1.priority === "B" && e2.priority === "A") {
        if (delta < MIN_DAYS_B_BEFORE_A_TAPER) {
          warnings.push({
            level: "warning",
            rule: "b_too_close_to_a_taper",
            message_es: `Evento B muy próximo al taper de la A (solo ${delta} días entre ambos); recomendado mínimo ${MIN_DAYS_B_BEFORE_A_TAPER} días.`,
            events: [e1.id, e2.id],
            days_between: delta,
            min_required_days: MIN_DAYS_B_BEFORE_A_TAPER,
          });
        }
        continue;
      }
      // Resto de combinaciones (A→B, C→*, *→C distintos días): sin regla.
    }
  }

  // Orden: errores primero, luego warnings, luego info.
  // Dentro del mismo nivel, mantener orden cronológico (estable).
  return warnings.sort((a, b) => levelRank(a.level) - levelRank(b.level));
}
