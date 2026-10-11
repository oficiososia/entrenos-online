/**
 * SU GLOSARIO DE NATACIÓN — **UN SOLO SITIO**.
 *
 * ── POR QUÉ EXISTE ESTE FICHERO ─────────────────────────────────────────────
 * Porque había CUATRO copias de la misma tabla y no se hablaban. Él lo vio
 * desde la pantalla (2026-08-28), leyendo un diálogo que decía no entender sus
 * siglas: *«no entiendo por qué dice que no entiendes las siglas: `AL` de
 * aletas, `ESP` de espalda, `PMD` de punto muerto doble y `PL` que son pies»*.
 *
 * Tenía razón, y el defecto no era ignorancia: era duplicación. `AL`, `ESP` y
 * `PMD` YA estaban traducidas aquí desde el 2026-08-12 — pero el generador de
 * títulos mantenía su propia lista y no se enteraba. Y peor: las copias se
 * habían separado y AFIRMABAN COSAS DISTINTAS. `PMD` era «punto muerto doble»
 * en el parser y «puño mano derecha» en el prompt del agente de natación.
 * Dos lecturas contrarias de la misma sigla, viviendo a la vez.
 *
 * Así que la tabla se declara UNA VEZ, aquí, y quien la necesite la IMPORTA.
 * Copiarla otra vez es reabrir exactamente este defecto.
 *
 * ── LA PROCEDENCIA IMPORTA ──────────────────────────────────────────────────
 * Ni una entrada se adivina. Cada una lleva de quién y de cuándo:
 *   · Dictado del entrenador, 2026-08-12 — el grueso del glosario.
 *   · Dictado del entrenador, 2026-08-28 — `PMD` (confirmando la del parser y
 *     desmintiendo la del prompt) y `PL`, que no estaba en ninguna parte.
 * Lo que él no ha dictado NO se traduce: sale en la lista de lo que hay que
 * preguntarle, con su frecuencia delante (`scripts/eval/_siglas-sin-traducir.ts` (archivo 2026-10-11-scripts-versionados)).
 *
 * PURO: sin IO, sin dependencias más allá de los tipos del modelo.
 */

import type {
  SwimEquipment,
  SwimMode,
  SwimStroke,
} from "@/lib/workouts/structure";

/* -------------------------------------------------------------------------- */
/* Vocabulario de natación (traducido por el entrenador, 2026-08-12)          */
/* -------------------------------------------------------------------------- */

/**
 * SU diccionario, dictado por él. Hasta hoy `extractSwimMidProse` reconocía que
 * estas palabras NO son una medida y las apartaba a `executionNotes` sin
 * interpretarlas — se salvaban los metros, pero el CÓMO se nada acababa en un
 * bolsón de texto. Ahora se traduce a los campos que el modelo YA tenía
 * (`stroke`/`mode`/`equipment` en `structure.ts`), que estaban ahí para el
 * generador de natación y vacíos para todo lo que venía de su histórico.
 *
 * NO cambia ni un metro: es metadato del trozo.
 *
 * Dos apuntes de la traducción, porque son contraintuitivos:
 *  - `PN`/`PS` son PIES (patada), no pull. Él se corrigió en el dictado y el
 *    corpus lo confirma (`PN TABLA`, `PN LAT C6 PAT`).
 *  - `BR` son BRAZOS (el pull); `BR PA` = pull con palas.
 *  - `CL` NO ESTÁ AQUÍ, y es una corrección suya: son CICLOS, no crol. Ver
 *    `SWIM_CYCLE_RE`. Estuvo unas horas traducido como estilo `crol` y era
 *    falso — un `5 CL` marcaba el paso como "nadado a crol" cuando lo que dice
 *    es cada cuántos ciclos cambia el contenido. `CR`/`CROL` sí son crol.
 */
export const SWIM_VOCAB: Record<
  string,
  { stroke?: SwimStroke; mode?: SwimMode; equipment?: SwimEquipment }
> = {
  // material
  AL: { equipment: "aletas" },
  ALETA: { equipment: "aletas" },
  ALETAS: { equipment: "aletas" },
  PA: { equipment: "palas" },
  PALA: { equipment: "palas" },
  PALAS: { equipment: "palas" },
  TUBO: { equipment: "snorkel" },
  TABLA: { equipment: "tabla" },
  // modo
  PN: { mode: "patada" },
  PS: { mode: "patada" },
  // `PL` la dictó él el 2026-08-28: *«`PL` que son pies»*. No estaba en ninguna
  // parte del repositorio — ni aquí, ni en el prompt del agente, ni en el
  // generador de títulos —, así que hasta hoy salía como sigla sin traducir.
  PL: { mode: "patada" },
  PIES: { mode: "patada" },
  BR: { mode: "brazada" },
  PULL: { mode: "brazada" },
  N: { mode: "nado" },
  NADO: { mode: "nado" },
  TEC: { mode: "tecnica" },
  TCA: { mode: "tecnica" },
  // estilo (`CL` NO: son ciclos, ver `SWIM_CYCLE_RE`)
  CR: { stroke: "crol" },
  CROL: { stroke: "crol" },
  M: { stroke: "mariposa" },
  MARIPOSA: { stroke: "mariposa" },
  ESP: { stroke: "espalda" },
  ESPALDA: { stroke: "espalda" },
  BZ: { stroke: "braza" },
  BZA: { stroke: "braza" },
  BRAZA: { stroke: "braza" },
  EST: { stroke: "estilos" },
  ESTILOS: { stroke: "estilos" },
}

/**
 * Marcas suyas que SÍ están traducidas pero que el modelo no tiene dónde
 * guardar (no hay campo para "respiración cada 5" ni para "virajes muy
 * largos"). Se reconocen para que no cuenten como texto sin entender, y se
 * conservan literales en el `note` del paso al que pertenecen — que es donde
 * él puede leerlas — en vez de en el bolsón de `executionNotes` del entreno.
 *
 * Se aplican EN ORDEN: las de varias palabras primero, o `PAT` se comería el
 * `C6 PAT` y `RESP` dejaría `C3-C5` suelto pareciendo dos medidas.
 */
export const SWIM_MARK_PATTERNS: RegExp[] = [
  /\bRESP\s*C\s*\d(?:\s*[-/]\s*C?\s*\d)*(?!\d)/i, // respiración cada 3 a cada 5
  /\bC\s*\d+\s*PAT\b/i, // cada 6 patadas
  /\b\d+\s*POS\b/i, // 4 POS = cuatro posiciones con tabla
  /\bN1BZ\b/i, // nado a un brazo
  /\bPU[ÑN]OS\b/i, // puños cerrados
  /\bVML\b/i, // virajes muy largos
  /\bGAMBRILL?\b/i, // gambrill: ejercicio de técnica (dictado 2026-08-12; no
  //                   dijo de qué aspecto, así que NO se le asigna foco)
  /\bPMD\b/i, // punto muerto doble (va antes que PM, aunque `\bPM\b` no muerde
  //             en `PMD`: el orden deja la intención escrita).
  //             CONFIRMADO por él el 2026-08-28: *«`PMD` de punto muerto
  //             doble»*. Lo dijo porque el prompt del agente de natación
  //             afirmaba «puño mano derecha», que era falso.
  /\bPM\b/i, // punto muerto
  /\bTOPE\b/i,
  /\bLAT(?:ERAL)?\b/i,
  /\bPAT\b/i,
  /\bSV\b/i,
]

/**
 * Marcas de VARIAS PALABRAS que sí caben en el modelo. Van antes que los tokens
 * sueltos porque un token no puede ver a su vecino.
 *
 * `MAT CRUZ` / `material cruzado` es **una pala y una aleta, en lados
 * contrarios** (dictado 2026-08-12). El material sí es representable — palas y
 * aletas, las dos en uso —; lo que el modelo no tiene es el "cruzado" (uno de
 * cada, en lados opuestos), así que la marca literal se conserva en el `note`.
 * Quedarse solo con el equipamiento diría que lleva par de palas y par de
 * aletas, que es justo lo contrario de lo que él escribe.
 */
export const SWIM_PHRASES: Array<{ re: RegExp; equipment: SwimEquipment[] }> = [
  { re: /\bMAT(?:ERIAL)?\.?\s*CRUZ(?:ADO|ADA)?\b/i, equipment: ["palas", "aletas"] },
]


/* ========================================================================== */
/* La capa de NOMBRE: cómo se dice cada sigla en castellano                   */
/* ========================================================================== */

/**
 * Para escribir «aletas» donde él escribe `AL` hace falta un NOMBRE, y el
 * glosario de arriba guarda campos del modelo (`equipment: "aletas"`), no
 * nombres. La tentación es escribir una segunda tabla sigla → nombre; **eso es
 * justo el defecto que este fichero viene a cerrar**.
 *
 * Así que el nombre se DERIVA del glosario: el valor del modelo ya está en
 * castellano. Lo único que se añade es la tilde y las dos palabras que él dice
 * de otra manera que el modelo (`snorkel` lo escribe `tubo`).
 */
const COMO_LO_DICE_EL: Readonly<Record<string, string>> = {
  tecnica: "técnica",
  snorkel: "tubo",
  brazada: "brazos",
  patada: "pies",
};

function enSusPalabras(valorDelModelo: string): string {
  return COMO_LO_DICE_EL[valorDelModelo] ?? valorDelModelo;
}

/** De qué clase es la sigla. Decide dónde puede entrar en un título. */
export type ClaseDeSigla = "material" | "estilo" | "modo" | "ejercicio";

export interface SiglaTraducida {
  /** La sigla, en mayúsculas y tal y como él la escribe. */
  sigla: string;
  /** Cómo se dice en castellano, en su palabra. */
  etiqueta: string;
  clase: ClaseDeSigla;
}

/**
 * EJERCICIOS QUE ÉL HA BAUTIZADO. Son las marcas de `SWIM_MARK_PATTERNS` que
 * tienen un nombre dictado — el nombre estaba ahí arriba, pero como COMENTARIO,
 * y un comentario no se puede poner en un título. Aquí el comentario asciende a
 * dato. **No es una segunda tabla**: un test comprueba que cada una de éstas
 * está de verdad en `SWIM_MARK_PATTERNS`, así que no pueden separarse.
 */
const EJERCICIOS: Readonly<Record<string, string>> = {
  PMD: "punto muerto doble", // dictado 2026-08-28
  PM: "punto muerto", // dictado 2026-08-12
  GAMBRILL: "gambrill", // dictado 2026-08-12; no dijo de qué aspecto
  VML: "virajes muy largos", // dictado 2026-08-12
  N1BZ: "nado a un brazo", // dictado 2026-08-12
  PUÑOS: "puños", // él lo escribe entero, no en sigla
};

/** El glosario entero, ya traducido, ordenado por sigla. */
export const GLOSARIO: readonly SiglaTraducida[] = [
  ...Object.entries(SWIM_VOCAB).map(([sigla, v]): SiglaTraducida => {
    if (v.equipment) {
      return { sigla, etiqueta: enSusPalabras(v.equipment), clase: "material" };
    }
    if (v.stroke) {
      return { sigla, etiqueta: enSusPalabras(v.stroke), clase: "estilo" };
    }
    return { sigla, etiqueta: enSusPalabras(v.mode!), clase: "modo" };
  }),
  ...Object.entries(EJERCICIOS).map(
    ([sigla, etiqueta]): SiglaTraducida => ({ sigla, etiqueta, clase: "ejercicio" }),
  ),
].sort((a, b) => a.sigla.localeCompare(b.sigla, "es"));

const POR_SIGLA = new Map(GLOSARIO.map((g) => [g.sigla, g]));

/** `AL` → aletas. `null` = no está traducida, y entonces NO se adivina. */
export function traduceSigla(sigla: string): SiglaTraducida | null {
  return POR_SIGLA.get(sigla.trim().toUpperCase()) ?? null;
}

/** Las siglas que la app SÍ sabe traducir. Lo que no esté aquí se le pregunta. */
export const SIGLAS_TRADUCIDAS: ReadonlySet<string> = new Set(POR_SIGLA.keys());
