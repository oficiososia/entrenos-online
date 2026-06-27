/**
 * Cálculo de la ventana de tratamiento (taper + recovery) de un evento.
 *
 * Modelo basado en doctrina universal (TrainingPeaks + Friel + Bompa + Coggan
 * + Daniels + Magness + Scientific Triathlon + Pfitzinger):
 *
 *   Prioridad A: taper 7-14 días según distancia (50% volumen), recovery
 *                7-42 días según distancia, target TSB +15 a +25.
 *                Ajuste edad: +30% recovery si athlete_age >= 50.
 *
 *   Prioridad B: taper 3-7 días según distancia (30% volumen), recovery
 *                3-14 días según distancia, target TSB +5 a +15.
 *                Ajuste edad SOLO si recovery base >= 5 días.
 *
 *   Prioridad C: sin taper. Recovery 0-7 días según distancia (el cuerpo
 *                necesita recuperación física inevitable en largas).
 *
 * Función pura. Sin DB, sin IA, sin side effects.
 */

export type EventPriority = "A" | "B" | "C";

export type EventDistance =
  | "sprint"
  | "olympic"
  | "70.3"
  | "ironman"
  | "half_marathon"
  | "marathon"
  | "5k"
  | "10k"
  | "ultra"
  | "custom";

export type EventWindow = {
  /** Días pre-evento con volumen reducido. */
  taper_days: number;
  /** Fracción 0-1 del volumen "normal" durante el taper (0.5 = 50%). */
  volume_reduction: number;
  /** Días post-evento sin cargas duras. */
  recovery_days: number;
  /** Rango objetivo de TSB en el día del evento. `null` = sin objetivo. */
  target_tsb: { min: number; max: number } | null;
};

export type ComputeEventWindowInput = {
  priority: EventPriority;
  distance: EventDistance;
  /** Edad del atleta. `null` = no aplicar ajuste edad (asume <50). */
  athlete_age: number | null;
  /**
   * Parámetros de taper de la metodología activa (sembrados en
   * methodology_phase_guidance, fase de taper/afilamiento → "descarga").
   *
   * Cuando se aporta `volume_reduction` (fracción 0-1, derivada de
   * deload_volume_reduction_pct / 100), DIVERGE el taper por metodología:
   * sustituye al valor plano 0.5 (A) / 0.3 (B). Si no se aporta, el
   * comportamiento es EXACTAMENTE el de antes (valores planos por prioridad).
   *
   * No aplica a prioridad C (sin taper).
   *
   * `strategy` es informativa (p.ej. "volume_down_intensity_hold"); se propaga
   * a las etiquetas del mesociclo de taper para que el coach la vea, pero no
   * altera el cálculo numérico.
   */
  methodology_taper?: {
    volume_reduction?: number | null;
    strategy?: string | null;
  } | null;
};

/** Límites defensivos para la reducción de volumen de taper derivada de la metodología. */
const METHODOLOGY_TAPER_MIN = 0.2;
const METHODOLOGY_TAPER_MAX = 0.8;

/**
 * Resuelve la `volume_reduction` para una prioridad A/B:
 * usa el valor de la metodología (clampeado a [0.2, 0.8]) si viene y es válido;
 * si no, devuelve el valor plano de fallback (0.5 A / 0.3 B).
 */
function resolveVolumeReduction(
  fallback: number,
  methodology_taper: ComputeEventWindowInput["methodology_taper"],
): number {
  const v = methodology_taper?.volume_reduction;
  if (v == null || !Number.isFinite(v)) return fallback;
  return Math.min(METHODOLOGY_TAPER_MAX, Math.max(METHODOLOGY_TAPER_MIN, v));
}

/** Taper base (días) para prioridad A según distancia. */
const A_TAPER_DAYS: Record<EventDistance, number> = {
  sprint: 7,
  olympic: 7,
  custom: 7,
  "70.3": 10,
  half_marathon: 10,
  ironman: 14,
  marathon: 14,
  "5k": 5,
  "10k": 7,
  ultra: 14,
};

/** Recovery base (días) para prioridad A según distancia.
 *
 * NOTA importante sobre running puro vs triathlon:
 * - 70.3 / ironman: distancias triatlón con nat+bici+car combinadas → recovery más larga
 * - half_marathon / marathon: distancias RUNNING PURO → recovery más corta (literatura Pfitzinger/Daniels/Friel)
 * Aunque comparten kilómetros (21 y 42), el desgaste neuromuscular y cardiovascular
 * es menor en running puro vs un 70.3/ironman que incluye horas previas de bici.
 */
const A_RECOVERY_DAYS: Record<EventDistance, number> = {
  sprint: 7,
  olympic: 14,
  custom: 14,
  "70.3": 21,
  half_marathon: 14, // running puro 21K → 14 días (Pfitzinger/Daniels)
  ironman: 42,
  marathon: 21, // running puro 42K → 21 días (no 42)
  "5k": 3,
  "10k": 5,
  ultra: 42,
};

/** Edad umbral para aplicar ajuste de recovery prolongado (+30%). */
const AGE_THRESHOLD = 50;
const AGE_RECOVERY_FACTOR = 1.3;

/** Taper base (días) para prioridad B según distancia.
 *
 * B es "training-through" para distancias normales (taper mínimo 3 días).
 * Para distancias largas el coach DEBERÍA usar A, pero si insiste en B,
 * aplicamos taper proporcional pero menor que A. validateEventLabeling()
 * genera warning sugiriendo subir prioridad para casos sospechosos.
 */
const B_TAPER_DAYS: Record<EventDistance, number> = {
  sprint: 3,
  olympic: 3,
  custom: 3,
  "5k": 3,
  "10k": 3,
  half_marathon: 3,
  "70.3": 5,
  marathon: 5,
  ironman: 7,
  ultra: 7,
};

/** Recovery base (días) para prioridad B según distancia. */
const B_RECOVERY_DAYS: Record<EventDistance, number> = {
  sprint: 3,
  olympic: 3,
  custom: 3,
  "5k": 3,
  "10k": 3,
  half_marathon: 5,
  "70.3": 7,
  marathon: 7,
  ironman: 14,
  ultra: 14,
};

/** Recovery base (días) para prioridad C según distancia.
 *
 * C es "training race", sin taper en todas las distancias.
 * Recovery 0 para distancias cortas. Para largas el cuerpo necesita
 * recovery inevitable aunque el coach no lo "planifique" como tal.
 */
const C_RECOVERY_DAYS: Record<EventDistance, number> = {
  sprint: 0,
  olympic: 0,
  custom: 0,
  "5k": 0,
  "10k": 0,
  half_marathon: 2,
  "70.3": 5,
  marathon: 5,
  ironman: 7,
  ultra: 7,
};

export function computeEventWindow(
  input: ComputeEventWindowInput,
): EventWindow {
  const { priority, distance, athlete_age, methodology_taper } = input;

  if (priority === "C") {
    const baseRecovery = C_RECOVERY_DAYS[distance];
    // Ajuste edad SOLO si recovery base >= 5 días (no aplica a 0-2 triviales)
    const recoveryDays =
      athlete_age != null && athlete_age >= AGE_THRESHOLD && baseRecovery >= 5
        ? Math.round(baseRecovery * AGE_RECOVERY_FACTOR)
        : baseRecovery;
    return {
      taper_days: 0,
      volume_reduction: 0,
      recovery_days: recoveryDays,
      target_tsb: null,
    };
  }

  if (priority === "B") {
    const taperDays = B_TAPER_DAYS[distance];
    const baseRecovery = B_RECOVERY_DAYS[distance];
    // Ajuste edad SOLO si recovery base >= 5 días (no aplica a casos 3-días triviales)
    const recoveryDays =
      athlete_age != null && athlete_age >= AGE_THRESHOLD && baseRecovery >= 5
        ? Math.round(baseRecovery * AGE_RECOVERY_FACTOR)
        : baseRecovery;
    return {
      taper_days: taperDays,
      volume_reduction: resolveVolumeReduction(0.3, methodology_taper),
      recovery_days: recoveryDays,
      target_tsb: { min: 5, max: 15 },
    };
  }

  // Prioridad A: depende de distancia y posible ajuste de edad.
  const taperDays = A_TAPER_DAYS[distance];
  const baseRecovery = A_RECOVERY_DAYS[distance];

  const recoveryDays =
    athlete_age != null && athlete_age >= AGE_THRESHOLD
      ? Math.round(baseRecovery * AGE_RECOVERY_FACTOR)
      : baseRecovery;

  return {
    taper_days: taperDays,
    volume_reduction: resolveVolumeReduction(0.5, methodology_taper),
    recovery_days: recoveryDays,
    target_tsb: { min: 15, max: 25 },
  };
}

export type EventLabelingWarning = {
  severity: "error" | "warning" | "info";
  rule: string;
  message_es: string;
};

/**
 * Valida la combinación priority + distance para detectar etiquetados
 * sospechosos (ej: Ironman marcado como B-race).
 *
 * Devuelve array de warnings ordenado por severidad (error → warning → info).
 * Vacío si OK.
 *
 * Reglas:
 *   - A + cualquier distancia → siempre válido
 *   - B + ironman/ultra → warning (muy demandante, sugiere A)
 *   - B + 70.3/marathon → info (exigente, considera A)
 *   - B + resto → OK
 *   - C + half_marathon/70.3/marathon → warning (desgaste físico inevitable)
 *   - C + ironman/ultra → error (no recomendable, mínimo B)
 *   - C + resto → OK
 */
export function validateEventLabeling(input: {
  priority: EventPriority;
  distance: EventDistance;
}): EventLabelingWarning[] {
  const { priority, distance } = input;

  if (priority === "A") return [];

  const warnings: EventLabelingWarning[] = [];

  if (priority === "B") {
    if (distance === "ironman") {
      warnings.push({
        severity: "warning",
        rule: "B+ironman",
        message_es:
          "Un Ironman como B-race es muy demandante. Considera marcarlo A o reducir la distancia objetivo.",
      });
    } else if (distance === "ultra") {
      warnings.push({
        severity: "warning",
        rule: "B+ultra",
        message_es:
          "Un ultra como B-race es muy demandante. Considera marcarlo A o reducir la distancia objetivo.",
      });
    } else if (distance === "70.3") {
      warnings.push({
        severity: "info",
        rule: "B+70.3",
        message_es:
          "Un 70.3 como B-race es exigente. Asegúrate de que el atleta puede recuperarse rápido.",
      });
    } else if (distance === "marathon") {
      warnings.push({
        severity: "info",
        rule: "B+marathon",
        message_es:
          "Un maratón como B-race es exigente. Asegúrate de que el atleta puede recuperarse rápido.",
      });
    }
  }

  if (priority === "C") {
    if (distance === "ironman") {
      warnings.push({
        severity: "error",
        rule: "C+ironman",
        message_es:
          "Un Ironman no debería ser C-race. Mínimo B; mejor A. El cuerpo necesita ≥7 días de recuperación.",
      });
    } else if (distance === "ultra") {
      warnings.push({
        severity: "error",
        rule: "C+ultra",
        message_es:
          "Un ultra no debería ser C-race. Mínimo B; mejor A. El cuerpo necesita ≥7 días de recuperación.",
      });
    } else if (distance === "half_marathon") {
      warnings.push({
        severity: "warning",
        rule: "C+half_marathon",
        message_es:
          "Un medio maratón como C-race te dejará 2-3 días sin entrenar fuerte por desgaste físico inevitable.",
      });
    } else if (distance === "marathon") {
      warnings.push({
        severity: "warning",
        rule: "C+marathon",
        message_es:
          "Un maratón como C-race te dejará ~5 días sin entrenar fuerte por desgaste físico inevitable.",
      });
    } else if (distance === "70.3") {
      warnings.push({
        severity: "warning",
        rule: "C+70.3",
        message_es:
          "Un 70.3 como C-race te dejará ~5 días sin entrenar fuerte por desgaste físico inevitable.",
      });
    }
  }

  // Orden: error → warning → info
  const order: Record<EventLabelingWarning["severity"], number> = {
    error: 0,
    warning: 1,
    info: 2,
  };
  warnings.sort((a, b) => order[a.severity] - order[b.severity]);

  return warnings;
}
