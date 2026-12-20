/**
 * IMPORTAR DESDE TRAININGPEAKS — de lo que él pega a candidatos colocables en
 * la cuadrícula.
 *
 * ## Por qué "pegar" y no "conectar"
 *
 * `docs/specs/trainingpeaks-export/importacion.md` (COMPLETO, con fuentes) ya
 * zanjó la pregunta: **hoy no hay vía directa**. La Partner API de TP existe
 * pero requiere aprobación comercial explícita, sin plazo ni criterio público,
 * y choca con el §23 de sus Términos de Uso, que prohíbe usar el servicio para
 * *"developing, using, or providing a competing software product"*. Además,
 * **"la biblioteca" de plantillas de TP no es un objeto exportable** — no
 * existe ese endpoint ni esa función.
 *
 * Lo que sí puede hacer HOY, dentro de los términos y sin pedir permiso a
 * nadie: copiar la descripción de un entreno, o descargarse su calendario con
 * el botón oficial "Export Data" y pegar el CSV. Este módulo come las dos.
 *
 * ## Privacidad (regla dura, heredada de `scripts/analisis-historico-tp.ts` (archivo 2026-10-11-scripts-versionados))
 *
 * Del CSV solo se leen `Title`, `WorkoutType`, `WorkoutDescription`,
 * `WorkoutDay`, `PlannedDuration`, `PlannedDistanceInMeters`. **Ninguna métrica
 * de ejecución ni de salud** — ni FC, ni potencia, ni peso, ni sueño. Las
 * columnas que no están en esa lista se ignoran sin leerlas.
 *
 * ## Qué NO hace
 *
 * - No escribe en base de datos ni llama a ningún modelo. Es puro y testeable.
 * - No decide dónde va cada entreno: propone, y la coordenada la elige él.
 */

import { parseWorkoutDescription, normalizeNotation, type DisciplineCode, type ParseResult } from "@/lib/workouts/parser";
import { parseCsv } from "@/lib/workouts/tp-csv";
import { nadoLibreDeSuDuracion, rodajeDeSesionSinTexto } from "@/lib/workouts/sesion-sin-texto";
import { measureLevelVolume } from "@/lib/workouts/level-volume";
import {
  classifyUnits,
  splitIslands,
  norm as normSesion,
  ETIQUETA_ROL,
  ROLE_LABEL_PREFIX,
  type FormaSesion,
  type RolSegmento,
} from "@/lib/workouts/segmentar-sesion";
// `ROLE_LABEL_PREFIX` (arriba) es la MISMA gramática de etiqueta que el lector
// de natación. Tener dos era el fallo: aquél la quitaba antes de parsear y éste
// no, así que una serie legible salía "no se entiende" solo por llevar
// "Principal:". Vive en `segmentar-sesion.ts` (puro) para que este lector
// pueda correr también en el navegador.

/* ========================================================================== */
/* Privacidad: la lista blanca de columnas                                     */
/* ========================================================================== */

/**
 * Las ÚNICAS columnas que este importador lee de un CSV de TrainingPeaks.
 * Cualquier otra se descarta sin mirarla. Misma regla que el script de análisis
 * del histórico: nada de ejecución, nada de salud.
 */
export const TP_ALLOWED_COLUMNS = [
  "Title",
  "WorkoutType",
  "WorkoutDescription",
  "WorkoutDay",
  "PlannedDuration",
  "PlannedDistanceInMeters",
] as const;

/** `WorkoutType` de TrainingPeaks → disciplina del modelo. */
export function sportToDiscipline(workoutType: string): DisciplineCode | null {
  const t = workoutType.trim().toLowerCase();
  if (t === "swim" || t === "natación" || t === "natacion") return "natacion";
  if (t === "bike" || t === "cycling" || t === "ciclismo") return "ciclismo";
  if (t === "run" || t === "carrera" || t === "running") return "carrera";
  // Strength / Brick / Custom / Day Off quedan FUERA a propósito: no tienen
  // sitio en este modelo de cuadrícula (mismo criterio que `progresiones.md` §6.1).
  return null;
}

/* ========================================================================== */
/* EL TÍTULO ES LA COORDENADA                                                  */
/* ========================================================================== */

/*
 * La gramática vive en `tp-title-coordinate.ts`, sola y SIN IMPORTS, porque el
 * navegador la necesita y este fichero arrastra medio backend detrás (lector de
 * natación → generador → búsqueda → cliente de Supabase de servidor →
 * `next/headers`). Se reexporta desde aquí lo que alguien pide aquí. La tabla
 * de sufijos (`SUFIJO_OBJETIVO_CONFIRMADO`) no: nadie la importaba de este
 * módulo, y quien la lee (su test) la coge de su fichero.
 */
import { leerCoordenadaDelTitulo, type TpTitleCoordinate } from "@/lib/workouts/tp-title-coordinate";

export {
  leerCoordenadaDelTitulo,
  normalizarSufijo,
  type TpTitleCoordinate,
} from "@/lib/workouts/tp-title-coordinate";


/* ========================================================================== */
/* Tipos públicos                                                              */
/* ========================================================================== */

export interface ImportedLine {
  /** La línea tal cual venía, CON su etiqueta de rol si la traía. */
  raw: string;
  /**
   * El cuerpo SIN la etiqueta de rol, normalizado (comillas, `×`, la errata
   * `R';3'`). Es lo que se le da al lector Y lo que se guarda como su texto:
   * la etiqueta no es notación, es el papel, y el papel viaja en `role`.
   */
  notation: string;
  /** La etiqueta que él escribió, si escribió alguna ("Calentamiento", "Main set"). */
  roleLabel: string | null;
  /** El papel de esta parte dentro de la sesión. */
  role: RolSegmento | null;
  parse: ParseResult;
  /** Volumen en zona de esta línea, si es medible. */
  workAmount: number | null;
  /** `true` si es la parte que se propone como contenido del peldaño. */
  isMain: boolean;
  /**
   * Si esta parte es la UNIÓN de varias series principales seguidas (la serie
   * de varios bloques con el suave entre ellos), los textos de cada bloque en
   * su orden. La ventana los enseña y deja separarlos. Ausente si no se unió.
   */
  bloques?: string[];
  /**
   * Dónde se atascó el lector, si se atascó. Se PINTA: una línea que no se
   * entiende tiene que decir por qué, no solo que no.
   */
  stuckOn: string | null;
}

export interface ImportedWorkout {
  title: string | null;
  /**
   * La coordenada leída del TÍTULO, si el título la traía. `null` si el
   * título no lo intenta siquiera (o si no hay título, como en un pegado
   * suelto). Ver `leerCoordenadaDelTitulo`.
   */
  coordinate: TpTitleCoordinate | null;
  /** Día del calendario de TP, si venía. Solo trazabilidad: la cuadrícula no tiene fecha. */
  day: string | null;
  discipline: DisciplineCode | null;
  /** Zona dominante de la serie principal. */
  zone: string | null;
  /**
   * TODAS las partes, en orden. **Ninguna se descarta nunca.** El recuento es
   * el recibo: si pegó tres partes y ve tres filas, sabe que no se ha perdido
   * nada aunque no se entienda ninguna.
   */
  lines: ImportedLine[];
  /** El texto que se propondrá como peldaño: la parte principal. */
  notation: string;
  status: "parsed" | "partial" | "unparsed";
  /**
   * El pegado de ESTE entreno, entero y sin tocar. Procedencia: en cuanto se
   * trocea, la sesión tal y como él la escribió deja de existir en ningún
   * sitio. Con esto se puede volver.
   */
  rawPaste: string;
  /** La forma que le vio el segmentador (completa, ritual, aeróbico, texto libre). */
  forma: FormaSesion;
  warnings: string[];
}

export interface TPImportResult {
  source: "csv" | "texto";
  workouts: ImportedWorkout[];
  /** Filas/párrafos descartados y por qué (disciplina sin sitio, vacíos, ilegibles). */
  skipped: Array<{ raw: string; reason: string }>;
  notes: string[];
}

/* ========================================================================== */
/* CSV (RFC 4180) — solo las columnas de la lista blanca                       */
/* ========================================================================== */

/** ¿El pegado parece un CSV de TrainingPeaks? Se decide por la cabecera, no por comas. */
function looksLikeTpCsv(text: string): boolean {
  const firstLine = text.slice(0, 2000).split(/\r?\n/)[0] ?? "";
  return /WorkoutDescription|WorkoutType/i.test(firstLine);
}

/* ========================================================================== */
/* Troceado de una descripción en líneas y elección de la serie principal      */
/* ========================================================================== */

/*
 * ⚠ AQUÍ HABÍA UN LÉXICO DE PALABRAS (`ACCESSORY_HINTS`) — no lo devuelvas.
 *
 * Buscaba "calentamiento", "vuelta a la calma", "warm up", "soltar"… para
 * decidir qué parte era accesoria. Medido contra el corpus real del entrenador
 * —604 descripciones de dos años— encontraba alguna de esas palabras en
 * 16 (2,6 %), y su recall sobre los papeles reales era del 2,2 % en
 * calentamientos y del 0,0 % en vueltas a la calma.
 *
 * El motivo es sencillo y no se arregla añadiendo palabras: **él no las
 * escribe**. Marca el papel por POSICIÓN y por su notación (`500 vr`, `200sv`,
 * `100ps`). Etiquetas de rol explícitas hay 3 en dos años.
 *
 * Lo sustituye `classifyUnits` de `lib/workouts/segmentar-sesion.ts`, que
 * clasifica por posición anclando a los bordes y está calibrado contra ese
 * mismo corpus. Si alguna vez hace falta una pista léxica, va como pista
 * SECUNDARIA sobre esa base, nunca como el mecanismo.
 */

function splitDescriptionLines(description: string): string[] {
  return description
    .split(/\r?\n|(?<=[.;])\s{2,}/)
    .map((l) => l.replace(/^\s*[-*•·–—]\s*/, "").trim())
    .filter((l) => l.length > 0);
}

/**
 * La etiqueta que él escribe delante de una parte → el papel que significa.
 *
 * Esto NO es el detector de papeles: es el atajo para cuando él lo dice
 * explícitamente, que en su corpus pasa en 3 descripciones de 604 (0,4 %). El
 * detector de verdad es `classifyUnits`, que va por posición. Lo explícito
 * manda sobre lo deducido — misma doctrina que en el resto del sistema.
 */
const ROLE_FROM_LABEL: ReadonlyArray<readonly [RolSegmento, RegExp]> = [
  ["cooldown", /^(vuelta\s+a\s+la\s+calma|enfriamiento|cool[\s-]?down|\bcd\b|soltar|aflojar)/i],
  ["preparation", /^(calentamiento|calentar|calienta|warm[\s-]?up|\bwu\b|\bcal\b)/i],
  ["activation", /^(activaci[oó]n|pre[\s-]?serie|pre[\s-]?set|priming|aproximaci[oó]n)/i],
  ["main", /^(serie\s+principal|serie\s+central|principal|main\s*set|\bmain\b|cuerpo\s+principal)/i],
];

/** Separa una parte en (etiqueta de rol que él escribió, cuerpo sin ella). */
function splitRoleLabel(raw: string): { roleLabel: string | null; body: string } {
  const m = ROLE_LABEL_PREFIX.exec(raw);
  if (!m) return { roleLabel: null, body: raw };
  const label = m[0].replace(/[:\s]+$/, "").trim();
  // Una etiqueta vacía o que no significa ningún papel no es una etiqueta: es
  // texto suyo que casualmente lleva dos puntos. No se le quita nada.
  if (!label) return { roleLabel: null, body: raw };
  const conocida = ROLE_FROM_LABEL.some(([, re]) => re.test(label));
  if (!conocida) return { roleLabel: null, body: raw };
  return { roleLabel: label, body: raw.slice(m[0].length) };
}

function roleOfLabel(label: string | null): RolSegmento | null {
  if (!label) return null;
  for (const [role, re] of ROLE_FROM_LABEL) if (re.test(label)) return role;
  return null;
}

function measureLine(raw: string, discipline: DisciplineCode | null): ImportedLine {
  const { roleLabel, body } = splitRoleLabel(raw.trim());
  const notation = normalizeNotation(body).trim();
  const disc = discipline ?? "natacion";
  let parse: ParseResult;
  try {
    parse = parseWorkoutDescription(notation, disc);
  } catch {
    parse = { ok: false, structure: null, status: "unparsed", warnings: ["no se pudo leer"] };
  }
  let workAmount: number | null = null;
  if (parse.structure) {
    try {
      const m = measureLevelVolume(parse.structure, {});
      workAmount = m.measurable ? m.workAmount : null;
    } catch {
      workAmount = null;
    }
  }
  /*
   * DÓNDE se atascó el lector, para poder pintarlo.
   *
   * Con una cautela: en un parseo A MEDIAS el lector devuelve a veces la línea
   * ENTERA como resto, aunque haya medido casi todo (`400 libre suave + 4x50
   * tecnica r=15"` mide 600 m en 2 pasos y aun así se declara resto completo).
   * Enseñar «se atascó en <toda la línea>» junto a un chip que dice «a medias»
   * es contarle algo que no es verdad. En ese caso no se señala nada: el chip
   * y el volumen medido ya dicen lo que hay.
   *
   * Cuando NO entendió nada, en cambio, la línea entera SÍ es la respuesta
   * honesta y se dice.
   */
  const resto = parse.unparsedRemainder?.trim() ?? "";
  const restoEsTodaLaLinea = resto !== "" && resto === notation.trim();
  const stuckOn =
    parse.status === "unparsed"
      ? resto || notation || raw.trim() || null
      : restoEsTodaLaLinea
        ? null
        : resto || null;
  return { raw, notation, roleLabel, role: roleOfLabel(roleLabel), parse, workAmount, isMain: false, stuckOn };
}

/**
 * Trocea una descripción en las PARTES que se van a enseñar, una fila cada una.
 *
 * Dos caminos, y el criterio entre ellos es de quién es el corte:
 *
 *  - **Él ya cortó**: si el pegado trae varias líneas, sus líneas SON las
 *    partes. No se re-trocean: un salto de línea suyo es una decisión, no un
 *    accidente.
 *  - **Nadie cortó**: si viene todo en una línea —que es lo que hace el export
 *    de TrainingPeaks SIEMPRE (0 de 703 descripciones traen un salto real)— se
 *    trocea en islas con el segmentador calibrado contra su corpus.
 */
interface PartesDelPegado {
  textos: string[];
  /**
   * Los tramos de cada parte en `base` cuando las partes salen de trocear UNA
   * línea (las cortó el segmentador, no él). `null` si las cortó él.
   */
  tramos: Array<{ start: number; end: number }> | null;
  /** El texto sobre el que se miden los tramos (la línea normalizada). */
  base: string;
}

function splitParts(description: string): PartesDelPegado {
  const lines = splitDescriptionLines(description);
  if (lines.length > 1) return { textos: lines, tramos: null, base: description };
  const base = normSesion(description);
  const islas = splitIslands(base);
  return islas.length > 0
    ? { textos: islas.map((i) => i.text), tramos: islas.map((i) => ({ start: i.start, end: i.end })), base }
    : { textos: lines, tramos: null, base: description };
}

/**
 * VARIAS SERIES PRINCIPALES SEGUIDAS SON UNA SERIE (fallo de los 900 m, 20-dic).
 *
 * `3x100z6 C/1'45 R=200Z1 + 6x50Z6 C/1' R=150Z1 + 12X25Z6 C/30"` es UNA serie
 * principal de tres bloques con su suave entre ellos: el lector la entiende
 * entera (900 m en Z6, 350 m de suave). El segmentador la parte en los `+` y
 * antes de cada cabeza `NxM`, y salían tres «Serie principal» de 300 m de las
 * que solo la primera iba a la casilla. Es la doctrina del segmentador
 * calibrado (`classifySession` une todas sus islas principales); aquí se
 * aplica con dos cautelas:
 *
 *  - solo se une lo que cortó el SEGMENTADOR en una línea; si las cortó él con
 *    saltos de línea, es una decisión suya y se respeta;
 *  - solo se unen principales seguidas de la MISMA zona dominante, y solo si
 *    la unión se entiende entera y mide lo mismo que las partes sumadas. Dos
 *    principales de zonas distintas siguen separadas (y se avisa): la casilla
 *    es de UNA zona.
 *
 * La ventana deja separarlas otra vez (`bloques`).
 */
function unirPrincipalesSeguidas(
  lines: ImportedLine[],
  partes: PartesDelPegado,
  discipline: DisciplineCode | null,
): { lines: ImportedLine[]; avisos: string[] } {
  const tramos = partes.tramos;
  if (!tramos) return { lines, avisos: [] };
  const zonaDe = (l: ImportedLine) => (l.parse.status === "parsed" ? dominantZoneOf(l.parse) : null);
  const unible = (l: ImportedLine) => l.role === "main" && l.workAmount !== null && zonaDe(l) !== null;

  const out: ImportedLine[] = [];
  const avisos: string[] = [];
  let i = 0;
  while (i < lines.length) {
    let j = i;
    if (unible(lines[i])) {
      const zona = zonaDe(lines[i]);
      while (j + 1 < lines.length && unible(lines[j + 1]) && zonaDe(lines[j + 1]) === zona) j++;
    }
    if (j > i) {
      const run = lines.slice(i, j + 1);
      const texto = partes.base.slice(tramos[i].start, tramos[j].end).trim();
      const unida = measureLine(texto, discipline);
      const suma = run.reduce((acc, l) => acc + (l.workAmount ?? 0), 0);
      const zona = zonaDe(lines[i]);
      if (
        unida.parse.status === "parsed" &&
        unida.workAmount !== null &&
        Math.abs(unida.workAmount - suma) < 0.5 &&
        dominantZoneOf(unida.parse) === zona
      ) {
        unida.role = "main";
        unida.bloques = run.map((l) => l.notation);
        out.push(unida);
        avisos.push(
          `Se han leído ${run.length} bloques seguidos en ${zona} como UNA serie principal: sepáralos si no lo son.`,
        );
        i = j + 1;
        continue;
      }
    }
    out.push(lines[i]);
    i++;
  }
  return { lines: out, avisos };
}

/** Zona dominante de una estructura: la que más volumen acumula. */
function dominantZoneOf(parse: ParseResult): string | null {
  const structure = parse.structure;
  if (!structure) return null;
  const acc = new Map<string, number>();
  const walk = (steps: unknown[]): void => {
    for (const raw of steps) {
      const s = raw as {
        type?: string;
        target?: { zone?: string };
        distance_m?: number;
        duration_s?: number;
        reps?: number;
        children?: unknown[];
      };
      if (s.children) {
        const before = new Map(acc);
        walk(s.children);
        const reps = s.reps ?? 1;
        if (reps > 1) for (const [z, v] of acc) acc.set(z, (before.get(z) ?? 0) + (v - (before.get(z) ?? 0)) * reps);
        continue;
      }
      if (s.type === "rest") continue;
      const z = s.target?.zone;
      if (!z) continue;
      acc.set(z, (acc.get(z) ?? 0) + (s.distance_m ?? s.duration_s ?? 0));
    }
  };
  walk((structure as { steps?: unknown[] }).steps ?? []);
  let best: string | null = null;
  let bestV = 0;
  for (const [z, v] of acc) if (v > bestV) ((bestV = v), (best = z));
  return best;
}

function buildWorkout(input: {
  title: string | null;
  day: string | null;
  discipline: DisciplineCode | null;
  description: string;
}): ImportedWorkout | { skip: string } {
  const partes = splitParts(input.description);
  if (partes.textos.length === 0) return { skip: "sin contenido" };
  let lines = partes.textos.map((l) => measureLine(l, input.discipline));
  const disc = input.discipline ?? "natacion";

  /* ── Papeles: lo explícito manda; el resto, por posición ───────────────── */
  const deducidos = classifyUnits(
    lines.map((l) => ({ start: 0, end: 0, text: l.notation })),
    disc,
  );
  for (const [i, l] of lines.entries()) {
    // `l.role` solo está puesto si ÉL escribió la etiqueta. Si no, se deduce.
    if (l.role === null) l.role = deducidos.roles[i];
  }

  /* ── Las principales seguidas de una zona son UNA serie ─────────────────── */
  const union = unirPrincipalesSeguidas(lines, partes, input.discipline);
  lines = union.lines;

  /* ── La principal: entre las marcadas «main», la de más trabajo ─────────── */
  const candidatas = lines
    .map((l, i) => ({ i, l }))
    .filter(({ l }) => l.role === "main" && l.parse.status !== "unparsed");
  let mainIdx: number;
  if (candidatas.length > 0) {
    mainIdx = candidatas.reduce((a, b) => ((b.l.workAmount ?? -1) > (a.l.workAmount ?? -1) ? b : a)).i;
  } else {
    // Ninguna parte legible con papel de principal. Se coge la de más trabajo
    // que NO sea accesoria; y si tampoco hay, la de más trabajo a secas.
    // Lo que ya NO se hace es caer en la primera fila: eso era el fallo que
    // proponía el calentamiento como peldaño.
    const noAccesorias = lines
      .map((l, i) => ({ i, l }))
      .filter(({ l }) => l.role !== "preparation" && l.role !== "cooldown");
    const pool = noAccesorias.length > 0 ? noAccesorias : lines.map((l, i) => ({ i, l }));
    mainIdx = pool.reduce((a, b) => ((b.l.workAmount ?? -1) > (a.l.workAmount ?? -1) ? b : a)).i;
  }
  lines[mainIdx].isMain = true;
  const main = lines[mainIdx];

  /**
   * AVISOS: cuelgan del ENTRENO, no de si una fila está marcada.
   *
   * Antes había un aviso que decía «de N líneas se propone como peldaño la 1;
   * el calentamiento y la vuelta a la calma van aparte» — se calculaba y la
   * pantalla lo escondía, porque los avisos solo se pintaban para las filas
   * encendidas y una fila ilegible entraba apagada. Justo en el caso peor no
   * se contaba nada. Ese aviso ya no hace falta: las partes se PINTAN, todas,
   * con su papel al lado.
   */
  const warnings: string[] = [...union.avisos];
  if (candidatas.length > 1)
    warnings.push(
      `Se han leído ${candidatas.length} series principales: va al peldaño la de más trabajo («${main.notation}»). Elige otra o únelas si son una sola.`,
    );
  if (main.parse.status === "unparsed")
    warnings.push("la notación no se pudo leer: se importa el texto, pero no se puede medir ni progresar");
  else if (main.parse.status === "partial")
    warnings.push(`solo se pudo leer parte: «${main.parse.unparsedRemainder ?? ""}» queda fuera de la medida`);
  if (main.parse.flattened?.length)
    warnings.push(
      `la forma se aplanó (${main.parse.flattened.map((f) => f.kind).join(", ")}): lo que se mide no es exactamente lo que él escribió`,
    );

  const accesorias = lines.filter((l) => l.role === "preparation" || l.role === "cooldown");
  if (accesorias.length > 0)
    warnings.push(
      `${accesorias.length === 1 ? "Hay 1 parte" : `Hay ${accesorias.length} partes`} que no van a la casilla (${accesorias
        .map((l) => (l.role ? ETIQUETA_ROL[l.role].toLowerCase() : "?"))
        .join(", ")}): se guardan como piezas propias enganchadas a este bloque.`,
    );

  const sinLeer = lines.filter((l) => l.parse.status === "unparsed");
  if (sinLeer.length > 0)
    warnings.push(
      `${sinLeer.length === 1 ? "1 parte no se entiende" : `${sinLeer.length} partes no se entienden`}: se guarda tu texto igual, pero no se puede medir ni progresar hasta que se entienda.`,
    );

  const hayMainReal = lines.some((l) => l.role === "main" && l.parse.status !== "unparsed");
  const forma: FormaSesion = /\d/.test(input.description)
    ? hayMainReal
      ? "completa"
      : deducidos.nAct > 0
        ? "ritual_activacion"
        : "aerobico_o_tecnico"
    : "texto_libre";

  return {
    title: input.title,
    coordinate: input.title ? leerCoordenadaDelTitulo(input.title) : null,
    day: input.day,
    discipline: input.discipline,
    zone: dominantZoneOf(main.parse),
    lines,
    notation: main.notation,
    status: main.parse.status,
    rawPaste: input.description,
    forma,
    warnings,
  };
}

/* ========================================================================== */
/* Las piezas que NO van a la casilla                                          */
/* ========================================================================== */

/**
 * Una parte del pegado que no es la serie principal: el calentamiento, la
 * activación o la vuelta a la calma.
 *
 * Se guarda como PIEZA propia, enganchada al bloque
 * (`workout_blocks.default_warmup_session_id` / `default_cooldown_session_id`),
 * porque la casilla de la cuadrícula lleva SOLO el bloque principal — doctrina
 * suya, escrita en `lib/ai/library-agent-prompt.ts`: «Cada peldaño incluye solo
 * el bloque principal. Nunca calentamiento ni vuelta a la calma.»
 */
export interface PiezaAccesoria {
  role: Exclude<RolSegmento, "main">;
  /** Cómo se llama en pantalla. Nunca el código. */
  roleLabel: string;
  /** SU TEXTO, y nada más. Ver abajo por qué no lleva estructura. */
  text: string;
}

/**
 * Las partes accesorias de un entreno importado, listas para guardar.
 *
 * ## ⚠ POR QUÉ ESTO NO LLEVA ESTRUCTURA — no lo "arregles"
 *
 * Sería lo natural: la parte se ha leído, tenemos su `parse.structure`, y con
 * estructura el calentamiento se mediría y llegaría al reloj como pasos en vez
 * de como comentario. **No se hace, y es deliberado.**
 *
 * El escalado de un calentamiento a otro nivel
 * (`app/(app)/library/blocks/[blockId]/page.tsx`) **abandona la sesión entera**
 * si alguno de sus segmentos apunta a un entreno con estructura: solo sabe
 * reescribir texto. O sea que hoy ese escalado funciona *precisamente porque*
 * los calentamientos no tienen estructura — 232 de 233 segmentos no la tienen.
 * En cuanto se la demos, se rompe.
 *
 * Es una elección con coste en las dos direcciones y **la tomó el entrenador**:
 * de momento, texto. El precio conocido y aceptado es que estas piezas siguen
 * sin sumar en el reparto de horas.
 *
 * Para revertirlo hace falta, ANTES, que el escalado por nivel sepa reescribir
 * una estructura. Mientras eso no exista, dar estructura aquí no mejora nada:
 * cambia un problema visible (no se mide) por uno silencioso (el escalado se
 * rinde y nadie se entera).
 */
export function piezasAccesorias(w: ImportedWorkout): PiezaAccesoria[] {
  const out: PiezaAccesoria[] = [];
  for (const l of w.lines) {
    if (l.isMain || l.role === null || l.role === "main") continue;
    const text = (l.notation || l.raw).trim();
    if (!text) continue;
    out.push({ role: l.role, roleLabel: ETIQUETA_ROL[l.role], text });
  }
  return out;
}

/* ========================================================================== */
/* Entrada pública                                                             */
/* ========================================================================== */

/**
 * Lee lo que él pega: un CSV de "Export Data" de TrainingPeaks, o texto suelto
 * con uno o varios entrenos.
 *
 * En texto suelto, los párrafos separados por línea en blanco son entrenos
 * distintos; si no hay líneas en blanco, cada línea es un entreno — que es la
 * misma convención que el panel «Escribir un entreno».
 */
export function parseTrainingPeaksPaste(
  raw: string,
  opts: { discipline?: DisciplineCode } = {},
): TPImportResult {
  /*
   * SU TEXTO NO SE TOCA. Aquí había un `.replace(/ /g, " ")` sobre el pegado
   * ENTERO, y con él `rawPaste` —que existe justamente para conservar lo que él
   * escribió— dejaba de serlo. Era redundante además: `normalizeNotation` ya
   * convierte el NBSP antes de parsear, así que quitarlo de aquí no cambia una
   * sola lectura y sí deja el texto intacto para guardarlo y para devolvérselo
   * a TrainingPeaks idéntico.
   */
  const text = raw.trim();
  const skipped: Array<{ raw: string; reason: string }> = [];
  const notes: string[] = [];
  if (!text) return { source: "texto", workouts: [], skipped, notes: ["no hay nada que importar"] };

  /* ---- CSV de TrainingPeaks ------------------------------------------- */
  if (looksLikeTpCsv(text)) {
    const table = parseCsv(text);
    const header = table[0] ?? [];
    const col = (name: string) => header.findIndex((h) => h.trim().toLowerCase() === name.toLowerCase());
    const iDesc = col("WorkoutDescription");
    const iType = col("WorkoutType");
    const iTitle = col("Title");
    const iDay = col("WorkoutDay");
    const iDur = col("PlannedDuration");
    const ignored = header.filter(
      (h) => h.trim() !== "" && !TP_ALLOWED_COLUMNS.some((a) => a.toLowerCase() === h.trim().toLowerCase()),
    );
    if (ignored.length > 0)
      notes.push(
        `Del CSV solo se han leído ${TP_ALLOWED_COLUMNS.join(", ")}. Las otras ${ignored.length} columnas se han ignorado sin abrirlas (nada de ejecución ni de salud).`,
      );

    const workouts: ImportedWorkout[] = [];
    for (const row of table.slice(1)) {
      const description = (iDesc >= 0 ? (row[iDesc] ?? "") : "").trim();
      const type = iType >= 0 ? (row[iType] ?? "") : "";
      const discipline = opts.discipline ?? sportToDiscipline(type);
      if (!description) {
        /* Bici o carrera SIN texto y con duración planificada = rodaje en Z1
           de esa duración (regla del entrenador, 22-oct-2026; una sola copia en
           `sesion-sin-texto.ts`). Lo demás sin texto se sigue descartando. */
        const durRaw = iDur >= 0 ? (row[iDur] ?? "").trim().replace(",", ".") : "";
        const rodaje = rodajeDeSesionSinTexto({
          discipline,
          descripcion: description,
          duracionPlanificadaH: durRaw ? Number(durRaw) : null,
        });
        if (rodaje) {
          const w = buildWorkout({
            title: iTitle >= 0 ? (row[iTitle] ?? "").trim() || null : null,
            day: iDay >= 0 ? (row[iDay] ?? "").trim() || null : null,
            discipline,
            description: rodaje.notacion,
          });
          if (!("skip" in w)) {
            w.warnings.push(rodaje.nota);
            workouts.push(w);
            continue;
          }
        }
        skipped.push({ raw: (iTitle >= 0 ? row[iTitle] : "") ?? "", reason: "la fila no trae descripción" });
        continue;
      }
      if (!discipline) {
        skipped.push({ raw: description.slice(0, 80), reason: `«${type || "sin tipo"}» no es nado/bici/carrera` });
        continue;
      }
      /* Un nado SIN MÁS TEXTO que `0W`/`open water`/`variiaados` = nado libre
         de su duración planificada (regla del entrenador, 24-oct-2026; una sola
         copia en `sesion-sin-texto.ts`). Entra con la notación de esa dosis. */
      const durTexto = iDur >= 0 ? (row[iDur] ?? "").trim().replace(",", ".") : "";
      const libre = nadoLibreDeSuDuracion({
        discipline,
        descripcion: description,
        duracionPlanificadaH: durTexto ? Number(durTexto) : null,
      });
      const w = buildWorkout({
        title: iTitle >= 0 ? (row[iTitle] ?? "").trim() || null : null,
        day: iDay >= 0 ? (row[iDay] ?? "").trim() || null : null,
        discipline,
        description: libre ? libre.notacion : description,
      });
      if ("skip" in w) skipped.push({ raw: description.slice(0, 80), reason: w.skip });
      else {
        if (libre) w.warnings.push(libre.nota);
        workouts.push(w);
      }
    }
    return { source: "csv", workouts, skipped, notes };
  }

  /* ---- Texto suelto ----------------------------------------------------
   * Un pegado de varias líneas es AMBIGUO: pueden ser tres entrenos, o un
   * entreno de tres partes. No se adivina — se decide con una señal real:
   *
   *   · línea en blanco de por medio  → párrafos distintos = entrenos distintos
   *   · las líneas FORMAN una sesión  → es UN entreno con sus partes
   *   · ninguna de las dos            → cada línea es un entreno, que es la
   *     convención del panel «Escribir un entreno»
   *
   * «Forman una sesión» ya NO se decide con un léxico de palabras. Aquello
   * buscaba "calentamiento" / "vuelta a la calma" en el texto, y medido contra
   * su corpus real eso caza el 2,2 % de sus calentamientos y el 0,0 % de sus
   * vueltas a la calma: él marca el papel por POSICIÓN, no por la palabra.
   * Ahora se pregunta al segmentador —el mismo que está calibrado contra sus
   * dos años— si entre esas líneas hay una serie principal Y algo alrededor
   * que la envuelve. Si lo hay, es una sesión; si todas son series sueltas,
   * son entrenos distintos.
   *
   * Y sea cual sea la lectura, se DICE en `notes`, para que él la corrija sin
   * tener que deducirla.                                                     */
  const hasBlankLine = /\n\s*\n/.test(text);
  const rawLines = text.split(/\r?\n/).map((p) => p.trim()).filter(Boolean);

  /** ¿Estas líneas son las PARTES de una sesión, o entrenos distintos? */
  function pareceUnaSesion(lineas: string[]): boolean {
    if (lineas.length < 2) return false;
    const cuerpos = lineas.map((l) => splitRoleLabel(l));
    // Si él etiquetó alguna parte, ya lo ha dicho: es una sesión.
    if (cuerpos.some((c) => roleOfLabel(c.roleLabel) !== null)) return true;
    const r = classifyUnits(
      cuerpos.map((c) => ({ start: 0, end: 0, text: normSesion(c.body) })),
      opts.discipline ?? "natacion",
    );
    const hayMain = r.roles.includes("main");
    const hayEnvoltura = r.roles.some(
      (x) => x === "preparation" || x === "cooldown" || x === "activation",
    );
    return hayMain && hayEnvoltura;
  }

  let paragraphs: string[];
  let mode: "parrafos" | "una-sesion" | "una-por-linea";
  if (hasBlankLine) {
    paragraphs = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
    mode = "parrafos";
  } else if (pareceUnaSesion(rawLines)) {
    paragraphs = [rawLines.join("\n")];
    mode = "una-sesion";
  } else {
    paragraphs = rawLines;
    mode = "una-por-linea";
  }

  const workouts: ImportedWorkout[] = [];
  for (const p of paragraphs) {
    const w = buildWorkout({ title: null, day: null, discipline: opts.discipline ?? null, description: p });
    if ("skip" in w) skipped.push({ raw: p.slice(0, 80), reason: w.skip });
    else workouts.push(w);
  }

  if (mode === "una-por-linea" && workouts.length > 1)
    notes.push(
      `Se ha leído cada línea como un entreno (${workouts.length}). Si en realidad es UN entreno de varias partes, sepáralas con una línea en blanco.`,
    );
  if (mode === "una-sesion")
    notes.push(
      `Se ha leído como UN entreno de ${rawLines.length} partes, porque hay una serie principal con calentamiento o vuelta a la calma alrededor. Si son entrenos distintos, sepáralos con una línea en blanco.`,
    );
  return { source: "texto", workouts, skipped, notes };
}
