/**
 * ladder-bars.ts — Las FILAS DE PELDAÑO del Boceto B, y la única pregunta que
 * de verdad importa en ellas: **¿esta barrita mide lo que parece medir?**
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * POR QUÉ ESTE MÓDULO NO ES "PINTAR UNA BARRA"
 * ─────────────────────────────────────────────────────────────────────────────
 * La rejilla tiene 462 celdas y la tentación es pintar `hardness` en todas y
 * quedarse tan anchos. Pero sabemos —está medido y documentado— que en celdas
 * concretas la dureza MIENTE, y una rejilla que propaga la mentira es peor que
 * una rejilla muda:
 *
 *  · **bici Z8 mantenimiento (277–286)**: la pieza es 10" en LOS DIEZ peldaños y
 *    lo único que se mueve son las repeticiones (3→16). Como `hardness` es
 *    continuidad = pieza / total, **cada repetición extra BAJA la dureza**
 *    (0,256 → 0,062). 16×10" all-out no es más fácil que 3×10": es la métrica la
 *    que corre hacia atrás. Si la rejilla dibuja esa escalera bajando y no dice
 *    por qué, el coach concluye que está rota.
 *    (`semantica-catalogo-completo.md` §8, flag `dureza_ciega`.)
 *  · **los 73 `creciente`**: mismo mecanismo, más suave. El eje que progresa son
 *    las repeticiones y el volumen; la dureza es ciega a eso por construcción
 *    (§3.4 del contrato: lin dureza 0,11 con lin volumen 0,97).
 *  · **flags de parser** (`za_falsos_parser`, `h_falsos_parser`,
 *    `senal_rota_parser`): hay peldaños cuya medida es un artefacto de parseo
 *    (piezas sin etiqueta de zona que fueron a recuperación y fabricaron h=1,00).
 *
 * LA DECISIÓN, en una línea: **cuando la dureza no representa el esfuerzo, la
 * barra cambia de magnitud o cambia de aspecto — nunca de silencio.**
 *
 *   1. Celda ciega (`dureza_ciega` o `volumen_zona='creciente'`) CON volumen
 *      medido y variable → la barra pasa a medir **VOLUMEN EN ZONA**. La bici Z8
 *      deja de dibujar una escalera que baja y dibuja la que de verdad sube.
 *   2. Celda ciega SIN volumen utilizable → se mantiene la dureza pero **rayada**
 *      y con `title` explicando que aquí progresa el volumen, no la forma.
 *   3. Señal envenenada por el parser → **rayada** con el porqué. Nunca un valor
 *      que aparente ser bueno.
 *   4. Todo lo demás (y las 140 celdas SIN semántica) → dureza sólida, escala
 *      absoluta 0–1 igual que `ladder-curve.tsx`, para que dos celdas sean
 *      comparables. Cero ruido: sin semántica no se inventa ningún aviso.
 *
 * El contrato del jsonb NO se re-implementa aquí: se reutiliza
 * `lib/periodization/progression-semantics.ts`, que ya lo lee con desconfianza
 * ("ante la duda, null"). Dos parsers del mismo campo acabarían divergiendo, y
 * el que decide qué entreno recibe el atleta es aquel.
 *
 * PURO: sin React, sin DOM, sin Supabase.
 */

import type { ProgressionSemantics } from "@/lib/periodization/progression-semantics";

import { splitLadderRungs, type LadderRungSplit } from "./ladder-summary";

/* -------------------------------------------------------------------------- */
/* Entrada                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Lo mínimo que este módulo necesita de un peldaño. Deliberadamente estructural
 * (no importa `CatalogPeldano`) para poder probarlo sin arrastrar la query.
 */
export interface LadderBarRung {
  idx: number;
  text: string;
  /** Dureza medida y persistida, 0–1. `null` = la estructura no se pudo medir. */
  hardness: number | null;
  /** Volumen EN ZONA medido (`workouts.zone_amount`), en su `measure_unit`. */
  zoneAmount?: number | null;
}

/* -------------------------------------------------------------------------- */
/* Política de la barra                                                        */
/* -------------------------------------------------------------------------- */

/** Qué magnitud acaba pintando la barrita de esta celda. */
export type LadderBarMeasure = "dureza" | "volumen";

/**
 * Flags que envenenan la DUREZA medida. `za_falsos_parser` entra también aquí:
 * un `zone_amount` falso arrastra la dureza, porque la continuidad se calcula
 * contra el total de la celda.
 */
const HARDNESS_POISONED: readonly string[] = [
  "h_falsos_parser",
  "za_falsos_parser",
  "senal_rota_parser",
];

/** Flags que envenenan el VOLUMEN medido (`zone_amount`). */
const VOLUME_POISONED: readonly string[] = ["za_falsos_parser", "senal_rota_parser"];

/**
 * `sin_medir_parcial` NO entra en las listas de arriba a propósito: dice que
 * FALTAN medidas, no que las que hay sean falsas. Los peldaños sin medir ya se
 * pintan rayados uno a uno (su `hardness` es null), así que rayar además los
 * medidos sería desconfiar de un dato que sí es bueno.
 */

export interface LadderBarPolicy {
  measure: LadderBarMeasure;
  /** La medida existe pero no es de fiar: se pinta apagada, jamás sólida. */
  suspect: boolean;
  /** Qué mide la barra, en dos palabras. Va dentro del `title` de cada barra. */
  label: string;
  /** Por qué desconfiar / por qué cambió de magnitud. "" = nada que explicar. */
  reason: string;
  /**
   * Una línea bajo la perilla, visible SIN hover. El `title` no basta: si la
   * barra deja de medir dureza, eso tiene que poder leerse de un vistazo o el
   * coach seguirá interpretando una escalera que no es la que cree.
   * "" = no hay nada que advertir (el caso normal, cero ruido).
   */
  legend: string;
}

/**
 * ¿Hay volumen suficiente para que una barra de volumen signifique algo? Hacen
 * falta al menos dos peldaños medidos, un máximo positivo y **variación real**:
 * una barra plana al 100 % en los diez no informa de nada y ocuparía el sitio
 * de la dureza.
 */
function usableVolume(rungs: readonly LadderBarRung[]): boolean {
  const values = rungs
    .map((r) => r.zoneAmount)
    .filter((v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0);
  if (values.length < 2) return false;
  return values.some((v) => v !== values[0]);
}

/**
 * Decide qué mide la barrita de una celda y con qué aspecto. Sin semántica
 * (140 celdas del catálogo) devuelve la dureza sólida de siempre, sin avisos.
 */
export function ladderBarPolicy(
  semantics: ProgressionSemantics | null,
  rungs: readonly LadderBarRung[],
): LadderBarPolicy {
  const flags = semantics?.flags ?? [];
  const blind =
    flags.includes("dureza_ciega") || semantics?.volumenZona === "creciente";

  if (blind && usableVolume(rungs)) {
    const poisoned = VOLUME_POISONED.some((f) => flags.includes(f));
    return {
      measure: "volumen",
      suspect: poisoned,
      label: "volumen en zona",
      reason: poisoned
        ? "En esta celda progresa el volumen, no la forma: la barra mide el VOLUMEN en zona, no la dureza. Ojo, esa medida está marcada como dudosa por el parser."
        : "En esta celda progresa el volumen, no la forma: la barra mide el VOLUMEN en zona (relativo al peldaño mayor de la celda), no la dureza.",
      legend: poisoned
        ? "barra = volumen en zona · aquí progresa el volumen, no la forma · medida dudosa"
        : "barra = volumen en zona · aquí progresa el volumen, no la forma",
    };
  }

  if (blind) {
    return {
      measure: "dureza",
      suspect: true,
      label: "dureza (no representa el esfuerzo aquí)",
      reason:
        "En esta celda progresa el volumen, no la forma: la dureza medida no representa el esfuerzo y puede correr al revés. No hay volumen medido que pintar en su lugar.",
      legend: "la dureza medida no representa el esfuerzo en esta celda",
    };
  }

  if (HARDNESS_POISONED.some((f) => flags.includes(f))) {
    return {
      measure: "dureza",
      suspect: true,
      label: "dureza (medida dudosa)",
      reason:
        "La dureza medida de esta celda está marcada como dudosa: hay piezas que el parser mandó a recuperación y fabrican valores falsos.",
      legend: "dureza medida poco fiable (piezas que el parser no supo colocar)",
    };
  }

  return { measure: "dureza", suspect: false, label: "dureza", reason: "", legend: "" };
}

/* -------------------------------------------------------------------------- */
/* Filas                                                                       */
/* -------------------------------------------------------------------------- */

export interface LadderBarRow {
  idx: number;
  text: string;
  /** Reparto negrita/gris contra el peldaño vecino. */
  split: LadderRungSplit;
  /** Ancho de la barra en % (0–100). `null` = sin medida → barrita rayada. */
  widthPct: number | null;
  /** `title` de la barra: siempre dice QUÉ mide y con qué valor. */
  title: string;
  /** Chip "= repite": texto idéntico al del peldaño anterior. */
  repeats: boolean;
  /** Chip "▾ baja": la dureza cae respecto al anterior donde eso es NOTICIA. */
  dips: boolean;
}

export interface LadderBars {
  rows: LadderBarRow[];
  policy: LadderBarPolicy;
}

function pct(value: number): number {
  return Math.round(Math.max(0, Math.min(1, value)) * 100);
}

/**
 * Construye las filas del Boceto B para una celda.
 *
 * Escalas, y por qué son distintas:
 *  · **dureza** → escala ABSOLUTA 0–1, como `ladder-curve.tsx`. Nunca
 *    autoescalada: así dos celdas de la rejilla son comparables entre sí.
 *  · **volumen** → escala RELATIVA al peldaño mayor de la MISMA celda. No hay
 *    máximo universal (un nado de 1.800 m y una bici de 300" no comparten eje),
 *    y lo que se quiere leer es la forma de esa escalera, no su tamaño.
 *
 * El chip "▾ baja" solo aparece donde una bajada es noticia: en una `rotacion`
 * la dureza sube y baja ADREDE (es la doctrina, no un fallo), y marcarlo llenaría
 * de avisos justo las celdas que están bien. Tampoco se marca si la barra ya
 * está declarada dudosa o ciega: sería alarmar con un número en el que no
 * creemos.
 */
export function buildLadderBars(
  rungs: readonly LadderBarRung[],
  semantics: ProgressionSemantics | null,
): LadderBars {
  const policy = ladderBarPolicy(semantics, rungs);
  const splits = splitLadderRungs(rungs.map((r) => r.text));

  const maxVolume =
    policy.measure === "volumen"
      ? Math.max(
          ...rungs.map((r) =>
            typeof r.zoneAmount === "number" && Number.isFinite(r.zoneAmount)
              ? r.zoneAmount
              : 0,
          ),
        )
      : 0;

  // Las bajadas solo son noticia en una rampa (o en una celda sin semántica,
  // donde una escalera que baja sigue mereciendo una ceja levantada).
  const dipsAreNews =
    semantics?.direccion !== "rotacion" && !policy.suspect && policy.measure === "dureza";

  const rows = rungs.map((rung, i): LadderBarRow => {
    const split = splits[i] ?? {
      prefix: "",
      changed: rung.text,
      suffix: "",
      repeats: false,
      wholeLine: true,
    };

    let widthPct: number | null = null;
    let valueLabel = "sin medir";

    if (policy.measure === "volumen") {
      const v = rung.zoneAmount;
      if (typeof v === "number" && Number.isFinite(v) && v > 0 && maxVolume > 0) {
        widthPct = pct(v / maxVolume);
        valueLabel = `${v}`;
      }
    } else if (rung.hardness != null && Number.isFinite(rung.hardness)) {
      widthPct = pct(rung.hardness);
      valueLabel = rung.hardness.toFixed(2);
    }

    const head =
      widthPct == null
        ? `Peldaño ${rung.idx} · sin medir`
        : `Peldaño ${rung.idx} · ${policy.label} ${valueLabel}`;

    const prev = rungs[i - 1];
    const dips =
      dipsAreNews &&
      prev != null &&
      prev.hardness != null &&
      rung.hardness != null &&
      rung.hardness < prev.hardness;

    return {
      idx: rung.idx,
      text: rung.text,
      split,
      widthPct,
      title: policy.reason ? `${head} — ${policy.reason}` : head,
      repeats: split.repeats,
      dips,
    };
  });

  return { rows, policy };
}
