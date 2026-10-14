/**
 * Cálculo de la ventana de tratamiento (taper + recovery) de un evento.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * DOS PREGUNTAS DISTINTAS SOBRE EL TAPER — NO son la misma, no se unifican
 * ─────────────────────────────────────────────────────────────────────────
 *
 *   (a) «¿CUÁNDO empieza el recorte fuerte de volumen?»  → `taper_days`
 *       Ventana en DÍAS pegada al evento: [evento - taper_days, evento).
 *       Es doctrina de día: 7 / 10 / 14 días según distancia (Bosquet 2007,
 *       Mujika & Padilla 2003). La leían `plan-quality-score` y
 *       `event-proximity`, retirados con los pipelines del asistente de fases
 *       (commit `b4aa91a`, 2026-08-21): a 2026-10-11 `computeEventWindow` no
 *       tiene consumidor fuera de su test.
 *
 *   (b) «¿CUÁNTAS SEMANAS dura el MESOCICLO de descarga?» → `taperWeeksForEvent`
 *       El macro es de grano SEMANAL: hay que darle un nº entero de semanas
 *       al bloque de descarga. Fuente ÚNICA del alta de plan: la llaman
 *       `lib/periodization/build-default-macro.ts` y
 *       `lib/methodologies/propose-structure.ts`.
 *
 * `taper_days` NO es `taperWeeksForEvent * 7` y no debe reconciliarse: el
 * mesociclo de descarga baja EN RAMPA (así lo hacía el `TAPER_INTENSITY` del
 * macro-pipeline retirado), así que sus primeras semanas todavía son de carga
 * apreciable; el recorte profundo del 41-60% son los últimos 10-14 días. Un
 * taper de 3 semanas y una ventana de 14 días describen la misma preparación
 * vista con dos lupas distintas, y las dos cifras son correctas.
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

// ---------------------------------------------------------------------------
// Semanas del MESOCICLO de descarga — FUENTE ÚNICA (ver cabecera, pregunta (b))
// ---------------------------------------------------------------------------

/**
 * Umbral de `taper_days` que marca el fondo de verdad (maratón / Ironman /
 * ultra). Se lee de las tablas de arriba en vez de repetir una lista de
 * distancias: si mañana se recalibra una distancia a 14 días, la regla de la
 * 3ª semana la sigue sola.
 */
const ULTRA_ENDURANCE_TAPER_DAYS = 14;

/**
 * Ventana de plan a partir de la cual una preparación de fondo se gana la 3ª
 * semana de afinamiento: ≥28 semanas implica meses de acumulación y una fatiga
 * de fondo que no se disipa en 14 días. [heuristica] el umbral exacto.
 */
const LONG_PREP_WEEKS = 28;

/** Semanas de carga que NUNCA se sacrifican para meter taper. */
const MIN_LOAD_WEEKS = 4;

/** Distancia desconocida / nula / en castellano → `custom` (genérico, 7 días). */
function normalizeDistance(
  distance: EventDistance | string | null | undefined,
): EventDistance {
  if (distance && Object.hasOwn(A_TAPER_DAYS, distance)) {
    return distance as EventDistance;
  }
  return "custom";
}

/**
 * Semanas del mesociclo de DESCARGA (taper) para un evento. **Único** cálculo
 * de semanas de taper del proyecto: lo consumen el formulario de nueva
 * periodización (`taperWeeksFor` → `buildDefaultMacro`), el wizard «Plan IA —
 * fases» (`distributeMesocycles`) y el juez de calidad (`scoreMacroStructure`).
 * Antes había tres cuentas distintas y el mismo atleta recibía un taper u otro
 * según por dónde entrase.
 *
 * Doctrina, en orden de precedencia:
 *
 *   1. **Prioridad** (Friel / ATP TrainingPeaks). C = train-through, 0 semanas:
 *      se compite entrenando. B = afilamiento corto: una carrera B no merece
 *      perder forma. A = taper completo.
 *   2. **Distancia** (tabla `A_TAPER_DAYS`/`B_TAPER_DAYS`, la misma que
 *      documenta `docs/CREAR-METODOLOGIA-cuestionario-entrenador.md` §6):
 *      5k 5d · sprint/olímpico/10k 7d · 70.3/media 10d · maratón/IM/ultra 14d.
 *      Un Ironman no afina como un 10k.
 *   3. **Ventana del plan**: una preparación de fondo ≥28 semanas se gana una
 *      3ª semana. Solo la ganan las pruebas de 14 días (maratón/IM/ultra) — un
 *      70.3 o una media NO afinan tres semanas por muy largo que sea el plan.
 *   4. **Suelo de carga**: si el taper deja menos de 4 semanas de carga, se
 *      recorta. Con ventanas imposibles cae a 0 y es el aviso
 *      `ventana_insuficiente` (plan-warnings) quien lo comunica.
 *
 * [evidencia] duración 7-14 días y recorte 41-60% manteniendo intensidad:
 * Bosquet 2007 (meta-análisis n=27), Mujika & Padilla 2003; 3 semanas en
 * maratón: Pfitzinger. [heuristica] el umbral de 28 semanas y el suelo de 4.
 *
 * @param plan_weeks Semanas totales del plan. Sin ella no se aplican ni la 3ª
 *   semana ni el suelo de carga (el llamante no tiene ventana que proteger).
 */
export function taperWeeksForEvent(input: {
  priority: EventPriority;
  distance: EventDistance | string | null | undefined;
  plan_weeks?: number | null;
  /**
   * Días de afinamiento que el ENTRENADOR fijó para esta carrera
   * (`carreras.dias_afinamiento` o la excepción de su participación, resueltos
   * por `lib/carreras/ventana-de-carrera.ts`). Con ellos manda su número
   * (redondeado a semanas, 0 = sin descarga) y solo se aplica el suelo de
   * carga; sin ellos (null/ausente), la doctrina de abajo, bit a bit.
   */
  taper_days?: number | null;
}): number {
  const { priority, plan_weeks } = input;

  // 0. Lo decidido carrera a carrera manda (decisión del dueño, 14-oct-2026).
  if (input.taper_days != null && Number.isInteger(input.taper_days) && input.taper_days >= 0) {
    let fijadas = input.taper_days === 0 ? 0 : Math.max(1, Math.ceil(input.taper_days / 7));
    if (plan_weeks != null && Number.isFinite(plan_weeks)) {
      while (fijadas > 0 && plan_weeks - fijadas < MIN_LOAD_WEEKS) fijadas--;
    }
    return fijadas;
  }

  // 1. Prioridad C: train-through, sin bloque de descarga.
  if (priority === "C") return 0;

  // 2. Distancia: la ventana en días manda, redondeada hacia arriba a semana.
  const distance = normalizeDistance(input.distance);
  const taperDays =
    priority === "B" ? B_TAPER_DAYS[distance] : A_TAPER_DAYS[distance];
  let weeks = Math.max(1, Math.ceil(taperDays / 7));

  // 3. Ventana larga + fondo de verdad → 3ª semana (solo prioridad A).
  if (
    priority === "A" &&
    taperDays >= ULTRA_ENDURANCE_TAPER_DAYS &&
    plan_weeks != null &&
    Number.isFinite(plan_weeks) &&
    plan_weeks >= LONG_PREP_WEEKS
  ) {
    weeks = 3;
  }

  // 4. Nunca a costa de la carga.
  if (plan_weeks != null && Number.isFinite(plan_weeks)) {
    while (weeks > 0 && plan_weeks - weeks < MIN_LOAD_WEEKS) weeks--;
  }

  return weeks;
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
