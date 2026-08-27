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

/* -------------------------------------------------------------------------- */
/* LA REJILLA — `/library/blocks/[blockId]`                                    */
/* -------------------------------------------------------------------------- */

/** Una COLUMNA de la rejilla: una dosis del eje de volumen. */
export interface LibraryGridColumn {
  /** 1-indexada, como se lee en pantalla. */
  col: number;
  /** El volumen, en la unidad de la celda. */
  volumen: number;
  /** Ese mismo volumen escrito como él lo escribe (`13'`, `1.800 m`). */
  dosis: string;
  /** La columna del entreno del que NACE la rejilla. */
  esBase?: boolean;
  /** Existe porque él entrena esa dosis, no porque la propusiera el escalón. */
  esAncla?: boolean;
  /** El eje se paró aquí: es el techo del nivel. */
  topeDeNivel?: boolean;
}

/** Una FILA de la rejilla: una forma de repartir el volumen (densidad). */
export interface LibraryGridRow {
  /** 1-indexada, como se lee en pantalla. */
  fila: number;
  /** Qué fracción del volumen va de una tirada (1/N con N trozos iguales). */
  continuidad: number;
  /** Descanso por repetición dividido por el tamaño de la pieza. Sin unidad. */
  descansoRelativo: number;
  /** Trozos iguales, o serie de dos tamaños. */
  reparto: "uniforme" | "compuesta";
}

/** Una CASILLA con forma: la que la rejilla propone en ese cruce fila × columna. */
export interface LibraryGridCell {
  fila: number;
  col: number;
  /** La forma, en su notación y sin el recupero: `8x200Z4`, `6x8'Z4 + 2x4'Z4`. */
  notacion: string;
  /** Volumen REAL de la casilla (puede desviarse del nominal de su columna). */
  volumen: number;
  /** `true` si ahí cae un peldaño SUYO — no es una propuesta, es lo que ya tiene. */
  suya: boolean;
  /** `variation_index` de ese peldaño suyo, si se sabe. */
  peldano?: number;
  /** Su texto tal como lo escribió, cuando la casilla es suya. */
  texto?: string;
}

/**
 * LA REJILLA que el coach está viendo en `/library/blocks/[blockId]` — la
 * pantalla que él llama «LA MATRIZ DE N10».
 *
 * Es hermana de `LibraryCellContext` y NO la sustituye: aquélla describe una
 * COORDENADA con sus diez niveles (`/library/celda/…`), ésta describe UN nivel
 * con su rejilla entera. Se resuelve en SERVIDOR desde el `blockId` del
 * segmento de ruta, con la misma acción que pinta la pantalla
 * (`getGridContext` → `proponerMatrizCelda`).
 *
 * Sin ella, «añade una columna nueva de 15 minutos» no tiene con qué comparar y
 * «este bloque» no señala a nada: es literalmente lo que le pasó el 2026-08-27.
 */
export interface LibraryGridContext {
  /** `workout_blocks.id` — UN nivel de su «bloque», no el bloque entero. */
  blockId: number;
  discipline: "natacion" | "ciclismo" | "carrera";
  /** Código de zona ("Z7"). */
  zone: string;
  objectiveCode: string;
  objectiveName?: string;
  /** Nivel del atleta, 1..10. */
  level: number;
  /** El nombre que enseña la cabecera de la pantalla. */
  name?: string;
  /** Metros o segundos: la unidad en la que se cuenta esta celda. */
  unidad: "m" | "s";
  /** Peldaños que la celda tiene HOY (la espina, sin alternativas colgadas). */
  peldanos: number;
  /** Sitios que quedan de los diez. 0 = la rejilla no puede crecer. */
  plazasLibres: number;
  /** El tope duro de la espina (`workouts_variation_index_check`, 1..10). */
  topeEspina: number;
  columnas: LibraryGridColumn[];
  filas: LibraryGridRow[];
  /** Las casillas con forma, en orden de fila y columna. */
  casillas: LibraryGridCell[];
  /** Las casillas EN BLANCO, con por qué lo están (palabras de la pantalla). */
  huecos: Array<{ fila: number; col: number; motivo: string; esTope: boolean }>;
  /**
   * Por qué no hay rejilla, cuando no la hay. La coordenada se sirve igual —es
   * lo que arregla el enrutado— y esto dice qué ha faltado. Ausente = sí hay.
   */
  motivoSinRejilla?: string;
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
   * LA REJILLA que el coach está viendo en `/library/blocks/[blockId]`, con sus
   * columnas, sus filas y sus casillas. Auto-rellenada en servidor a partir del
   * `blockId` del pathname, igual que `cell` lo hace con su coordenada.
   *
   * Cuando está presente MANDA sobre `discipline`: las dos salen de la misma
   * lectura, pero ésta viene de `workout_blocks` y no de un defecto.
   */
  grid?: LibraryGridContext;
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

/* -------------------------------------------------------------------------- */
/* LA REJILLA: estrechado                                                      */
/* -------------------------------------------------------------------------- */

/** Techo del texto de un peldaño dentro de una casilla de la rejilla. */
const GRID_TEXT_MAX = 200;

/** Techo de casillas y huecos que se aceptan del cliente. Ver `MAX_CASILLAS`. */
const GRID_MAX_CASILLAS = 120;

function nonNegInt(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value >= 0
    ? value
    : undefined;
}

function finite(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function parseGridColumn(value: unknown): LibraryGridColumn | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const col = posInt(v.col);
  const volumen = finite(v.volumen);
  const dosis = shortText(v.dosis, 24);
  if (col === undefined || volumen === undefined || dosis === undefined) return null;
  return {
    col,
    volumen,
    dosis,
    ...(v.esBase === true ? { esBase: true } : {}),
    ...(v.esAncla === true ? { esAncla: true } : {}),
    ...(v.topeDeNivel === true ? { topeDeNivel: true } : {}),
  };
}

function parseGridRow(value: unknown): LibraryGridRow | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const fila = posInt(v.fila);
  const continuidad = finite(v.continuidad);
  if (fila === undefined || continuidad === undefined) return null;
  return {
    fila,
    continuidad,
    descansoRelativo: finite(v.descansoRelativo) ?? 0,
    reparto: v.reparto === "compuesta" ? "compuesta" : "uniforme",
  };
}

function parseGridCell(value: unknown): LibraryGridCell | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const fila = posInt(v.fila);
  const col = posInt(v.col);
  const notacion = shortText(v.notacion, 120);
  if (fila === undefined || col === undefined || notacion === undefined) return null;
  return {
    fila,
    col,
    notacion,
    volumen: finite(v.volumen) ?? 0,
    suya: v.suya === true,
    ...(posInt(v.peldano) !== undefined ? { peldano: posInt(v.peldano) } : {}),
    ...(shortText(v.texto, GRID_TEXT_MAX) !== undefined
      ? { texto: shortText(v.texto, GRID_TEXT_MAX) }
      : {}),
  };
}

/**
 * Estrecha LA REJILLA que manda el cliente. Exige la coordenada entera
 * (disciplina, zona, objetivo y nivel): sin ella esta sección no orienta más
 * que el `discipline` que ya viaja suelto — y es justo la coordenada, no la
 * rejilla, lo que arregla el enrutado. Lo demás degrada campo a campo.
 */
function parseGridContext(value: unknown): LibraryGridContext | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;

  const blockId = posInt(v.blockId);
  const discipline =
    v.discipline === "natacion" || v.discipline === "ciclismo" || v.discipline === "carrera"
      ? v.discipline
      : undefined;
  const zone = shortText(v.zone, 8);
  const objectiveCode = shortText(v.objectiveCode, 60);
  const level = posInt(v.level);
  if (
    blockId === undefined ||
    discipline === undefined ||
    zone === undefined ||
    objectiveCode === undefined ||
    level === undefined ||
    level > 10
  ) {
    return null;
  }

  const arr = (x: unknown) => (Array.isArray(x) ? x : []);

  return {
    blockId,
    discipline,
    zone,
    objectiveCode,
    objectiveName: shortText(v.objectiveName, 80),
    level,
    name: shortText(v.name, 120),
    unidad: v.unidad === "s" ? "s" : "m",
    peldanos: nonNegInt(v.peldanos) ?? 0,
    plazasLibres: nonNegInt(v.plazasLibres) ?? 0,
    topeEspina: posInt(v.topeEspina) ?? 10,
    columnas: arr(v.columnas)
      .map(parseGridColumn)
      .filter((c): c is LibraryGridColumn => c !== null)
      .slice(0, GRID_MAX_CASILLAS)
      .sort((a, b) => a.col - b.col),
    filas: arr(v.filas)
      .map(parseGridRow)
      .filter((r): r is LibraryGridRow => r !== null)
      .slice(0, GRID_MAX_CASILLAS)
      .sort((a, b) => a.fila - b.fila),
    casillas: arr(v.casillas)
      .map(parseGridCell)
      .filter((c): c is LibraryGridCell => c !== null)
      .slice(0, GRID_MAX_CASILLAS)
      .sort((a, b) => a.fila - b.fila || a.col - b.col),
    huecos: arr(v.huecos)
      .map((h) => {
        if (!h || typeof h !== "object") return null;
        const hv = h as Record<string, unknown>;
        const fila = posInt(hv.fila);
        const col = posInt(hv.col);
        if (fila === undefined || col === undefined) return null;
        return {
          fila,
          col,
          motivo: shortText(hv.motivo, 200) ?? "",
          esTope: hv.esTope === true,
        };
      })
      .filter((h): h is { fila: number; col: number; motivo: string; esTope: boolean } => h !== null)
      .slice(0, GRID_MAX_CASILLAS),
    motivoSinRejilla: shortText(v.motivoSinRejilla, 400),
  };
}

/** "1/2" en vez de "0.5": la fila se lee en trozos, no en decimales. */
function trozosDeFila(continuidad: number): string {
  if (!(continuidad > 0)) return "?";
  const trozos = 1 / continuidad;
  const redondeado = Math.round(trozos);
  return Math.abs(trozos - redondeado) < 0.05 ? `${redondeado} trozos` : `${trozos.toFixed(1)} trozos`;
}

/**
 * LA REJILLA, escrita para el prompt. Se separa de `buildLibraryContextSection`
 * porque es la sección larga (columnas + filas + casillas) y mezclarla con las
 * demás dejaba una función de cien líneas donde ya no se ve el orden en que se
 * priorizan los referentes de "esto".
 */
function gridLines(grid: LibraryGridContext): string[] {
  const coord = [
    DISCIPLINE_LABEL[grid.discipline],
    grid.zone,
    grid.objectiveName
      ? `${grid.objectiveName} (code: ${grid.objectiveCode})`
      : grid.objectiveCode,
    `N${grid.level}`,
  ].join(" · ");

  const lines = [
    `- REJILLA ABIERTA — el coach está viendo la rejilla de ${coord}${
      grid.name ? ` ("${grid.name}")` : ""
    }, bloque #${grid.blockId}. Es la pantalla que él llama "la matriz": filas × columnas.`,
    `  La celda tiene ${grid.peldanos} peldaños de ${grid.topeEspina} y quedan ${grid.plazasLibres} sitios libres. La unidad es ${grid.unidad === "m" ? "METROS" : "TIEMPO"}.`,
  ];

  if (grid.motivoSinRejilla) {
    lines.push(`  NO hay rejilla que enseñar: ${grid.motivoSinRejilla}.`);
  }

  if (grid.columnas.length > 0) {
    lines.push(
      `  COLUMNAS (eje de volumen, ${grid.columnas.length}): ` +
        grid.columnas
          .map((c) => {
            const marcas = [
              c.esBase ? "base" : null,
              c.esAncla ? "la entrena" : null,
              c.topeDeNivel ? "tope del nivel" : null,
            ].filter(Boolean);
            return `c${c.col}=${c.dosis}${marcas.length > 0 ? ` (${marcas.join(", ")})` : ""}`;
          })
          .join(" · "),
    );
  }

  if (grid.filas.length > 0) {
    lines.push(
      `  FILAS (eje de densidad, ${grid.filas.length}): ` +
        grid.filas
          .map(
            (f) =>
              `f${f.fila}=${trozosDeFila(f.continuidad)}${
                f.reparto === "compuesta" ? " compuesta" : ""
              }`,
          )
          .join(" · "),
    );
  }

  const suyas = grid.casillas.filter((c) => c.suya);
  if (grid.casillas.length > 0) {
    lines.push(
      `  CASILLAS (${grid.casillas.length} con forma, ${suyas.length} son peldaños suyos):`,
    );
    for (const c of grid.casillas) {
      const quien = c.suya
        ? ` ← SU peldaño${c.peldano !== undefined ? ` ${c.peldano}` : ""}${c.texto ? `: «${c.texto}»` : ""}`
        : "";
      lines.push(`    f${c.fila}c${c.col}: ${c.notacion}${quien}`);
    }
  }

  if (grid.huecos.length > 0) {
    lines.push(
      `  HUECOS (${grid.huecos.length} casillas en blanco — para él son "lo que le falta por rellenar", no fallos): ` +
        grid.huecos.map((h) => `f${h.fila}c${h.col}${h.esTope ? " (tope)" : ""}`).join(" · "),
    );
  }

  lines.push(
    `  Cuando diga "este bloque", "esta celda", "esta rejilla", "esta columna" o "la fila X" SIN dar un id, se refiere a ESTO. No le pidas el texto ni el id de nada que ya esté aquí arriba.`,
    `  AÑADIR UNA COLUMNA / UNA DOSIS NUEVA ("hazme una columna de 15 minutos", "otra dosis más larga", "una columna más corta") → grow_cell_matrix con block_id=${grid.blockId}. Con confirm=false PROPONE y no escribe nada; solo con confirm=true, y solo si él lo aprueba, se escriben los peldaños.`,
    `  PROGRESAR UNA FILA a lo largo del eje de volumen → la misma tool con modo="fila" y la fila que él diga.`,
  );

  if (grid.plazasLibres === 0) {
    lines.push(
      `  ATENCIÓN: la rejilla NO PUEDE CRECER — esta celda ya tiene sus ${grid.topeEspina} peldaños. Díselo en vez de proponerle una columna que no se va a poder escribir.`,
    );
  }

  return lines;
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
  // LA REJILLA va ANTES que `blockDetailId`, y de hecho lo SUSTITUYE cuando
  // está: aquello solo decía «hay abierto un bloque #N» —un número y nada
  // más—, y esto dice qué hay dentro. Enseñar los dos sería enseñar el mismo
  // bloque dos veces, una de ellas muda.
  const grid = parseGridContext(context.grid);
  if (grid) {
    lines.push(...gridLines(grid));
  } else if (context.blockDetailId) {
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
