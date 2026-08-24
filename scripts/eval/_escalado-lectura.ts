/**
 * LECTURA COMPARTIDA para los guiones `_escalado-*`. SOLO LECTURA, sin DB.
 *
 * Convierte SU texto en tres cosas medibles, y NADA MÁS. Ninguna función de
 * aquí decide si algo está bien: solo dice qué hay escrito.
 *
 *   1. `recetaDe(texto)`   — el reparto del entreno: cuántas veces, de qué
 *                            tamaño, con cuánto descanso. Sale del árbol del
 *                            parser del proyecto, no de una gramática nueva.
 *   2. `dosisDe(receta)`   — segundos de TRABAJO mandados (rampa incluida
 *                            entera: él escribe `10x2’ progresivo`, y lo que
 *                            manda son 20 minutos).
 *   3. `clasificarPaso(alto, bajo)` — qué transformación hay entre dos niveles.
 *
 * ── POR QUÉ NO SE USA `workouts.zone_amount` ────────────────────────────────
 * Está roto para la familia de rampas de esta celda. Medido sobre los 100 de
 * `desarrollo_habilidad`: el peldaño `.7` da NULL en los diez niveles, y el `.4`
 * da 255 en N9 y 2.100 en N10 cuando sus textos son `9x2’` y `10x2’` (deberían
 * ir en la misma escalera que N1..N8, que dan reps×60). Se mide del TEXTO.
 * `zone_amount` se conserva en el volcado para poder enseñar la divergencia,
 * pero no entra en ninguna cifra de la ley.
 */
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { readShape } from "@/lib/workouts/ladder-grammar";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";

/* ========================================================================== */
/* La receta                                                                   */
/* ========================================================================== */

export interface Pieza {
  /** Duración de UNA repetición, en segundos. */
  segundos: number;
  /** Cuántas veces se hace (producto de los `repeat` que la envuelven). */
  veces: number;
  /** `ramp` = rampa (`progresivo`), `interval` = tramo en zona. */
  clase: "interval" | "ramp";
}

export interface Descanso {
  /** `null` cuando él escribe «bajada» y no pone número. */
  segundos: number | null;
  veces: number;
  /** Lo que él escribió, si no puso número. */
  nota: string | null;
}

export interface Receta {
  texto: string;
  /** `false` si el parser no pudo leerlo: entonces nada de esto es fiable. */
  legible: boolean;
  piezas: Pieza[];
  descansos: Descanso[];
  /** Los `repeat` del árbol en orden, con su profundidad. El `2` y el `5` de `2x(5x…)`. */
  cuentas: Array<{ valor: number; profundidad: number }>;
  /**
   * El andamio con los números enmascarados y las TRES máscaras de tiempo
   * unificadas (`shapeKey`, no `skeleton`).
   *
   * OJO, TRAMPA PAGADA: con `skeleton` a secas, `4x3’` y `4x2’30` salen con
   * andamios DISTINTOS (`«#'»` contra `«#'#»`) solo porque uno es un minuto
   * redondo y el otro no. Eso etiquetaba como «estructural» once escalones que
   * son (b) bajar la dosis de manual. `shapeKey` los unifica.
   */
  esqueleto: string;
  /** Tiempos que hay ESCRITOS en el texto. */
  tiemposTexto: number[];
  /** Tiempos que el parser puso en el árbol. */
  tiemposArbol: number[];
  /**
   * Tiempos escritos que NO llegaron al árbol: el parser se los dejó.
   * Vacío = el parser leyó el texto entero.
   */
  perdidos: number[];
  /**
   * De los perdidos, los que SÍ están nombrados en la nota de un descanso
   * (`r’=3’/2’` sale como `note: "3'/2'"`). El descanso no queda cuantificado,
   * pero el contenido no se ha borrado: está escrito y a la vista.
   */
  perdidosEnDescanso: number[];
  /**
   * De los perdidos, los que NO aparecen en ninguna nota: contenido de TRABAJO
   * que se cae del árbol y por tanto de la dosis. Éstos sí son pérdida real.
   */
  perdidosEnTrabajo: number[];
  /** Segundos de trabajo mandados. */
  dosis: number;
  /** Descanso escrito con número, en segundos. Los «bajada» no suman. */
  descansoEscrito: number;
  /** Cuántos huecos de descanso van sin número («bajada»). */
  huecosSinNumero: number;
}

function recorrer(
  steps: readonly Step[],
  mult: number,
  profundidad: number,
  out: { piezas: Pieza[]; descansos: Descanso[]; cuentas: Array<{ valor: number; profundidad: number }> },
): void {
  for (const s of steps) {
    const st = s as Step & {
      type: string;
      reps?: number;
      children?: Step[];
      duration_s?: number;
      note?: string;
    };
    if (st.type === "repeat" && st.children) {
      const reps = st.reps ?? 1;
      out.cuentas.push({ valor: reps, profundidad });
      recorrer(st.children, mult * reps, profundidad + 1, out);
      continue;
    }
    if (st.type === "interval" || st.type === "ramp") {
      if (typeof st.duration_s === "number" && st.duration_s > 0) {
        out.piezas.push({ segundos: st.duration_s, veces: mult, clase: st.type as "interval" | "ramp" });
      }
      continue;
    }
    if (st.type === "rest") {
      out.descansos.push({
        segundos: typeof st.duration_s === "number" && st.duration_s > 0 ? st.duration_s : null,
        veces: mult,
        nota: st.note ?? null,
      });
    }
  }
}

export function recetaDe(texto: string, disciplina: DisciplineCode = "ciclismo"): Receta {
  const parsed = parseWorkoutDescription(texto, disciplina);
  const structure = parsed.structure as WorkoutStructure | null;
  const out = { piezas: [] as Pieza[], descansos: [] as Descanso[], cuentas: [] as Array<{ valor: number; profundidad: number }> };
  if (structure) recorrer(structure.steps, 1, 0, out);
  const dosis = out.piezas.reduce((a, p) => a + p.segundos * p.veces, 0);
  const descansoEscrito = out.descansos.reduce((a, d) => a + (d.segundos ?? 0) * d.veces, 0);

  // ── ¿SE HA DEJADO ALGO EL PARSER? ────────────────────────────────────────
  // Se comparan los tiempos ESCRITOS (los que `readShape` ve en el texto)
  // contra los que acabaron en el árbol. Un tiempo escrito que no está en el
  // árbol es contenido perdido, y la dosis medida se queda corta.
  const forma = readShape(texto);
  const tiemposTexto = forma.slots.filter((x) => x.isTime).map((x) => x.value);
  const tiemposArbol = [...out.piezas.map((p) => p.segundos), ...out.descansos.map((d) => d.segundos).filter((d): d is number => d != null)];
  const bolsa = [...tiemposArbol];
  const perdidos: number[] = [];
  for (const t of tiemposTexto) {
    const i = bolsa.indexOf(t);
    if (i >= 0) bolsa.splice(i, 1);
    else perdidos.push(t);
  }

  // Un tiempo perdido que está NOMBRADO en la nota de un descanso (`r’=3’/2’`
  // sale como `note: "3'/2'"`) no es contenido borrado: es un descanso sin
  // cuantificar. Distinguirlos importa, porque solo los otros falsean la dosis.
  const notas = out.descansos.map((d) => d.nota ?? "").join(" | ");
  const enNota = (seg: number): boolean => {
    const m = Math.floor(seg / 60);
    const r = seg % 60;
    const formas: string[] = [];
    if (seg < 60) formas.push(`${seg}"`, `${seg}”`);
    if (r === 0) formas.push(`${m}'`, `${m}’`);
    else formas.push(`${m}'${r}`, `${m}’${r}`);
    return formas.some((f) => notas.includes(f));
  };
  const perdidosEnDescanso = perdidos.filter(enNota);
  const perdidosEnTrabajo = perdidos.filter((t) => !enNota(t));

  return {
    texto,
    legible: structure !== null,
    piezas: out.piezas,
    descansos: out.descansos,
    cuentas: out.cuentas,
    esqueleto: forma.shapeKey,
    tiemposTexto,
    tiemposArbol,
    perdidos,
    perdidosEnDescanso,
    perdidosEnTrabajo,
    dosis,
    descansoEscrito,
    huecosSinNumero: out.descansos.filter((d) => d.segundos === null).length,
  };
}

/**
 * La misma receta, pero leyendo una ESTRUCTURA ya construida en vez de texto.
 *
 * Hace falta porque el motor de propagación NO reescribe la notación —
 * `propagateFamily` lo dice con todas las letras («LA NOTACIÓN ES SUYA»): lo
 * que produce es estructura. Comparar su prosa con la del motor sería comparar
 * algo que el motor no escribe; se comparan los NÚMEROS.
 */
export function recetaDeEstructura(structure: unknown, etiqueta = "(estructura)"): Receta {
  const out = { piezas: [] as Pieza[], descansos: [] as Descanso[], cuentas: [] as Array<{ valor: number; profundidad: number }> };
  const st = structure as WorkoutStructure | null;
  if (st?.steps) recorrer(st.steps, 1, 0, out);
  const dosis = out.piezas.reduce((a, p) => a + p.segundos * p.veces, 0);
  return {
    texto: etiqueta,
    legible: st !== null,
    piezas: out.piezas,
    descansos: out.descansos,
    cuentas: out.cuentas,
    esqueleto: "",
    tiemposTexto: [],
    tiemposArbol: [],
    perdidos: [],
    perdidosEnDescanso: [],
    perdidosEnTrabajo: [],
    dosis,
    descansoEscrito: out.descansos.reduce((a, d) => a + (d.segundos ?? 0) * d.veces, 0),
    huecosSinNumero: out.descansos.filter((d) => d.segundos === null).length,
  };
}

/* ========================================================================== */
/* La clasificación de UN escalón                                             */
/* ========================================================================== */

/**
 * Las etiquetas. Las DOS PRIMERAS son literalmente su doctrina
 * (`lib/workouts/escalado-nivel.ts`, destilada de `COLUMN_SYSTEM`):
 *
 *   «(a) QUITAR una serie/repetición entera · (b) BAJAR LOS METROS de las
 *    series en proporción. No inventes una tercera.»
 *
 * Las demás NO son doctrina: son lo que aparece al mirar sus 270 escalones, y
 * están separadas justo para poder decir cuántas veces sale cada una.
 */
export type Mecanica =
  /** Idénticos: el escalón no existe. */
  | "meseta"
  /** (a) — cambia el nº de veces; la pieza y el descanso NO se tocan. */
  | "quitar_repeticiones"
  /** (b) — cambia el tamaño de la pieza; el nº de veces y el descanso NO se tocan. */
  | "bajar_dosis"
  /** (a) y (b) EN EL MISMO ESCALÓN. Su doctrina dice «elige UNA». */
  | "las_dos"
  /** Solo se mueve el descanso: el trabajo es el mismo. */
  | "solo_descanso"
  /** El andamio cambia: aparece o desaparece una pieza que antes no estaba. */
  | "estructural"
  /** Algo se movió pero no encaja en lo anterior. */
  | "otra";

export interface Paso {
  /** Nivel de partida (el ALTO) y el de llegada (el BAJO). Se mide BAJANDO. */
  desde: number;
  hasta: number;
  mecanica: Mecanica;
  /** ¿Se tocó además el descanso? (independiente de la mecánica) */
  descansoTambien: boolean;
  dosisAlta: number;
  dosisBaja: number;
  /** dosisBaja / dosisAlta. `null` si la alta es 0. */
  ratio: number | null;
  cuentasAlta: number[];
  cuentasBaja: number[];
  piezasAlta: number[];
  piezasBaja: number[];
  detalle: string;
}

const vec = (xs: readonly number[]) => xs.join(",");

/** Las duraciones de pieza en orden de aparición (sin multiplicar). */
export function tamanosDePieza(r: Receta): number[] {
  return r.piezas.map((p) => p.segundos);
}
/** Los `repeat` en orden. */
export function cuentasDe(r: Receta): number[] {
  return r.cuentas.map((c) => c.valor);
}
/** Los descansos escritos, en orden; `-1` marca el que va sin número. */
export function descansosDe(r: Receta): number[] {
  return r.descansos.map((d) => d.segundos ?? -1);
}

export function clasificarPaso(desde: number, hasta: number, alto: Receta, bajo: Receta): Paso {
  const cA = cuentasDe(alto);
  const cB = cuentasDe(bajo);
  const pA = tamanosDePieza(alto);
  const pB = tamanosDePieza(bajo);
  const dA = descansosDe(alto);
  const dB = descansosDe(bajo);

  const mismaForma = alto.esqueleto === bajo.esqueleto;
  const cuentaIgual = vec(cA) === vec(cB);
  const piezaIgual = vec(pA) === vec(pB);
  const descansoIgual = vec(dA) === vec(dB);

  let mecanica: Mecanica;
  let detalle = "";
  if (alto.texto.trim() === bajo.texto.trim()) {
    mecanica = "meseta";
  } else if (!mismaForma) {
    mecanica = "estructural";
    detalle = `andamio distinto (${cA.length}→${cB.length} cuentas, ${pA.length}→${pB.length} piezas)`;
  } else if (cuentaIgual && piezaIgual && !descansoIgual) {
    mecanica = "solo_descanso";
    detalle = `${dA.join("/")} → ${dB.join("/")}`;
  } else if (!cuentaIgual && piezaIgual) {
    mecanica = "quitar_repeticiones";
    detalle = `${cA.join("x")} → ${cB.join("x")}`;
  } else if (cuentaIgual && !piezaIgual) {
    mecanica = "bajar_dosis";
    detalle = `${pA.join("+")}s → ${pB.join("+")}s`;
  } else if (!cuentaIgual && !piezaIgual) {
    mecanica = "las_dos";
    detalle = `cuentas ${cA.join("x")}→${cB.join("x")} Y piezas ${pA.join("+")}s→${pB.join("+")}s`;
  } else {
    mecanica = "otra";
  }

  return {
    desde,
    hasta,
    mecanica,
    descansoTambien: !descansoIgual && mecanica !== "solo_descanso" && mecanica !== "meseta",
    dosisAlta: alto.dosis,
    dosisBaja: bajo.dosis,
    ratio: alto.dosis > 0 ? bajo.dosis / alto.dosis : null,
    cuentasAlta: cA,
    cuentasBaja: cB,
    piezasAlta: pA,
    piezasBaja: pB,
    detalle,
  };
}

/* ========================================================================== */
/* El corpus                                                                   */
/* ========================================================================== */

export interface Peldano {
  n: number;
  variation_index: number;
  description: string;
  zone_amount: number | null;
  /** La estructura guardada en la base — la semilla que come el motor. */
  structure: unknown;
}
export interface Celda {
  disciplina: string;
  zona: string;
  objetivo: string;
  familias: Array<{ id: string; name: string | null; scaling_rule: unknown; canonical_block_id: number | null }>;
  peldanos: Peldano[];
}

export function cargarCorpus(ruta = "scripts/eval/_escalado-corpus.json"): Celda[] {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { readFileSync } = require("node:fs") as typeof import("node:fs");
  return (JSON.parse(readFileSync(ruta, "utf8")) as { celdas: Celda[] }).celdas;
}

/** La escalera de niveles de UNA posición de peldaño: N1..N10 en orden. */
export function escaleraDe(celda: Celda, posicion: number): Array<Peldano | null> {
  const out: Array<Peldano | null> = [];
  for (let n = 1; n <= 10; n++) {
    out.push(celda.peldanos.find((p) => p.n === n && p.variation_index === posicion) ?? null);
  }
  return out;
}

export const OBJETIVO_CORTO: Record<string, string> = {
  desarrollo_activar: "D.A · activar",
  desarrollo_habilidad: "D.MA · habilidad",
  mantenimiento: "M · mantenim.",
  desarrollo_progresion: "D.P · progresión",
  desarrollo_generico: "D · genérico",
};
