/**
 * Cálculo TSS inverso al estilo TrainingPeaks ATP.
 *
 * Dado un atleta con CTL actual y un CTL objetivo a alcanzar en `weeks_total`
 * semanas, devuelve el TSS semanal/diario promedio necesario y verifica si el
 * ramp rate resultante es seguro.
 *
 * Modelo (Friel / TrainingPeaks):
 *   - CTL = TSS diario suavizado a 42 días (EWMA).
 *   - ramp_rate (TSS/día/sem) = pendiente con la que sube el CTL semana a semana.
 *   - Para llevar CTL_actual → CTL_objetivo en `weeks_total` semanas:
 *
 *       delta_ctl   = ctl_objetivo - ctl_actual
 *       ramp_rate   = delta_ctl / weeks_total          [TSS/día/sem]
 *
 *   - El TSS diario promedio que produce ese CTL al final del periodo se
 *     aproxima como ctl_objetivo (en régimen permanente):
 *
 *       tss_diario_promedio = ctl_objetivo
 *       tss_semanal_promedio = tss_diario_promedio * 7
 *
 *   - La amortización (default 0.5) añade un colchón para semanas de deload:
 *     en las semanas de carga real hay que apuntar un poco más alto para
 *     compensar el TSS perdido en las REC. El factor se aplica como:
 *
 *       tss_semanal_promedio *= (1 + amortizacion * 0.1)
 *
 *     Por defecto (0.5) añade ~5% de buffer, equivalente a una semana de
 *     deload cada 4 con intensidad media 0.5.
 *
 * Reglas de seguridad (Friel):
 *   - ramp <= 5 TSS/día/sem: seguro principiante
 *   - ramp <= 7 TSS/día/sem: seguro experimentado (umbral por defecto)
 *   - ramp >  8 TSS/día/sem: warning (riesgo overreaching)
 *
 * Sin imports de servidor — reutilizable en cliente y servidor.
 */

export type TssInverseInput = {
  /** CTL (fitness Friel) actual del atleta. */
  ctl_actual: number;
  /** CTL deseado al final del macrociclo. */
  ctl_objetivo: number;
  /** Total de semanas del macrociclo. */
  weeks_total: number;
  /** Factor amortización TP. Default 0.5 (≈5% buffer). */
  amortizacion?: number;
};

export type TssInverseOutput = {
  /** TSS objetivo promedio por semana (ya con amortización aplicada). */
  tss_semanal_promedio: number;
  /** TSS objetivo diario promedio. */
  tss_diario_promedio: number;
  /** Delta CTL/sem esperado (TSS/día/sem). */
  ramp_rate_diario: number;
  /** true si el ramp rate está dentro del límite seguro experimentado (≤ 7). */
  is_safe: boolean;
  /** Mensaje si ramp > 8 TSS/día/sem o si hay alguna circunstancia atípica. */
  warning?: string;
};

const SAFE_RAMP_THRESHOLD = 7;
const WARNING_RAMP_THRESHOLD = 8;

/**
 * Calcula el TSS semanal necesario para llegar de ctl_actual a ctl_objetivo
 * en weeks_total semanas.
 */
export function computeTssInverse(
  input: TssInverseInput,
): TssInverseOutput {
  const {
    ctl_actual,
    ctl_objetivo,
    weeks_total,
    amortizacion = 0.5,
  } = input;

  if (!Number.isFinite(ctl_actual) || ctl_actual < 0) {
    throw new Error(
      `ctl_actual debe ser un número finito no negativo (recibido: ${ctl_actual}).`,
    );
  }
  if (!Number.isFinite(ctl_objetivo) || ctl_objetivo < 0) {
    throw new Error(
      `ctl_objetivo debe ser un número finito no negativo (recibido: ${ctl_objetivo}).`,
    );
  }
  if (!Number.isFinite(weeks_total)) {
    throw new Error("weeks_total debe ser un número finito.");
  }
  if (weeks_total <= 0) {
    throw new Error(
      `weeks_total debe ser > 0 (recibido: ${weeks_total}). Sin semanas no hay plan que calcular.`,
    );
  }
  if (!Number.isFinite(amortizacion) || amortizacion < 0) {
    throw new Error(
      `amortizacion debe ser un número finito no negativo (recibido: ${amortizacion}).`,
    );
  }

  // Decisión: ctl_objetivo < ctl_actual NO es error.
  // Modela una fase de detraining (offseason) y produce ramp negativo.
  // El TSS semanal en ese caso es el necesario para sostener el CTL objetivo,
  // que es menor — el atleta entrena menos y el CTL baja "solo".
  const deltaCtl = ctl_objetivo - ctl_actual;
  const rampRateDiario = deltaCtl / weeks_total;

  const tssDiarioPromedio = ctl_objetivo;
  const tssSemanalBase = tssDiarioPromedio * 7;
  const tssSemanalPromedio = tssSemanalBase * (1 + amortizacion * 0.1);

  const absRamp = Math.abs(rampRateDiario);
  const isSafe = absRamp <= SAFE_RAMP_THRESHOLD;

  let warning: string | undefined;
  if (absRamp > WARNING_RAMP_THRESHOLD) {
    warning =
      rampRateDiario > 0
        ? `Ramp rate ${rampRateDiario.toFixed(2)} TSS/día/sem supera el umbral seguro (8). Riesgo de overreaching — considere extender el macrociclo o reducir el CTL objetivo.`
        : `Ramp rate ${rampRateDiario.toFixed(2)} TSS/día/sem (detraining muy agresivo). Considere extender el macrociclo para una bajada gradual.`;
  } else if (rampRateDiario < 0) {
    warning = `Ramp rate negativo (${rampRateDiario.toFixed(2)} TSS/día/sem): plan de detraining / offseason.`;
  }

  return {
    tss_semanal_promedio: tssSemanalPromedio,
    tss_diario_promedio: tssDiarioPromedio,
    ramp_rate_diario: rampRateDiario,
    is_safe: isSafe,
    warning,
  };
}
