/**
 * LAS REGLAS DE LECTURA DE UNA TEMPORADA — lo que el modelo tiene que saber
 * para leer una temporada pasada del entrenador sin inventársela. UN sitio:
 * el prompt del resumen (`lib/ai/resumen-temporada-historica.ts`) las toma de
 * aquí y de ningún otro lado.
 *
 * No son reglas nuestras: cada una lleva su procedencia (`fuente`), y salen de
 * tres documentos medidos sobre sus dos años de TrainingPeaks:
 *   - `docs/specs/corpus-historico/propuesta.md` §10 — las reglas de lectura
 *     validadas a ciegas sobre dos temporadas (consolidación, notación, fuerza,
 *     dos calendarios, competiciones sin fila, nunca lo ejecutado).
 *   - `docs/specs/importacion-historico-coach/metodologia-destilada.md` —
 *     P1-P14 y §2 «la escalera es el mesociclo».
 *   - `docs/specs/importacion-historico-coach/progresiones.md` — R1-R6.
 *
 * Lo que ya vive en código se CITA, no se copia: el recorte MEDIDO de sus
 * semanas de descarga es `VOLUMEN_DESCARGA_MEDIDO_P8` (P8). Es un hecho de su
 * historia, no el factor del motor (`MICROCYCLE_TYPE_FACTORS.REC`, que desde
 * el 17-oct-2026 lee `factor-de-descarga.ts`): recalibrar el motor no cambia
 * lo que él hizo.
 *
 * `fuente` no viaja al modelo (son tokens que no le sirven para leer): está
 * para auditar de dónde sale cada frase y para el test que exige que ninguna
 * regla se quede sin procedencia.
 *
 * Puro. Lo llama `lib/ai/resumen-temporada-historica.ts`.
 */

import { VOLUMEN_DESCARGA_MEDIDO_P8 } from "@/lib/periodization/microcycle-type-factors";

export interface ReglaDeLectura {
  /** Identificador estable (para los tests y para citarla en un veredicto). */
  id: string;
  /** La frase que va al prompt, dirigida al modelo. */
  texto: string;
  /** De dónde sale: documento y sección. No viaja al modelo. */
  fuente: string;
}

/** «×0,67» — el recorte de la descarga, leído de su sitio (P8). */
const RECORTE_DESCARGA = VOLUMEN_DESCARGA_MEDIDO_P8.toLocaleString("es-ES");

export const REGLAS_DE_LECTURA: readonly ReglaDeLectura[] = [
  {
    id: "solo-lo-planificado",
    texto:
      "Lees solo lo PLANIFICADO: lo que el entrenador mandó, nunca lo que el atleta hizo. No hay " +
      "comentarios, RPE ni duración hecha, y no los supongas. Una semana sin filas es una semana " +
      "sin nada planificado (o una competición), no una semana que el atleta se saltó.",
    fuente:
      "corpus-historico/propuesta.md §10 «Nunca usar lo ejecutado» (una bajada de 3 semanas era " +
      "que el atleta dejó de subir archivos); importador-tp-atletas/propuesta.md §3.2",
  },
  {
    id: "esqueleto-no-etiquetas",
    texto:
      "Su notación cambia de una temporada a otra: reconoce el estímulo por el ESQUELETO del texto " +
      "(repeticiones × duración o distancia, zona, descanso), nunca por una etiqueta, un código o " +
      "el nombre que le da a la serie.",
    fuente: "corpus-historico/propuesta.md §10 (7 de 12 marcadores léxicos de 24/25 desaparecen en 25/26)",
  },
  {
    id: "escalera-es-mesociclo",
    texto:
      "La escalera es el mesociclo: un peldaño por semana, en el mismo hueco del calendario. La " +
      "zona no cambia dentro de una escalera (en natación, nunca): un cambio de zona es un cambio " +
      "de bloque. Lo que progresa es la dosis, ~+20 % por peldaño (+1 repetición o +2' de " +
      "intervalo), o la forma: menos repeticiones más largas (8x2' → 4x6' → 3x8' Z4). De un " +
      "peldaño al siguiente solo cambia una isla del texto; el resto se copia tal cual. En " +
      "neuromuscular (Z7-Z8) no progresa el volumen sino el descanso (R'=5' → 3' → nada) con el " +
      "trabajo total fijo.",
    fuente:
      "metodologia-destilada.md §2, P1, P4, P5; progresiones.md R1 (mediana 7 días), R2 (zona " +
      "constante 86 %, nado 22/22), R3 (×1,20), R4 (66 % una sola isla), R6",
  },
  {
    id: "consolidacion-cierra",
    texto:
      "La consolidación anuncia el cierre del bloque: acumular → acumular → consolidar → cerrar. " +
      "Cuando una serie deja de fraccionarse y se alarga (3x12' → 1x20'), es la última de su " +
      "familia y hay frontera de bloque en dos semanas o menos.",
    fuente: "corpus-historico/propuesta.md §10 (7 de 7 casos); progresiones.md R5, forma 1",
  },
  {
    id: "escalera-acaba-bajando",
    texto:
      "Una escalera casi nunca acaba en su pico: termina en una semana de descarga, justo antes de " +
      "una, en una competición o consolidando. A veces el último peldaño es solo el calentamiento: " +
      "la activación del día antes de competir.",
    fuente: "progresiones.md R5 (82 % acaba con freno; solo 25 % en el pico); metodologia-destilada.md P7",
  },
  {
    id: "descarga-conserva-calidad",
    texto:
      `En la semana de descarga recorta el volumen aeróbico (el total baja a ≈×${RECORTE_DESCARGA}) y ` +
      "conserva la calidad: una semana corta que sigue teniendo Z4-Z8 es descarga, no un bloque " +
      "nuevo. La única descarga total es la de Navidad.",
    fuente: "metodologia-destilada.md P8 (10 de 11 descargas con Z4+); VOLUMEN_DESCARGA_MEDIDO_P8",
  },
  {
    id: "fuerza-declara-fase",
    texto:
      "El esquema de fuerza declara la fase: cuando cambia (series × repeticiones × %1RM) hay " +
      "frontera de bloque. La fuerza se concentra en el mes después de la carrera principal y " +
      "progresa al revés que la resistencia: más intensidad y menos repeticiones (3x8 → 4x6 → 4x5).",
    fuente: "corpus-historico/propuesta.md §10 (6 de 6 cambios en frontera); metodologia-destilada.md P12",
  },
  {
    id: "dos-calendarios",
    texto:
      "Hay DOS calendarios superpuestos: el suyo y el del club de natación (de noviembre a mayo). " +
      "Sepáralos ANTES de interpretar: la natación del club lleva su propio ritmo y no marca las " +
      "fronteras de sus bloques; si los mezclas, la natación se lee como ruido.",
    fuente: "corpus-historico/propuesta.md §10",
  },
  {
    id: "competiciones-sin-fila",
    texto:
      "Una competición puede no tener fila. Se deduce por la forma: afinamiento (baja el volumen y " +
      "queda algo de calidad), una víspera con una sesión corta de activación y días o semanas de " +
      "silencio después. Ojo: el tipo «Brick» de TrainingPeaks lo usa para pliometría; no encadena " +
      "bici y carrera.",
    fuente:
      "corpus-historico/propuesta.md §10; metodologia-destilada.md §5 «No hace bricks» (las 6 " +
      "etiquetadas Brick son pliometría) y P7",
  },
  {
    id: "aerobico-sin-escribir",
    texto:
      "No escribe el entreno fácil: «Z1» más una duración es una sesión completa, no una fila " +
      "incompleta. Solo detalla lo que tiene estructura (Z3-Z8).",
    fuente: "metodologia-destilada.md P13 (108 de 188 sesiones de bici solo «Z1» + duración)",
  },
  {
    id: "material-es-carga",
    texto:
      "En natación el material y la respiración son carga, no adorno: AL aletas, PA palas, TUBO " +
      "snorkel, PN pies, BR pull (pull-buoy), RESP C3/C5. Cambiarlos es progresar sin tocar la zona. El " +
      "calentamiento de natación es trabajo técnico, no relleno.",
    fuente: "metodologia-destilada.md P9 y P3",
  },
];

/** Las reglas como bloque de texto para el prompt (sin sus fuentes). */
export function textoDeLasReglas(reglas: readonly ReglaDeLectura[] = REGLAS_DE_LECTURA): string {
  return reglas.map((r, i) => `${i + 1}. ${r.texto}`).join("\n");
}
