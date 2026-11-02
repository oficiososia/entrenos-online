/**
 * SEGMENTAR UNA SESIÓN PEGADA en preparación / activación / bloque principal /
 * vuelta a la calma.
 *
 * ## Por qué existe, y por qué NO es un léxico de palabras
 *
 * El importador de TrainingPeaks detectaba el papel de cada trozo con una lista
 * de palabras (`ACCESSORY_HINTS`: "calentamiento", "vuelta a la calma", "warm
 * up"…). Medido contra el corpus real del entrenador —604 entrenos suyos de dos
 * años— esa lista caza el **2,2 % de sus calentamientos y el 0,0 % de sus
 * vueltas a la calma**. Él no escribe esas palabras: marca el papel por
 * POSICIÓN y por su propia notación (`500 vr`, `200sv`, `100ps`). Etiquetas de
 * rol explícitas hay 3 en dos años (0,4 %).
 *
 * Y hay un segundo motivo, más duro: el export de TrainingPeaks **aplana la
 * descripción a una sola línea** — 0 de 703 traen un salto de línea real. Un
 * troceado por líneas no tiene nada que trocear. Las partes están DENTRO de la
 * línea.
 *
 * ## La estrategia (portada, no inventada)
 *
 * Este módulo es el port a TypeScript de `segmenta.mjs`, escrito y calibrado
 * contra ese mismo corpus durante la extracción del histórico. **Ese fichero no
 * está en este repo y nunca lo estuvo**: vive en el árbol de la extracción
 * (`historico-tp/extraccion/_script/segmenta.mjs`), así que buscarlo aquí no
 * encuentra nada. Lo que SÍ se puede correr para comprobar que el port sigue
 * dando lo mismo es `scripts/eval/_tp-port-equivalencia.ts` (archivo 2026-10-11-scripts-versionados) (604/604 idénticas
 * sobre su corpus entero). Su estrategia, en sus palabras:
 *
 *   Partir la descripción en "islas" y clasificar por posición + firma,
 *   ANCLANDO A LOS BORDES:
 *     - preparación y activación se buscan SOLO desde la cabeza
 *     - vuelta a la calma SOLO desde la cola
 *     - lo que queda en medio ES el bloque principal
 *   La activación es RELATIVA: un bloque corto e intenso solo es activación si
 *   DESPUÉS hay un bloque principal de verdad (o si la sesión tiene forma de
 *   preparación→activación→calma, que es el ritual del día previo a competir).
 *
 * **Los parámetros por disciplina y las firmas están COPIADOS TAL CUAL.** No se
 * han "mejorado" al portarlos: están calibrados contra sus dos años y
 * `segmentar-sesion.test.ts` los fija contra casos suyos reales. Si tocas un
 * umbral y el test se pone rojo, el descalibrado es tuyo, no del test.
 *
 * PURO: no toca la base de datos, no llama a ningún modelo, no persiste nada.
 */

import type { DisciplineCode } from "@/lib/workouts/parser";

/* ========================================================================== */
/* Tipos públicos                                                             */
/* ========================================================================== */

/**
 * El papel de un trozo dentro de la sesión.
 *
 * Se conservan los cuatro códigos del módulo original a propósito: renombrarlos
 * al portar era una oportunidad de equivocarse sin que nada avisara. Para
 * pantalla NO se usan nunca en crudo — ver `ETIQUETA_ROL`.
 */
export type RolSegmento = "preparation" | "activation" | "main" | "cooldown";

/**
 * Etiqueta de rol al inicio de la línea ("Calentamiento:", "Main set:"). Sin
 * dígitos a propósito: un send-off escrito con dos puntos ("8x100 c/1:40") no
 * puede confundirse con una etiqueta y perder medio set.
 *
 * EXPORTADA porque el importador de TrainingPeaks y el lector de natación
 * pegada (`lib/ai/swim/paste-parse.ts`) la necesitan igual, y tener
 * dos gramáticas de etiqueta era justamente el fallo: aquel lector no quitaba
 * la etiqueta antes de parsear y una serie perfectamente legible
 * (`Principal: 3x(100Z6 …)`) salía como "no se entiende". Si cambia el límite
 * de 40 caracteres, cambia para los dos lectores a la vez.
 */
export const ROLE_LABEL_PREFIX = /^[^:\d]{0,40}:\s*/;

/** Cómo se le dice a cada papel EN PANTALLA. En su idioma, nunca el código. */
export const ETIQUETA_ROL: Record<RolSegmento, string> = {
  preparation: "Calentamiento",
  activation: "Activación",
  main: "Serie principal",
  cooldown: "Vuelta a la calma",
};

/** Una isla: un trozo de la descripción, con su sitio exacto en el original. */
export interface Isla {
  start: number;
  end: number;
  text: string;
}

/** La forma que tiene la sesión, una vez clasificada. */
export type FormaSesion =
  | "vacia"
  | "texto_libre"
  | "completa"
  | "ritual_activacion"
  | "aerobico_o_tecnico";

export interface SesionClasificada {
  /** La descripción normalizada (comillas, `×`, espacios). */
  text: string;
  islands: Isla[];
  /** Papel de cada isla, en el mismo orden. `null` = ninguno le encajó. */
  roles: Array<RolSegmento | null>;
  /** El texto de las islas marcadas como bloque principal, unido. */
  mainText: string;
  forma: FormaSesion;
  /** Solo las sesiones con tres actos reconocibles aportan al catálogo. */
  emitible: boolean;
  nPrep: number;
  nAct: number;
  nCool: number;
}

/** Un tramo de islas contiguas del mismo papel, ya unido. */
export interface TramoSesion {
  role: RolSegmento | null;
  text: string;
  nIslands: number;
}

/* ========================================================================== */
/* Normalización                                                              */
/* ========================================================================== */

/** Comillas tipográficas, `×`, espacio duro y espacios repetidos. */
export function norm(s: string): string {
  return s
    .replace(/[\u2019\u2018\u2032\u00b4]/g, "'")
    .replace(/[\u201d\u201c\u2033]/g, '"')
    .replace(/\u00d7/g, "x")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/* ========================================================================== */
/* Partición en islas                                                          */
/* ========================================================================== */

function parenDepth(s: string): number[] {
  const d = new Array<number>(s.length).fill(0);
  let lvl = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "(") lvl++;
    d[i] = lvl;
    if (s[i] === ")") lvl = Math.max(0, lvl - 1);
  }
  return d;
}

/** ¿La posición i viene precedida por un signo de descanso ("/", "=", ":")? */
function precededByRestSign(text: string, i: number): boolean {
  const pre = text.slice(Math.max(0, i - 3), i);
  return /[/=:]\s*$/.test(pre);
}

function boundaryPositions(text: string): number[] {
  const depth = parenDepth(text);
  const cuts = new Set<number>([0]);
  const add = (i: number) => {
    if (i > 0 && i < text.length && depth[i] === 0) cuts.add(i);
  };

  // (1) separadores explícitos (incluida su propia raya "--------")
  for (const re of [/\+/g, /;/g, /\u00b7/g, /-{3,}/g]) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      add(m.index);
      add(m.index + m[0].length);
    }
  }
  {
    // " pa " = "para" (conector suyo antes del siguiente bloque)
    const re = / pa (?=\d)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) add(m.index + m[0].length);
  }

  // (2) punto seguido de dígito o mayúscula (no ordinales "1º."). Un punto
  // antes de SU descanso («16x1’ PZ4 en llano. R’:1’PZ1») no corta si la serie
  // de antes aún no tiene el suyo: ese descanso es de ella (16-oct: se guardaba
  // sin él). Si ya lo tiene («2x30" al 100% R’=3’. R:5’Z1 + …»), el segundo es
  // la pausa ENTRE series y sí corta.
  {
    const re = /(?<![0-9]\u00ba|[0-9]\u00b0)\.\s+(?=[0-9A-Z])/g;
    const descanso = /^R\s*['’´]?\s*[:=]/;
    const yaTieneDescanso = /\b[rR]\s*['’´]?\s*[:=]/;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      const tras = m.index + m[0].length;
      if (descanso.test(text.slice(tras))) {
        const inicio = Math.max(text.lastIndexOf(".", m.index - 1), text.lastIndexOf("+", m.index - 1), text.lastIndexOf(";", m.index - 1)) + 1;
        if (!yaTieneDescanso.test(text.slice(inicio, m.index))) continue;
      }
      add(tras);
    }
  }

  // (3) cabeza de set: "8x100", "3x(", "2x 800"
  {
    const re = /(?<=^|[\s.,;+)\-])\d+(?:[.,]\d+)?\s*[xX](?=\s*[\d(])/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) if (!precededByRestSign(text, m.index)) add(m.index);
  }

  // (4) trozo de tiempo suelto: "50' Z1", "20'Z1", "5' suave"
  {
    const re =
      /(?<=^|[\s.,;+)])\d+\s*'\s*(?=[zZ]\s*\d|$|(?:muy\s+)?suaves?\b|rodando\b|de\s|continu|calent)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) if (!precededByRestSign(text, m.index)) add(m.index);
  }
  // (4bis) trozo de tiempo precedido de guion: "-20' Z1 -6' ..."
  {
    const re = /(?<=^|\s)-\s*(?=\d+\s*'\s*(?:[zZ]\s*\d|$))/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) add(m.index + m[0].length);
  }

  // (5) distancia suelta + zona (natación): "100Z1", "600 Z4", "200/40\" Z1"
  {
    const re =
      /(?<=^|[\s.,;+)])\d{2,4}\s*(?:\/\s*\d+\s*"\s*)?(?:AL|PA|PN|BR|TUBO|ESP|al|pa|pn|br|tubo|esp)?\s*[zZ]\s*\d/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) if (!precededByRestSign(text, m.index)) add(m.index);
  }

  return [...cuts].sort((a, b) => a - b);
}

function mergeDanglingHeads(islands: Isla[]): Isla[] {
  const out: Isla[] = [];
  for (let i = 0; i < islands.length; i++) {
    let cur = islands[i];
    while (/^[\s.,;+]*\d+\s*[xX]\s*$/.test(cur.text) && i + 1 < islands.length) {
      const nxt = islands[++i];
      cur = { start: cur.start, end: nxt.end, text: cur.text + nxt.text };
    }
    out.push(cur);
  }
  return out;
}

export function splitIslands(text: string): Isla[] {
  const cuts = boundaryPositions(text);
  const raw: Isla[] = [];
  for (let i = 0; i < cuts.length; i++) {
    const start = cuts[i];
    const end = i + 1 < cuts.length ? cuts[i + 1] : text.length;
    if (text.slice(start, end).trim().length === 0) continue;
    raw.push({ start, end, text: text.slice(start, end) });
  }
  return mergeDanglingHeads(raw)
    .map((x) => {
      const lead = x.text.length - x.text.replace(/^[\s.,;+\u00b7]+/, "").length;
      const t = x.text.replace(/^[\s.,;+\u00b7]+/, "").replace(/[\s,;+\u00b7]+$/, "");
      return { start: x.start + lead, end: x.start + lead + t.length, text: t };
    })
    .filter((x) => x.text.length > 0);
}

/* ========================================================================== */
/* Vocabulario / firmas — COPIADAS TAL CUAL del módulo calibrado               */
/* ========================================================================== */

const RE_TECHNIQUE =
  /\b(AL|PA|PN|BR|TUBO|ESP|CL|TCA|VR|DESC|PM|BZ|PMD)\b|tabla|pu[\u00f1n]os|ondulator|gambrill|descompensad|recobro|t[e\u00e9]cnic|respirando|resp\s*c\s*\d|ciclos|brazadas|POS\b|\blat\b|manopla|patada|c\/\d\s*pat|variad|m[i\u00ed]nimas|estilos|espalda|crol/i;
const RE_PROG = /\bprog(?:resiv\w*|resion\w*)?\b/i;
const RE_PROG_RANGE = /prog\w*\s*\d\s*-\s*\d/i;
const RE_SALIDAS = /\bsalida/i;
const RE_MAX = /al\s*100\s*%|all\s*out|\ba\s+tope\b|a\s*muerte|\bm[aá]ximos?\b|\bpmax\b/i;

/**
 * Un esfuerzo AL MÁXIMO escrito sin zona («ALL OUT», «al 100 %», «a tope», «a
 * muerte», «máximo», «PMAX»): por encima de cualquier tope de zona aunque no
 * diga cuál. Un «tope» SUELTO no lo es («FC tope 150», «tope Z2»: validador
 * del 2-nov-2026); por eso «a tope» va entero. (El lector
 * no le inventa una, `parser.ts`). Lo usa la lesión (`lib/athletes/lesiones/`,
 * `lib/workouts/trasladar-sesion.ts`) para no dejar pasar unos sprints con un
 * tope de Z2.
 */
export function esEsfuerzoMaximo(texto: string): boolean {
  return RE_MAX.test(texto);
}

/** El texto con cada esfuerzo máximo escrito («ALL OUT», «a tope»…) cambiado por `por` (los progresivos de un traslado a carrera). */
export function conEsfuerzoMaximoComo(texto: string, por: string): string {
  return texto.replace(new RegExp(RE_MAX.source, "gi"), por);
}
const RE_RACE =
  /race\s*pace|@\s*\d+\s*%|\d+\s*%\s*FTP|\bRT\s*\d+|ritmo\s*(?:de\s*)?(?:carrera|competici)/i;
const RE_RECOVERY_ISLAND = /^R\s*['\u00b4]?\s*[:=]|^R:/i;

/** Techo de trabajo neto para que un bloque corto e intenso siga siendo un TOQUE. */
const ACTIVATION_MAX_WORK_S = 400;

export function zonesIn(s: string): number[] {
  const out: number[] = [];
  const re = /[zZ]\s*([1-8])\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) out.push(Number(m[1]));
  return out;
}

export function maxZone(s: string): number | null {
  const z = zonesIn(s);
  return z.length ? Math.max(...z) : null;
}

/* ========================================================================== */
/* Estimación de volumen (INTERPRETACIÓN, se guarda aparte del literal)        */
/* ========================================================================== */

function timeTokenSeconds(numStr: string, unit: string, tail: string | undefined): number {
  const n = Number(numStr);
  if (unit === "'") return n * 60 + (tail ? Number(tail) : 0);
  return n;
}

export interface TrozoTiempo {
  reps: number;
  each: number;
  work: number;
}

/**
 * Trozos de tiempo de una isla, con los multiplicadores ENCADENADOS resueltos
 * ("3x 4x20\"" = 12 repeticiones de 20"). Ignora los descansos ("/2'", "R'=3'").
 */
export function timePieces(t: string): TrozoTiempo[] {
  const out: TrozoTiempo[] = [];
  const re = /(?:(\d+)\s*[xX]\s*)?(?:(\d+)\s*[xX]\s*)?(\d+)\s*('|")(\d+)?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(t))) {
    if (precededByRestSign(t, m.index)) continue;
    const reps = (m[1] ? Number(m[1]) : 1) * (m[2] ? Number(m[2]) : 1);
    const each = timeTokenSeconds(m[3], m[4], m[5]);
    if (each <= 0) continue;
    out.push({ reps, each, work: reps * each });
  }
  return out;
}

export interface VolumenEstimado {
  unidad: "s" | "m";
  cantidad: number;
}

/** `{ unidad, cantidad }` — INTERPRETACIÓN, se guarda aparte del literal. */
export function estimateVolume(
  islandText: string,
  disc: DisciplineCode,
): VolumenEstimado | null {
  const t = islandText;
  const unit: "s" | "m" = disc === "natacion" ? "m" : "s";
  let total = 0;
  let found = false;

  if (unit === "s") {
    for (const p of timePieces(t)) {
      total += p.work;
      found = true;
    }
  } else {
    // natación: "AxB" y también cadenas "AxBxC" (2X 4x100 = 800)
    const reSet = /\b(\d+)\s*[xX]\s*(\d+)(?:\s*[xX]\s*(\d+))?(?!\s*['"])/g;
    let m: RegExpExecArray | null;
    while ((m = reSet.exec(t))) {
      total += Number(m[1]) * Number(m[2]) * (m[3] ? Number(m[3]) : 1);
      found = true;
    }
    if (!found) {
      const reSolo = /(?<![xX/\d])\b(\d{2,4})(?!\s*['"])(?!\d)/g;
      let s: RegExpExecArray | null;
      while ((s = reSolo.exec(t))) {
        total += Number(s[1]);
        found = true;
      }
    }
  }
  if (!found || total <= 0) return null;
  return { unidad: unit, cantidad: total };
}

/* ========================================================================== */
/* Clasificadores de rol                                                       */
/* ========================================================================== */

function isPreparation(text: string, disc: DisciplineCode): boolean {
  const z = maxZone(text);
  const t = text;
  if (RE_RECOVERY_ISLAND.test(t)) return false;

  if (disc === "natacion") {
    if (z !== null && z >= 4) return false;
    if (RE_MAX.test(t)) return false;
    if (RE_PROG_RANGE.test(t) || RE_SALIDAS.test(t)) return false;
    if (RE_TECHNIQUE.test(t)) return true;
    if (z !== null && z <= 2) return true;
    if (/^\d+\s*[xX]\s*\d{2,4}\b/.test(t) && z === null && !RE_PROG.test(t)) return true;
    if (/^\d{3,4}\b/.test(t) && z === null && !RE_PROG.test(t)) return true;
    return false;
  }

  if (z !== null && z >= 3) return false;
  if (RE_MAX.test(t) || RE_PROG.test(t) || RE_RACE.test(t)) return false;
  if (/^\d+\s*'\s*(?:de\s+)?[zZ]\s*[12]\b/.test(t)) return true;
  if (/^(?:calentamiento|calentar|calent\w*)\b/i.test(t)) return true;
  if (/^\d+\s*'\s*(?:de\s+)?(?:suaves?|rodando|rodaje|continu|calent)/i.test(t)) return true;
  return false;
}

function isActivation(text: string, disc: DisciplineCode): boolean {
  const t = text;
  const z = maxZone(t);
  if (RE_RECOVERY_ISLAND.test(t)) return false;
  if (/\d+\s*[xX]\s*\(/.test(t)) return false; // serie anidada = bloque principal

  if (disc === "natacion") {
    const vol = estimateVolume(t, disc)?.cantidad ?? null;
    // toque progresivo: "8x50/10\" PROG 1-4", "6x25/5\" prog 1-3", "4x25 salidas"
    if ((RE_PROG_RANGE.test(t) || RE_SALIDAS.test(t)) && (vol === null || vol <= 600)) return true;
    const m = /\b(\d+)\s*[xX]\s*(\d+)(?:\s*[xX]\s*(\d+))?/.exec(t);
    const dist = m ? Number(m[3] ?? m[2]) : null;
    if (dist !== null && dist <= 100 && RE_PROG.test(t) && (vol === null || vol <= 600)) return true;
    // estímulo neuromuscular corto: "4x25/10\" Z8" (nunca un set principal de Z6)
    if (dist !== null && dist <= 50 && z !== null && z >= 6 && vol !== null && vol <= 200)
      return true;
    return false;
  }

  const pieces = timePieces(t);
  if (pieces.length === 0) {
    if (/^\d+\s*progresion/i.test(t)) return true;
    // progresivos escritos en METROS: "6x40 progresivos", "8x40 progresivos de la 1-4"
    const md = /^(\d+)\s*[xX]\s*(\d+)\s*m?\s+prog/i.exec(t);
    if (md && Number(md[1]) <= 12 && Number(md[2]) <= 200) return true;
    return false;
  }
  const intenso = (z !== null && z >= 5) || RE_MAX.test(t) || RE_PROG.test(t);
  if (!intenso) return false;
  const first = pieces[0];
  if (first.each > 75) return false; // la repetición del toque es ≤ 1'15
  if (first.reps > 12) return false;
  const work = pieces.reduce((a, p) => a + p.work, 0);
  if (work > ACTIVATION_MAX_WORK_S) return false; // > 5' de trabajo neto ya es serie principal
  return true;
}

/** Un bloque principal de verdad (para decidir si lo anterior fue activación). */
function looksLikeMain(text: string, disc: DisciplineCode): boolean {
  const t = text;
  const z = maxZone(t);
  if (RE_RECOVERY_ISLAND.test(t)) return false;

  if (disc === "natacion") {
    if (z !== null && z >= 3) return true;
    if (RE_MAX.test(t) || RE_RACE.test(t)) return true;
    return false;
  }

  if (RE_RACE.test(t)) return true;
  if (/\d+\s*[xX]\s*\(/.test(t)) return true;
  // Z4+ escrito es inequívocamente bloque principal (los toques ya se han
  // consumido antes en el bucle de activación).
  if (z !== null && z >= 4) return true;
  const pieces = timePieces(t);
  if (pieces.length > 0) {
    const work = pieces.reduce((a, p) => a + p.work, 0);
    if (pieces[0].each >= 90) return true;
    if (work > ACTIVATION_MAX_WORK_S) return true;
    if (pieces[0].reps > 12) return true;
    return false;
  }
  if (z !== null && z >= 3) return true;
  return false;
}

function isCooldown(text: string, disc: DisciplineCode): boolean {
  const t = text.trim();
  const z = maxZone(t);
  if (z !== null && z >= 3) return false;
  if (RE_MAX.test(t) || RE_RACE.test(t) || RE_PROG.test(t) || RE_SALIDAS.test(t)) return false;
  if (RE_RECOVERY_ISLAND.test(t)) return false;

  if (disc === "natacion") {
    if (/^\d{2,4}\s*(?:\/\s*\d+\s*"\s*)?(?:[A-Za-z]{1,5}\s*)?[zZ]\s*[12]\b[^\d]{0,12}$/.test(t))
      return true;
    if (/^\d+\s*'\s*[zZ]\s*[12]\b[^\d]{0,10}$/.test(t)) return true;
    return false;
  }
  if (/^\d+\s*'\s*(?:de\s+)?[zZ]\s*[12]\b[^\d]{0,16}$/.test(t)) return true;
  if (
    /^\d+\s*'\s*(?:de\s+)?(?:suaves?|soltar|calma|f[a\u00e1]cil|trote|andando|rodando)[^\d]{0,16}$/i.test(
      t,
    )
  )
    return true;
  return false;
}

/* ========================================================================== */
/* Clasificación de la sesión                                                  */
/* ========================================================================== */

/**
 * Cuántas islas seguidas puede consumir cada papel, POR DISCIPLINA.
 *
 * Calibrados contra sus dos años. Natación admite 14 islas de preparación
 * porque sus calentamientos de nado son compuestos (varias series de técnica
 * encadenadas); bici y carrera, 3. NO son constantes de conveniencia: son
 * doctrina suya y los recalibra él.
 */
const MAX_PREP_ISLANDS: Record<DisciplineCode, number> = { natacion: 14, ciclismo: 3, carrera: 3 };
const MAX_ACT_ISLANDS: Record<DisciplineCode, number> = { natacion: 2, ciclismo: 2, carrera: 2 };
const MAX_COOL_ISLANDS: Record<DisciplineCode, number> = { natacion: 3, ciclismo: 2, carrera: 2 };

/**
 * El algoritmo de anclado a los bordes, sobre UNIDADES cualesquiera.
 *
 * `classifySession` lo llama con las islas que salen de trocear la descripción.
 * Pero cuando el entrenador YA ha marcado los cortes él mismo —pegando una
 * línea por parte— sus líneas son mejores unidades que cualquier troceo
 * nuestro, y entonces se llama con ellas. La lógica de clasificación es la
 * misma en los dos casos: lo único que cambia es qué se considera una unidad.
 *
 * Misma doctrina que el resto del sistema: lo que él declara manda sobre lo
 * que nosotros deducimos.
 */
export function classifyUnits(
  units: Array<{ start: number; end: number; text: string }>,
  disc: DisciplineCode,
): {
  roles: Array<RolSegmento | null>;
  nPrep: number;
  nAct: number;
  nCool: number;
  hayMainReal: boolean;
} {
  const roles: Array<RolSegmento | null> = new Array(units.length).fill(null);
  if (units.length === 0) return { roles, nPrep: 0, nAct: 0, nCool: 0, hayMainReal: false };

  // 1) cola → vuelta a la calma
  let tail = units.length - 1;
  let nCool = 0;
  while (tail >= 0 && nCool < MAX_COOL_ISLANDS[disc] && isCooldown(units[tail].text, disc)) {
    roles[tail] = "cooldown";
    nCool++;
    tail--;
  }

  // 2) cabeza → preparación
  let head = 0;
  let nPrep = 0;
  while (head <= tail && nPrep < MAX_PREP_ISLANDS[disc] && isPreparation(units[head].text, disc)) {
    roles[head] = "preparation";
    nPrep++;
    head++;
  }

  // 3) activación
  const actStart = head;
  let nAct = 0;
  while (head <= tail && nAct < MAX_ACT_ISLANDS[disc] && isActivation(units[head].text, disc)) {
    head++;
    nAct++;
  }
  let hayMain = false;
  for (let i = head; i <= tail; i++) if (looksLikeMain(units[i].text, disc)) hayMain = true;
  // ritual del día previo: preparación → activación → calma, sin principal.
  // Un set corto de Z6/Z7/100% SUELTO no es un ritual: es una sesión
  // neuromuscular entera (P6). Solo los progresivos puros valen solos.
  const actText = units
    .slice(actStart, actStart + nAct)
    .map((x) => x.text)
    .join(" ");
  const soloProgresivos =
    (RE_PROG.test(actText) || RE_SALIDAS.test(actText)) &&
    !RE_MAX.test(actText) &&
    (maxZone(actText) ?? 0) < 6;
  const formaRitual = !hayMain && nAct > 0 && (nPrep > 0 || nCool > 0 || soloProgresivos);
  if (nAct > 0 && (hayMain || formaRitual)) {
    for (let i = actStart; i < actStart + nAct; i++) roles[i] = "activation";
  } else {
    head = actStart;
    nAct = 0;
  }

  // 4) el resto = bloque principal
  for (let i = head; i <= tail; i++) if (roles[i] === null) roles[i] = "main";

  const hayMainReal = units.some((u, i) => roles[i] === "main" && looksLikeMain(u.text, disc));
  return { roles, nPrep, nAct, nCool, hayMainReal };
}

export function classifySession(desc: string, disc: DisciplineCode): SesionClasificada {
  const text = norm(desc);
  const islands = splitIslands(text);
  const roles: Array<RolSegmento | null> = new Array(islands.length).fill(null);
  if (islands.length === 0) {
    return {
      text,
      islands,
      roles,
      mainText: "",
      forma: "vacia",
      emitible: false,
      nPrep: 0,
      nAct: 0,
      nCool: 0,
    };
  }

  // 1) cola → vuelta a la calma
  let tail = islands.length - 1;
  let nCool = 0;
  while (tail >= 0 && nCool < MAX_COOL_ISLANDS[disc] && isCooldown(islands[tail].text, disc)) {
    roles[tail] = "cooldown";
    nCool++;
    tail--;
  }

  // 2) cabeza → preparación
  let head = 0;
  let nPrep = 0;
  while (head <= tail && nPrep < MAX_PREP_ISLANDS[disc] && isPreparation(islands[head].text, disc)) {
    roles[head] = "preparation";
    nPrep++;
    head++;
  }

  // 3) activación
  const actStart = head;
  let nAct = 0;
  while (head <= tail && nAct < MAX_ACT_ISLANDS[disc] && isActivation(islands[head].text, disc)) {
    head++;
    nAct++;
  }
  let hayMain = false;
  for (let i = head; i <= tail; i++) if (looksLikeMain(islands[i].text, disc)) hayMain = true;
  // ritual del día previo: preparación → activación → calma, sin principal.
  // Un set corto de Z6/Z7/100% SUELTO no es un ritual: es una sesión
  // neuromuscular entera (P6). Solo los progresivos puros valen solos.
  const actText = islands
    .slice(actStart, actStart + nAct)
    .map((x) => x.text)
    .join(" ");
  const soloProgresivos =
    (RE_PROG.test(actText) || RE_SALIDAS.test(actText)) &&
    !RE_MAX.test(actText) &&
    (maxZone(actText) ?? 0) < 6;
  const formaRitual = !hayMain && nAct > 0 && (nPrep > 0 || nCool > 0 || soloProgresivos);
  if (nAct > 0 && (hayMain || formaRitual)) {
    for (let i = actStart; i < actStart + nAct; i++) roles[i] = "activation";
  } else {
    head = actStart;
    nAct = 0;
  }

  // 4) el resto = bloque principal
  for (let i = head; i <= tail; i++) if (roles[i] === null) roles[i] = "main";

  const mainText = islands
    .filter((_, i) => roles[i] === "main")
    .map((x) => x.text)
    .join(" ");
  const hayMainReal = islands.some((isl, i) => roles[i] === "main" && looksLikeMain(isl.text, disc));

  const sinNumeros = !/\d/.test(text);
  let forma: FormaSesion;
  if (sinNumeros) forma = "texto_libre";
  else if (hayMainReal) forma = "completa";
  else if (nAct > 0) forma = "ritual_activacion";
  else forma = "aerobico_o_tecnico";

  // Solo las sesiones con TRES ACTOS reconocibles aportan material al catálogo.
  const emitible = forma === "completa" || forma === "ritual_activacion";

  return { text, islands, roles, mainText, forma, emitible, nPrep, nAct, nCool };
}

/** Une islas contiguas del mismo rol en UN segmento, cortando del texto original. */
export function mergeRuns(res: SesionClasificada): TramoSesion[] {
  const out: TramoSesion[] = [];
  let i = 0;
  while (i < res.islands.length) {
    const role = res.roles[i];
    let j = i;
    while (j + 1 < res.islands.length && res.roles[j + 1] === role) j++;
    out.push({
      role,
      text: res.text.slice(res.islands[i].start, res.islands[j].end).trim(),
      nIslands: j - i + 1,
    });
    i = j + 1;
  }
  return out;
}

export function mainZoneOf(mainText: string): string | null {
  if (!mainText || !mainText.trim()) return null;
  const z = maxZone(mainText);
  if (z !== null && z >= 3) return "Z" + z;
  if (RE_MAX.test(mainText)) return "al 100%";
  if (/race\s*pace/i.test(mainText)) return "race pace";
  if (/@\s*\d+\s*%|\d+\s*%\s*FTP/i.test(mainText)) return "%FTP";
  if (/\bRT\s*\d+/i.test(mainText)) return "RT (ritmo de distancia)";
  if (z !== null) return "Z" + z;
  return null;
}
