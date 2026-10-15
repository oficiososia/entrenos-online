/**
 * Lógica PURA de sincronización umbral↔fisiología (Hallazgo #8, Review 2.0 —
 * docs: `mem_search("Review 2.0 dia a dia")` en engram).
 *
 * Dos tablas guardaban el MISMO concepto — el umbral fisiológico del atleta —
 * con propósitos distintos y SIN sincronizar entre sí:
 *   - `athlete_thresholds` (una fila por disciplina) — alimenta las zonas
 *     Z1-Z8 (`lib/zones.ts` vía `lib/athletes/zones-queries.ts`). Ciclismo en
 *     W/kg (relativo al peso, coherente con `zone_definitions.pct_*`).
 *   - `athlete_physiology` (una fila por atleta) — alimenta TSS/PMC
 *     (`lib/strava/metrics.ts` vía `lib/strava/metrics-sql.ts`). Ciclismo en
 *     vatios ABSOLUTOS (Strava reporta potencia normalizada en W, no W/kg).
 *
 * Natación/carrera son la MISMA cantidad física (segundos de ritmo) en ambas
 * tablas — un único valor se copia a las dos columnas sin conversión. Ciclismo
 * necesita el peso del atleta (`athletes.body_weight_kg`) para traducir
 * W/kg ↔ W absolutos.
 *
 * Este módulo NO toca DB ni importa nada de servidor/cliente — es un módulo
 * plano importable desde Server Components, Client Components y Server
 * Actions por igual (mismo patrón que `lib/periodization/validation-queue.ts`,
 * fix P0 commit 6c3e2a8: los helpers puros NUNCA deben vivir dentro de un
 * fichero "use client", porque Next.js trata TODOS sus exports como
 * client-reference y una llamada desde un Server Component revienta en
 * runtime aunque `tsc --noEmit` no lo detecte).
 *
 * La action `upsertAthleteThreshold` (`app/(app)/athletes/actions.ts`) usa
 * `buildPhysiologyMirror` para saber qué escribir en `athlete_physiology` a
 * la vez que escribe `athlete_thresholds` — así UNA sola escritura del coach
 * alimenta a los DOS consumidores.
 */

export type ThresholdDisciplineCode = "natacion" | "ciclismo" | "carrera";

export interface ThresholdMirrorInput {
  code: ThresholdDisciplineCode;
  /** Natación (seg/100m) o carrera (seg/km). Null si no aplica / no informado. */
  thresholdPaceSeconds: number | null;
  /** Ciclismo — FTP en W/kg. Null si no aplica / no informado. */
  thresholdCyclingDecimal: number | null;
  /**
   * Ciclismo — FTP en vatios absolutos, INDEPENDIENTE de
   * `thresholdCyclingDecimal` (el coach puede introducirlo directamente, p.ej.
   * de un test de potencia real). Si es null, se deriva de
   * `thresholdCyclingDecimal × bodyWeightKg` cuando el peso es conocido.
   */
  cyclingWatts: number | null;
  /** Peso del atleta (`athletes.body_weight_kg`) — solo relevante en ciclismo. */
  bodyWeightKg: number | null;
}

/** Parche a aplicar sobre `athlete_physiology` (solo las claves relevantes a la disciplina guardada). */
export type PhysiologyMirrorPatch = Partial<{
  css_swim_s_per_100m: number | null;
  threshold_pace_s_per_km: number | null;
  ftp_watts: number | null;
}>;

/** W/kg × peso(kg) → vatios absolutos (redondeado). Null si falta cualquiera de los dos o no son positivos. */
export function deriveCyclingWatts(
  wkg: number | null,
  bodyWeightKg: number | null,
): number | null {
  if (wkg == null || !Number.isFinite(wkg) || wkg <= 0) return null;
  if (
    bodyWeightKg == null ||
    !Number.isFinite(bodyWeightKg) ||
    bodyWeightKg <= 0
  ) {
    return null;
  }
  return Math.round(wkg * bodyWeightKg);
}

/** Vatios absolutos ÷ peso(kg) → W/kg (2 decimales, coherente con `formatCyclingPower`). */
export function deriveCyclingWkg(
  watts: number | null,
  bodyWeightKg: number | null,
): number | null {
  if (watts == null || !Number.isFinite(watts) || watts <= 0) return null;
  if (
    bodyWeightKg == null ||
    !Number.isFinite(bodyWeightKg) ||
    bodyWeightKg <= 0
  ) {
    return null;
  }
  return Math.round((watts / bodyWeightKg) * 100) / 100;
}

/**
 * Dado el umbral que el coach acaba de guardar para UNA disciplina, calcula
 * el parche a aplicar en `athlete_physiology` para que TSS/PMC vean el mismo
 * valor sin que el coach tenga que rellenarlo dos veces.
 */
export function buildPhysiologyMirror(
  input: ThresholdMirrorInput,
): PhysiologyMirrorPatch {
  switch (input.code) {
    case "natacion":
      return { css_swim_s_per_100m: input.thresholdPaceSeconds };
    case "carrera":
      return { threshold_pace_s_per_km: input.thresholdPaceSeconds };
    case "ciclismo": {
      const watts =
        input.cyclingWatts ??
        deriveCyclingWatts(input.thresholdCyclingDecimal, input.bodyWeightKg);
      return { ftp_watts: watts };
    }
    default:
      return {};
  }
}

/**
 * Al DESCARTAR una propuesta del atleta: ¿hay que devolver `athlete_physiology`
 * al umbral del entrenador?
 *
 * Solo si el valor que hay en physiology ES el que el atleta propuso —o sea,
 * lo escribió él, no el espejo—. Pasa con los datos de antes de 2026-10-11,
 * cuando la app del atleta escribía physiology directamente: en f9c8… el TSS
 * salía de 193 W y 3:40/km que el entrenador nunca adoptó. Descartar la
 * propuesta y dejar ese valor en physiology sería seguir midiendo la carga con
 * un umbral que el entrenador acaba de rechazar.
 *
 * Devuelve el parche (el valor del entrenador, o `null` si no tiene umbral
 * propio para esa disciplina: el nivel es un ancla de zonas, no una medición
 * con la que calcular TSS) o `null` si physiology no lleva el valor propuesto
 * —un FTP en vatios que el entrenador tecleó a mano no se toca—.
 */
export function physiologyTrasDescartar(input: {
  code: ThresholdDisciplineCode;
  propuesta: { paceSeconds: number | null; cyclingDecimal: number | null };
  physiology: {
    cssSwimSPer100m: number | null;
    thresholdPaceSPerKm: number | null;
    ftpWatts: number | null;
  };
  umbralDelEntrenador: {
    paceSeconds: number | null;
    cyclingDecimal: number | null;
  } | null;
  bodyWeightKg: number | null;
}): PhysiologyMirrorPatch | null {
  const { code, propuesta, physiology, umbralDelEntrenador } = input;
  switch (code) {
    case "natacion":
      if (
        physiology.cssSwimSPer100m == null ||
        physiology.cssSwimSPer100m !== propuesta.paceSeconds
      ) {
        return null;
      }
      return { css_swim_s_per_100m: umbralDelEntrenador?.paceSeconds ?? null };
    case "carrera":
      if (
        physiology.thresholdPaceSPerKm == null ||
        physiology.thresholdPaceSPerKm !== propuesta.paceSeconds
      ) {
        return null;
      }
      return { threshold_pace_s_per_km: umbralDelEntrenador?.paceSeconds ?? null };
    case "ciclismo": {
      const wkg = deriveCyclingWkg(physiology.ftpWatts, input.bodyWeightKg);
      if (
        wkg == null ||
        propuesta.cyclingDecimal == null ||
        wkg !== Math.round(propuesta.cyclingDecimal * 100) / 100
      ) {
        return null;
      }
      return {
        ftp_watts: deriveCyclingWatts(
          umbralDelEntrenador?.cyclingDecimal ?? null,
          input.bodyWeightKg,
        ),
      };
    }
    default:
      return null;
  }
}

/* -------------------------------------------------------------------------- */
/* Qué le pasó al TSS al guardar un umbral                                     */
/* -------------------------------------------------------------------------- */

/**
 * Resultado del recálculo de TSS que acompaña a cada guardado de umbral.
 *
 * Antes el guardado no recalculaba nada y el aviso decía igualmente «Zonas y
 * TSS al día»: el TSS seguía hecho con el umbral viejo hasta que alguien
 * pulsaba «Recalcular TSS» a mano. Ahora el guardado recalcula y el aviso
 * cuenta lo que de verdad pasó.
 */
export type TssRecalculo =
  /** Se recalculó el TSS de todas las actividades con el umbral nuevo. */
  | { estado: "recalculado"; actualizadas: number; sinBase: number; bloqueadas: number }
  /** El espejo no escribió nada (p.ej. ciclismo en W/kg sin peso): el TSS no cambia. */
  | { estado: "sin_cambio"; motivo: string }
  /** El recálculo falló: el umbral está guardado, el TSS sigue con el anterior. */
  | { estado: "fallido"; motivo: string };

/**
 * El aviso que ve el entrenador tras guardar un umbral. `tono` decide si es
 * un éxito o un aviso: un TSS que no se pudo recalcular NO es un éxito.
 *
 * `que = "fc"`: tras guardar la FC (`guardarFc`). La FC no mueve las zonas
 * (salen del ritmo, el FTP y la CSS), así que no se dice «zonas al día»; y
 * que el TSS no cambie es lo normal cuando solo cambia la FC máxima.
 */
export function mensajeUmbralGuardado(
  tss: TssRecalculo,
  que: "umbral" | "fc" = "umbral",
): {
  tono: "ok" | "aviso";
  texto: string;
} {
  if (que === "fc") return mensajeFcGuardada(tss);
  switch (tss.estado) {
    case "recalculado": {
      if (tss.bloqueadas > 0) {
        return {
          tono: "aviso",
          texto: `Umbral guardado. Zonas al día, pero ${tss.bloqueadas} actividades no se dejaron recalcular (permisos): su TSS sigue con el umbral anterior.`,
        };
      }
      const n = tss.actualizadas;
      return {
        tono: "ok",
        texto:
          n === 0
            ? "Umbral guardado. Zonas al día; no hay actividades cuyo TSS recalcular."
            : `Umbral guardado. Zonas al día y TSS recalculado en ${n} ${n === 1 ? "actividad" : "actividades"}.`,
      };
    }
    case "sin_cambio":
      return { tono: "aviso", texto: `Umbral guardado. Zonas al día; el TSS no cambia: ${tss.motivo}` };
    case "fallido":
      return {
        tono: "aviso",
        texto: `Umbral guardado y zonas al día, pero el TSS no se ha podido recalcular (${tss.motivo}). Pulsa «Recalcular TSS».`,
      };
  }
}

function mensajeFcGuardada(tss: TssRecalculo): { tono: "ok" | "aviso"; texto: string } {
  switch (tss.estado) {
    case "recalculado": {
      if (tss.bloqueadas > 0) {
        return {
          tono: "aviso",
          texto: `FC guardada, pero ${tss.bloqueadas} actividades no se dejaron recalcular (permisos): su TSS sigue con la FC anterior.`,
        };
      }
      const n = tss.actualizadas;
      return {
        tono: "ok",
        texto:
          n === 0
            ? "FC guardada; no hay actividades cuyo TSS recalcular."
            : `FC guardada y TSS recalculado en ${n} ${n === 1 ? "actividad" : "actividades"}.`,
      };
    }
    case "sin_cambio":
      return { tono: "ok", texto: `FC guardada; el TSS no cambia: ${tss.motivo}` };
    case "fallido":
      return {
        tono: "aviso",
        texto: `FC guardada, pero el TSS no se ha podido recalcular (${tss.motivo}). Pulsa «Recalcular TSS».`,
      };
  }
}

/* -------------------------------------------------------------------------- */
/* Missing-data gate ("sin estos valores no hay TSS/PMC")                      */
/* -------------------------------------------------------------------------- */

export interface PhysiologyGateInput {
  ftpWatts: number | null;
  thresholdHr: number | null;
  thresholdPaceSPerKm: number | null;
  cssSwimSPer100m: number | null;
}

export interface MissingPhysiologyItem {
  /** Clave estable para tests/keys de React. */
  key: "ftp_watts" | "threshold_hr" | "threshold_pace_s_per_km" | "css_swim_s_per_100m";
  /** Etiqueta legible en español para el aviso. */
  label: string;
}

/**
 * Qué valores de `athlete_physiology` faltan todavía para que el TSS
 * automático (por potencia/FC/ritmo/CSS, ver `lib/strava/metrics.ts`) pueda
 * calcularse en al menos una disciplina. Deliberadamente NO incluye `max_hr`
 * — está en la tabla pero ninguna fórmula de TSS lo usa (solo `threshold_hr`
 * entra en el fallback `tssHr`), así que avisar por él sería un falso
 * positivo.
 */
export function computeMissingPhysiology(
  input: PhysiologyGateInput,
): MissingPhysiologyItem[] {
  const missing: MissingPhysiologyItem[] = [];
  if (input.ftpWatts == null) {
    missing.push({ key: "ftp_watts", label: "FTP en vatios (ciclismo)" });
  }
  if (input.thresholdHr == null) {
    missing.push({ key: "threshold_hr", label: "FC umbral" });
  }
  if (input.thresholdPaceSPerKm == null) {
    missing.push({
      key: "threshold_pace_s_per_km",
      label: "ritmo umbral de carrera",
    });
  }
  if (input.cssSwimSPer100m == null) {
    missing.push({ key: "css_swim_s_per_100m", label: "CSS de natación" });
  }
  return missing;
}
