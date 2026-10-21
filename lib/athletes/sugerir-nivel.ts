/**
 * Sugerir el NIVEL (N1-N10) de un atleta en una disciplina a partir de su
 * umbral efectivo. Pura, sin BD.
 *
 * La «tablita» es `level_thresholds`: el Z4 de cada nivel es el umbral de
 * referencia de ese nivel (CSS en seg/100 m en natación, ritmo umbral en
 * seg/km en carrera y W/kg en ciclismo). Es la misma que usa la cascada de
 * zonas (`zones-cascade.ts`): aquí no hay una tabla nueva, las anclas llegan
 * de quien ya las lee.
 *
 * El nivel sugerido es el de la ancla MÁS CERCANA; si el umbral cae entre dos
 * anclas se devuelven las dos («N6 (entre N6 y N7)»). En natación y carrera
 * menos tiempo es mejor, así que el orden se invierte; en bici se compara en
 * W/kg: con vatios y sin peso NO se sugiere (no hay forma de pasar de W a W/kg).
 * Nunca decide nada: solo propone, el nivel lo cambia el entrenador.
 *
 * LO LLAMA: la ficha del atleta (`app/(app)/athletes/[id]/page.tsx` →
 * `AthleteLevelSelect`).
 */

export type DisciplinaSugerible = "natacion" | "ciclismo" | "carrera";

/** Una ancla de la tabla: el Z4 del nivel `n`. */
export interface AnclaDeNivel {
  n: number;
  /** Natación y carrera: seg por 100 m / por km. */
  z4PaceSeconds: number | null;
  /** Ciclismo: W/kg. */
  z4CyclingDecimal: number | null;
}

/** El umbral efectivo del atleta, en lo que haya. */
export interface UmbralParaSugerir {
  /** CSS (seg/100 m) o ritmo umbral (seg/km). */
  paceSeconds?: number | null;
  /** Bici en W/kg, si ya viene calculado. */
  cyclingWkg?: number | null;
  /** Bici en vatios (el FTP). */
  cyclingWatts?: number | null;
  bodyWeightKg?: number | null;
}

export type MotivoSinSugerencia = "sin-umbral" | "sin-peso" | "sin-tabla";

export type SugerenciaDeNivel =
  | {
      ok: true;
      /** El nivel de la ancla más cercana. */
      n: number;
      /** Las dos anclas entre las que cae; `null` si coincide o queda fuera. */
      entre: [number, number] | null;
    }
  | { ok: false; motivo: MotivoSinSugerencia };

function positivo(v: number | null | undefined): number | null {
  return v != null && Number.isFinite(v) && v > 0 ? v : null;
}

/**
 * `sugerirNivel("carrera", { paceSeconds: 215 }, anclas)` → N6, entre N6 y N7.
 */
export function sugerirNivel(
  disciplina: DisciplinaSugerible,
  umbral: UmbralParaSugerir,
  anclas: ReadonlyArray<AnclaDeNivel>,
): SugerenciaDeNivel {
  const esBici = disciplina === "ciclismo";

  // El valor del atleta, en la moneda de la tabla.
  let valor: number | null;
  if (esBici) {
    const wkg = positivo(umbral.cyclingWkg);
    const watts = positivo(umbral.cyclingWatts);
    const peso = positivo(umbral.bodyWeightKg);
    valor = wkg ?? (watts != null && peso != null ? watts / peso : null);
    if (valor == null) {
      return { ok: false, motivo: watts != null ? "sin-peso" : "sin-umbral" };
    }
  } else {
    valor = positivo(umbral.paceSeconds);
    if (valor == null) return { ok: false, motivo: "sin-umbral" };
  }

  // Anclas con dato, por nivel. `puntos`: mayor = mejor (en ritmo se invierte).
  const puntos = anclas
    .map((a) => {
      const crudo = esBici ? a.z4CyclingDecimal : a.z4PaceSeconds;
      const v = positivo(crudo == null ? null : Number(crudo));
      return v == null ? null : { n: a.n, puntos: esBici ? v : -v };
    })
    .filter((p): p is { n: number; puntos: number } => p != null)
    .sort((a, b) => a.n - b.n);
  if (puntos.length === 0) return { ok: false, motivo: "sin-tabla" };

  const mio = esBici ? valor : -valor;

  // Más cercana; en empate, el nivel más bajo (la sugerencia prudente).
  let mejor = puntos[0];
  for (const p of puntos) {
    if (Math.abs(p.puntos - mio) < Math.abs(mejor.puntos - mio)) mejor = p;
  }

  // Entre qué dos anclas cae (consecutivas por nivel).
  let entre: [number, number] | null = null;
  for (let i = 0; i < puntos.length - 1; i++) {
    const bajo = puntos[i];
    const alto = puntos[i + 1];
    if (mio > bajo.puntos && mio < alto.puntos) {
      entre = [bajo.n, alto.n];
      break;
    }
  }

  return { ok: true, n: mejor.n, entre };
}

/**
 * Lo que la ficha enseña junto al nivel: nada si la sugerencia coincide con el
 * nivel actual; «sin peso» solo en bici (el entrenador debe saber por qué falta).
 */
export type SugerenciaParaFicha =
  | { n: number; entre: [number, number] | null }
  | { sinPeso: true }
  | null;

export function sugerenciaParaFicha(
  sugerencia: SugerenciaDeNivel,
  nivelActual: number | null,
): SugerenciaParaFicha {
  if (!sugerencia.ok) {
    return sugerencia.motivo === "sin-peso" ? { sinPeso: true } : null;
  }
  if (sugerencia.n === nivelActual) return null;
  return { n: sugerencia.n, entre: sugerencia.entre };
}

/** «N6 (entre N6 y N7)» o «N6». */
export function textoDeSugerencia(s: { n: number; entre: [number, number] | null }): string {
  return s.entre ? `N${s.n} (entre N${s.entre[0]} y N${s.entre[1]})` : `N${s.n}`;
}
