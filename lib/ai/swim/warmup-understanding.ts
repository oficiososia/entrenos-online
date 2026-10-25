/**
 * ENTENDER UN CALENTAMIENTO — la lectura HOLÍSTICA, en una sola llamada.
 *
 * Instrucción del entrenador (2026-08-16), literal:
 *   *"El calentamiento no puede tener el mismo parser que el resto, sobre todo
 *    la natación: tiene que hacerlo un agente tipo swim-pro que entienda todo en
 *    su conjunto y después lo modifique."*
 *
 * ── POR QUÉ NO VALE EL PARSER GENÉRICO ───────────────────────────────────────
 * No es una opinión, está medido:
 *
 *  · El segmentador anterior CORTABA LA CABEZA DE UN SET DE SU CUERPO. Su
 *    escalera de los sábados acaba en `2x400/10" 100Z1 - 100 prog Z3`: el corte
 *    dejó `2x400/10"` sola —sin zona y sin contenido— y mandó el `100Z1 - 100
 *    prog Z3` al bloque principal. Daba 6 islas donde él escribió 4 series, y
 *    deformó 16 de 82 mediciones.
 *  · Su vocabulario ROMPE LOS `\b` DE LAS REGEX: en `25DESC` no hay frontera de
 *    palabra entre el `5` y la `D`, y en `5CLPROG` el `CL` va pegado al `PROG`.
 *    Un detector con `\b` no ve ni uno.
 *  · Reescribir en notación PIERDE estilo y material: dos propuestas que el
 *    modelo pensó distintas salieron byte-idénticas porque la diferencia vivía
 *    en campos que la notación no emite.
 *
 * ── LA REGLA DE ESTE MÓDULO: AL ENTENDER NO SE REESCRIBE ─────────────────────
 * `textoOriginal` de cada tramo es **VERBATIM**. Y no se pide y se confía: se
 * COMPRUEBA (`comprobarLectura`) que cada tramo es un trozo literal del texto
 * del entrenador y que entre todos lo cubren. Un agente que "mejora" la
 * ortografía de su prescripción mientras la lee ha destruido el dato.
 *
 * ── QUÉ ES ORÁCULO AQUÍ: NADA ────────────────────────────────────────────────
 * El agente NO es la verdad y el parser TAMPOCO. `contrastarMetros` mide con
 * los dos (parser real + regex de respaldo) y, cuando no coinciden, lo DECLARA
 * en vez de elegir ganador. El juez es el entrenador leyendo.
 *
 * NO ESCRIBE NADA salvo `ai_usage` (registro de coste).
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { openai } from "@ai-sdk/openai";
import { z } from "zod";

import type { Database } from "@/lib/database.types";
import { generateObjectGuarded } from "@/lib/ai/generate-object-guarded";
import { modelFor } from "@/lib/ai/model-config";
import { recordAiUsage, type CosteDeLlamada } from "@/lib/ai/usage-recorder";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { summarizeWorkload } from "@/lib/workouts/progression";
import { metrosDelTexto, zonaMaximaDelTexto } from "@/lib/library/warmup-checks";
import { MAX_SERIES_ACTIVACION } from "@/lib/library/warmup-doctrine";

type Db = SupabaseClient<Database>;

/* ========================================================================== */
/* Papeles                                                                    */
/* ========================================================================== */

/**
 * Los cuatro papeles medidos sobre sus calentamientos, más `sin_declarar`.
 *
 * `sin_declarar` NO está en `PAPELES_CALENTAMIENTO` (`warmup-checks.ts`) a
 * propósito: allí el papel es una CLASIFICACIÓN que el código deriva y siempre
 * cae en alguna casilla. Aquí es una LECTURA, y "no lo sé" es una respuesta
 * legítima —y mucho mejor que forzar `entrada` sobre un tramo ambiguo, que es
 * como se fabrican mediciones falsas. `papelParaDoctrina` lo traduce cuando hay
 * que ejecutar la doctrina, y lo hace por ZONA, que es lo que ella mira.
 */
export const PAPELES_TRAMO = [
  "entrada",
  "tecnica",
  "aproximacion",
  "activacion",
  "sin_declarar",
] as const;

export type PapelTramo = (typeof PAPELES_TRAMO)[number];

/* ========================================================================== */
/* SU vocabulario                                                             */
/* ========================================================================== */

/** Material: sigla → qué es. Lo que él escribe, tal y como lo escribe. */
export const MATERIAL_TOKENS: Readonly<Record<string, string>> = {
  AL: "aletas",
  PA: "palas",
  // `PN` es PATADA (piernas), no «pull» — la palabra «pull» significa lo
  // contrario (brazos) y estaba aquí delante de la aclaración correcta. El
  // parser lo tiene bien desde el 2026-08-12: *«`PN`/`PS` son PIES (patada), no
  // pull. Él se corrigió en el dictado y el corpus lo confirma»*.
  PN: "pies (patada, a menudo con tabla)",
  PS: "pies",
  // Dictada por él el 2026-08-28: *«`PL` que son pies»*. No estaba en ninguna
  // de las cuatro copias del glosario.
  PL: "pies",
  // `BR` es PULL (pull buoy), siempre: dictado del entrenador, 2026-10-25
  // (*«`br pa tubo` = pull + palas + tubo»*). Aquí ponía «brazos».
  BR: "pull (pull-buoy)",
  TUBO: "tubo (snorkel frontal)",
  TABLA: "tabla",
  PULL: "pull-buoy",
  PALAS: "palas",
  ALETAS: "aletas",
};

/** Estilos: sigla → estilo. Para él son VARIEDAD, no técnica. */
export const ESTILO_TOKENS: Readonly<Record<string, string>> = {
  M: "mariposa",
  ESP: "espalda",
  BZ: "braza",
  CR: "crol",
  EST: "estilos",
};

/**
 * Resto de su jerga que aparece PEGADA a números y a otras siglas. Está aquí
 * para que el segmentador de siglas sepa partir `5CLPROG` en `CL` + `PROG`.
 */
export const OTROS_TOKENS: Readonly<Record<string, string>> = {
  RT: "ritmo",
  CL: "ciclos de brazada (5CL = 5 ciclos = 10 brazadas)",
  DESC: "descompensado (ejercicio de técnica: patada y posición del cuerpo)",
  PROG: "progresivo",
  PORG: "progresivo (su errata habitual)",
  TEC: "técnica",
  TECNICA: "técnica",
  TCA: "técnica",
  REC: "recuperación",
  RECP: "recuperación",
  SV: "suave",
  VR: "variado",
  TOPE: "a tope (máxima intensidad)",
  POS: "posiciones",
  RESP: "respiración",
  AER: "aeróbico",
  MAX: "máximo",
  DESL: "deslizamiento",
  PM: "punto muerto",
  // ERA FALSO: aquí ponía «puño mano derecha». El parser dice desde el
  // 2026-08-12 que `PMD` es PUNTO MUERTO DOBLE, y él lo confirmó el 2026-08-28
  // al leer la pantalla: *«`PMD` de punto muerto doble»*. Dos copias del mismo
  // glosario habían derivado hasta afirmar cosas contrarias, y ésta era la que
  // se le mandaba al modelo en el prompt. La tabla buena vive ahora en
  // `@/lib/workouts/vocabulario-natacion`.
  PMD: "punto muerto doble",
  LAT: "lateral",
};

/** Vocabulario completo para el prompt. Un solo sitio, dos prompts. */
export const VOCABULARIO_DEL_ENTRENADOR = `SU VOCABULARIO (no lo traduzcas, no lo "corrijas", no lo normalices):
- MATERIAL: AL aletas · PA palas · PN/PS/PL pies (patada, a menudo con tabla) · BR pull (pull-buoy) · TUBO snorkel frontal · TABLA tabla · PULL pull-buoy.
- EJERCICIOS: PM punto muerto · PMD punto muerto doble · GAMBRILL · DESC descompensado · VML virajes muy largos · N1BZ nado a un brazo · PUÑOS.
- ESTILOS: M mariposa · ESP espalda · BZ braza · CR crol · EST estilos. Para él los estilos son VARIEDAD, no técnica: un tramo "1 Z1 - 1 ESP" alterna crol y espalda, no es un ejercicio técnico.
- RT = ritmo. CL = ciclos de brazada (5CL = 5 ciclos = 10 brazadas, uno por brazo). DESC = descompensado, un EJERCICIO de técnica (patada y posición del cuerpo) que se nada DENTRO de la serie; NO es descanso. PROG (o PORG, su errata) = progresivo. TOPE = a tope. SV = suave. VR = variado.
- "salidas" = salidas DESDE EL POYETE (el bloque de salida). "salida de pared" o "viraje" NO es poyete: es el impulso del muro.
- \`c/1'15"\` es una SALIDA (tiempo de ciclo: sales cada 1'15"), NO un descanso. \`/10"\` o \`r=10"\` sí son descanso.
- Las siglas van PEGADAS a los números y entre sí: \`25DESC\` es 25 m de descanso, \`5CLPROG\` es 5 ciclos progresivos, \`25M25Z1\` es 25 de mariposa y 25 en Z1. No las separes al citarlas.`;

/* ========================================================================== */
/* Lectura determinista de siglas                                             */
/* ========================================================================== */

const TODOS_LOS_TOKENS = [
  ...Object.keys(MATERIAL_TOKENS),
  ...Object.keys(ESTILO_TOKENS),
  ...Object.keys(OTROS_TOKENS),
];

/** Los largos primero: `PALAS` antes que `PA`, `TECNICA` antes que `TEC`. */
const TOKENS_ORDENADOS = [...new Set(TODOS_LOS_TOKENS)].sort((a, b) => b.length - a.length);

/**
 * Parte una tira de letras en siglas conocidas (`CLPROG` → `CL` + `PROG`).
 * Devuelve `null` si no se puede partir entera: eso significa que es una
 * palabra suya en castellano ("saltando", "ondulatorio") y no una sigla.
 *
 * Es lo que sustituye a los `\b`, que aquí NO funcionan: entre el `5` y la `D`
 * de `25DESC` no hay frontera de palabra, y `CL` y `PROG` van pegadas.
 */
export function partirEnSiglas(tira: string): string[] | null {
  const t = tira.toUpperCase();
  if (!t) return null;
  const memo = new Map<number, string[] | null>();
  const desde = (i: number): string[] | null => {
    if (i === t.length) return [];
    if (memo.has(i)) return memo.get(i)!;
    memo.set(i, null); // corta ciclos
    for (const tok of TOKENS_ORDENADOS) {
      if (!t.startsWith(tok, i)) continue;
      const resto = desde(i + tok.length);
      if (resto) {
        const r = [tok, ...resto];
        memo.set(i, r);
        return r;
      }
    }
    memo.set(i, null);
    return null;
  };
  return desde(0);
}

export interface TokensLeidos {
  material: string[];
  estilos: string[];
  otros: string[];
  /** Tiras de letras que no son jerga suya (palabras en castellano). */
  palabras: string[];
}

/**
 * Siglas de un texto suyo, LEÍDAS SIN `\b`.
 *
 * Se recorren las tiras de letras (no las "palabras": los números no cortan) y
 * cada una se intenta partir en siglas conocidas. Lo que no se parte entero se
 * devuelve como palabra, no se fuerza.
 */
export function tokensDeVocabulario(texto: string): TokensLeidos {
  const material = new Set<string>();
  const estilos = new Set<string>();
  const otros = new Set<string>();
  const palabras: string[] = [];

  for (const m of texto.matchAll(/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+/g)) {
    const tira = m[0];
    // Las palabras con acento o ñ son castellano, no siglas suyas.
    if (/[ÁÉÍÓÚÜÑáéíóúüñ]/.test(tira)) {
      palabras.push(tira);
      continue;
    }
    const siglas = partirEnSiglas(tira);
    if (!siglas) {
      palabras.push(tira);
      continue;
    }
    for (const s of siglas) {
      if (s in MATERIAL_TOKENS) material.add(s);
      else if (s in ESTILO_TOKENS) estilos.add(s);
      else otros.add(s);
    }
  }

  return {
    material: [...material],
    estilos: [...estilos],
    otros: [...otros],
    palabras,
  };
}

/* ========================================================================== */
/* Normalización para comparar (NO para reescribir)                           */
/* ========================================================================== */

/**
 * Unifica comillas tipográficas, `×`, espacios raros y espacios repetidos.
 *
 * SOLO se usa para COMPARAR (¿es este tramo un trozo literal de su texto?).
 * Nunca se guarda ni se le enseña: su texto se le devuelve como él lo escribió.
 */
export function normalizarParaComparar(s: string): string {
  return s
    .replace(/[’‘′´`]/g, "'")
    .replace(/[”“″]/g, '"')
    .replace(/[×✕]/g, "x")
    .replace(/ /g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Los separadores que puso la IMPORTACIÓN, no él.
 *
 * Una pieza suya llega de la BD con sus series pegadas por ` · `
 * (`warmup-piece-source.ts`). Ese punto medio NO es texto del entrenador: es la
 * costura. Cazado en la primera tanda en vivo (`cal-agente-34481`): el agente
 * devolvió los tramos con la costura dentro (`8x50/10" 1 Z1 - 1 25M25Z1 ·`) y la
 * comprobación de VERBATIM la dio por buena —porque literalmente estaba en el
 * texto— y luego esa costura viajó a la pieza modificada, que salió con
 * `… · + 4x100…`. Se limpia de los bordes Y SE DICE, que es lo que distingue
 * arreglarlo de taparlo.
 */
export const SEPARADORES_DE_IMPORTACION = /^[\s·|]+|[\s·|+]+$/g;

/** Quita la costura de la importación de los bordes de un tramo. */
export function limpiarSeparadoresDeImportacion(texto: string): string {
  return texto.replace(SEPARADORES_DE_IMPORTACION, "").trim();
}

/**
 * Distancia UNITARIA de un tramo (`8x50/10" …` → 50; `800/20" AL PA Z1` → 800).
 * Es lo que hace falta para ver si hay ESCALERA DE LONGITUD, que se mide sobre
 * la distancia de cada repetición y no sobre el total del tramo.
 */
export function distanciaUnitariaDelTexto(texto: string): number | null {
  const conRepes = /(\d{1,3})\s*[x×]\s*(\d{2,4})/i.exec(texto);
  if (conRepes) return Number(conRepes[2]);
  const suelta = /(?<![x×]\s?)(?<![r|R]=)(\d{2,4})/.exec(texto);
  if (suelta) {
    const n = Number(suelta[1]);
    if (n >= 25 && n % 25 === 0) return n;
  }
  return null;
}

/**
 * ¿Las distancias unitarias suben en escalera (≥3 escalones estrictos)?
 *
 * Su calentamiento de los sábados —50→100→200→400— es una ESTRUCTURA LEGÍTIMA
 * que rompe el orden de papeles (la doctrina lo dice: avisa, no veta). Se
 * detecta aquí en código para poder CONTRASTARLO con lo que diga el agente, en
 * vez de creerle.
 */
export function esEscaleraPorMedida(textos: readonly string[]): boolean {
  // Los tramos que no se pueden medir NO cuentan como escalón, pero tampoco
  // tumban la lectura: hacen falta 3 escalones estrictos entre los medibles.
  const conocidas = textos
    .map(distanciaUnitariaDelTexto)
    .filter((d): d is number => d != null);
  if (conocidas.length < 3) return false;
  return conocidas.every((d, i) => i === 0 || d > conocidas[i - 1]);
}

/**
 * ¿Este tramo parece una CABEZA sin su CUERPO?
 *
 * La avería medida: `2x400/10"` — repeticiones y distancia, y NADA más. Ni
 * zona, ni estilo, ni material, ni contenido. En su escritura eso casi nunca
 * pasa: el `100Z1 - 100 prog Z3` que le correspondía se lo llevó el corte al
 * bloque siguiente.
 *
 * Es una SOSPECHA, no un veredicto: `2x400/10"` a secas también puede ser
 * exactamente lo que quiso escribir. Por eso sale como aviso.
 */
export function pareceCabezaSinCuerpo(texto: string): boolean {
  const t = normalizarParaComparar(texto);
  if (!/\d\s*[x×]\s*\d/i.test(t)) return false; // no tiene cabeza de set
  if (zonaMaximaDelTexto(t) !== null) return false;
  const { material, estilos, otros } = tokensDeVocabulario(t);
  if (material.length + estilos.length + otros.length > 0) return false;
  // Solo números, la x, el descanso y puntuación ⇒ cabeza pelada.
  return !/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/.test(t.replace(/[xX]/g, ""));
}

/* ========================================================================== */
/* Tipos de la lectura                                                        */
/* ========================================================================== */

export interface TramoLeido {
  /** SU texto, VERBATIM. El agente no reescribe al entender. */
  textoOriginal: string;
  papel: PapelTramo;
  /** Metros del tramo entero (repeticiones incluidas). `null` si no consta. */
  metros: number | null;
  /** Segundos, si el tramo se mide en tiempo en vez de en metros. */
  segundos: number | null;
  /** Zona declarada (`"Z1"`..`"Z8"`), o `null`. */
  zona: string | null;
  /** Siglas de material presentes (`AL`, `PA`, `PN`, `PS`, `BR`, `TUBO`…). */
  material: string[];
  /** Siglas de estilo presentes (`M`, `ESP`, `BZ`, `CR`). */
  estilos: string[];
  /** Foco técnico del tramo, en sus palabras. `null` si no lleva. */
  focoTecnico: string | null;
}

export interface LecturaCalentamiento {
  tramos: TramoLeido[];
  /** Total que declara el AGENTE (m). Se contrasta, no se cree. */
  totalMetrosDeclarado: number | null;
  /** Cuántos tramos lee como activación. */
  nActivaciones: number;
  /** ¿Es una escalera de longitud (50→100→200→400)? Lo dice el agente. */
  esEscaleraDeLongitud: boolean;
  /** Foco técnico dominante de la pieza, en sus palabras. */
  focoTecnicoDominante: string | null;
  /**
   * Si el agente cree que el corte que le han dado parte una serie por la
   * mitad. Es la avería que motivó todo esto; se le pregunta explícitamente.
   */
  notaDeFrontera: string | null;
  /** Qué es este calentamiento, en 1-3 frases y en el idioma del entrenador. */
  lecturaGlobal: string;
}

export type EstadoLectura = "ok" | "aviso" | "no_aplica";

export type ComprobacionLecturaId =
  | "verbatim"
  | "cobertura"
  | "suma_de_tramos"
  | "contraste_parser"
  | "siglas_vistas"
  | "escalera_contrastada"
  | "cabeza_sin_cuerpo"
  | "activaciones_leidas";

export interface ComprobacionLectura {
  id: ComprobacionLecturaId;
  estado: EstadoLectura;
  titulo: string;
  detalle: string;
}

export interface ContrasteDeMetros {
  /** Suma de los tramos que el agente ha leído. */
  metrosDelAgente: number | null;
  /** Total que el agente DECLARA (puede no cuadrar con la suma de sus tramos). */
  metrosDeclaradosPorElAgente: number | null;
  /** `parseWorkoutDescription` + `summarizeWorkload`. `null` si no pudo leer. */
  metrosDelParser: number | null;
  /** Respaldo grosero (`metrosDelTexto`), para cuando el parser se rinde. */
  metrosDeLaRegex: number | null;
  parserPudoLeer: boolean;
  /** Diferencias entre las tres medidas, en texto. Vacío = coinciden. */
  discrepancias: string[];
}

export interface ResultadoEntender {
  lectura: LecturaCalentamiento;
  comprobaciones: ComprobacionLectura[];
  contraste: ContrasteDeMetros;
  /** Comprobaciones en rojo, en texto plano. */
  avisos: string[];
  /** Lo que costó la llamada (null con `generate` inyectado o si no se pudo calcular). */
  coste: CosteDeLlamada | null;
  /** Milisegundos de la llamada al modelo, medidos AQUÍ (no en el navegador). */
  latenciaMs: number;
}

/* ========================================================================== */
/* Schema del modelo                                                          */
/* ========================================================================== */

const TramoSchema = z.object({
  textoOriginal: z
    .string()
    .min(1)
    .max(400)
    .describe("EL TEXTO DEL ENTRENADOR, VERBATIM. Copiado carácter a carácter, sin reescribir."),
  papel: z.enum(PAPELES_TRAMO),
  metros: z.number().int().min(0).max(20000).nullable(),
  segundos: z.number().int().min(0).max(20000).nullable(),
  zona: z.string().max(12).nullable(),
  material: z.array(z.string().max(12)).max(8),
  estilos: z.array(z.string().max(12)).max(8),
  focoTecnico: z.string().max(200).nullable(),
});

const LecturaSchema = z.object({
  tramos: z.array(TramoSchema).min(1).max(12),
  totalMetrosDeclarado: z.number().int().min(0).max(20000).nullable(),
  esEscaleraDeLongitud: z.boolean(),
  focoTecnicoDominante: z.string().max(200).nullable(),
  notaDeFrontera: z.string().max(600).nullable(),
  lecturaGlobal: z.string().min(1).max(900),
});

export type SalidaDelModeloEntender = z.infer<typeof LecturaSchema>;

/* ========================================================================== */
/* Prompt                                                                     */
/* ========================================================================== */

export const SISTEMA_ENTENDER = `Eres el propio entrenador de triatlón releyendo un CALENTAMIENTO DE NATACIÓN que escribió él mismo. No eres un parser: lees la pieza ENTERA y la entiendes en su conjunto, como quien reconoce su propia letra.

TU REGLA NÚMERO UNO: **NO REESCRIBES NADA**. El campo \`textoOriginal\` de cada tramo es el texto del entrenador COPIADO CARÁCTER A CARÁCTER — con sus erratas ("PORG"), sus comillas, sus puntos y sus espacios. Si "mejoras" un solo carácter, has destruido el dato. Entender es leer, no corregir.

${VOCABULARIO_DEL_ENTRENADOR}

CÓMO SE PARTE EN TRAMOS:
- Un TRAMO es una serie suya completa: la cabeza (\`8x50/10"\`) CON su cuerpo (\`1 Z1 - 1 25M25Z1\`). Nunca separes una cabeza de repeticiones de su contenido: ese es el error que hay que dejar de cometer.
- Los tramos, en ORDEN y sin solaparse. Juntos tienen que cubrir TODO el texto que se te da: no te dejes nada fuera ni inventes nada que no esté.
- El « · » que puedas ver entre series NO es texto del entrenador: es la costura que puso la importación al pegar sus series. No lo metas dentro de ningún \`textoOriginal\`.

PAPELES (los cuatro que él escribe, más "sin_declarar" si de verdad no se puede decir):
- "entrada": soltar, rodaje suave, lo que abre la pieza.
- "tecnica": ejercicios técnicos (educativos, drills, ciclos contados, posiciones). Los ESTILOS por sí solos NO son técnica.
- "aproximacion": rodaje que ya empuja (Z2) sin llegar a ser activación.
- "activacion": el tramo que sube a Z3 o más, o los progresivos que rematan buscando el ritmo del principal.
- "sin_declarar": úsalo de verdad cuando no se pueda saber. Es mejor que forzar una casilla.

QUÉ MÁS TE PREGUNTO:
- "esEscaleraDeLongitud": ¿las distancias de cada repetición SUBEN escalón a escalón (50 → 100 → 200 → 400)? Es una forma suya legítima que rompe el orden habitual de papeles. Di la verdad, no lo que "debería" ser.
- "notaDeFrontera": si sospechas que el trozo que te han dado CORTA una serie por la mitad —una cabeza de repeticiones que se ha quedado sin su contenido, o un contenido huérfano al principio—, DILO aquí con el tramo concreto. Si el corte está bien, devuelve null. NO te lo inventes por quedar bien.
- "lecturaGlobal": 1-3 frases: qué es este calentamiento y para qué prepara. En su idioma, sin florituras.

NO JUZGUES la pieza (ni el tamaño, ni si le falta activación): eso lo hace otro. Aquí solo se lee.`;

export interface EntenderParams {
  /** El texto CRUDO del calentamiento completo, tal y como lo escribió él. */
  textoCrudo: string;
  /** Zona del principal al que precede, si consta (solo contexto). */
  mainZone?: string | null;
  /**
   * Lo que viene DETRÁS en su sesión (principal, vuelta a la calma…). Sirve
   * para dos cosas: entender para qué prepara, y poder decir si el corte que le
   * han dado al calentamiento se ha llevado media serie al otro lado.
   */
  textoPosterior?: string | null;
  poolLengthM?: 25 | 50;
  /** Nivel del atleta, si consta (solo contexto). */
  levelN?: number | null;
}

export function construirPromptEntender(params: EntenderParams): string {
  const l: string[] = [
    "## El calentamiento, tal y como lo escribió el entrenador",
    "",
    "```",
    params.textoCrudo.trim(),
    "```",
    "",
  ];

  if (params.textoPosterior?.trim()) {
    l.push(
      "## Lo que viene DETRÁS en la misma sesión (contexto, NO lo leas como parte del calentamiento)",
      "",
      "```",
      params.textoPosterior.trim(),
      "```",
      "",
      "Mira este trozo por si el corte del calentamiento se ha llevado ahí el contenido de su última serie. Si es así, dilo en `notaDeFrontera`. Pero los tramos que devuelvas salen SOLO del bloque de arriba.",
      "",
    );
  }

  l.push("## Contexto");
  l.push(`- Zona de la serie principal: ${params.mainZone ?? "(no consta)"}`);
  l.push(`- Piscina: ${params.poolLengthM ?? 25} m`);
  if (params.levelN != null) l.push(`- Nivel del atleta: N${params.levelN}`);
  l.push("");
  l.push("## Tarea");
  l.push(
    "Léelo entero y devuélvelo entendido: sus tramos VERBATIM con su papel, sus metros, su zona, su material y sus estilos, más la lectura global.",
  );

  return l.join("\n");
}

/* ========================================================================== */
/* Comprobaciones deterministas SOBRE LA SALIDA DEL MODELO                    */
/* ========================================================================== */

/** Traduce el papel leído a la casilla que la doctrina sabe juzgar. */
export function papelParaDoctrina(
  papel: PapelTramo,
  zona: string | null,
): "entrada" | "tecnica" | "aproximacion" | "activacion" {
  if (papel !== "sin_declarar") return papel;
  // Sin papel declarado manda la ZONA, que es lo que mira la doctrina.
  const z = zonaMaximaDelTexto(zona ?? "");
  const n = z ? Number(z.slice(1)) : null;
  if (n != null && n >= 3) return "activacion";
  if (n != null && n > 1) return "aproximacion";
  return "entrada";
}

/** Las dos comprobaciones de texto que no dependen de la disciplina. */
export interface ComprobacionDeTexto {
  id: "verbatim" | "cobertura";
  estado: "ok" | "aviso";
  titulo: string;
  detalle: string;
}

/**
 * VERBATIM y COBERTURA: ¿cada tramo es un trozo literal de su texto, y no se ha
 * quedado nada suyo fuera? Pura mecánica de texto, igual en natación y en
 * bici/carrera: la usan los dos `comprobarLectura*`.
 */
export function comprobarVerbatimYCobertura(
  textoCrudo: string,
  textosOriginales: readonly string[],
): ComprobacionDeTexto[] {
  const crudo = normalizarParaComparar(textoCrudo);
  const crudoLower = crudo.toLowerCase();
  const cs: ComprobacionDeTexto[] = [];

  /* ── 1. VERBATIM: ¿cada tramo es un trozo literal de su texto? ─────────── */
  const reescritos: string[] = [];
  const spans: Array<[number, number]> = [];
  let cursor = 0;
  for (const textoOriginal of textosOriginales) {
    const frag = normalizarParaComparar(textoOriginal);
    if (!frag) continue;
    let i = crudoLower.indexOf(frag.toLowerCase(), cursor);
    if (i < 0) i = crudoLower.indexOf(frag.toLowerCase()); // fuera de orden, pero está
    if (i < 0) {
      reescritos.push(textoOriginal);
      continue;
    }
    spans.push([i, i + frag.length]);
    cursor = i + frag.length;
  }
  cs.push({
    id: "verbatim",
    estado: reescritos.length === 0 ? "ok" : "aviso",
    titulo: "Los tramos son SU texto, sin reescribir",
    detalle:
      reescritos.length === 0
        ? `Los ${textosOriginales.length} tramos aparecen literalmente en el texto del entrenador.`
        : `${reescritos.length} tramo(s) NO aparecen literalmente: ${reescritos
            .map((t) => `«${t}»`)
            .join(", ")}. El agente los ha reescrito al entender, que es justo lo que no puede hacer.`,
  });

  /* ── 2. COBERTURA: ¿se ha dejado texto suyo fuera? ─────────────────────── */
  const cubierto = new Array(crudo.length).fill(false);
  for (const [a, b] of spans) for (let i = a; i < b; i++) cubierto[i] = true;
  const huecos: string[] = [];
  let inicio = -1;
  for (let i = 0; i <= crudo.length; i++) {
    const dentro = i < crudo.length && !cubierto[i];
    if (dentro && inicio < 0) inicio = i;
    if (!dentro && inicio >= 0) {
      const frag = crudo.slice(inicio, i).trim();
      // Los separadores sueltos (espacios, puntos, "|") no son contenido perdido.
      if (frag.replace(/[\s.,;:|+·-]/g, "").length > 0) huecos.push(frag);
      inicio = -1;
    }
  }
  const cubiertos = cubierto.filter(Boolean).length;
  const pct = crudo.length > 0 ? Math.round((cubiertos / crudo.length) * 100) : 0;
  cs.push({
    id: "cobertura",
    estado: huecos.length === 0 ? "ok" : "aviso",
    titulo: "No se ha perdido nada de lo que escribió",
    detalle:
      huecos.length === 0
        ? `Los tramos cubren el ${pct}% del texto (el resto son separadores).`
        : `${pct}% cubierto. Se ha quedado fuera: ${huecos.map((h) => `«${h}»`).join(", ")}.`,
  });
  return cs;
}

/**
 * La lectura, comprobada contra SU texto. Todas estas comprobaciones pueden
 * salir en rojo Y en verde: ninguna es decorativa.
 */
export function comprobarLectura(
  textoCrudo: string,
  lectura: LecturaCalentamiento,
): ComprobacionLectura[] {
  const cs: ComprobacionLectura[] = comprobarVerbatimYCobertura(
    textoCrudo,
    lectura.tramos.map((t) => t.textoOriginal),
  );

  /* ── 3. La suma de sus tramos contra el total que él mismo declara ─────── */
  const suma = lectura.tramos.some((t) => t.metros != null)
    ? lectura.tramos.reduce((a, t) => a + (t.metros ?? 0), 0)
    : null;
  const decl = lectura.totalMetrosDeclarado;
  cs.push({
    id: "suma_de_tramos",
    estado:
      suma == null || decl == null ? "no_aplica" : Math.abs(suma - decl) <= 25 ? "ok" : "aviso",
    titulo: "El total cuadra con la suma de los tramos",
    detalle:
      suma == null || decl == null
        ? "No hay metros suficientes para cuadrar (tramos medidos en tiempo o sin medir)."
        : Math.abs(suma - decl) <= 25
          ? `${suma} m sumando tramos = ${decl} m declarados.`
          : `${suma} m sumando tramos frente a ${decl} m declarados: se contradice a sí mismo en ${Math.abs(suma - decl)} m.`,
  });

  /* ── 4. Las siglas que él escribió, ¿las ha visto? ─────────────────────── */
  const perdidas: string[] = [];
  for (const t of lectura.tramos) {
    const vistos = tokensDeVocabulario(t.textoOriginal);
    const dichos = new Set([...t.material, ...t.estilos].map((s) => s.toUpperCase()));
    for (const s of [...vistos.material, ...vistos.estilos]) {
      if (!dichos.has(s)) perdidas.push(`${s} en «${t.textoOriginal.slice(0, 40)}…»`);
    }
  }
  cs.push({
    id: "siglas_vistas",
    estado: perdidas.length === 0 ? "ok" : "aviso",
    titulo: "El material y los estilos no se pierden",
    detalle:
      perdidas.length === 0
        ? "Todas las siglas de material/estilo del texto están recogidas en la lectura."
        : `${perdidas.length} sigla(s) del texto que la lectura no recoge: ${perdidas.join(" · ")}. Es el hueco por el que se perdían estilo y material al reescribir.`,
  });

  /* ── 5. La ESCALERA, contrastada con la medida ─────────────────────────── */
  const escaleraMedida = esEscaleraPorMedida(lectura.tramos.map((t) => t.textoOriginal));
  cs.push({
    id: "escalera_contrastada",
    estado: escaleraMedida === lectura.esEscaleraDeLongitud ? "ok" : "aviso",
    titulo: "Escalera de longitud: lo que dice vs lo que se mide",
    detalle:
      escaleraMedida === lectura.esEscaleraDeLongitud
        ? `Coinciden: ${lectura.esEscaleraDeLongitud ? "ES" : "NO es"} escalera (distancias unitarias ${lectura.tramos
            .map((t) => distanciaUnitariaDelTexto(t.textoOriginal) ?? "?")
            .join(" → ")}).`
        : `El agente dice ${lectura.esEscaleraDeLongitud ? "que SÍ" : "que NO"} y la medida dice ${escaleraMedida ? "que SÍ" : "que NO"} (distancias unitarias ${lectura.tramos
            .map((t) => distanciaUnitariaDelTexto(t.textoOriginal) ?? "?")
            .join(" → ")}).`,
  });

  /* ── 6. CABEZA SIN CUERPO — la avería que motivó este módulo ───────────── */
  const cabezas = lectura.tramos.filter((t) => pareceCabezaSinCuerpo(t.textoOriginal));
  cs.push({
    id: "cabeza_sin_cuerpo",
    estado: cabezas.length === 0 ? "ok" : "aviso",
    titulo: "Ninguna cabeza de serie se ha quedado sin su cuerpo",
    detalle:
      cabezas.length === 0
        ? "Todos los tramos con repeticiones traen contenido (zona, estilo, material o descripción)."
        : `${cabezas.length} tramo(s) son repeticiones peladas: ${cabezas
            .map((t) => `«${t.textoOriginal}»`)
            .join(", ")}. Puede que el corte le haya quitado su contenido${
            lectura.notaDeFrontera ? " — el agente también lo ha notado" : " y el agente NO lo ha notado"
          }.`,
  });

  /* ── 7. Activaciones leídas contra el techo de su doctrina ─────────────── */
  cs.push({
    id: "activaciones_leidas",
    estado: lectura.nActivaciones <= MAX_SERIES_ACTIVACION ? "ok" : "aviso",
    titulo: `Lee como mucho ${MAX_SERIES_ACTIVACION} activaciones`,
    detalle: `${lectura.nActivaciones} de ${MAX_SERIES_ACTIVACION}. (Es una LECTURA de lo que él escribió, no un juicio: si él escribió tres, el aviso es sobre la pieza suya.)`,
  });

  return cs;
}

/**
 * Contrasta los metros por TRES vías: los del agente, los del parser real y
 * los de la regex de respaldo. No elige ganador: declara.
 */
export function contrastarMetros(
  textoCrudo: string,
  lectura: LecturaCalentamiento,
): ContrasteDeMetros {
  const suma = lectura.tramos.some((t) => t.metros != null)
    ? lectura.tramos.reduce((a, t) => a + (t.metros ?? 0), 0)
    : null;

  const parsed = parseWorkoutDescription(textoCrudo, "natacion");
  const delParser = parsed.structure
    ? summarizeWorkload(parsed.structure).total_distance_m || null
    : null;
  const deLaRegex = metrosDelTexto(textoCrudo);

  const discrepancias: string[] = [];
  const cerca = (a: number, b: number) => Math.abs(a - b) <= Math.max(25, a * 0.02);

  if (suma != null && delParser != null && !cerca(suma, delParser)) {
    discrepancias.push(
      `El agente mide ${suma} m y el parser ${delParser} m (${Math.abs(suma - delParser)} m de diferencia). Ninguno de los dos es oráculo: mira el texto.`,
    );
  }
  if (suma != null && deLaRegex != null && !cerca(suma, deLaRegex)) {
    discrepancias.push(
      `El agente mide ${suma} m y la regex de respaldo ${deLaRegex} m (${Math.abs(suma - deLaRegex)} m).`,
    );
  }
  if (!parsed.structure) {
    discrepancias.push(
      `\`parseWorkoutDescription\` NO ha podido leer este calentamiento (${parsed.status}${
        parsed.warnings.length ? `: ${parsed.warnings[0]}` : ""
      }). Aquí no hay contraste posible: es exactamente el caso en que el parser genérico no sirve.`,
    );
  }

  return {
    metrosDelAgente: suma,
    metrosDeclaradosPorElAgente: lectura.totalMetrosDeclarado,
    metrosDelParser: delParser,
    metrosDeLaRegex: deLaRegex,
    parserPudoLeer: parsed.structure != null,
    discrepancias,
  };
}

/* ========================================================================== */
/* La llamada                                                                 */
/* ========================================================================== */

export interface EntenderOpts {
  timeoutMs?: number;
  /** Fuerza modelo (`gpt-5.6-terra` en los harnesses). */
  modelId?: string;
  /** A quién imputar el gasto. Obligatorio desde scripts (no hay request). */
  usageUserId?: string | null;
  usageMetadata?: Record<string, unknown> | null;
  usageTool?: string;
  /** Inyectable en tests: sustituye la llamada al modelo. */
  generate?: (args: {
    system: string;
    prompt: string;
  }) => Promise<SalidaDelModeloEntender>;
}

/** Timeout: la lectura es una sola llamada con schema mediano. */
export const ENTENDER_TIMEOUT_MS = 120_000;

/**
 * Lee un calentamiento ENTERO y devuelve su estructura, más las comprobaciones
 * deterministas de que la lectura es fiel a lo que él escribió.
 *
 * Una sola llamada al modelo. `nActivaciones` NO se le pide al modelo: se
 * cuenta aquí sobre los papeles que ha devuelto, porque un número que el modelo
 * declara aparte de la lista puede contradecirla.
 */
export async function entenderCalentamiento(
  supabase: Db,
  params: EntenderParams,
  opts: EntenderOpts = {},
): Promise<ResultadoEntender> {
  const system = SISTEMA_ENTENDER;
  const prompt = construirPromptEntender(params);

  const t0 = Date.now();
  let salida: SalidaDelModeloEntender;
  let coste: CosteDeLlamada | null = null;
  if (opts.generate) {
    salida = await opts.generate({ system, prompt });
  } else {
    const { object, usage } = await generateObjectGuarded(
      {
        model: opts.modelId ? openai(opts.modelId) : modelFor("workout_parse"),
        schema: LecturaSchema,
        system,
        prompt,
        schemaName: "lectura_calentamiento_natacion",
      },
      { timeoutMs: opts.timeoutMs ?? ENTENDER_TIMEOUT_MS },
    );
    salida = object;

    coste = await recordAiUsage({
      task: "workout_parse",
      tool: opts.usageTool ?? "entender_calentamiento",
      usage,
      model: opts.modelId ? `openai/${opts.modelId}` : undefined,
      supabase,
      userId: opts.usageUserId ?? undefined,
      metadata: opts.usageMetadata ?? undefined,
    });
  }
  const latenciaMs = Date.now() - t0;

  // La COSTURA de la importación se limpia de los bordes y se DICE: si el
  // agente se traga el ` · ` como si fuera texto suyo, viaja a la pieza
  // modificada y sale un `… · + 4x100…`. Pasó en la primera tanda en vivo.
  const absorbieronSeparador: string[] = [];
  const tramos: TramoLeido[] = salida.tramos.map((t) => {
    const limpio = limpiarSeparadoresDeImportacion(t.textoOriginal);
    if (limpio !== t.textoOriginal.trim()) absorbieronSeparador.push(t.textoOriginal.trim());
    return {
      textoOriginal: limpio,
      papel: t.papel,
      metros: t.metros,
      segundos: t.segundos,
      zona: t.zona,
      material: t.material.map((s) => s.toUpperCase()),
      estilos: t.estilos.map((s) => s.toUpperCase()),
      focoTecnico: t.focoTecnico,
    };
  });

  const lectura: LecturaCalentamiento = {
    tramos,
    totalMetrosDeclarado: salida.totalMetrosDeclarado,
    nActivaciones: tramos.filter((t) => t.papel === "activacion").length,
    esEscaleraDeLongitud: salida.esEscaleraDeLongitud,
    focoTecnicoDominante: salida.focoTecnicoDominante,
    notaDeFrontera: salida.notaDeFrontera,
    lecturaGlobal: salida.lecturaGlobal,
  };

  const comprobaciones = comprobarLectura(params.textoCrudo, lectura);
  const contraste = contrastarMetros(params.textoCrudo, lectura);

  return {
    lectura,
    comprobaciones,
    contraste,
    avisos: [
      ...comprobaciones.filter((c) => c.estado === "aviso").map((c) => `${c.titulo}: ${c.detalle}`),
      ...contraste.discrepancias,
      ...(absorbieronSeparador.length > 0
        ? [
            `${absorbieronSeparador.length} tramo(s) llegaron con la COSTURA de la importación pegada (${absorbieronSeparador
              .map((t) => `«${t}»`)
              .join(", ")}). El « · » separa tus series y lo puso el script, no tú: se ha quitado de los bordes para que no viaje a la pieza modificada.`,
          ]
        : []),
    ],
    coste,
    latenciaMs,
  };
}
