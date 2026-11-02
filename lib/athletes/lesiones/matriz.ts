/**
 * matriz.ts — LA MATRIZ DE SUSTITUCIÓN por lesión: qué se ofrece en vez de una
 * sesión que una restricción prohíbe, según el TIPO de sesión y la FASE del
 * bloque. Datos, no código: TODO es parámetro con nombre, «a calibrar» por el
 * entrenador, y cada celda lleva su PROCEDENCIA.
 *
 *   · RESPALDO = lo dice la literatura del brief (propuesta §2, R5 y R7 sobre
 *     todo), con su fuente.
 *   · DOCTRINA = suya, a decidir: él no ha dicho nada sobre lesiones (no hay
 *     doctrina escrita, propuesta §0), así que estas celdas son el punto de
 *     partida que él retoca.
 *
 * Diseño: docs/specs/gestion-de-lesiones/propuesta.md §5, aprobado el
 * 22-oct-2026 (decisión 3: los cuatro objetivos mueven la matriz). Los
 * factores de tiempo ENTRE disciplinas son los de la investigación del
 * 2-nov-2026 (`REGLAS_DEL_TRASLADO_Y_EL_RECORTE`, `lib/workouts/trasladar-sesion.ts`;
 * `docs/investigacion/lesion-traslado-y-recorte.md`): bici→carrera ×0,5;
 * carrera→bici lo suave ×2 y la calidad ×1 (sustituyen el ×1,3 de la decisión 6).
 * La primera opción de cada celda es la de `mantener_forma`; las demás son
 * las alternativas que se le ofrecen. Sus excepciones por etapa viven en
 * `injury_stages.politica` (`lib/athletes/lesiones/etapas.ts`).
 *
 * Lo lee SOLO `lib/athletes/lesiones/adaptar.ts`.
 */

import type { TipoDeSesion } from "@/lib/periodization/mini-semana";
import { REGLAS_DEL_TRASLADO_Y_EL_RECORTE as R } from "@/lib/workouts/trasladar-sesion";

/** Los números de la matriz. A CALIBRAR todos. */
export const PARAMETROS_DE_LA_MATRIZ = {
  /** Series en pico: el volumen que se conserva (−40-60 % con la misma intensidad, R7 extrapolado). */
  factorSeriesEnPico: 0.5,
  /** Rodaje en pico: la fracción que se conserva al pasarlo a otra disciplina («bici suave corta»). */
  factorSuaveEnPico: 0.5,
  /** La zona de una sesión «suave» que se propone en otra disciplina. */
  zonaSuave: "Z1",
  /** Semanas de cruzado a partir de las que se avisa (R5: la literatura no pasa de 6). */
  semanasDeCruzadoParaAvisar: 6,
} as const;

/** La fase como la lee la matriz: transición y mantenimiento van juntas («quitar o suave»). */
export type FaseDeLaMatriz = "base" | "especifico" | "pico" | "descarga" | "otra";

/** Una opción de una celda. */
export interface OpcionDeCelda {
  /** Identificador estable (lo usan las excepciones de `politica`). */
  id: string;
  accion: "sustituir" | "reducir" | "quitar" | "mantener";
  /** Disciplina destino de `sustituir` (null = la misma). */
  a?: "natacion" | "ciclismo" | "carrera" | null;
  /** Zona del destino: la misma, la suave, o el tope de la restricción. */
  zona?: "misma" | "suave" | "tope";
  /** Factor sobre la duración de la sesión original (1 = el mismo tiempo): el de la disciplina por el de la fase. */
  factorDuracion?: number;
  /** La parte de ese factor que es de la FASE (el pico reduce); el traslado de su texto la aplica sobre sus partes. */
  factorDeFase?: number;
  /** Cómo lo dice la regla del «por lesión: …». */
  texto: string;
}

export interface Celda {
  opciones: readonly OpcionDeCelda[];
  procedencia: "RESPALDO" | "DOCTRINA";
  /** La fuente: «R5, R7», «R7, extrapolado», o «a decidir». */
  fuente: string;
}

/** La clave de restricción de la matriz. */
export type ClaveDeMatriz = "sin:carrera" | "tope_zona:carrera" | "sin:natacion" | "sin:ciclismo" | "tope_zona:otra";

type FilaDeTipo = Readonly<Record<FaseDeLaMatriz, Celda>>;
export type MatrizDeUnaRestriccion = Readonly<Partial<Record<TipoDeSesion, FilaDeTipo>>>;

const P = PARAMETROS_DE_LA_MATRIZ;

const quitar: OpcionDeCelda = { id: "quitar", accion: "quitar", texto: "se quita" };
const mantener: OpcionDeCelda = { id: "mantener", accion: "mantener", texto: "se mantiene" };

function op(id: string, o: Omit<OpcionDeCelda, "id">): OpcionDeCelda {
  return { id, ...o };
}

function igual(c: Celda): FilaDeTipo {
  return { base: c, especifico: c, pico: c, descarga: c, otra: c };
}

/** Transición y mantenimiento: «quitar o suave» (propuesta §5.1). DOCTRINA. */
function otraFase(suave: OpcionDeCelda | null): Celda {
  return { opciones: suave ? [suave, quitar] : [quitar], procedencia: "DOCTRINA", fuente: "a decidir" };
}

/* ---- sin:carrera (§5.2, el caso más común: R11) ---------------------------- */

const seriesBici = op("series_bici", { accion: "sustituir", a: "ciclismo", zona: "misma", factorDuracion: R.carreraABiciCalidad, texto: "series de bici en la misma zona" });
const seriesBiciReducidas = op("series_bici_reducidas", {
  accion: "sustituir",
  a: "ciclismo",
  zona: "misma",
  factorDuracion: R.carreraABiciCalidad * P.factorSeriesEnPico,
  factorDeFase: P.factorSeriesEnPico,
  texto: "series de bici reducidas, misma zona",
});
const suaveBici = op("suave_bici", { accion: "sustituir", a: "ciclismo", zona: "suave", factorDuracion: R.carreraABiciSuave, texto: R.carreraABiciSuave === 2 ? "bici suave, el doble de tiempo" : `bici suave (×${String(R.carreraABiciSuave).replace(".", ",")} del tiempo)` });
const suaveBiciCorta = op("suave_bici_corta", { accion: "sustituir", a: "ciclismo", zona: "suave", factorDuracion: R.carreraABiciSuave * P.factorSuaveEnPico, factorDeFase: P.factorSuaveEnPico, texto: "bici suave corta" });
const suaveNado = op("suave_nado", { accion: "sustituir", a: "natacion", zona: "suave", factorDuracion: 1, texto: "nado suave" });
const largaBici = op("larga_bici", {
  accion: "sustituir",
  a: "ciclismo",
  zona: "suave",
  factorDuracion: R.carreraABiciSuave,
  texto: `larga de bici (×${String(R.carreraABiciSuave).replace(".", ",")} del tiempo)`,
});

export const MATRIZ_SIN_CARRERA: MatrizDeUnaRestriccion = {
  series: {
    base: { opciones: [seriesBici, suaveBici, quitar], procedencia: "RESPALDO", fuente: "R5, R7" },
    especifico: { opciones: [seriesBici, quitar], procedencia: "RESPALDO", fuente: "R5, R7" },
    pico: { opciones: [seriesBiciReducidas, quitar], procedencia: "RESPALDO", fuente: "R7, extrapolado" },
    descarga: { opciones: [quitar, suaveBici], procedencia: "DOCTRINA", fuente: "a decidir" },
    otra: otraFase(suaveBici),
  },
  suave: {
    base: { opciones: [suaveBici, suaveNado, quitar], procedencia: "RESPALDO", fuente: "R5" },
    especifico: { opciones: [suaveBici, quitar], procedencia: "RESPALDO", fuente: "R5" },
    pico: { opciones: [suaveBiciCorta, quitar], procedencia: "DOCTRINA", fuente: "a decidir" },
    descarga: { opciones: [quitar, suaveBici], procedencia: "DOCTRINA", fuente: "a decidir" },
    otra: otraFase(suaveBici),
  },
  larga: {
    base: { opciones: [largaBici, quitar], procedencia: "DOCTRINA", fuente: "decisión 6 (factor a calibrar)" },
    especifico: { opciones: [largaBici, quitar], procedencia: "DOCTRINA", fuente: "decisión 6 (factor a calibrar)" },
    pico: { opciones: [quitar, suaveBici], procedencia: "DOCTRINA", fuente: "a decidir" },
    descarga: { opciones: [quitar], procedencia: "DOCTRINA", fuente: "a decidir" },
    otra: otraFase(null),
  },
  // Técnica de carrera → fuerza preventiva / técnica sin impacto de su
  // biblioteca: el catálogo no tiene esa etiqueta (H7, decisión 5 sin
  // construir), así que por ahora se quita y se dice.
  tecnica: {
    base: { opciones: [quitar], procedencia: "DOCTRINA", fuente: "a decidir (sin «sin impacto» en el catálogo)" },
    especifico: { opciones: [quitar], procedencia: "DOCTRINA", fuente: "a decidir" },
    pico: { opciones: [quitar], procedencia: "DOCTRINA", fuente: "a decidir" },
    descarga: { opciones: [quitar], procedencia: "DOCTRINA", fuente: "a decidir" },
    otra: otraFase(null),
  },
};

/* ---- tope_zona:carrera:Z1|Z2 (§5.3, «sin series de carrera») --------------- */

const carreraAlTope = op("carrera_al_tope", { accion: "sustituir", a: "carrera", zona: "tope", factorDuracion: 1, texto: "carrera suave al tope de zona" });

export const MATRIZ_TOPE_ZONA_CARRERA: MatrizDeUnaRestriccion = {
  series: {
    base: { opciones: [seriesBici, carreraAlTope, quitar], procedencia: "RESPALDO", fuente: "R7" },
    especifico: { opciones: [seriesBici, carreraAlTope, quitar], procedencia: "RESPALDO", fuente: "R7" },
    pico: { opciones: [seriesBiciReducidas, quitar], procedencia: "RESPALDO", fuente: "R7, extrapolado" },
    descarga: { opciones: [quitar, carreraAlTope], procedencia: "DOCTRINA", fuente: "a decidir" },
    otra: otraFase(carreraAlTope),
  },
  // Rodaje, larga y técnica ya están bajo el tope: se mantienen.
  suave: igual({ opciones: [mantener], procedencia: "DOCTRINA", fuente: "ya está bajo el tope" }),
  larga: igual({ opciones: [mantener], procedencia: "DOCTRINA", fuente: "ya está bajo el tope" }),
  tecnica: igual({ opciones: [mantener], procedencia: "DOCTRINA", fuente: "ya está bajo el tope" }),
};

/* ---- tope_zona en natación o bici: degradar de zona, como el motor --------- */

const mismaAlTope = op("al_tope", { accion: "sustituir", a: null, zona: "tope", factorDuracion: 1, texto: "la misma disciplina al tope de zona" });

export const MATRIZ_TOPE_ZONA_OTRA: MatrizDeUnaRestriccion = {
  series: igual({ opciones: [mismaAlTope, quitar], procedencia: "DOCTRINA", fuente: "a decidir (lo que hace el motor: degradar de zona)" }),
  suave: igual({ opciones: [mantener], procedencia: "DOCTRINA", fuente: "ya está bajo el tope" }),
  larga: igual({ opciones: [mantener], procedencia: "DOCTRINA", fuente: "ya está bajo el tope" }),
  tecnica: igual({ opciones: [mantener], procedencia: "DOCTRINA", fuente: "ya está bajo el tope" }),
};

/* ---- sin:natacion (§5.4: hombro, oído, herida) — sin respaldo -------------- */

export const MATRIZ_SIN_NATACION: MatrizDeUnaRestriccion = {
  series: {
    base: { opciones: [quitar, seriesBici], procedencia: "DOCTRINA", fuente: "a decidir (sin respaldo en el brief)" },
    especifico: { opciones: [quitar, seriesBici], procedencia: "DOCTRINA", fuente: "a decidir" },
    pico: { opciones: [quitar], procedencia: "DOCTRINA", fuente: "a decidir" },
    descarga: { opciones: [quitar], procedencia: "DOCTRINA", fuente: "a decidir" },
    otra: otraFase(null),
  },
  suave: igual({ opciones: [quitar, suaveBici], procedencia: "DOCTRINA", fuente: "a decidir" }),
  larga: igual({ opciones: [quitar, suaveBici], procedencia: "DOCTRINA", fuente: "a decidir" }),
  // La técnica de nado no se sustituye: se pierde y se recupera después.
  tecnica: igual({ opciones: [quitar], procedencia: "DOCTRINA", fuente: "a decidir" }),
};

/* ---- sin:ciclismo (§5.5) --------------------------------------------------- */

const seriesCarrera = op("series_carrera", { accion: "sustituir", a: "carrera", zona: "misma", factorDuracion: R.biciACarrera, texto: `series de carrera en la misma zona (×${String(R.biciACarrera).replace(".", ",")} del tiempo)` });
const suaveCarrera = op("suave_carrera", { accion: "sustituir", a: "carrera", zona: "suave", factorDuracion: R.biciACarrera, texto: "carrera suave corta" });

export const MATRIZ_SIN_CICLISMO: MatrizDeUnaRestriccion = {
  series: {
    base: { opciones: [seriesCarrera, quitar], procedencia: "DOCTRINA", fuente: "a decidir" },
    especifico: { opciones: [seriesCarrera, quitar], procedencia: "DOCTRINA", fuente: "a decidir" },
    pico: { opciones: [quitar], procedencia: "DOCTRINA", fuente: "a decidir" },
    descarga: { opciones: [quitar], procedencia: "DOCTRINA", fuente: "a decidir" },
    otra: otraFase(null),
  },
  suave: igual({ opciones: [quitar, suaveCarrera, suaveNado], procedencia: "DOCTRINA", fuente: "a decidir" }),
  // La larga de bici NO se pasa a carrera: el impacto multiplicaría el riesgo (R11).
  larga: igual({ opciones: [quitar], procedencia: "DOCTRINA", fuente: "a decidir (R11: no a carrera)" }),
  tecnica: igual({ opciones: [quitar], procedencia: "DOCTRINA", fuente: "a decidir" }),
};

export const MATRIZ: Readonly<Record<ClaveDeMatriz, MatrizDeUnaRestriccion>> = {
  "sin:carrera": MATRIZ_SIN_CARRERA,
  "tope_zona:carrera": MATRIZ_TOPE_ZONA_CARRERA,
  "sin:natacion": MATRIZ_SIN_NATACION,
  "sin:ciclismo": MATRIZ_SIN_CICLISMO,
  "tope_zona:otra": MATRIZ_TOPE_ZONA_OTRA,
};

/** La celda de una restricción, tipo y fase. `null` = la matriz no dice nada (gym, por ejemplo). */
export function celdaDe(clave: ClaveDeMatriz, tipo: TipoDeSesion, fase: FaseDeLaMatriz): Celda | null {
  return MATRIZ[clave][tipo]?.[fase] ?? null;
}

/** La fase del bloque como la lee la matriz. `null` (sin decir) se lee como base. */
export function faseDeLaMatriz(fase: string | null | undefined): FaseDeLaMatriz {
  if (fase === "base" || fase === "especifico" || fase === "pico" || fase === "descarga") return fase;
  if (fase === "transicion" || fase === "mantenimiento") return "otra";
  return "base";
}

export const FASE_LABEL: Record<FaseDeLaMatriz, string> = {
  base: "bloque base",
  especifico: "bloque específico",
  pico: "bloque de pico",
  descarga: "descarga",
  otra: "transición",
};
