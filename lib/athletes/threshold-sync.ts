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
 *
 * Y dice la verdad sobre ese espejo: con qué valor se calcula HOY la carga de
 * cada disciplina y si es el umbral del entrenador (`cargaDeLaDisciplina`, la
 * calcula la ficha `app/(app)/athletes/[id]/page.tsx` y la pinta la tarjeta de
 * umbrales), qué disciplinas se quedan sin carga (`computeMissingPhysiology`)
 * y qué FTP se guarda desde la fila de bici (`ftpAGuardar`).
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
 * Lo que el espejo (`athlete_physiology`) tiene para el TSS, en su moneda:
 * segundos por 100 m (natación), segundos por km (carrera), vatios (bici).
 */
export interface EspejoDelTss {
  cssSwimSPer100m: number | null;
  thresholdPaceSPerKm: number | null;
  ftpWatts: number | null;
}

/** Un umbral en la moneda de `athlete_thresholds` (ritmo en s o FTP en W/kg). */
export interface UmbralCrudo {
  paceSeconds: number | null;
  cyclingDecimal: number | null;
}

/** El valor del espejo de UNA disciplina: con lo que de verdad se calcula su TSS. */
function valorDelEspejo(
  code: ThresholdDisciplineCode,
  physiology: EspejoDelTss,
): number | null {
  switch (code) {
    case "natacion":
      return physiology.cssSwimSPer100m;
    case "carrera":
      return physiology.thresholdPaceSPerKm;
    case "ciclismo":
      return physiology.ftpWatts;
    default:
      return null;
  }
}

/**
 * ¿El espejo lleva EXACTAMENTE el valor que propuso el atleta? Pasa con los
 * datos de antes de 2026-10-11, cuando la app del atleta escribía physiology
 * directamente (migración `20261011110000_umbral_fuente_unica.sql`). En bici
 * se compara en W/kg: los vatios del espejo ÷ peso, a dos decimales, contra
 * los W/kg propuestos (193 W a 72,5 kg = 2,66 W/kg).
 */
function espejoLlevaLaPropuesta(input: {
  code: ThresholdDisciplineCode;
  propuesta: UmbralCrudo;
  physiology: EspejoDelTss;
  bodyWeightKg: number | null;
}): boolean {
  const { code, propuesta, physiology } = input;
  if (code === "ciclismo") {
    const wkg = deriveCyclingWkg(physiology.ftpWatts, input.bodyWeightKg);
    return (
      wkg != null &&
      propuesta.cyclingDecimal != null &&
      wkg === Math.round(propuesta.cyclingDecimal * 100) / 100
    );
  }
  const valor = valorDelEspejo(code, physiology);
  return valor != null && valor === propuesta.paceSeconds;
}

/**
 * Al DESCARTAR una propuesta del atleta: ¿hay que devolver `athlete_physiology`
 * al umbral del entrenador?
 *
 * Solo si el valor que hay en physiology ES el que el atleta propuso
 * (`espejoLlevaLaPropuesta`) —o sea, lo escribió él, no el espejo—: en f9c8…
 * el TSS salía de 193 W y 3:40/km que el entrenador nunca adoptó. Descartar la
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
  propuesta: UmbralCrudo;
  physiology: EspejoDelTss;
  umbralDelEntrenador: UmbralCrudo | null;
  bodyWeightKg: number | null;
}): PhysiologyMirrorPatch | null {
  const { code, umbralDelEntrenador } = input;
  if (!espejoLlevaLaPropuesta(input)) return null;
  switch (code) {
    case "natacion":
      return { css_swim_s_per_100m: umbralDelEntrenador?.paceSeconds ?? null };
    case "carrera":
      return { threshold_pace_s_per_km: umbralDelEntrenador?.paceSeconds ?? null };
    case "ciclismo":
      return {
        ftp_watts: deriveCyclingWatts(
          umbralDelEntrenador?.cyclingDecimal ?? null,
          input.bodyWeightKg,
        ),
      };
    default:
      return null;
  }
}

/* -------------------------------------------------------------------------- */
/* Con qué se calcula HOY la carga de una disciplina                           */
/* -------------------------------------------------------------------------- */

/**
 * De dónde sale el valor con el que se calcula hoy el TSS de una disciplina:
 *   - "propio": el espejo lleva el umbral del entrenador (o, en bici, los
 *     vatios que él tecleó junto a su W/kg).
 *   - "propuesta": lleva la propuesta PENDIENTE del atleta, sin adoptar.
 *   - "otro": lleva un valor que no es el umbral del entrenador ni una
 *     propuesta pendiente (un dato viejo).
 *   - "nada": el espejo está vacío; la carga cae a la FC umbral, si la hay
 *     (`computeTSS`, `lib/strava/metrics.ts`).
 * `valor` va en la moneda del espejo (s/100 m, s/km o vatios).
 */
export interface CargaDeLaDisciplina {
  de: "propio" | "propuesta" | "otro" | "nada";
  valor: number | null;
}

/**
 * Con qué valor se calcula hoy la carga de una disciplina. La tarjeta de
 * umbrales lo dice en la fila cuando NO es el umbral propio del entrenador, y
 * ni la tarjeta ni la ficha ponen junto a su W/kg unos vatios que no son suyos.
 *
 * En bici, con W/kg propio, unos vatios distintos de W/kg × peso NO son «otro»:
 * el entrenador puede teclear el FTP en vatios de un test
 * (`buildPhysiologyMirror` los respeta); solo se señalan si coinciden con la
 * propuesta del atleta.
 */
export function cargaDeLaDisciplina(input: {
  code: ThresholdDisciplineCode;
  /** SU umbral (`athlete_thresholds`); `null` si no tiene (el del nivel no cuenta). */
  umbralPropio: UmbralCrudo | null;
  /** La propuesta PENDIENTE del atleta para esa disciplina, si la hay. */
  propuesta: UmbralCrudo | null;
  physiology: EspejoDelTss;
  bodyWeightKg: number | null;
}): CargaDeLaDisciplina {
  const { code, umbralPropio, propuesta, physiology, bodyWeightKg } = input;
  const valor = valorDelEspejo(code, physiology);
  if (valor == null) return { de: "nada", valor: null };

  if (code !== "ciclismo" && umbralPropio?.paceSeconds === valor) {
    return { de: "propio", valor };
  }
  if (
    propuesta != null &&
    espejoLlevaLaPropuesta({ code, propuesta, physiology, bodyWeightKg })
  ) {
    return { de: "propuesta", valor };
  }
  if (code === "ciclismo" && umbralPropio?.cyclingDecimal != null) {
    return { de: "propio", valor };
  }
  return { de: "otro", valor };
}

/* -------------------------------------------------------------------------- */
/* Qué FTP se guarda desde la fila de bici                                     */
/* -------------------------------------------------------------------------- */

/**
 * El FTP que se guarda desde la fila de bici, sacado SOLO de lo que el
 * entrenador tocó. La fila llega rellena con el W/kg efectivo, que puede ser
 * el Z4 de su NIVEL: si él edita solo los vatios, guardar ese W/kg lo
 * convertiría en «su» umbral sin que lo haya escrito.
 *
 *   - Tocó el W/kg → ese W/kg; los vatios, los que tecleó o, si no los tocó,
 *     `null` (el servidor los deriva de W/kg × peso; mandar los de antes
 *     dejaría el par descuadrado).
 *   - Tocó solo los vatios → W/kg = vatios ÷ peso. Sin peso se queda su W/kg
 *     propio, y si no tiene, falta el peso.
 *   - Vació los vatios → su W/kg propio, y el servidor deriva los vatios.
 *
 * `undefined` = no tocó el campo; `null` = lo vació.
 */
export function ftpAGuardar(input: {
  wkgEditado: number | null | undefined;
  vatiosEditados: number | null | undefined;
  /** SU W/kg (`athlete_thresholds`); `null` si no tiene (el del nivel no cuenta). */
  wkgSuyo: number | null;
  /** Los vatios que la fila enseña como suyos (`cargaDeLaDisciplina` = "propio"). */
  vatiosSuyos: number | null;
  bodyWeightKg: number | null;
}):
  | { ok: true; wkg: number; vatios: number | null }
  | { ok: false; falta: "ftp" | "peso" } {
  const { wkgEditado, vatiosEditados, wkgSuyo, vatiosSuyos, bodyWeightKg } =
    input;
  const vatiosEnLaFila =
    vatiosEditados !== undefined ? vatiosEditados : vatiosSuyos;

  let wkg: number | null =
    wkgEditado !== undefined
      ? wkgEditado
      : vatiosEditados != null
        ? null
        : wkgSuyo;
  if (wkg == null) wkg = deriveCyclingWkg(vatiosEnLaFila, bodyWeightKg);
  if (wkg == null && wkgEditado === undefined && vatiosEditados != null) {
    wkg = wkgSuyo;
  }
  if (wkg == null) {
    return {
      ok: false,
      falta: vatiosEnLaFila != null && bodyWeightKg == null ? "peso" : "ftp",
    };
  }

  const vatios =
    vatiosEditados !== undefined
      ? vatiosEditados
      : typeof wkgEditado === "number"
        ? null
        : vatiosSuyos;
  return { ok: true, wkg, vatios };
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
/* Qué disciplinas se quedan sin carga                                         */
/* -------------------------------------------------------------------------- */

export interface PhysiologyGateInput {
  ftpWatts: number | null;
  thresholdHr: number | null;
  thresholdPaceSPerKm: number | null;
  cssSwimSPer100m: number | null;
}

export interface MissingPhysiologyItem {
  /** La disciplina SIN forma de calcular su carga (clave estable de tests y React). */
  key: ThresholdDisciplineCode;
  /** La disciplina y con qué tendría carga, para el aviso: «carrera (ritmo o FC umbral)». */
  label: string;
}

/**
 * Las disciplinas cuyo TSS NO se puede calcular con lo que hay en
 * `athlete_physiology`. Es POR DISCIPLINA porque así calcula `computeTSS`
 * (`lib/strava/metrics.ts`): cada una con su umbral y, si falta, con la FC
 * umbral de RESPALDO —natación CSS → FC, bici FTP en vatios → FC, carrera
 * ritmo → FC—. Una disciplina con su umbral tiene carga aunque no haya FC, y
 * con la FC umbral las tres la tienen.
 *
 * Antes listaba CADA campo nulo: un atleta con CSS, FTP y ritmo pero sin FC
 * umbral leía «Sin TSS ni PMC hasta tener: FC umbral», y su TSS se estaba
 * calculando. Deliberadamente NO mira `max_hr`: ninguna fórmula de TSS la usa.
 */
export function computeMissingPhysiology(
  input: PhysiologyGateInput,
): MissingPhysiologyItem[] {
  if (input.thresholdHr != null) return [];
  const missing: MissingPhysiologyItem[] = [];
  if (input.cssSwimSPer100m == null) {
    missing.push({ key: "natacion", label: "natación (CSS o FC umbral)" });
  }
  if (input.ftpWatts == null) {
    missing.push({
      key: "ciclismo",
      label: "ciclismo (FTP en vatios o FC umbral)",
    });
  }
  if (input.thresholdPaceSPerKm == null) {
    missing.push({ key: "carrera", label: "carrera (ritmo o FC umbral)" });
  }
  return missing;
}
