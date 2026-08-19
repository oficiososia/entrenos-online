/**
 * LAS TRES VARIANTES DE UN MISMO CALENTAMIENTO — corta, media y larga.
 *
 * Su petición, literal (2026-08-17):
 *   *"El bloque de calentamiento se tiene que adaptar en función de la longitud
 *   y de todo, porque luego podemos generar varios calentamientos: más largos,
 *   más cortos, incluso más de 2.100. Imagínate que estamos en fase de volumen.
 *   Deberíamos poder hacer que el agente que elige los entrenos para cada semana
 *   pueda cambiar de calentamientos, creando por ejemplo tres: uno corto, medio
 *   y largo."*
 *
 * Y sus dos precisiones: **las tres se diferencian en VOLUMEN**, y **hay que
 * adaptarlas también al NIVEL**.
 *
 * ── QUÉ HACE ESTE MÓDULO Y QUÉ NO REIMPLEMENTA ──────────────────────────────
 * Este fichero es ARITMÉTICA sobre piezas que ya existían. No escribe ni un
 * escalador nuevo:
 *   · QUÉ BANDA MANDA          → `configDelPeldano` / `bandaDelPeldano`
 *   · EL NIVEL SOBRE EL VOLUMEN → `factorNivelCalentamiento` + `objetivoConNivel`
 *   · LOS TRES TAMAÑOS          → `TAMANOS_MEDIDOS_DEL_HISTORICO`, medidos sobre
 *                                 sus dos temporadas, no elegidos aquí
 *   · REESCRIBIR UNA PIEZA A OTRO NIVEL → la instrucción `escalar_a_nivel` de
 *                                 `lib/ai/{swim,bike}/warmup-modification.ts`
 *
 * Lo único propio es el ORDEN en que se componen, que sí importa:
 *
 *     banda del peldaño  →  ×factor de NIVEL (acotado a la banda)  →  ×factor de VARIANTE
 *
 * El nivel se acota a la banda a propósito (`objetivoConNivel` ya lo hace): la
 * banda es suya y el nivel no la puede romper. La VARIANTE sí puede — y ese es
 * justo el punto: la corta y la larga se salen de la banda **a propósito**, lo
 * DECLARAN (`DeclaracionDeBanda`) y el juez lo trata como información, no como
 * error.
 *
 * ── LAS TRES NO SON EQUIVALENTES: LA MEDIA ES LA REFERENCIA ─────────────────
 * Decisión suya, 2026-08-19, literal: **«que la media sea la de referencia»**.
 * Es la respuesta a lo que sacó el informe de literatura — el calentamiento
 * también sirve para MONITORIZAR la fatiga (Delphi 2026; en nado el pulso del
 * calentamiento predice el del entreno, R²=0,67, con 73-93% de variación diaria
 * a la misma velocidad), y eso **solo funciona si el calentamiento es el mismo**.
 * Un calentamiento que cambia cada día no mide nada.
 *
 * Así que:
 *   · **media** = la REFERENCIA del bloque. Estable en el tiempo, es la que el
 *     atleta hace casi siempre, y es contra la que se comparan sus pulsos.
 *   · **corta / larga** = EXCEPCIONES. Se piden con un motivo (fatiga alta →
 *     corta; fase de volumen → larga), no salen solas ni se rotan.
 *
 * ── ⚠️ DOS ROTACIONES DISTINTAS QUE NO HAY QUE CONFUNDIR ────────────────────
 *   (a) Rotar entre BLOQUES distintos —que no todos lleven la misma pieza— es lo
 *       que hace `reparto-calentamientos.ts`. **Está bien y se queda**: es
 *       variedad del catálogo y no toca la referencia de ningún bloque.
 *   (b) Rotar semana a semana DENTRO del mismo bloque es lo que queda
 *       PROHIBIDO para la media: destruiría la referencia.
 *
 * Este módulo no rota nada: es una función PURA y determinista, así que la media
 * de un bloque sale idéntica cada vez que se pregunta. Quien podría romper (b)
 * es el generador —`pickVariantBriefs` rota la FORMA con `Math.random`—, y por
 * eso la referencia se RESUELVE UNA VEZ y se guarda (`default_warmup_session_id`
 * del bloque), no se regenera cada semana.
 *
 * ── SE ELIGE TARDE, NO AL CREAR EL PLAN ─────────────────────────────────────
 * Su otra decisión del 2026-08-19: el plan se siembra hasta la foto y el entreno
 * concreto se resuelve **la semana anterior**, ya con la fatiga real delante. Por
 * eso aquí NADA queda atado en el momento de crear: `variantesDeCalentamiento`
 * es pura y se puede llamar cuando se quiera, con el nivel y el principal de ese
 * momento, y el tamaño entra como PARÁMETRO de llamada
 * (`ProponerParams.tamano`), no como un campo del bloque.
 *
 * ── LO QUE ESTE MÓDULO **NO** DECIDE ────────────────────────────────────────
 * Cuál de las tres toca. Él lo pidió así —*"debería tener en cuenta todos los
 * parámetros: si está en volumen, nadando, la fatiga que tiene el atleta,
 * todo"*— pero esa regla NO ESTÁ MEDIDA en ningún sitio: su histórico no trae
 * fase ni fatiga, y el tamaño tampoco lo explica la zona del principal (medido:
 * en natación las medianas por zona van de 1.000 a 2.400 sin orden, y en carrera
 * son planas entre 1.050 y 1.360). Lo que sí está dictado es el DEFECTO (la
 * media) y que las otras dos exigen motivo; el mapa motivo→tamaño sigue siendo
 * suyo, y aquí se deja a la vista (`CRITERIO_DE_ELECCION`) en vez de inventarlo.
 */

import {
  bandaDelPeldano,
  type DisciplinaCalentamiento,
} from "@/lib/library/warmup-checks";
import {
  FRACCION_MAXIMA_DE_ACTIVACION,
  TAMANOS_DE_VARIANTE,
  factorNivelCalentamiento,
  factoresDeVariante,
  minutosDeCalentamiento,
  objetivoConNivel,
  scalingConfigForDiscipline,
  TAMANOS_MEDIDOS_DEL_HISTORICO,
  topeDeActivacion,
  type CoordenadaDelPeldano,
  type DeclaracionDeBanda,
  type FuenteDeLaBanda,
  type TamanoDeVariante,
  type WarmupMeasureUnit,
} from "@/lib/library/warmup-doctrine";

/* ========================================================================== */
/* La variante                                                                */
/* ========================================================================== */

/** Etiqueta corta de cada tamaño, en su idioma. */
export const ETIQUETA_DE_VARIANTE: Readonly<Record<TamanoDeVariante, string>> = {
  corta: "Corto",
  media: "Medio",
  larga: "Largo",
};

/**
 * Qué papel juega una variante. NO son tres opciones equivalentes: decisión
 * suya del 2026-08-19, «que la media sea la de referencia».
 */
export type PapelDeVariante =
  /** La estable del bloque. Es la que se guarda y la que sirve de referencia de fatiga. */
  | "referencia"
  /** Se pide con un motivo. Nunca sale sola, nunca se rota. */
  | "excepcion";

export interface VarianteDeCalentamiento {
  tamano: TamanoDeVariante;
  etiqueta: string;
  /**
   * `referencia` solo la media. Las otras dos son `excepcion` y **exigen
   * motivo** (`declararEleccion`): sin él, elegirlas destruiría la referencia
   * contra la que el calentamiento mide la fatiga sin que nadie lo notara.
   */
  papel: PapelDeVariante;
  /** Tamaño al que apunta (m en natación, s fuera del agua), YA con el nivel dentro. */
  objetivo: number;
  /**
   * Los MINUTOS que dura — el eje en el que razona toda la literatura.
   *
   * Fuera del agua es exacto. En natación hace falta el ritmo y `null` significa
   * «no consta», NO cero: sin ritmo no se estima. Se expone porque el informe de
   * literatura (§3) enseña que una banda en metros esconde diferencias enormes
   * de tiempo entre niveles, y él no puede decidir sobre eso sin verlo.
   */
  minutos: number | null;
  /** Factor de esta variante sobre el objetivo del peldaño. */
  factor: number;
  /**
   * Tope de trabajo por encima de Z2 que puede llevar esta variante — el MISMO
   * para las tres, calculado sobre el objetivo POR DEFECTO del peldaño.
   *
   * Que sea el mismo es el punto: la variante larga crece SOLO en rodaje suave.
   * Ver `FRACCION_MAXIMA_DE_ACTIVACION` para la evidencia (Tomaras 2011: lo que
   * fatiga son los sprints, no los minutos suaves).
   */
  topeDeActivacion: number | null;
  measure: WarmupMeasureUnit;
  /** La banda del peldaño — la de siempre. La variante puede salirse de ella. */
  banda: { min: number; max: number; objetivo: number };
  /**
   * Declaración de cruce, cuando esta variante se sale de la banda. `null` si
   * cabe dentro. Se le pasa TAL CUAL a `comprobarCalentamiento` para que el
   * aviso salga informativo en vez de como reproche.
   */
  bandaSuperada: DeclaracionDeBanda | null;
  /** QUÉ la distingue de las otras dos. Una frase, para pintarla. */
  porQue: string;
  /** PARA QUÉ contexto es — lo que el que planifica necesita para poder elegir. */
  paraQue: string;
  /** De dónde sale el número. Un tamaño sin procedencia miente. */
  procedencia: string;
  /** Lo que hay que decir SIEMPRE junto a esta variante. */
  avisos: string[];
}

export interface VariantesDelPeldano {
  status: "ok" | "sin_banda";
  disciplineCode: DisciplinaCalentamiento;
  mainZone: string | null;
  measure: WarmupMeasureUnit;
  levelN: number | null;
  /** Factor de nivel aplicado (0,80 en N1 → 1,10 en N10). */
  factorNivel: number;
  /** El objetivo del peldaño con el nivel dentro — el ancla de las tres. */
  objetivoDelPeldano: number | null;
  banda: { min: number; max: number; objetivo: number } | null;
  fuente: FuenteDeLaBanda | null;
  /** Qué falta, si `status !== "ok"`. */
  question?: string;
  variantes: VarianteDeCalentamiento[];
  /** Avisos que valen para las tres. */
  avisos: string[];
}

export interface ParametrosDeVariantes {
  /** Volumen (m) o duración (s) del principal. Solo lo usa el ratio de respaldo. */
  mainAmount: number | null | undefined;
  /** Nivel del peldaño (N1..N10). `null` = no consta ⇒ factor 1. */
  levelN: number | null | undefined;
  /** Qué tamaños se quieren. Por defecto los tres. */
  tamanos?: readonly TamanoDeVariante[];
  /**
   * Ritmo del CALENTAMIENTO en s/100 m, para poder dar los minutos en natación.
   * `null`/ausente = no consta, y entonces `minutos` sale `null` en vez de
   * estimarse. Ojo: no es el ritmo de umbral — un calentamiento va en Z1-Z2.
   */
  ritmoPor100S?: number | null;
}

/* ========================================================================== */
/* El cálculo                                                                 */
/* ========================================================================== */

/**
 * Las tres variantes de una coordenada. PURA — no lee BD, no llama al modelo.
 *
 * Devuelve `sin_banda` (y NO inventa un tamaño) cuando no hay de dónde derivar
 * el objetivo: es la misma mecánica que `proponerCalentamientosParaBloque`, y es
 * deliberada. Un metraje fabricado es una decisión de entrenador fabricada.
 */
export function variantesDeCalentamiento(
  coord: CoordenadaDelPeldano,
  params: ParametrosDeVariantes,
): VariantesDelPeldano {
  const resuelta = bandaDelPeldano(coord, params.mainAmount);
  const factorNivel = factorNivelCalentamiento(params.levelN);
  const base = {
    disciplineCode: coord.disciplineCode,
    mainZone: coord.mainZone,
    levelN: params.levelN ?? null,
    factorNivel,
  };

  if (!resuelta) {
    const measure = coord.disciplineCode === "natacion" ? "meters" : "seconds";
    return {
      ...base,
      status: "sin_banda",
      measure,
      objetivoDelPeldano: null,
      banda: null,
      fuente: null,
      question:
        measure === "meters"
          ? "No consta el volumen del principal y no hay banda absoluta que aplicar: no hay de dónde derivar el tamaño, así que tampoco las tres variantes."
          : "No consta ni la zona ni la duración del principal: sin una de las dos no hay banda, y sin banda no hay tres tamaños que derivar.",
      variantes: [],
      avisos: [],
    };
  }

  const { banda, fuente, config, porZona } = resuelta;
  // EL NIVEL, PRIMERO Y ACOTADO A LA BANDA. Su corrección del 2026-08-16: el
  // nivel multiplica TODO el volumen. La fórmula NO se copia aquí.
  const objetivoDelPeldano = objetivoConNivel(banda, params.levelN);

  const { factores, medido, medianaMedida, procedencia } = factoresDeVariante(coord.disciplineCode);
  const avisos: string[] = [];
  if (!medido) avisos.push(procedencia);

  // ── EL DESAJUSTE ENTRE LA BANDA Y SU PRÁCTICA, DICHO EN VEZ DE ESCONDIDO ──
  // No hay umbral inventado: la nota salta cuando el objetivo del peldaño cae
  // FUERA del rango entero de lo que él escribe (de su tamaño corto a su tamaño
  // largo). O sea, cuando el ancla no se parece a nada de su práctica.
  const { measure } = scalingConfigForDiscipline(coord.disciplineCode);
  const unidad = measure === "meters" ? "m" : "s";

  const medidos = TAMANOS_MEDIDOS_DEL_HISTORICO[coord.disciplineCode];
  if (
    medidos &&
    objetivoDelPeldano != null &&
    (objetivoDelPeldano < medidos.modas.corta || objetivoDelPeldano > medidos.modas.larga)
  ) {
    avisos.push(
      `⚠️ El objetivo de este peldaño (${objetivoDelPeldano} ${unidad}) cae FUERA de todo lo que él escribe en ` +
        `${coord.disciplineCode}: sus tres tamaños medidos son ${medidos.modas.corta} / ${medidos.modas.media} / ` +
        `${medidos.modas.larga} ${unidad} sobre n=${medidos.n}. Las tres variantes salen de esa banda, no de su ` +
        `práctica. Qué cede —la banda o la medida— es decisión suya.`,
    );
  }

  const quiere = params.tamanos ?? TAMANOS_DE_VARIANTE;

  const variantes: VarianteDeCalentamiento[] = quiere.map((tamano) => {
    const factor = factores[tamano];
    const avisosDeLaVariante: string[] = [];

    const crudo = (objetivoDelPeldano ?? banda.objetivo) * factor;
    // Los DOS topes duros de la disciplina siguen mandando sobre la variante:
    // el piso (400 m de `umbral-natacion-z4.md` §5) y el techo absoluto
    // (25' fuera del agua — Tramontin 2022, pasarse penaliza). No son la banda:
    // la banda es el valor por defecto y se puede cruzar; estos no.
    let objetivo = Math.round(crudo);
    if (objetivo < config.minAbsolute) {
      avisosDeLaVariante.push(
        `El tamaño ${ETIQUETA_DE_VARIANTE[tamano].toLowerCase()} salía en ${objetivo} ${unidad} y se ha subido al ` +
          `piso absoluto de ${config.minAbsolute} ${unidad}, que no es la banda sino un tope duro de su metodología.`,
      );
      objetivo = config.minAbsolute;
    }
    if (objetivo > config.maxAbsolute) {
      avisosDeLaVariante.push(
        `El tamaño ${ETIQUETA_DE_VARIANTE[tamano].toLowerCase()} salía en ${objetivo} ${unidad} y se ha bajado al ` +
          `techo absoluto de ${config.maxAbsolute} ${unidad} (Tramontin 2022: pasarse penaliza). Ese techo NO es la banda.`,
      );
      objetivo = config.maxAbsolute;
    }

    const seSale = objetivo < banda.min ? "por_debajo" : objetivo > banda.max ? "por_encima" : null;

    return {
      tamano,
      etiqueta: ETIQUETA_DE_VARIANTE[tamano],
      papel: tamano === "media" ? "referencia" : "excepcion",
      objetivo,
      minutos: minutosDeCalentamiento(objetivo, measure, params.ritmoPor100S),
      factor,
      // EL MISMO tope para las tres: se calcula sobre el objetivo POR DEFECTO
      // del peldaño, no sobre el tamaño de esta variante. Así la larga crece en
      // rodaje suave y no en trabajo duro, que es lo que pide la evidencia.
      topeDeActivacion: topeDeActivacion(objetivoDelPeldano ?? banda.objetivo),
      measure,
      banda,
      bandaSuperada: seSale
        ? {
            direccion: seSale,
            hasta: objetivo,
            motivo: motivoDelCruce(tamano, coord.disciplineCode, objetivo, banda, unidad, medido),
          }
        : null,
      porQue: porQueEsteTamano(
        tamano,
        factor,
        objetivo,
        objetivoDelPeldano,
        unidad,
        medianaMedida,
        minutosDeCalentamiento(objetivo, measure, params.ritmoPor100S),
        topeDeActivacion(objetivoDelPeldano ?? banda.objetivo),
      ),
      paraQue: PARA_QUE[tamano],
      procedencia,
      avisos: avisosDeLaVariante,
    };
  });

  // ── ¿DE VERDAD SON TRES? ─────────────────────────────────────────────────
  // Los topes duros de la disciplina pueden aplastarlas hasta dejarlas iguales:
  // con la banda más pequeña (Z1-Z2 de bici/carrera, objetivo 450 s) y el nivel
  // más bajo, las tres caen bajo el suelo de 480 s y salen las tres a 480. Medido
  // sobre los 502 bloques reales el 2026-08-19: pasa de verdad, y ofrecer «tres
  // variantes» que son la misma sería exactamente el defecto que este repo
  // persigue — servir un dato parcial como si fuera el dato.
  const distintos = new Set(variantes.map((x) => x.objetivo));
  if (variantes.length > 1 && distintos.size < variantes.length) {
    avisos.push(
      `⚠️ Aquí NO hay tres tamaños distintos: salen ${distintos.size} (${[...distintos]
        .sort((a, b) => a - b)
        .join(" / ")} ${unidad}). Los topes duros de ${coord.disciplineCode} ` +
        `[${config.minAbsolute}, ${config.maxAbsolute}] ${unidad} aplastan la separación en este peldaño. ` +
        `Ofrecer tres variantes iguales sería mentir: aquí hay ${distintos.size}.`,
    );
  }

  if (porZona?.opcional) {
    avisos.push(
      "Principal Z1-Z2: la pieza es OPCIONAL — el inicio progresivo de la propia sesión ya calienta. " +
        "Las tres variantes existen para quien prefiera el ritual; no proponer ninguna también es correcto.",
    );
  }

  return {
    ...base,
    status: "ok",
    measure,
    objetivoDelPeldano,
    banda,
    fuente,
    variantes,
    avisos,
  };
}

/* ========================================================================== */
/* El criterio — lo que el que planifica tiene que poder LEER                 */
/* ========================================================================== */

/** POR QUÉ este tamaño y no otro, con los números delante. */
function porQueEsteTamano(
  tamano: TamanoDeVariante,
  factor: number,
  objetivo: number,
  ancla: number | null,
  unidad: string,
  medianaMedida: number | null,
  minutos: number | null,
  tope: number | null,
): string {
  const respectoA =
    ancla != null ? `${Math.round(factor * 100)}% del objetivo del peldaño (${ancla} ${unidad})` : `factor ${factor}`;
  const suPractica =
    medianaMedida != null ? ` Su mediana medida es ${medianaMedida} ${unidad}.` : "";
  // Los MINUTOS, siempre que se sepan: es el eje en el que razona la literatura,
  // y una banda en metros esconde diferencias enormes de tiempo entre niveles.
  const tiempo =
    minutos != null
      ? ` ≈${minutos}'.`
      : unidad === "m"
        ? " (no consta el ritmo, así que no se dan los minutos: no se estiman.)"
        : "";
  switch (tamano) {
    case "corta":
      return `${objetivo} ${unidad}${tiempo} ${respectoA}. Menos volumen del habitual: se quita bajando repeticiones o una serie entera, no encogiendo cada serie.${suPractica}`;
    case "media":
      return `${objetivo} ${unidad}${tiempo} ${respectoA}. Es el tamaño por defecto: el que sale de su banda y su nivel sin tocar nada.${suPractica}`;
    case "larga":
      return (
        `${objetivo} ${unidad}${tiempo} ${respectoA}. Más volumen del habitual: se crece AÑADIENDO series ` +
        `(su regla literal: «un calentamiento grande se hace añadiendo series»), y los ${unidad} de más van TODOS ` +
        `SUAVES` +
        (tope != null ? ` — el trabajo por encima de Z2 sigue topado en ${tope} ${unidad}, igual que en la media` : "") +
        `: lo que fatiga es la intensidad, no el volumen aeróbico (Tomaras 2011).${suPractica}`
      );
  }
}

/** El motivo del cruce, que se le enseña al entrenador tal cual. */
function motivoDelCruce(
  tamano: TamanoDeVariante,
  disciplineCode: DisciplinaCalentamiento,
  objetivo: number,
  banda: { min: number; max: number },
  unidad: string,
  medido: boolean,
): string {
  const fuente = medido
    ? `es su propio tamaño ${tamano} medido sobre su histórico`
    : `sale de factores PRESTADOS de carrera (${disciplineCode} no tiene medida propia)`;
  return (
    `variante ${ETIQUETA_DE_VARIANTE[tamano].toLowerCase()} pedida a propósito: ${objetivo} ${unidad} ` +
    `frente a la banda [${banda.min}, ${banda.max}] ${unidad}. No es un error de tamaño — ${fuente}.`
  );
}

/**
 * PARA QUÉ es cada una — y dónde se acaba lo medido.
 *
 * Es deliberadamente honesto: dice qué ES cada variante (medido) y dice que
 * CUÁNDO toca cada una no lo está (no medido). Rellenarlo con «la corta para
 * días de fatiga» sería fabricar doctrina suya, que es el defecto que más caro
 * ha salido en este repo.
 */
export const PARA_QUE: Readonly<Record<TamanoDeVariante, string>> = {
  corta:
    "EXCEPCIÓN, se pide con motivo. Cuando haga falta menos volumen del habitual — su ejemplo es la fatiga alta. " +
    "El umbral exacto (qué fatiga, qué día apretado) NO está medido en su histórico: esa regla es suya. " +
    "Elegirla se DECLARA, para que en pantalla se vea que ese día se salió de la referencia a propósito.",
  media:
    "LA REFERENCIA del bloque, y la que el atleta hace casi siempre (decisión suya: «que la media sea la de " +
    "referencia»). Es su tamaño más repetido en el histórico, y tiene que ser ESTABLE en el tiempo: es contra " +
    "ella contra la que se comparan sus pulsos de calentamiento para leer la fatiga. No se rota semana a semana.",
  larga:
    "EXCEPCIÓN, se pide con motivo. Cuando el calentamiento tenga que sumar volumen además de preparar. Su " +
    "ejemplo fue la FASE DE VOLUMEN («imagínate que estamos en fase de volumen… incluso más de 2.100»), y encaja " +
    "con su argumento del 2026-08-16: al entrenar, el calentamiento ES volumen útil. Los metros de más van suaves: " +
    "el trabajo por encima de Z2 no crece con el tamaño.",
};

/* ========================================================================== */
/* Elegir una excepción — con su motivo, o no se elige                        */
/* ========================================================================== */

/** Una elección de variante ya declarada, lista para viajar con la asignación. */
export interface EleccionDeVariante {
  tamano: TamanoDeVariante;
  papel: PapelDeVariante;
  /** Por qué se ha elegido. `null` solo en la referencia. */
  motivo: string | null;
}

/**
 * Declara qué variante se usa. **Una excepción SIN motivo no se puede declarar.**
 *
 * No es burocracia: si corta o larga pudieran elegirse en silencio, se perdería
 * la referencia estable con la que el calentamiento sirve de sensor de fatiga
 * (Delphi 2026) y nadie se enteraría de por qué. Su instrucción del 2026-08-19
 * es que corta y larga *«se piden, no salen solas»* y que se vea en pantalla que
 * ese día se salió de la referencia a propósito. Aquí eso es estructural, no una
 * convención que alguien pueda olvidar.
 */
export function declararEleccion(args: {
  tamano: TamanoDeVariante;
  /** Obligatorio si `tamano` no es `media`. */
  motivo?: string | null;
}): { eleccion: EleccionDeVariante | null; error: string | null } {
  const papel: PapelDeVariante = args.tamano === "media" ? "referencia" : "excepcion";
  if (papel === "referencia") {
    return { eleccion: { tamano: args.tamano, papel, motivo: args.motivo?.trim() || null }, error: null };
  }
  const motivo = args.motivo?.trim();
  if (!motivo) {
    return {
      eleccion: null,
      error:
        `La variante ${ETIQUETA_DE_VARIANTE[args.tamano].toLowerCase()} es una EXCEPCIÓN y no se puede elegir sin ` +
        `motivo: la referencia de este bloque es la media, y salirse de ella sin decir por qué rompe la ` +
        `comparación de fatiga sin que nadie lo vea. Di qué la justifica (p. ej. «fase de volumen», «fatiga alta»).`,
    };
  }
  return { eleccion: { tamano: args.tamano, papel, motivo }, error: null };
}

/**
 * EL HUECO, ESCRITO. Lo lee quien planifica la semana.
 *
 * Él pidió que la elección tuviera en cuenta *"todos los parámetros: si está en
 * volumen, nadando, la fatiga que tiene el atleta, todo"*. De esos cuatro, el
 * código sabe hoy DOS (disciplina y nivel) y los aplica; los otros dos (fase y
 * fatiga) **no tienen ninguna regla medida ni dictada** que los ligue al tamaño
 * del calentamiento:
 *
 *   · Su histórico de TrainingPeaks no trae fase ni fatiga: no hay de dónde
 *     medirlo, ni con más trabajo.
 *   · Y el tamaño tampoco lo explica lo que SÍ está en el bloque: por zona del
 *     principal, sus medianas van de 1.000 a 2.400 m en natación sin ningún
 *     orden, y en carrera son planas (1.050-1.360 s). La zona NO ordena, igual
 *     que no ordena el foco técnico (`warmup-picker.ts`).
 *
 * Así que el reparto lo tiene que dictar él —o salir del informe de literatura
 * en marcha (`scripts/eval/_literatura-calentamiento-variantes.md`)—, y hasta
 * entonces quien elige recibe las tres CON su criterio y decide a la vista.
 */
export const CRITERIO_DE_ELECCION = {
  loQueElCodigoSabe: ["disciplina", "nivel del peldaño", "zona del principal"],
  loQueElPidioYNoEstaMedido: ["fase de la periodización", "fatiga del atleta"],
  /** La REFERENCIA del bloque, no un simple valor por defecto. Decisión suya 2026-08-19. */
  referencia: "media" as TamanoDeVariante,
  porDefecto: "media" as TamanoDeVariante,
  nota:
    "La media es LA REFERENCIA del bloque y se usa casi siempre: estable en el tiempo, es contra ella contra la " +
    "que se lee la fatiga. Corta y larga son EXCEPCIONES que se piden con motivo (`declararEleccion` no admite " +
    "una sin él). Elegir 'larga' en fase de volumen o 'corta' con fatiga alta son SUS ejemplos, no reglas medidas: " +
    "quien las aplique tiene que declararlo como tal.",
  /** La distinción que no se puede confundir (su aviso del 2026-08-19). */
  dosRotaciones:
    "Rotar entre BLOQUES distintos (reparto-calentamientos.ts) está bien y se queda: es variedad del catálogo. " +
    "Rotar semana a semana DENTRO del mismo bloque queda prohibido para la media: destruiría la referencia.",
  /** Cuándo se elige (su decisión del 2026-08-19). */
  cuandoSeElige:
    "TARDE. El plan se siembra hasta la foto y el entreno concreto se resuelve la semana anterior, con la fatiga " +
    "real delante. Nada de esto queda atado al crear el plan: el tamaño entra como parámetro de llamada.",
  /**
   * ⚠️ EL COSTE DE ROTAR, que el informe de literatura pone encima de la mesa y
   * esta app tiene que saber ANTES de rotar variantes por su cuenta.
   *
   * El primer consenso internacional de calentamiento (Delphi 2026, 23 expertos,
   * 122 afirmaciones) acuerda que el calentamiento sirve además para MONITORIZAR
   * la fatiga; en natación está cuantificado: el pulso durante el calentamiento
   * predice el del entreno (R²=0,67), con variación diaria del 73% al 93% de la
   * reserva **a la misma velocidad**.
   *
   * Y eso solo funciona si el calentamiento ES EL MISMO. **Un calentamiento que
   * cambia todos los días no mide nada.** No bloquea nada de esto —él pidió las
   * tres variantes y las tres existen—, pero sí condiciona CÓMO se usan: una
   * salida posible es que la MEDIA sea la referencia estable y las otras dos la
   * excepción declarada. Esa decisión es suya; aquí solo se deja escrita para
   * que no se pierda.
   */
  costeDeRotar:
    "Si las tres variantes rotan libremente se pierde la referencia estable con la que el calentamiento " +
    "sirve de sensor de fatiga (Delphi 2026; en nado, el pulso del calentamiento predice el del entreno, " +
    "R²=0,67, con 73-93% de variación diaria a la misma velocidad). Posible salida: 'media' como referencia " +
    "fija y las otras dos como excepción declarada. Decisión suya.",
} as const;

/**
 * Lo que se le entrega al que planifica la semana: las tres con su criterio, no
 * una lista muda de números.
 *
 * ── ⚠️ EL PLANIFICADOR HOY NO VE NINGÚN CALENTAMIENTO. VERIFICADO ───────────
 * No es que vea uno y haya que darle tres: es que **no ve ninguno**. Medido
 * sobre el código el 2026-08-17:
 *
 *   · `lib/planning/workout-selector.ts` (`buildCatalogWithFamilies`) NO pide
 *     `default_warmup_session_id` en su SELECT.
 *   · `lib/periodization/assign-catalog-workouts.ts` (`CATALOG_SELECT_BASE`)
 *     tampoco, y su INSERT nunca escribe campo alguno de calentamiento.
 *   · Ninguno de los cinco tipos de candidato —`CatalogWorkout`,
 *     `CatalogBlockRow`, `PeldanoCandidate`, `SlotProposal`, `SelectedSlot`—
 *     tiene un solo campo de calentamiento.
 *   · La ÚNICA mención en todo el motor es defensiva: `isEngineSeededAssignment`
 *     se salta las filas con `override_warmup_session_id` puesto («si el coach
 *     lo cambió, no lo regeneres»).
 *
 * Así que este tipo es el PRIMER dato de calentamiento que ese motor recibiría,
 * y por eso se define aquí entero en vez de acoplarse a una forma que no existe.
 * Se elige un objeto plano y autoexplicativo —cada variante trae su tamaño, su
 * factor, por qué es corta/media/larga y para qué contexto— para que sirva de
 * payload y de texto de prompt sin traducirlo dos veces, que es como se pierde
 * el criterio por el camino.
 *
 * QUÉ FALTA PARA ENCHUFARLO (y no se hace aquí, es territorio de otro):
 * añadir `warmup?: OpcionParaElPlanificador[]` a `CatalogWorkout`
 * (`lib/ai/workout-matcher.ts`) y/o a `CatalogBlockRow`
 * (`lib/periodization/resolve-catalog-workout.ts`), rellenarlo con
 * `opcionesParaElPlanificador(variantesDeCalentamiento(...))` y resolverlo la
 * semana anterior, no al sembrar.
 *
 * ── Y EL ESQUEMA YA LO SOPORTA. NO HACE FALTA MIGRACIÓN ─────────────────────
 * Con su decisión del 2026-08-19 («que la media sea la de referencia»), el
 * modelo encaja EXACTAMENTE en las dos columnas que ya existen:
 *
 *   · la REFERENCIA del bloque → `workout_blocks.default_warmup_session_id`.
 *     Es UN puntero, y eso pasa de ser una limitación a ser justo lo correcto:
 *     un bloque tiene UNA referencia estable, no tres.
 *   · la EXCEPCIÓN de un día → `workout_assignments.override_warmup_session_id`.
 *     Ranura por asignación, ya existe, y el motor ya la respeta
 *     (`isEngineSeededAssignment` no regenera una fila que la tenga puesta).
 *
 * Lo ÚNICO que el esquema no sabe guardar es el MOTIVO de la excepción:
 * `workout_assignments` no tiene columna para él. Sin motivo persistido, dentro
 * de tres semanas nadie sabrá por qué ese martes se calentó corto. Eso sí pide
 * migración y aquí NO se hace.
 */
export interface OpcionParaElPlanificador {
  tamano: TamanoDeVariante;
  etiqueta: string;
  /** `referencia` (la media) o `excepcion` (exige motivo para elegirse). */
  papel: PapelDeVariante;
  objetivo: number;
  unidad: "m" | "s";
  /** Minutos equivalentes. `null` = no se sabe el ritmo; NO se estima. */
  minutos: number | null;
  factor: number;
  /** Tope de trabajo por encima de Z2 — el MISMO para las tres. */
  topeDeActivacion: number | null;
  /** ¿Se sale de la banda por defecto del peldaño, y hacia dónde? */
  fueraDeBanda: "por_debajo" | "por_encima" | null;
  porQue: string;
  paraQue: string;
}

export function opcionesParaElPlanificador(
  v: VariantesDelPeldano,
): OpcionParaElPlanificador[] {
  return v.variantes.map((x) => ({
    tamano: x.tamano,
    etiqueta: x.etiqueta,
    papel: x.papel,
    objetivo: x.objetivo,
    unidad: x.measure === "meters" ? "m" : "s",
    minutos: x.minutos,
    factor: x.factor,
    topeDeActivacion: x.topeDeActivacion,
    fueraDeBanda: x.bandaSuperada?.direccion === "ambas" ? null : (x.bandaSuperada?.direccion ?? null),
    porQue: x.porQue,
    paraQue: x.paraQue,
  }));
}

/**
 * Las tres, en texto, listas para meterse en el prompt del que planifica.
 *
 * Va acompañado SIEMPRE del hueco de criterio: un agente que reciba tres
 * tamaños sin saber que no hay regla para elegirlos se inventará una.
 */
export function briefParaElPlanificador(v: VariantesDelPeldano): string {
  if (v.status !== "ok" || v.variantes.length === 0) {
    return v.question ?? "No hay tres variantes que ofrecer para este bloque.";
  }
  const u = v.measure === "meters" ? "m" : "s";
  const lineas = [
    `Tres calentamientos para este bloque (${v.disciplineCode}, principal ${v.mainZone ?? "sin zona"}, ` +
      `nivel ${v.levelN != null ? `N${v.levelN}` : "no consta"}, factor de nivel ${v.factorNivel.toFixed(2)}).`,
    `Se diferencian SOLO en VOLUMEN. Banda por defecto del peldaño: [${v.banda!.min}, ${v.banda!.max}] ${u}` +
      (v.objetivoDelPeldano != null ? `, objetivo ${v.objetivoDelPeldano} ${u}.` : "."),
    "",
    ...v.variantes.map(
      (x) =>
        `· ${x.etiqueta} [${x.papel === "referencia" ? "REFERENCIA" : "excepción, exige motivo"}] — ` +
        `${x.objetivo} ${u}${x.minutos != null ? ` (≈${x.minutos}')` : ""}` +
        `${x.bandaSuperada ? ` (se sale ${x.bandaSuperada.direccion === "por_debajo" ? "por debajo" : "por encima"} de la banda, a propósito)` : ""}\n` +
        `    por qué: ${x.porQue}\n` +
        `    para qué: ${x.paraQue}`,
    ),
    "",
    `CUÁL ELEGIR: ${CRITERIO_DE_ELECCION.nota}`,
    `El código sabe ${CRITERIO_DE_ELECCION.loQueElCodigoSabe.join(", ")}; NO hay regla medida para ` +
      `${CRITERIO_DE_ELECCION.loQueElPidioYNoEstaMedido.join(" ni ")}.`,
    `POR QUÉ LA MEDIA ES LA REFERENCIA: ${CRITERIO_DE_ELECCION.costeDeRotar}`,
    `DOS ROTACIONES DISTINTAS: ${CRITERIO_DE_ELECCION.dosRotaciones}`,
    `CUÁNDO SE ELIGE: ${CRITERIO_DE_ELECCION.cuandoSeElige}`,
    ...(v.avisos.length > 0 ? ["", ...v.avisos.map((a) => `AVISO: ${a}`)] : []),
  ];
  return lineas.join("\n");
}

/* ========================================================================== */
/* QUÉ PARTE CRECE Y CUÁL NO — la regla que un multiplicador no sabe expresar */
/* ========================================================================== */

/**
 * Su corrección de rumbo (2026-08-19), literal: *«usamos agentes que modifiquen
 * los calentamientos entendiendo el concepto del calentamiento y cómo se
 * trabaja»*.
 *
 * Todo lo de arriba en este fichero da **un número** (1.120 / 1.493 / 2.240 m).
 * Un número no sabe que la variante larga tiene que crecer SOLO en rodaje suave,
 * ni que su forma de encoger es bajar `2x400` a `1x400` y abrir la pausa de
 * `/10"` a `/15"` en vez de dividir por 0,75 y escribir «1.800 m». Eso son
 * reglas sobre QUÉ PARTE de la pieza se toca, y las ejecuta el agente que
 * entiende para qué sirve cada tramo (`escalar_a_variante` en
 * `lib/ai/{swim,bike}/warmup-modification.ts`).
 *
 * Lo que vive AQUÍ es la regla, escrita UNA vez para las tres disciplinas. Lo
 * que vive allí es la mecánica de la notación de cada una.
 */

/**
 * ⚠️ DECISIÓN PENDIENTE DEL ENTRENADOR — cómo recorta la variante CORTA.
 *
 * Las dos posturas existen y **el código no elige entre ellas**: el mecanismo
 * cabe para las tres y el defecto es el conservador, que se declara.
 *
 *   · `"proporcional"` (DEFECTO) — se quita del RODAJE y la activación no se
 *     toca. Es el conservador: hace exactamente lo mismo que la media en la
 *     parte intensa, así que ni añade fatiga ni quita potenciación. Es el único
 *     de los tres que no toma partido en la disputa.
 *   · `"quitar_activacion"` — LA LITERATURA. Con fatiga alta la potenciación
 *     post-activación baja y el trabajo intenso solo suma cansancio; lo que
 *     fatiga es la intensidad, no los minutos suaves (Tomaras & MacIntosh 2011,
 *     doi:10.1152/japplphysiol.00253.2011: 4 sprints contra 1, par evocado 86,5%
 *     frente a 94,6%, −6,7% de potencia pico). Si la corta se pide POR fatiga,
 *     lo que sobra es justo la activación.
 *   · `"mas_activacion"` — LO QUE ÉL PLANTEÓ: menos volumen y MÁS activación.
 *     No está medido en su histórico (sus calentamientos no traen fatiga ni
 *     fase), pero tiene lectura coherente: si el día es corto, el poco tiempo
 *     que hay se gasta en lo que de verdad prepara el principal, y el rodaje
 *     largo es lo prescindible.
 *
 * Las dos últimas se contradicen de frente, y ninguna se puede zanjar desde el
 * código: una es evidencia sobre fatiga aguda y la otra es criterio suyo sobre
 * cómo repartir un tiempo escaso. Elegir por él sería fabricar doctrina.
 */
export type PoliticaDeRecorte = "proporcional" | "quitar_activacion" | "mas_activacion";

/**
 * El defecto, y por qué. Se declara en pantalla junto a la variante corta: una
 * política elegida en silencio es indistinguible de una decisión suya.
 */
export const POLITICA_DE_RECORTE_POR_DEFECTO: PoliticaDeRecorte = "proporcional";

/** La pregunta abierta, con SUS DOS PROCEDENCIAS, para poder enseñarla entera. */
export const PREGUNTA_ABIERTA_DEL_RECORTE = {
  pregunta:
    "La variante CORTA, ¿de dónde quita? ¿Del rodaje suave dejando la activación intacta, quitando la " +
    "activación entera, o al revés —menos rodaje y MÁS activación—?",
  porDefecto: POLITICA_DE_RECORTE_POR_DEFECTO,
  posturas: {
    proporcional:
      "CONSERVADOR (el defecto de hoy): se quita del rodaje y la activación se queda igual que en la media. " +
      "No toma partido en la disputa — la parte intensa de la corta es idéntica a la de la referencia.",
    quitar_activacion:
      "LITERATURA: si la corta se pide por fatiga, lo que sobra es la activación. Lo que fatiga es la " +
      "INTENSIDAD, no los minutos aeróbicos (Tomaras & MacIntosh 2011: 4 sprints contra 1 ⇒ par evocado " +
      "86,5% vs 94,6%, −6,7% de potencia pico), y con fatiga alta la potenciación post-activación baja.",
    mas_activacion:
      "SUYA: menos volumen y MÁS activación — si el día es corto, el tiempo se gasta en lo que prepara el " +
      "principal y lo prescindible es el rodaje largo. NO está medido en su histórico (sus calentamientos " +
      "no traen ni fase ni fatiga): es criterio suyo, y como tal se trata.",
  },
  /** Lo que NO está en disputa: la larga. Ahí las dos posturas coinciden. */
  loQueNoEstaEnDisputa:
    "La variante LARGA crece SOLO en rodaje suave y la activación NO escala con el tamaño. Eso no es una " +
    "postura: es lo que mide Tomaras 2011 (el daño viene de los sprints, no de los metros aeróbicos) y es " +
    `lo que ya ejecuta \`topeDeActivacion\` (${Math.round(FRACCION_MAXIMA_DE_ACTIVACION * 100)}% del objetivo ` +
    "POR DEFECTO del peldaño, no del tamaño de la variante).",
} as const;

/**
 * Lo que el agente necesita saber de una variante para poder CONSTRUIRLA.
 *
 * Es el puente entre la aritmética de este fichero y el agente que escribe la
 * pieza: viaja entero a `ModificarParams.variante` y se pinta en el prompt. Se
 * define aquí —y no en el módulo de IA— porque cada campo es una decisión de
 * doctrina, y las de doctrina viven de este lado.
 */
export interface ContextoDeVariante {
  tamano: TamanoDeVariante;
  etiqueta: string;
  /** `referencia` (la media) o `excepcion` (corta y larga). */
  papel: PapelDeVariante;
  /** Destino (m en natación, s fuera del agua), YA con el nivel dentro. */
  objetivo: number;
  unidad: "m" | "s";
  /**
   * Tope de trabajo por encima de Z2. **EL MISMO PARA LAS TRES**: sale del
   * objetivo POR DEFECTO del peldaño, no del tamaño de esta variante. `null`
   * cuando no hay peldaño del que derivarlo, y entonces no se inventa.
   */
  topeDeActivacion: number | null;
  /** Qué hacer al recortar. Solo la mira la CORTA. */
  politicaDeRecorte: PoliticaDeRecorte;
  /** De dónde sale el destino. Un tamaño sin procedencia miente. */
  procedencia: string;
  /** Permiso de cruce de banda, para que el juez lo lea como decisión y no como error. */
  bandaSuperada: DeclaracionDeBanda | null;
}

/** Empaqueta una variante ya calculada para dársela al agente. */
export function contextoDeVariante(
  v: VarianteDeCalentamiento,
  politicaDeRecorte: PoliticaDeRecorte = POLITICA_DE_RECORTE_POR_DEFECTO,
): ContextoDeVariante {
  return {
    tamano: v.tamano,
    etiqueta: v.etiqueta,
    papel: v.papel,
    objetivo: v.objetivo,
    unidad: v.measure === "meters" ? "m" : "s",
    topeDeActivacion: v.topeDeActivacion,
    politicaDeRecorte,
    procedencia: v.procedencia,
    bandaSuperada: v.bandaSuperada,
  };
}

/**
 * LA INSTRUCCIÓN DE FORMA que recibe el agente. Una sola escritura para las tres
 * disciplinas: lo que cambia entre ellas son DOS PALABRAS (activación /
 * aproximación) y la mecánica de la notación, no la regla.
 *
 * `totalActual` es el tamaño de la pieza de partida; con él la instrucción puede
 * decir CUÁNTO hay que mover, que es lo que evita que el agente «apunte» al
 * destino sin saber de dónde sale. `null` = no se ha podido medir, y entonces no
 * se finge un delta.
 */
export function briefDeVariante(
  ctx: ContextoDeVariante,
  disciplineCode: DisciplinaCalentamiento,
  totalActual: number | null,
): string {
  const enAgua = disciplineCode === "natacion";
  const u = ctx.unidad;
  const intenso = enAgua ? "ACTIVACIÓN" : "APROXIMACIÓN";
  const intensoMin = enAgua ? "activación" : "aproximación";
  const primeraSerie = enAgua
    ? "Conserva SIEMPRE la primera serie (el soltar: no falta en ninguno de sus 82 calentamientos)."
    : "Conserva SIEMPRE la entrada: sus calentamientos de bici y carrera empiezan todos rodando suave.";
  const mecanicaCrecer = enAgua
    ? "AÑADE series enteras de rodaje o sube repeticiones de las suaves — su regla literal es «un calentamiento grande se hace añadiendo series». Nunca alargues cada serie hasta desfigurarla."
    : "Alarga la ENTRADA (que es el tramo largo) o añade un tramo de rodaje. Nunca infles la notación: sus piezas son 1,5 tramos de media.";
  const mecanicaEncoger = enAgua
    ? `QUITA una serie entera o baja repeticiones y abre la pausa — así es como lo hace él: \`2x400\` pasa a \`1x400\` y \`/10"\` a \`/15"\`. Nunca dividas cada serie por un factor.`
    : "Acorta la ENTRADA o baja repeticiones de la aproximación, abriendo el descanso. Nunca encojas la notación hasta que no se reconozca.";
  const delta = totalActual != null ? Math.abs(ctx.objetivo - totalActual) : null;
  const desde =
    totalActual != null
      ? `La pieza mide ahora ${totalActual} ${u} y el destino es ${ctx.objetivo} ${u}: hay que ${
          ctx.objetivo > totalActual ? "SUMAR" : ctx.objetivo < totalActual ? "QUITAR" : "dejarla en"
        } ${delta} ${u}.`
      : `El destino es ${ctx.objetivo} ${u} (el tamaño de partida no se ha podido medir, así que no se da el salto exacto).`;
  const tope =
    ctx.topeDeActivacion != null
      ? `El trabajo por encima de Z2 está topado en ${ctx.topeDeActivacion} ${u} — el MISMO tope que la media, porque sale del objetivo por defecto del peldaño y no del tamaño de esta variante.`
      : `No hay tope de ${intensoMin} calculado para este peldaño (no consta el objetivo por defecto): no se inventa uno.`;

  switch (ctx.tamano) {
    case "larga":
      return [
        `CONSTRUYE LA VARIANTE LARGA de este calentamiento. ${desde}`,
        `**CRECE SOLO EN RODAJE SUAVE.** Todo lo que sumes va en Z1-Z2. La ${intenso} NO CRECE con el tamaño: se queda exactamente como está.`,
        tope,
        `Para crecer: ${mecanicaCrecer}`,
        "Por qué: lo que fatiga es la INTENSIDAD, no los minutos aeróbicos (Tomaras & MacIntosh 2011 — la diferencia entre los dos protocolos eran 4 sprints contra 1, no los minutos de rodar suave). Un calentamiento más largo con más trabajo duro dentro es peor calentamiento, no más.",
        primeraSerie,
      ].join(" ");

    case "corta": {
      const politica =
        ctx.politicaDeRecorte === "quitar_activacion"
          ? `**QUITA LA ${intenso} PRIMERO.** Esta corta se pide por fatiga: con fatiga alta la potenciación baja y el trabajo intenso solo suma cansancio. Fuera la ${intensoMin}; el rodaje que prepara se conserva.`
          : ctx.politicaDeRecorte === "mas_activacion"
            ? `**QUITA RODAJE Y MANTÉN O SUBE LA ${intenso}.** Con poco tiempo, lo que se conserva es lo que de verdad prepara el principal; lo prescindible es el rodaje largo. ${tope}`
            : `**QUITA DEL RODAJE Y NO TOQUES LA ${intenso}.** Ni la quites ni la subas: la parte intensa de la corta es idéntica a la de la media. ${tope}`;
      return [
        `CONSTRUYE LA VARIANTE CORTA de este calentamiento. ${desde}`,
        politica,
        `Para encoger: ${mecanicaEncoger}`,
        primeraSerie,
      ].join(" ");
    }

    case "media":
      return [
        `CONSTRUYE LA VARIANTE MEDIA — que es LA REFERENCIA de este bloque, no una más de las tres. ${desde}`,
        "TÓCALA LO MÍNIMO. Si la pieza ya está en el tamaño, devuélvela TAL CUAL, tramo a tramo, todos marcados «conservado»: no es pereza, es el punto. La referencia tiene que ser ESTABLE en el tiempo porque es contra ella contra la que se compara el pulso del calentamiento de una semana a otra; reescribirla «para mejorarla» destruye la comparación.",
        `Si de verdad hay que moverla: ${ctx.objetivo != null && totalActual != null && ctx.objetivo < totalActual ? mecanicaEncoger : mecanicaCrecer}`,
        tope,
        primeraSerie,
      ].join(" ");
  }
}
