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
 *   · Dictado del entrenador, 2026-10-20 — `DESC` (descompensado).
 *   · Dictado del entrenador, 2026-10-22 — `VARIADO` (contenido libre), `SUB`
 *     (subacuático), `OND` (ondulación, patada delfín), `SUB OND`, `REM`
 *     (remada / sculling), `N1BZO` (a un brazo, el otro) y los tres recobros
 *     (`recobro tocando cabeza / tocando agua / brazo estirado`). Los que son
 *     ejercicio de técnica están TAMBIÉN en el repertorio del escritor
 *     (`lib/ai/swim/technique-drills.ts`), que es donde viven sus carencias.
 *   · Dictado del entrenador, 2026-10-24 — `0W`/`OW`/`OPEN WATER` (aguas
 *     abiertas, contenido) y `variiaados` como el `VARIADO` de siempre.
 *   · Dictado del entrenador, 2026-10-25 — `BR` es PULL (pull buoy), SIEMPRE:
 *     *«`8x100/10" br pa tubo` = pull + palas + tubo»*. Hasta ese día aquí
 *     ponía «BR = brazos» (solo el modo) y el material se perdía.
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
 *  - `BR` es PULL: el PULL BUOY (material) y, con él, nado de brazos (modo
 *    `brazada`). `BR PA TUBO` = pull + palas + tubo. Corrección suya del
 *    2026-10-25: antes se leía solo como modo «brazos» y el pull no salía
 *    como material.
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
  // `BR` = PULL BUOY, siempre (dictado 2026-10-25). Lleva el modo porque con el
  // pull entre las piernas se nada de brazos; el material es lo que él nombra.
  BR: { mode: "brazada", equipment: "pull_buoy" },
  PULL: { mode: "brazada", equipment: "pull_buoy" },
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
 * PALABRAS EN PROSA que significan lo mismo que una de sus siglas, solo para
 * LEER (`parser.ts`, vía `vocabDeNado`). No van en `SWIM_VOCAB` a propósito:
 * esa tabla es SU glosario de siglas y de ella salen la lista que se le da a
 * la IA de natación, el calentamiento con técnica y las alternativas del grupo;
 * meter aquí una palabra cambiaría esos prompts.
 *
 * `patada` (26-oct-2026): `4x50/15" 25 patada 25 nado` salía bien medido pero
 * la línea se daba por leída a medias y la patada iba a la nota.
 */
export const SWIM_PALABRAS: Record<string, { stroke?: SwimStroke; mode?: SwimMode; equipment?: SwimEquipment }> = {
  PATADA: { mode: "patada" },
  PATADAS: { mode: "patada" },
}

/**
 * MARCAS EN PROSA, solo para LEER: como `SWIM_MARK_PATTERNS` (se reconocen y
 * se quedan literales en la nota de su trozo), pero NO son su glosario. Van
 * aparte por lo mismo que `SWIM_PALABRAS`: de `SWIM_MARK_PATTERNS` sale lo
 * que se da por «suyo» al comprobar lo que escribe la IA
 * (`palabrasFueraDeSuGlosario`, `lib/grupos/nado-en-su-notacion.ts`), y ahí
 * esta prosa sigue fuera a propósito (su test lo fija con esta misma sesión).
 *
 * `sensaciones` (28-oct-2026): nadar buscando la sensación del agua (técnica
 * y percepción). `4x150/15" 25 sensaciones - 25 Z1`, sesión real suya, se daba
 * por leída a medias y «Hoy» del atleta partía la fila. Literal, sin modo: el
 * modelo no tiene campo para ella y «técnica» diría menos de lo que él escribe.
 */
export const SWIM_MARCAS_EN_PROSA: RegExp[] = [/\bSENSACI[OÓ]N(?:ES)?\b/i]

/** Lo que dice una palabra de nado: su sigla o, si no, su palabra en prosa. */
export function vocabDeNado(token: string): (typeof SWIM_VOCAB)[string] | undefined {
  const t = token.toUpperCase()
  return SWIM_VOCAB[t] ?? SWIM_PALABRAS[t]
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
  /* ── Dictado del entrenador, 2026-10-22 ─────────────────────────────────
     Los TRES ejercicios de técnica de RECOBRO (`4 recobro tocando cabeza 4
     recobro tocando agua 4 recobro brazo estirado`): son tres ejercicios
     distintos, y «4 recobro …» delante de cada uno son 4 repeticiones de cada
     (ese reparto lo lee `parser.ts`, `tryParseSwimDrillRotation`). Van los
     primeros: son de varias palabras y `TOCANDO`/`AGUA` sueltas no significan
     nada. */
  /\bRECOBRO\s+TOCANDO\s+(?:LA\s+)?CABEZA\b/i,
  /\bRECOBRO\s+TOCANDO\s+(?:EL\s+)?AGUA\b/i,
  /\bRECOBRO\s+(?:CON\s+(?:EL\s+)?)?BRAZO\s+ESTIRADO\b/i,
  /* `SUB OND` = ONDULACIÓN SUBACUÁTICA (dictado 2026-10-22). Antes que `SUB` y
     `OND` sueltas, o la frase se partiría en dos marcas. Él la escribe en los
     dos órdenes (`SUB OND`, `OND SUB`). */
  /\b(?:SUB\s*OND|OND\s*SUB)\b/i,
  /\bSUB\b/i, // SUBACUÁTICO: bajo el agua (dictado 2026-10-22)
  /\bOND\b/i, // ONDULACIÓN: patada delfín (dictado 2026-10-22)
  /\bREM\b/i, // REMADA: sculling (dictado 2026-10-22)
  /* `N1BZO` = nado a un brazo, el OTRO brazo («O» = otro/opuesto; dictado
     2026-10-22). Es OTRO ejercicio que `N1BZ`: por eso va aparte y antes
     (aunque `\bN1BZ\b` no muerde en `N1BZO`, el orden deja la intención). */
  /\bN1BZO\b/i,
  /\bRESP\s*C\s*\d(?:\s*[-/]\s*C?\s*\d)*(?!\d)/i, // respiración cada 3 a cada 5
  /* `RESP` SUELTO = un trozo de trabajo de respiración, sin decir cada cuánto
     («10x75/10" 2- Z1 2- RESP 2- TCA…»): su palabra, la escribe así (juicio v3
     del coordinador, 26-oct-2026). Después de `RESP C3`, que es más larga. */
  /\bRESP\b/i,
  /\bC\s*\d+\s*PAT\b/i, // cada 6 patadas
  /\b\d+\s*POS\b/i, // 4 POS = cuatro posiciones con tabla
  /\bN1BZ\b/i, // nado a un brazo
  /\bPU[ÑN]OS\b/i, // puños cerrados
  /\bVML\b/i, // virajes muy largos
  /\bGAMBRILL?\b/i, // gambrill: ejercicio de técnica (dictado 2026-08-12; no
  //                   dijo de qué aspecto, así que NO se le asigna foco)
  /\bDESC\b/i, // DESCOMPENSADO: ejercicio de técnica que se nada (dictado del
  //             entrenador, 2026-10-20; patada y posición del cuerpo). NO es
  //             «descanso»: hasta esa fecha el parser lo leía como recuperación.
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

/**
 * «VARIADO(S)» = CONTENIDO LIBRE. Dictado del entrenador, 2026-10-22, literal
 * de la respuesta: *«lo que quiera el nadador; solo cuenta la zona y la
 * distancia»*. En su corpus: `10x300 variados en Z1`, `9x300 variado`,
 * `6x200/20"Z1 variado`.
 *
 * Se lee como nado de esa distancia en la zona escrita (sin zona escrita, la
 * pieza va muda y hereda la de la celda, como cualquier otra) y la palabra se
 * conserva en el `note` del paso, NORMALIZADA a «variado» (no «variados en»:
 * el `en` es su preposición, no parte del contenido). No es un ejercicio de
 * técnica — no entra en el repertorio de `lib/ai/swim/technique-drills.ts` — ni
 * un estilo: no fija nada de la pieza, precisamente.
 *
 * `variiaados` (así, con las vocales dobladas, en una sesión suya de oct-2026)
 * es la MISMA palabra: dictado del entrenador, 2026-10-24, *«"variiaados" =
 * contenido libre (el "variado" de siempre)»*. De ahí las vocales repetibles.
 */
export const SWIM_VARIADO_RE = /\bVARI+A+D[OA]S?\b(?:\s+EN\b(?=\s*p?\s*z\s*[1-8]|\s*$))?/i
export const SWIM_VARIADO_NOTA = "variado"

/**
 * «0W» / «OW» / «OPEN WATER» = AGUAS ABIERTAS. Dictado del entrenador,
 * 2026-10-24: *«`0W`, `open water` […] sin más texto = nado libre de su
 * duración: aguas abiertas suave (Z1) de la duración planificada»*. `0W` es su
 * `OW` con un cero. Es CONTENIDO (dónde y cómo se nada), no un ejercicio ni un
 * estilo; la nota del paso dice «aguas abiertas». La sesión que no trae más
 * texto que esto la convierte en entreno `nadoLibreDeSuDuracion`
 * (`sesion-sin-texto.ts`): el lector solo no puede, porque la dosis es la
 * duración planificada de TrainingPeaks, que no está en el texto.
 */
export const SWIM_AGUAS_ABIERTAS_RE = /(?<![\wÑñ])(?:0W|OW|OPEN\s+WATER)(?![\wÑñ])/i
export const SWIM_AGUAS_ABIERTAS_NOTA = "aguas abiertas"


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
  pull_buoy: "pull", // `BR` (dictado 2026-10-25)
  patada: "pies",
};

function enSusPalabras(valorDelModelo: string): string {
  return COMO_LO_DICE_EL[valorDelModelo] ?? valorDelModelo;
}

/** De qué clase es la sigla. Decide dónde puede entrar en un título. */
export type ClaseDeSigla = "material" | "estilo" | "modo" | "ejercicio" | "contenido";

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
  VML: "virajes muy largos", // dictado 2026-08-12; CONFIRMADO por él el 2026-10-26 («vml es virajes muy largos»): se nada, es de viraje, no de respiración
  DESC: "descompensado", // dictado 2026-10-20; ejercicio de técnica (patada y posición del cuerpo), no descanso
  N1BZ: "nado a un brazo", // dictado 2026-08-12
  PUÑOS: "puños", // él lo escribe entero, no en sigla
  // ── Dictado del entrenador, 2026-10-22 ──
  N1BZO: "nado a un brazo, el otro", // «O» = otro/opuesto; otro ejercicio que N1BZ
  SUB: "subacuático", // bajo el agua
  OND: "ondulación", // patada delfín
  "SUB OND": "ondulación subacuática", // y SÍ cuenta como apnea (él, 2026-10-26): ver `SUB_TROZO_MAXIMO_M`
  REM: "remada", // sculling; de VARIOS tipos, con o sin palas o material (él, 2026-10-26: «las remadas pueden ser varios»)
  "RECOBRO TOCANDO CABEZA": "recobro tocando cabeza", // técnica de recobro
  "RECOBRO TOCANDO AGUA": "recobro tocando agua", // técnica de recobro
  "RECOBRO BRAZO ESTIRADO": "recobro brazo estirado", // técnica de recobro
};

/**
 * ESTILOS QUE ÉL ESCRIBE CON UNA LETRA: `X` = estilos (él, 17-oct-2026: «la X
 * son estilos, eso es importante»; y el 2026-10-26: «la X es de estilos»).
 * «100X» son 100 m a estilos y «25X-25Z1», 25 a estilos y 25 en Z1. No va en
 * `SWIM_VOCAB`: allí una `x` suelta se tomaría por la de las repeticiones
 * («8 x 100»); la lee `parser.ts` aparte, solo la `X` mayúscula sin un dígito
 * delante. Aquí entra en el glosario para que se enseñe y se traduzca.
 */
const ESTILOS_DE_UNA_LETRA: Readonly<Record<string, string>> = {
  X: "estilos",
};

/**
 * CONTENIDO LIBRE (dictado 2026-10-22): `VARIADO` no es un ejercicio ni un
 * estilo, es «lo que quiera el nadador». Clase aparte para que quien escribe
 * (`lib/library/pedido/natacion.ts`) lo ofrezca como tal y la técnica del
 * calentamiento —que solo coge `ejercicio`— no lo tome por un drill.
 */
const CONTENIDOS: Readonly<Record<string, string>> = {
  VARIADO: SWIM_VARIADO_NOTA,
  // ── Dictado del entrenador, 2026-10-24 ── (ver `SWIM_AGUAS_ABIERTAS_RE`)
  OW: SWIM_AGUAS_ABIERTAS_NOTA,
  "0W": SWIM_AGUAS_ABIERTAS_NOTA,
  "OPEN WATER": SWIM_AGUAS_ABIERTAS_NOTA,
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
  ...Object.entries(ESTILOS_DE_UNA_LETRA).map(
    ([sigla, etiqueta]): SiglaTraducida => ({ sigla, etiqueta, clase: "estilo" }),
  ),
  ...Object.entries(EJERCICIOS).map(
    ([sigla, etiqueta]): SiglaTraducida => ({ sigla, etiqueta, clase: "ejercicio" }),
  ),
  ...Object.entries(CONTENIDOS).map(
    ([sigla, etiqueta]): SiglaTraducida => ({ sigla, etiqueta, clase: "contenido" }),
  ),
].sort((a, b) => a.sigla.localeCompare(b.sigla, "es"));

const POR_SIGLA = new Map(GLOSARIO.map((g) => [g.sigla, g]));

/** `AL` → aletas. `null` = no está traducida, y entonces NO se adivina. */
export function traduceSigla(sigla: string): SiglaTraducida | null {
  const t = sigla.trim();
  // Una letra suya (`X`) solo en MAYÚSCULA: la `x` de «8x50» es la de las repeticiones.
  if (ESTILOS_DE_UNA_LETRA[t.toUpperCase()] && t !== t.toUpperCase()) return null;
  return POR_SIGLA.get(t.toUpperCase()) ?? null;
}

/** Las siglas que la app SÍ sabe traducir. Lo que no esté aquí se le pregunta. */
export const SIGLAS_TRADUCIDAS: ReadonlySet<string> = new Set(POR_SIGLA.keys());

/* ========================================================================== */
/* Su notación de CARGA (P9-P11): no son siglas, son formas de escribir        */
/* ========================================================================== */

/** De qué palanca de carga es una marca suya. */
export type ClaseDeMarcaDeCarga = "respiracion" | "ritmo" | "contraste";

export interface MarcaDeCarga {
  clase: ClaseDeMarcaDeCarga;
  /** Cómo la escribe él, tal cual (es lo que se enseña). */
  ejemplo: string;
  /** Qué dice, en castellano. */
  etiqueta: string;
  /** De dónde sale. */
  procedencia: string;
}

/**
 * LAS MARCAS DE CARGA QUE EL LECTOR YA LEE. La respiración (`RESP C3-C5`) ya
 * estaba arriba, en `SWIM_MARK_PATTERNS`, pero solo como patrón y comentario;
 * el ritmo de una distancia (`RT200`) vive en el lector (`SWIM_RT_RE`,
 * `parser.ts`); y el contraste dentro de la serie es notación de repetición,
 * no sigla. Aquí ascienden a DATO, igual que `EJERCICIOS`, para que quien
 * enseñe su vocabulario (el prompt de natación de «Pide un entreno»,
 * `lib/library/pedido/natacion.ts`) lo DERIVE de este fichero y no lo copie.
 *
 * **No es una segunda tabla**: un test comprueba que cada `ejemplo`, dentro
 * de una serie, sale `parsed` del lector. Lo que el lector no lee entero no
 * entra (p. ej. `N1BZ` con zona, o `prog 1-3`: revisión del 17-oct, §2.4).
 */
export const MARCAS_DE_CARGA: readonly MarcaDeCarga[] = [
  // P9 (`metodologia-destilada.md`): «la respiración se prescribe como estímulo».
  { clase: "respiracion", ejemplo: "RESP C3", etiqueta: "respirar cada 3", procedencia: "P9; su corpus de TrainingPeaks (`600 AL PA VML resp C3`, 24-jun-2025)" },
  { clase: "respiracion", ejemplo: "RESP C3-C5", etiqueta: "respiración cada 3 a cada 5", procedencia: "P9; `SWIM_MARK_PATTERNS` («respiración cada 3 a cada 5»)" },
  // P10: «el ritmo objetivo de una distancia».
  { clase: "ritmo", ejemplo: "RT200", etiqueta: "a ritmo de 200", procedencia: "P10; su corpus (`3x 4x50 rt200 c/1'`, 3-feb-2026)" },
  // P11: «contrasta dentro del set».
  { clase: "contraste", ejemplo: "1Z4-1Z1", etiqueta: "una repetición en una zona y la siguiente en otra", procedencia: "P11; su corpus (`8x25/10\" 1Z4-1Z1`, 28-dic-2024)" },
  { clase: "contraste", ejemplo: "(25Z8-25Z1)", etiqueta: "dentro de cada repetición, un trozo fuerte y otro suave", procedencia: "P11; su corpus (`8x50/10\" 25 Z8 - 25Z1`, 4-ago-2025)" },
];
