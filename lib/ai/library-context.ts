/**
 * El entreno CONCRETO del que el coach quiere hablar: lo que la rejilla del
 * catálogo sabe de una celda/peldaño, resuelto en servidor a partir de
 * `?about=<workoutId>` (ver `getWorkoutAbout`).
 *
 * Es la generalización de `improveWorkoutId`: aquel solo dice "hay un id"; esto
 * lleva ADEMÁS el texto y la coordenada, de modo que el copiloto puede razonar
 * sobre el entreno sin llamar a ninguna tool y sin que el coach pegue nada.
 */
export interface LibraryAboutWorkout {
  /** workouts.id — el peldaño concreto. */
  workoutId: number;
  /** workout_blocks.id — la celda a la que pertenece. */
  blockId?: number;
  discipline?: "natacion" | "ciclismo" | "carrera";
  /** Código de zona ("Z4"). */
  zone?: string;
  /** Código del objetivo tal y como lo usa el catálogo. */
  objectiveCode?: string;
  /** Nombre legible del objetivo ("Umbral"). */
  objectiveName?: string;
  /** Nivel del atleta, 1..10. */
  level?: number;
  /** `variation_index` del peldaño (1 = el más fraccionado). */
  rung?: number;
  /** Total de peldaños de la celda. */
  rungCount?: number;
  /** Notación del entreno tal y como la escribió el coach. */
  text: string;
  /** Métricas medidas y persistidas en BD (0–1), si existen. */
  hardness?: number | null;
  density?: number | null;
  continuity?: number | null;
}

/**
 * Un nivel dentro de la CELDA que el coach está viendo: el texto del peldaño
 * base y su id, o `text: null` si ese nivel está vacío todavía.
 */
export interface LibraryCellLevelSummary {
  /** Nivel del atleta, 1..10. */
  level: number;
  /** Texto del peldaño base (variation_index=1) de este nivel, o null si el nivel está vacío. */
  text: string | null;
  /** Cuántos peldaños tiene la escalera de este nivel (0 si está vacío). */
  rungCount: number;
  /** workouts.id del peldaño base — para pasarlo a una tool sin inventarlo ni buscarlo. */
  workoutId?: number;
}

/**
 * La CELDA (zona × objetivo) que el coach está viendo en
 * `/library/celda/[disc]/[zone]/[obj]`, resuelta en SERVIDOR a partir del
 * segmento de ruta — sin que el coach haga clic en nada (análogo a `about`,
 * pero para la coordenada entera: los 10 niveles con su texto base y su
 * workoutId, en vez del peldaño único que ya eligió).
 */
export interface LibraryCellContext {
  discipline: "natacion" | "ciclismo" | "carrera";
  /** Código de zona ("Z4"). */
  zone: string;
  /** Código del objetivo tal y como lo usa el catálogo. */
  objectiveCode: string;
  /** Nombre legible del objetivo ("Habilidad de mantener"). */
  objectiveName?: string;
  /** Nombre de la pieza (del nivel canónico), si existe. */
  name?: string;
  /** Los 10 niveles, N1..N10, en orden. */
  levels: LibraryCellLevelSummary[];
}

/**
 * Contexto de la biblioteca que el coach está viendo, enviado por el copiloto
 * en cada turno para que el asistente ancle sus sugerencias a la vista actual.
 */
export interface LibraryChatContext {
  /** Vista activa de la biblioteca. */
  view: "block" | "warmup" | "cooldown" | "session";
  /** Disciplina activa. */
  discipline: "natacion" | "ciclismo" | "carrera";
  /** Texto de búsqueda activo, si lo hay. */
  query?: string;
  /** Id del bloque si el coach está en el detalle de un bloque. */
  blockDetailId?: string;
  /**
   * La CELDA que el coach está viendo en `/library/celda/[disc]/[zone]/[obj]`,
   * con sus 10 niveles resumidos. Auto-rellenada en servidor a partir del
   * pathname, igual que `blockDetailId` — el coach no tiene que pegar ni
   * clicar nada para que el copiloto sepa a qué escalera se refiere "este
   * bloque" o "el nivel X".
   */
  cell?: LibraryCellContext;
  /**
   * Id del entreno (workouts.id) que el coach ha abierto para MEJORAR/variar con
   * el copiloto (botón "Mejorar con IA" desde una pieza). Cuando está presente,
   * el copiloto enfoca el turno en ESE entreno y se lo pasa a las tools de
   * variación (vary_swim_block / vary_swim_session) sin que el coach lo teclee.
   */
  improveWorkoutId?: number;
  /**
   * Id del entreno (workouts.id) que el coach quiere usar como PLANTILLA/semilla
   * para generar uno NUEVO e independiente (botón "Trabajar en base a"). Análogo
   * a `improveWorkoutId` pero para GENERACIÓN sembrada, no variación: el copiloto
   * se lo pasa como `based_on_workout_id` a generate_swim_session /
   * generate_swim_block y el original NO se toca.
   */
  basedOnWorkoutId?: number;
  /**
   * El entreno del que el coach está HABLANDO: llegó ahí haciendo clic en un
   * peldaño del catálogo (`?about=<workoutId>`). A diferencia de
   * `improveWorkoutId` no compromete a variar nada — es el referente de "esto"
   * / "este entreno" en la conversación, con su texto y su coordenada delante.
   */
  about?: LibraryAboutWorkout;
}

const VIEW_LABEL: Record<LibraryChatContext["view"], string> = {
  block: "el catálogo de bloques (zona × objetivo × nivel)",
  warmup: "las plantillas de calentamiento",
  cooldown: "las plantillas de vuelta a la calma",
  session: "las sesiones compuestas",
};

const DISCIPLINE_LABEL: Record<LibraryChatContext["discipline"], string> = {
  natacion: "natación",
  ciclismo: "ciclismo",
  carrera: "carrera",
};

function isLibraryChatContext(value: unknown): value is LibraryChatContext {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    (v.view === "block" ||
      v.view === "warmup" ||
      v.view === "cooldown" ||
      v.view === "session") &&
    (v.discipline === "natacion" ||
      v.discipline === "ciclismo" ||
      v.discipline === "carrera")
  );
}

/** Techo del texto del entreno en el prompt: una notación real no llega ni de
 *  lejos, pero el campo viaja desde el cliente y no se le da crédito ilimitado. */
const ABOUT_TEXT_MAX = 1200;

function posInt(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value > 0
    ? value
    : undefined;
}

function shortText(value: unknown, max: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const t = value.trim();
  if (t.length === 0) return undefined;
  return t.length > max ? `${t.slice(0, max)}…` : t;
}

function metric(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/**
 * Estrecha el entreno "en conversación" que manda el cliente. Exige lo único
 * que hace útil la sección —un id y un texto—; el resto degrada campo a campo
 * (una coordenada a medias sigue orientando más que ninguna).
 */
function parseAboutWorkout(value: unknown): LibraryAboutWorkout | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const workoutId = posInt(v.workoutId);
  const text = shortText(v.text, ABOUT_TEXT_MAX);
  if (workoutId === undefined || text === undefined) return null;

  const level = posInt(v.level);
  return {
    workoutId,
    text,
    blockId: posInt(v.blockId),
    discipline:
      v.discipline === "natacion" ||
      v.discipline === "ciclismo" ||
      v.discipline === "carrera"
        ? v.discipline
        : undefined,
    zone: shortText(v.zone, 8),
    objectiveCode: shortText(v.objectiveCode, 60),
    objectiveName: shortText(v.objectiveName, 80),
    level: level !== undefined && level <= 10 ? level : undefined,
    rung: posInt(v.rung),
    rungCount: posInt(v.rungCount),
    hardness: metric(v.hardness),
    density: metric(v.density),
    continuity: metric(v.continuity),
  };
}

/** "Z4 · Umbral · N8 · peldaño 3 de 10" con lo que haya. */
function aboutCoordinateLabel(about: LibraryAboutWorkout): string {
  const parts: string[] = [];
  if (about.discipline) parts.push(DISCIPLINE_LABEL[about.discipline]);
  if (about.zone) parts.push(about.zone);
  if (about.objectiveName) {
    parts.push(
      about.objectiveCode
        ? `${about.objectiveName} (code: ${about.objectiveCode})`
        : about.objectiveName,
    );
  } else if (about.objectiveCode) {
    parts.push(about.objectiveCode);
  }
  if (about.level !== undefined) parts.push(`N${about.level}`);
  if (about.rung !== undefined) {
    parts.push(
      about.rungCount !== undefined
        ? `peldaño ${about.rung} de ${about.rungCount}`
        : `peldaño ${about.rung}`,
    );
  }
  return parts.join(" · ");
}

/** Techo del texto de un peldaño de celda: es solo el nivel base, no una escalera entera. */
const CELL_LEVEL_TEXT_MAX = 200;

/**
 * Estrecha UN nivel de la celda que manda el cliente. Exige un `level`
 * 1..10 válido; el resto degrada campo a campo (mismo criterio que
 * `parseAboutWorkout`).
 */
function parseCellLevel(value: unknown): LibraryCellLevelSummary | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const level = posInt(v.level);
  if (level === undefined || level > 10) return null;

  const rungCount =
    typeof v.rungCount === "number" &&
    Number.isInteger(v.rungCount) &&
    v.rungCount >= 0
      ? v.rungCount
      : 0;

  return {
    level,
    text: shortText(v.text, CELL_LEVEL_TEXT_MAX) ?? null,
    rungCount,
    workoutId: posInt(v.workoutId),
  };
}

/**
 * Estrecha la CELDA que manda el cliente. Exige disciplina, zona, objetivo y
 * al menos un nivel parseable — sin eso la sección no orienta más que el
 * `discipline` que ya viaja suelto en el contexto.
 */
function parseCellContext(value: unknown): LibraryCellContext | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;

  const discipline =
    v.discipline === "natacion" ||
    v.discipline === "ciclismo" ||
    v.discipline === "carrera"
      ? v.discipline
      : undefined;
  const zone = shortText(v.zone, 8);
  const objectiveCode = shortText(v.objectiveCode, 60);
  if (discipline === undefined || zone === undefined || objectiveCode === undefined) {
    return null;
  }

  const levelsRaw = Array.isArray(v.levels) ? v.levels : [];
  const levels = levelsRaw
    .map(parseCellLevel)
    .filter((l): l is LibraryCellLevelSummary => l !== null)
    .sort((a, b) => a.level - b.level);
  if (levels.length === 0) return null;

  return {
    discipline,
    zone,
    objectiveCode,
    objectiveName: shortText(v.objectiveName, 80),
    name: shortText(v.name, 120),
    levels,
  };
}

/**
 * Construye una sección de prompt con el contexto de la biblioteca. Devuelve
 * cadena vacía si el contexto es inválido (defensivo: la entrada viene del
 * cliente).
 */
export function buildLibraryContextSection(context: unknown): string {
  if (!isLibraryChatContext(context)) return "";

  const lines = [
    "",
    "---",
    "CONTEXTO DE LA BIBLIOTECA (lo que el coach está viendo ahora):",
    `- Vista: ${VIEW_LABEL[context.view]}.`,
    `- Disciplina: ${DISCIPLINE_LABEL[context.discipline]} (code: ${context.discipline}).`,
  ];
  if (context.query && context.query.trim().length > 0) {
    lines.push(`- Búsqueda activa: "${context.query.trim()}".`);
  }
  if (context.blockDetailId) {
    lines.push(`- Está abierto el detalle del bloque #${context.blockDetailId}.`);
  }

  // CELDA ABIERTA: el coach está en /library/celda/[disc]/[zone]/[obj]. Va
  // ANTES que ENTRENO EN CONVERSACIÓN: es el contexto AMPLIO (los 10 niveles),
  // mientras que `about` es el peldaño concreto que el coach eligió — cuando
  // ambos están presentes, `about` es el referente más específico de "esto".
  const cell = parseCellContext(context.cell);
  if (cell) {
    const coordParts = [
      DISCIPLINE_LABEL[cell.discipline],
      cell.zone,
      cell.objectiveName
        ? `${cell.objectiveName} (code: ${cell.objectiveCode})`
        : cell.objectiveCode,
    ].filter(Boolean);
    lines.push(
      `- CELDA ABIERTA — el coach está viendo la escalera de ${coordParts.join(" · ")}${
        cell.name ? ` ("${cell.name}")` : ""
      }. Los 10 niveles:`,
    );
    for (const lvl of cell.levels) {
      const idSuffix = lvl.workoutId !== undefined ? ` [workout_id=${lvl.workoutId}]` : "";
      lines.push(
        lvl.text
          ? `    N${lvl.level}: «${lvl.text}»${lvl.rungCount > 1 ? ` (${lvl.rungCount} peldaños)` : ""}${idSuffix}`
          : `    N${lvl.level}: vacío`,
      );
    }
    lines.push(
      `  Cuando diga "este bloque", "esta celda" o "el nivel X" SIN dar un id, se refiere a ESTA celda: ya tienes el texto y el workout_id de cada nivel, no los busques ni le pidas que los pegue.`,
      `  Si no especifica el nivel, asume N10 (el canónico) y decláralo en tu respuesta (ley PROPÓN, NO INTERROGUES) en vez de preguntar cuál.`,
      `  Para variar o generar en base a un nivel de esta celda, usa el workout_id de esa fila como workout_id (vary_swim_block/vary_swim_session) o based_on_workout_id (generate_swim_block/generate_swim_session) — nunca lo inventes. Si el nivel que quiere está vacío (sin workout_id), dilo y ofrece generarlo desde cero.`,
    );
  }

  // ENTRENO EN CONVERSACIÓN: el coach hizo clic en un peldaño del catálogo. Va
  // ANTES que improve/basedOn porque es el referente de "esto" en el turno.
  const about = parseAboutWorkout(context.about);
  if (about) {
    const coord = aboutCoordinateLabel(about);
    lines.push(
      `- ENTRENO EN CONVERSACIÓN — el coach ha hecho clic en el entreno #${about.workoutId}${
        about.blockId !== undefined ? ` (bloque #${about.blockId})` : ""
      } para HABLAR de él.${coord ? ` Coordenada: ${coord}.` : ""}`,
      `  Contenido literal del entreno: «${about.text}»`,
    );
    const metrics: string[] = [];
    if (about.hardness != null) metrics.push(`dureza ${about.hardness.toFixed(2)}`);
    if (about.density != null) metrics.push(`densidad ${about.density.toFixed(2)}`);
    if (about.continuity != null)
      metrics.push(`continuidad ${about.continuity.toFixed(2)}`);
    if (metrics.length > 0) {
      lines.push(
        `  Métricas medidas en BD (escala 0–1, mayor = más duro/denso/continuo): ${metrics.join(" · ")}.`,
      );
    }
    lines.push(
      `  Cuando diga "esto", "este entreno", "hazme una variación más suave" o similar SIN dar un id, se refiere a ESTE. Ya tienes su texto: no lo busques ni le pidas que lo pegue.`,
      `  Si pide una VARIACIÓN del mismo entreno, pasa workout_id=${about.workoutId} a vary_swim_block (o vary_swim_session si habla de la sesión entera). Si pide uno NUEVO inspirado en este, pasa based_on_workout_id=${about.workoutId} a generate_swim_block / generate_swim_session. Si solo pregunta (por qué está así, qué progresión sigue, si encaja en una zona), RESPONDE sin llamar a ninguna tool.`,
      `  Otra FORMA del mismo trabajo ("hazme una igual de dura", "otra alternativa", "con piezas de 750") → generate_workout_alternative con workout_id=${about.workoutId}. Queda COLGADA del peldaño, sin índice, hasta que el coach la promocione o descarte en el popover.`,
      `  CAMBIAR su VOLUMEN ("súbemelo a 24x900", "ponlo en 21.600 m") → raise_workout_volume con workout_id=${about.workoutId} y target_volume en la unidad de la celda (metros o segundos; convierte minutos). Si la tool avisa "esto es Nx", díselo al coach con nivel y bloque destino.`,
    );
  }

  if (
    typeof context.improveWorkoutId === "number" &&
    Number.isFinite(context.improveWorkoutId)
  ) {
    lines.push(
      `- El coach ha abierto el entreno #${context.improveWorkoutId} para MEJORARLO/variarlo con el copiloto.`,
      `  Cuando pida una variación ("hazlo con pull+palas", "con aletas", "enfócalo a técnica de X"), pásale ESE workout_id (${context.improveWorkoutId}) a vary_swim_block (o vary_swim_session si quiere corregir una debilidad sobre la sesión entera). NO le pidas el id ni busques otro: el entreno objetivo es ese.`,
    );
  }
  if (
    typeof context.basedOnWorkoutId === "number" &&
    Number.isFinite(context.basedOnWorkoutId)
  ) {
    lines.push(
      `- El coach quiere TRABAJAR EN BASE A el entreno #${context.basedOnWorkoutId}: úsalo como PLANTILLA/semilla para generar uno NUEVO e independiente, SIN tocar el original.`,
      `  Pásale ESE id (${context.basedOnWorkoutId}) como based_on_workout_id a generate_swim_session (sesión completa) o generate_swim_block (pieza suelta), aplicando los cambios que pida (zona/nivel/objetivo/volumen). NO uses vary_* aquí: la salida es una pieza nueva, no una variación atada al original.`,
    );
  }
  lines.push(
    "Cuando el coach use frases como \"esto\", \"lo que veo\", \"esta disciplina\" o \"aquí\", interpreta que se refiere a este contexto. Prioriza esta disciplina en search_workouts salvo que pida otra.",
  );
  return lines.join("\n");
}
