/**
 * REPERTORIO DE TÉCNICA DE NATACIÓN — ejercicios NOMBRADOS, indexados por la
 * CARENCIA que el entrenador detecta en el atleta.
 *
 *   "a este atleta se le cae el codo en el agarre, hazme un bloque de técnica"
 *   "necesita respiración bilateral" · "patada floja" · "se le va la cadera"
 *
 * POR QUÉ ESTO ES UN CATÁLOGO EN CÓDIGO Y NO UNA COSA QUE INVENTA EL MODELO
 * ---------------------------------------------------------------------------
 * El encargo del coach fue explícito: nada de "4x50 técnica" a secas, y nada de
 * inventar drills. Al auditar el RAG antes de escribir esto salió el dato que
 * define el diseño: la base de conocimiento **tiene doctrina de MATERIAL**
 * (`Material Técnico en Natación — Efectos Fisiológicos y Taxonomía`, 15 chunks,
 * citable y con números) pero **no tiene ni un solo drill nombrado**. Cero
 * coincidencias de "catch-up", "6-1-6", "sculling", "puño cerrado" en los 241
 * chunks ingestados.
 *
 * Con esa base, pedirle al modelo que "cite drills del conocimiento" habría
 * producido exactamente lo que el coach prohibió: nombres plausibles sin
 * respaldo, imposibles de distinguir de los reales. Así que el reparto es:
 *
 *   · QUÉ EJERCICIOS EXISTEN → este fichero. Repertorio CERRADO, versionado,
 *     legible y editable por el coach. Es la misma decisión que ya tomó el
 *     proyecto con los mains (`main-patterns.ts`): "un main se construye, no se
 *     improvisa". Un bloque de técnica, tampoco.
 *   · POR QUÉ ESE MATERIAL Y A QUÉ ZONA → el RAG, citado de verdad
 *     (`buildCitations`), porque de eso sí hay doctrina con números.
 *   · CÓMO SE MONTAN EN UNA PIEZA NADABLE → el modelo, con la notación y el
 *     reparto de metros, y VERIFICADO en código contra este repertorio
 *     (`matchDrillsInText`): si nombra un ejercicio que no está aquí, es una
 *     violación y se reintenta con el error concreto.
 *
 * Módulo PURO: sin red, sin Supabase, sin LLM. Todo lo de aquí se testea sin
 * mocks.
 */

import type { SwimEquipment, SwimMode, SwimStroke } from "@/lib/workouts/structure";

/* ========================================================================== */
/* Carencias                                                                   */
/* ========================================================================== */

/**
 * Las carencias que el entrenador nombra en voz alta. No es una taxonomía
 * académica de la brazada: es la lista de cosas por las que un entrenador pide
 * un bloque de técnica, escrita con sus palabras.
 */
export const SWIM_CARENCIA_CODES = [
  "agarre_codo_caido",
  "respiracion",
  "patada",
  "rolido_cadera",
  "posicion_cuerpo",
  "deslizamiento",
  "entrada_mano",
] as const;

export type SwimCarenciaCode = (typeof SWIM_CARENCIA_CODES)[number];

export interface SwimCarencia {
  code: SwimCarenciaCode;
  /** Etiqueta corta para la card. */
  label: string;
  /** Qué se ve en el agua cuando el atleta tiene esta carencia. */
  sintoma: string;
  /** Qué persigue el bloque. Va al prompt y al "porqué" de la respuesta. */
  objetivo: string;
}

export const SWIM_CARENCIAS: Readonly<Record<SwimCarenciaCode, SwimCarencia>> = {
  agarre_codo_caido: {
    code: "agarre_codo_caido",
    label: "Agarre / codo caído",
    sintoma:
      "el codo se hunde al iniciar la tracción y la mano empuja hacia abajo en vez de hacia atrás; se pierde superficie de apoyo justo donde más propulsión hay",
    objetivo:
      "construir el antebrazo vertical temprano (EVF): que el codo se quede alto y arriba mientras la mano ya apunta hacia atrás",
  },
  respiracion: {
    code: "respiracion",
    label: "Respiración",
    sintoma:
      "respira siempre al mismo lado, saca demasiado la cabeza o corta la brazada para coger aire; el cuerpo se desalinea en cada respiración",
    objetivo:
      "desacoplar la respiración de la brazada: girar con el cuerpo, no con el cuello, y sostener un patrón bilateral cómodo",
  },
  patada: {
    code: "patada",
    label: "Patada",
    sintoma:
      "la patada no propulsa o incluso frena: rodilla que se dobla de más, tobillo rígido, piernas que caen",
    objetivo:
      "patada desde la cadera con tobillo suelto y amplitud contenida, sostenible dentro de la brazada",
  },
  rolido_cadera: {
    code: "rolido_cadera",
    label: "Rolido / cadera",
    sintoma:
      "la cadera se queda plana o se descuelga a un lado; el giro sale del hombro solo y el eje se rompe en cada ciclo",
    objetivo:
      "que el giro nazca en la cadera y llegue al hombro como una pieza: un eje largo que rota, no un tronco que se retuerce",
  },
  posicion_cuerpo: {
    code: "posicion_cuerpo",
    label: "Posición del cuerpo",
    sintoma:
      "las caderas y las piernas van bajas, el cuerpo nada 'cuesta arriba' y el arrastre frontal se dispara",
    objetivo:
      "recuperar la horizontalidad apoyando el pecho y sosteniendo el core, para bajar el arrastre pasivo antes de tocar nada más",
  },
  deslizamiento: {
    code: "deslizamiento",
    label: "Deslizamiento / distancia por ciclo",
    sintoma:
      "muchas brazadas por largo, cortas y apresuradas; la mano sale del agua antes de terminar el empuje",
    objetivo:
      "alargar la brazada y terminar el empuje: más distancia por ciclo a la misma frecuencia",
  },
  entrada_mano: {
    code: "entrada_mano",
    label: "Entrada y recobro",
    sintoma:
      "la mano entra cruzando la línea media o de plano, y el recobro va tenso y bajo; el cuerpo serpentea",
    objetivo:
      "una entrada limpia en su carril, con el recobro relajado y el codo por delante del antebrazo",
  },
};

/* -------------------------------------------------------------------------- */
/* Clasificador: las palabras del coach → carencia                             */
/* -------------------------------------------------------------------------- */

/** Quita acentos y baja a minúsculas para comparar sin sorpresas. */
export function normalizeForMatch(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // marcas de acento combinantes
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Patrones por carencia. Escritos sobre CÓMO HABLA EL COACH, no sobre
 * terminología: "se le cae el codo", "patada floja", "se le va la cadera".
 */
const CARENCIA_PATTERNS: ReadonlyArray<readonly [SwimCarenciaCode, RegExp]> = [
  // Agarre / codo caído
  ["agarre_codo_caido", /\bcodo\b[^.]{0,25}\b(cae|caido|caida|bajo|hunde|hundido)\b/],
  ["agarre_codo_caido", /\b(cae|caida|caido)\b[^.]{0,15}\bcodo\b/],
  ["agarre_codo_caido", /\bagarre\b|\bcatch\b|\bevf\b|\bcodo alto\b|\bantebrazo\b/],
  ["agarre_codo_caido", /\b(traccion|tracciona)\b[^.]{0,20}\b(mal|floja|pobre|abajo)\b/],
  // Respiración
  ["respiracion", /\brespiraci(on|ones)\b|\brespira\b|\brespirar\b/],
  ["respiracion", /\bbilateral\b/],
  ["respiracion", /\b(saca|levanta)\b[^.]{0,15}\bcabeza\b/],
  ["respiracion", /\bse ahoga\b|\ble falta (el )?aire\b/],
  // Patada
  ["patada", /\bpatada\b|\bbatido\b|\bpies\b|\btobillo/],
  ["patada", /\bpierna(s)?\b[^.]{0,20}\b(floja|flojas|no|mal|rigida|rigidas)\b/],
  ["patada", /\brodilla/],
  // Rolido / cadera
  ["rolido_cadera", /\bcadera(s)?\b/],
  ["rolido_cadera", /\brolido\b|\brotacion\b|\brota\b|\bgiro\b|\beje\b/],
  ["rolido_cadera", /\b(nada|va)\b[^.]{0,15}\bplano\b/],
  // Posición del cuerpo
  ["posicion_cuerpo", /\bposicion\b[^.]{0,20}\bcuerpo\b|\bhorizontal/],
  ["posicion_cuerpo", /\b(pierna(s)?|cadera(s)?|pies)\b[^.]{0,20}\b(baja|bajas|hunde|hunden|hundidas|caen)\b/],
  ["posicion_cuerpo", /\barrastre\b|\bflotacion\b|\bflota\b|\bse hunde\b/],
  // Deslizamiento
  ["deslizamiento", /\bdesliza|\bplaneo\b|\bdistancia por ciclo\b|\bdps\b/],
  ["deslizamiento", /\b(muchas|muchisimas|demasiadas|un monton de)\b[^.]{0,20}\bbrazadas\b/],
  ["deslizamiento", /\bbrazada(s)?\b[^.]{0,20}\b(corta|cortas|apresurada|apresuradas)\b/],
  ["deslizamiento", /\bfrecuencia\b[^.]{0,20}\b(alta|altisima)\b/],
  ["deslizamiento", /\b(no|sin)\b[^.]{0,15}\btermina\b[^.]{0,15}\b(empuje|brazada)\b/],
  // Entrada de la mano / recobro
  ["entrada_mano", /\bentrada\b[^.]{0,20}\bmano\b|\bmano\b[^.]{0,20}\bentra\b/],
  ["entrada_mano", /\brecobro\b|\bcruza\b|\blinea media\b|\bserpentea\b|\bculebrea\b/],
];

export interface CarenciaMatch {
  /** Carencia detectada. `null` si el texto no encaja con ninguna conocida. */
  code: SwimCarenciaCode | null;
  /** Todas las carencias que dispararon algún patrón, de más a menos señal. */
  all: SwimCarenciaCode[];
  /** Fragmentos del texto del coach que dispararon la detección. */
  matched: string[];
}

/**
 * Lee la carencia en las palabras del coach. PURA y sin LLM: si esto lo
 * decidiera el modelo, el repertorio dejaría de ser una garantía (elegiría los
 * ejercicios a partir de una lectura que nadie ha verificado).
 *
 * Devuelve TODAS las carencias detectadas —un coach puede decir "se le cae el
 * codo y encima respira siempre del mismo lado"— ordenadas por número de
 * patrones disparados; `code` es la dominante.
 */
export function classifySwimCarencia(text: string | null | undefined): CarenciaMatch {
  const raw = normalizeForMatch(text ?? "");
  if (!raw) return { code: null, all: [], matched: [] };

  const score = new Map<SwimCarenciaCode, number>();
  const matched: string[] = [];
  for (const [code, re] of CARENCIA_PATTERNS) {
    const hit = raw.match(re);
    if (!hit) continue;
    score.set(code, (score.get(code) ?? 0) + 1);
    if (!matched.includes(hit[0])) matched.push(hit[0]);
  }

  const all = [...score.entries()]
    .sort((a, b) => b[1] - a[1] || SWIM_CARENCIA_CODES.indexOf(a[0]) - SWIM_CARENCIA_CODES.indexOf(b[0]))
    .map(([code]) => code);

  return { code: all[0] ?? null, all, matched };
}

/** Lista legible de carencias reconocidas, para el aviso cuando no se entiende. */
export function knownCarenciasLabel(): string {
  return SWIM_CARENCIA_CODES.map((c) => SWIM_CARENCIAS[c].label.toLowerCase()).join(", ");
}

/* ========================================================================== */
/* Repertorio de ejercicios                                                    */
/* ========================================================================== */

export interface SwimDrill {
  id: string;
  /** El nombre con el que el coach lo reconoce. Es lo que se escribe en la nota. */
  name: string;
  /** Sinónimos aceptados al verificar que el modelo no se inventó nada. */
  aka: readonly string[];
  carencias: readonly SwimCarenciaCode[];
  /** El foco, en una línea: qué hay que mirar mientras se hace. */
  focus: string;
  /**
   * Cues del entrenador (1-3). Lo que se le dice al atleta en el bordillo.
   * VACÍO solo en sus ejercicios sin ejecución dictada (PMD, GAMBRILL, VML, DESC y
   * los del 22-oct-2026: N1BZO, REM, SUB, OND, SUB OND y los tres recobros): se nombran y
   * se asignan a carencias, sin indicaciones de ejecución (no hacen falta,
   * 19-oct-2026); no se inventan.
   */
  cues: readonly string[];
  /** Material que APORTA de verdad (vacío = sin material). */
  equipment: readonly SwimEquipment[];
  /** `true` si el material ayuda pero el ejercicio funciona sin él. */
  equipmentOptional?: boolean;
  mode: SwimMode;
  stroke?: SwimStroke;
  /** Distancia típica de la repetición (m). El bloque se arma con múltiplos. */
  repHintM: number;
  /** Tope de zona. La técnica no es una serie: nunca pasa de aquí. */
  zoneMax: "Z1" | "Z2";
  /** El porqué, en una línea. Va literal a la respuesta del coach. */
  why: string;
  /**
   * Heading del documento del RAG que respalda el MATERIAL de este ejercicio.
   * Solo cuando lo hay de verdad: es lo que hace que la cita sea comprobable y
   * no decorativa.
   */
  ragAnchor?: string;
}

/**
 * EL REPERTORIO. Ejercicios canónicos de técnica de crol, los que un entrenador
 * de club prescribe. No hay nada aquí que no se haga en una calle de piscina.
 *
 * Está pensado para que el coach lo LEA y lo discuta: si falta uno suyo, se
 * añade aquí y el generador lo puede usar el mismo día. Si sobra alguno, se
 * quita y el verificador deja de admitirlo. Ese es el punto de tenerlo cerrado.
 */
export const SWIM_DRILL_REPERTOIRE: readonly SwimDrill[] = [
  /* ── Agarre / codo caído ────────────────────────────────────────────────── */
  {
    id: "sculling_frontal",
    name: "sculling frontal",
    aka: ["scull frontal", "sculling nº1", "remada frontal", "scull 1"],
    carencias: ["agarre_codo_caido"],
    focus: "encontrar el apoyo con el antebrazo antes de tirar",
    cues: [
      "manos delante, codos altos y quietos",
      "dibuja ochos pequeños con los antebrazos",
      "si avanzas, es que estás apoyando",
    ],
    equipment: ["snorkel"],
    equipmentOptional: true,
    mode: "tecnica",
    stroke: "crol",
    repHintM: 25,
    zoneMax: "Z1",
    why: "aísla la fase de agarre para que el atleta SIENTA el apoyo del antebrazo sin la inercia de la brazada completa",
    ragAnchor: "El Tubo Frontal (Snorkel): Aislamiento Metabólico y Alineación Simétrica",
  },
  {
    id: "puno_cerrado",
    name: "puño cerrado",
    // «PUÑOS» es como lo escribe el entrenador (glosario, `vocabulario-natacion.ts`).
    aka: ["fist drill", "puños cerrados", "nado con puño", "puños"],
    carencias: ["agarre_codo_caido", "deslizamiento"],
    focus: "traccionar con el antebrazo cuando la mano no está disponible",
    cues: ["cierra el puño y no lo abras", "busca la pared de agua con el antebrazo", "al abrir la mano, todo debe sentirse enorme"],
    equipment: [],
    mode: "tecnica",
    stroke: "crol",
    repHintM: 25,
    zoneMax: "Z2",
    why: "quita la mano de la ecuación: la única forma de avanzar es subir el codo y apoyar el antebrazo",
  },
  {
    id: "perrito",
    name: "perrito",
    aka: ["doggy paddle", "dog paddle", "nado de perrito"],
    carencias: ["agarre_codo_caido"],
    focus: "codo alto dentro del agua, brazada corta y consciente",
    cues: ["las manos no salen del agua", "codo por encima de la mano siempre", "empuja hasta la cadera"],
    equipment: ["snorkel"],
    equipmentOptional: true,
    mode: "tecnica",
    stroke: "crol",
    repHintM: 25,
    zoneMax: "Z1",
    why: "obliga a mantener el codo por encima de la mano durante toda la tracción, que es justo lo que se pierde cuando el codo cae",
  },
  {
    id: "remada_vertical",
    name: "remada vertical",
    aka: ["vertical kicking con remada", "sculling vertical", "remada en vertical"],
    carencias: ["agarre_codo_caido", "patada"],
    focus: "antebrazo vertical con el cuerpo en posición vertical, donde el error se ve",
    cues: ["en zona profunda, cuerpo recto", "codos altos, antebrazos hacia el fondo", "si te hundes, el codo se ha caído"],
    equipment: [],
    mode: "tecnica",
    repHintM: 25,
    zoneMax: "Z2",
    why: "en vertical el codo caído no perdona: el atleta se hunde en cuanto lo baja, así que el feedback es inmediato y no hace falta que nadie se lo diga",
  },
  {
    id: "agarre_paracaidas",
    name: "nado con paracaídas",
    aka: ["paracaidas", "nado resistido con paracaídas"],
    carencias: ["agarre_codo_caido", "deslizamiento"],
    focus: "sostener el apoyo cuando el agua empuja hacia atrás",
    cues: ["ritmo bajo, brazada larga", "no aceleres la frecuencia para compensar", "si la brazada se acorta, para"],
    equipment: ["paracaidas"],
    mode: "tecnica",
    stroke: "crol",
    repHintM: 25,
    zoneMax: "Z2",
    why: "la resistencia amplifica cualquier pérdida de apoyo, así que el codo caído se nota al instante; se prescribe por sensación, nunca por ritmo",
    ragAnchor: "Solución: Taxonomía de Modificadores",
  },

  /* ── Respiración ────────────────────────────────────────────────────────── */
  {
    id: "respiracion_3_5_7",
    name: "escalera de respiración 3-5-7",
    aka: ["3-5-7", "escalera respiratoria", "respiración 3/5/7"],
    carencias: ["respiracion"],
    focus: "sostener el patrón bilateral sin que se rompa la brazada",
    cues: ["un largo cada 3, otro cada 5, otro cada 7", "el ritmo de brazada NO cambia", "si tienes que cortar, baja un peldaño"],
    equipment: [],
    mode: "tecnica",
    stroke: "crol",
    repHintM: 50,
    zoneMax: "Z2",
    why: "gradúa la demanda respiratoria por peldaños en vez de imponer un patrón fijo, que es lo que hace que el bilateral se abandone al tercer largo",
  },
  {
    id: "bilateral_3x3",
    name: "bilateral cada 3",
    aka: ["respiración cada 3", "bilateral 3", "cada tres brazadas"],
    carencias: ["respiracion", "rolido_cadera"],
    focus: "misma calidad de brazada a los dos lados",
    cues: ["gira con la cadera, no con el cuello", "una gafa dentro del agua siempre", "cuenta 1-2-3 en voz baja"],
    equipment: [],
    mode: "nado",
    stroke: "crol",
    repHintM: 50,
    zoneMax: "Z2",
    why: "el patrón cada 3 fuerza la simetría: obliga a construir el lado malo en lugar de esconderlo",
  },
  {
    id: "seis_uno_seis",
    name: "6-1-6",
    aka: ["6-1-6", "six kick switch", "seis uno seis", "6/1/6"],
    carencias: ["respiracion", "rolido_cadera"],
    focus: "respirar dentro del giro, no fuera de él",
    cues: ["6 patadas de lado, 1 brazada, 6 al otro lado", "el brazo de abajo estirado y quieto", "la respiración cae sola en la posición lateral"],
    equipment: ["aletas"],
    equipmentOptional: true,
    mode: "tecnica",
    stroke: "crol",
    repHintM: 25,
    zoneMax: "Z2",
    why: "descompone el ciclo en dos posiciones laterales estables y una transición, que es donde vive el error de respiración y de rolido a la vez",
    ragAnchor: "Aletas Cortas y Aletas Largas: Reconfiguración del Gasto Energético",
  },
  {
    id: "respiracion_snorkel_progresiva",
    name: "técnica con snorkel",
    // «TUBO» es como llama el entrenador al snorkel (glosario).
    aka: ["snorkel", "nado con snorkel", "tubo frontal", "técnica con tubo", "nado con tubo"],
    // 19-oct-2026 (entrenador): SIN `respiracion`. El snorkel la QUITA, no la
    // entrena; pedir técnica de respiración no debe devolver éste. El id sigue
    // llamándose `respiracion_snorkel_progresiva` a propósito (ver más abajo).
    carencias: ["posicion_cuerpo", "agarre_codo_caido"],
    focus: "brazada limpia con la cabeza fuera de la ecuación",
    cues: ["cabeza neutra, mirada al fondo", "sin girar el cuello en ningún momento", "nota la simetría de los dos brazos"],
    equipment: ["snorkel"],
    mode: "tecnica",
    stroke: "crol",
    repHintM: 50,
    zoneMax: "Z2",
    why: "quitar la respiración lateral deja ver el resto de la brazada sin el ruido que mete el giro de cuello; el snorkel es el único material que no altera el VO₂ ni el VCO₂ frente al nado libre",
    ragAnchor: "El Tubo Frontal (Snorkel): Aislamiento Metabólico y Alineación Simétrica",
  },

  /* ── Patada ─────────────────────────────────────────────────────────────── */
  {
    id: "patada_lado",
    name: "patada de lado",
    aka: ["kick on side", "patada lateral", "patada de costado"],
    carencias: ["patada", "rolido_cadera"],
    focus: "patada útil en la posición en la que de verdad se nada",
    cues: ["un brazo estirado abajo, el otro pegado al cuerpo", "hombro de arriba fuera del agua", "patada pequeña y desde la cadera"],
    equipment: [],
    mode: "patada",
    stroke: "crol",
    repHintM: 25,
    zoneMax: "Z2",
    why: "la patada de tabla se hace en plano y el crol no: de lado se entrena en la posición real, con la cadera implicada",
  },
  {
    id: "patada_tabla",
    name: "patada con tabla",
    aka: ["tabla", "kickboard", "patada de tabla"],
    carencias: ["patada"],
    focus: "amplitud contenida y tobillo suelto",
    cues: ["la rodilla apenas se dobla", "el pie sale justo hasta romper el agua", "tobillo flojo, como una aleta"],
    equipment: ["tabla"],
    mode: "patada",
    stroke: "crol",
    repHintM: 50,
    zoneMax: "Z2",
    why: "aísla el tren inferior para trabajar el rango de tobillo, que es el limitante real de casi todo triatleta con patada floja",
  },
  {
    id: "patada_vertical",
    name: "patada vertical",
    aka: ["vertical kicking", "patada en vertical"],
    carencias: ["patada"],
    focus: "propulsión de la patada sin nada a lo que agarrarse",
    cues: ["zona profunda, brazos cruzados al pecho", "cuerpo recto, no te sientes", "20-30 segundos y descanso largo"],
    equipment: [],
    mode: "patada",
    repHintM: 25,
    zoneMax: "Z2",
    why: "sin tabla ni deslizamiento no hay dónde esconderse: si la patada no propulsa, el atleta se hunde y lo sabe",
  },
  {
    id: "patada_aletas_cortas",
    name: "patada con aletas cortas",
    aka: ["aletas cortas", "patada con aletas", "aletas"],
    carencias: ["patada", "posicion_cuerpo"],
    focus: "recorrer el rango de tobillo con propulsión suficiente para sentirlo",
    cues: ["aletas CORTAS, no largas", "misma amplitud pequeña de siempre", "no aceleres el batido"],
    equipment: ["aletas"],
    mode: "patada",
    stroke: "crol",
    repHintM: 50,
    zoneMax: "Z2",
    why: "las aletas cortas dan propulsión sin desvirtuar el gesto y permiten replicar el tempo competitivo, que es lo que transfiere al triatleta; las largas cadencian de más",
    ragAnchor: "Aletas Cortas y Aletas Largas: Reconfiguración del Gasto Energético",
  },
  {
    id: "patada_espalda_streamline",
    name: "patada de espalda en streamline",
    aka: ["patada espalda", "streamline de espalda", "patada de espalda"],
    carencias: ["patada", "posicion_cuerpo"],
    focus: "línea larga con la patada sosteniendo la cadera arriba",
    cues: ["brazos estirados detrás, orejas tapadas", "cadera en la superficie", "si las rodillas rompen el agua, has doblado de más"],
    equipment: [],
    mode: "patada",
    stroke: "espalda",
    repHintM: 25,
    zoneMax: "Z2",
    why: "boca arriba se ve la rodilla salir del agua, así que el error de doblar de más se autocorrige sin que nadie lo cante desde el bordillo",
  },

  /* ── Rolido / cadera ────────────────────────────────────────────────────── */
  {
    id: "un_brazo",
    name: "nado a un brazo",
    // `N1BZ` = «nado a un brazo», sigla dictada por el entrenador (glosario).
    aka: ["single arm", "un solo brazo", "brazo único", "n1bz", "nado a 1 brazo"],
    carencias: ["rolido_cadera", "agarre_codo_caido"],
    focus: "el giro que hace falta cuando solo tira un lado",
    cues: ["el brazo que no trabaja, estirado delante", "gira la cadera con cada brazada", "cambia de brazo cada largo"],
    equipment: [],
    mode: "tecnica",
    stroke: "crol",
    repHintM: 25,
    zoneMax: "Z2",
    why: "con un solo brazo no hay compensación posible: si la cadera no acompaña, el largo no sale",
  },
  {
    id: "rolido_snorkel",
    name: "rolido con snorkel",
    // CORREGIDO (18-oct-2026): «rolido» a secas NO es alias — es un FOCO, no
    // un ejercicio. Con él, «6-1-6 — foco en codo alto y rolido» (el ejemplo
    // BUENO del propio prompt de técnica) contaba también como «rolido con
    // snorkel», un ejercicio con material que nadie había prescrito. Mismo
    // criterio que «streamline» más abajo: un alias identifica, no sugiere.
    aka: ["rotación con snorkel", "giro con snorkel", "rolido con tubo"],
    carencias: ["rolido_cadera"],
    focus: "rotar el eje entero sin que la cabeza participe",
    cues: ["cabeza absolutamente quieta", "el giro empieza en la cadera", "mismo ángulo a los dos lados"],
    equipment: ["snorkel"],
    mode: "tecnica",
    stroke: "crol",
    repHintM: 50,
    zoneMax: "Z2",
    why: "el snorkel fija la cabeza y deja el rolido desnudo: permite el eje longitudinal perfecto incluso cuando la respiración perturbaría la rotación cervical",
    ragAnchor: "El Tubo Frontal (Snorkel): Aislamiento Metabólico y Alineación Simétrica",
  },
  {
    id: "pausa_lateral",
    name: "nado con pausa lateral",
    aka: ["pausa lateral", "parada de lado", "nado con parada"],
    carencias: ["rolido_cadera", "deslizamiento"],
    focus: "estabilidad en la posición lateral, que es donde se pasa la mayor parte del ciclo",
    cues: ["una pausa de 2 segundos con el brazo estirado", "hombro de arriba fuera", "no dejes caer la cadera durante la pausa"],
    equipment: [],
    mode: "tecnica",
    stroke: "crol",
    repHintM: 25,
    zoneMax: "Z1",
    why: "congela el instante del ciclo donde se pierde el eje, para que el atleta pueda corregirlo con tiempo en vez de a la velocidad de la brazada",
  },

  /* ── Posición del cuerpo ────────────────────────────────────────────────── */
  {
    id: "banda_tobillos",
    name: "nado con banda de tobillos",
    aka: ["banda", "goma de tobillos", "band only", "banda elástica"],
    carencias: ["posicion_cuerpo", "agarre_codo_caido"],
    focus: "sostener la horizontal con el core cuando las piernas no ayudan",
    cues: ["presiona el pecho hacia el fondo", "core apretado todo el largo", "brazada continua, sin pausas"],
    equipment: ["banda"],
    mode: "tecnica",
    stroke: "crol",
    repHintM: 25,
    zoneMax: "Z2",
    why: "las piernas pasan a ser un ancla hidrodinámica y la única salida es hundir la T y sostener el core; se prescribe SIEMPRE por sensación, nunca por ritmo, porque la mecánica colapsa antes que el techo cardiovascular",
    ragAnchor: "La Banda Elástica de Tobillo: El Hándicap Biomecánico",
  },
  {
    id: "deslizamientos_pared",
    name: "deslizamientos desde pared",
    // OJO: "streamline" a secas NO es alias. Colisiona con "patada de espalda
    // en streamline" y hacía que una sonda en vivo reportase dos ejercicios
    // donde solo había uno. Un alias tiene que identificar, no sugerir.
    aka: ["deslizamiento desde pared", "push and glide", "streamline desde pared"],
    carencias: ["posicion_cuerpo"],
    focus: "la posición más rápida que existe, mantenida hasta que se pierde",
    cues: ["brazos estirados, una mano sobre la otra", "orejas tapadas por los brazos", "cuenta hasta dónde llegas sin patear"],
    equipment: [],
    mode: "tecnica",
    repHintM: 25,
    zoneMax: "Z1",
    why: "establece la referencia de arrastre mínimo: si el deslizamiento se frena pronto, el problema es de posición y no de motor",
  },
  {
    id: "pull_buoy_alineacion",
    name: "brazada con pull-buoy",
    aka: ["pull buoy", "pull-buoy", "pullbuoy", "brazada con pull"],
    carencias: ["posicion_cuerpo", "deslizamiento"],
    focus: "brazada larga con la cadera ya colocada",
    cues: ["pull-buoy alto, entre los muslos", "sin patada ninguna", "aprovecha la flotación para alargar"],
    equipment: ["pull_buoy"],
    mode: "brazada",
    stroke: "crol",
    repHintM: 50,
    zoneMax: "Z2",
    why: "coloca la cadera por flotación (~15 N) y deja trabajar el tren superior sin la fatiga de piernas, aunque la fatiga muscular local llega antes que la cardiovascular",
    ragAnchor: "El Pullbuoy: Supresión Neuromuscular y Aislamiento Metabólico",
  },

  /* ── Deslizamiento / distancia por ciclo ────────────────────────────────── */
  {
    id: "catch_up",
    name: "catch-up",
    // «Punto muerto» (`PM`) es el nombre del entrenador para este ejercicio
    // (glosario, `vocabulario-natacion.ts`). OJO: «punto muerto DOBLE» (`PMD`)
    // es OTRO ejercicio suyo (`punto_muerto_doble`) y no es alias de éste —
    // `matchDrillsInText` deja ganar la coincidencia más larga.
    aka: ["catch up", "relevo", "nado en relevo", "punto muerto", "puntos muertos", "pm"],
    // CORREGIDO (18-oct-2026): estaba también en `entrada_mano`. Su foco, sus
    // cues y su porqué hablan de terminar la brazada y separar los brazos en el
    // tiempo (distancia por ciclo), ni una palabra de la entrada; y por esa
    // asignación, pedir técnica «de entrada de mano» devolvía un punto muerto.
    // La entrada ya tiene sus tres ejercicios propios (arrastre de dedos,
    // cremallera, entrada con pausa delante).
    carencias: ["deslizamiento"],
    focus: "una brazada cada vez, terminada entera",
    cues: ["las manos se tocan delante en cada ciclo", "no arranques hasta que llegue la otra", "termina el empuje en el muslo"],
    equipment: [],
    mode: "tecnica",
    stroke: "crol",
    repHintM: 50,
    zoneMax: "Z2",
    why: "separa los dos brazos en el tiempo para que cada brazada se complete, en vez de solaparse a medias como pasa cuando la frecuencia se dispara",
  },
  // ── Ejercicios SUYOS sin indicaciones de ejecución (19-oct-2026) ───────────
  // El entrenador dictó a qué carencias van (PMD, GAMBRILL, VML; DESC el
  // 20-oct-2026) y resolvió que
  // NO hacen falta indicaciones de ejecución. Por eso `cues` va vacío y
  // `focus`/`why` se limitan a lo dictado: no se inventa cómo se hacen.
  // Notación y material, del corpus: `8x50 (25 PMD - 25Z2)`, `8x50 (25 GAMBRILL
  // - 25Z2)`, `600 AL PA VML resp C3` (el VML se nada, con o sin material).
  {
    id: "punto_muerto_doble",
    name: "punto muerto doble",
    // «PMD» es SU sigla (dictado 2026-08-28). Ojo: «punto muerto» a secas (`PM`)
    // es el catch-up y es otro ejercicio; `matchDrillsInText` deja ganar al más largo.
    aka: ["pmd", "puntos muertos dobles"],
    carencias: ["deslizamiento", "entrada_mano", "rolido_cadera", "posicion_cuerpo"],
    focus: "ejercicio suyo (PMD); carencias: deslizamiento, entrada de mano, rolido de cadera y posición del cuerpo",
    cues: [],
    equipment: [],
    mode: "tecnica",
    stroke: "crol",
    repHintM: 25,
    zoneMax: "Z2",
    why: "es un ejercicio suyo, dictado para estas carencias (19-oct-2026); sin indicaciones de ejecución, no hacen falta",
  },
  {
    id: "gambrill",
    name: "gambrill",
    aka: ["gambril"],
    carencias: ["rolido_cadera", "patada"],
    focus: "ejercicio suyo (GAMBRILL); carencias: rolido de cadera y patada",
    cues: [],
    equipment: [],
    mode: "tecnica",
    stroke: "crol",
    repHintM: 25,
    zoneMax: "Z2",
    why: "es un ejercicio suyo, dictado para estas carencias (19-oct-2026); sin indicaciones de ejecución, no hacen falta",
  },
  {
    id: "descompensado",
    name: "descompensado",
    // «DESC» es SU sigla (dictado 2026-10-20): descompensado, no «descanso».
    aka: ["desc", "descompensados"],
    carencias: ["patada", "posicion_cuerpo"],
    focus: "ejercicio suyo (DESC); carencias: patada y posición del cuerpo",
    cues: [],
    equipment: [],
    // Se NADA y él lo escribe sin `TEC` delante (`25 DESC-25Z1`, `75Z1-25DESC`),
    // como el VML: por eso `nado` y no `tecnica` (decide cómo se escribe).
    mode: "nado",
    stroke: "crol",
    repHintM: 25,
    zoneMax: "Z2",
    why: "es un ejercicio suyo, dictado para estas carencias (20-oct-2026); sin indicaciones de ejecución, no hacen falta",
  },
  {
    id: "virajes_muy_largos",
    name: "virajes muy largos",
    aka: ["vml"],
    carencias: ["posicion_cuerpo", "deslizamiento", "respiracion", "patada"],
    focus: "ejercicio suyo (VML); carencias: posición del cuerpo, deslizamiento, respiración y patada",
    cues: [],
    equipment: [],
    mode: "nado",
    stroke: "crol",
    repHintM: 50,
    zoneMax: "Z2",
    why: "es un ejercicio suyo, dictado para estas carencias (19-oct-2026); sin indicaciones de ejecución, no hacen falta",
  },

  // ── Ejercicios SUYOS dictados el 22-oct-2026 (siglas en `vocabulario-natacion.ts`) ──
  // Dictó QUÉ son, no a qué carencias van ni cómo se ejecutan. Por eso:
  //  · `cues` vacío (no se inventa la ejecución, como PMD/GAMBRILL/VML/DESC);
  //  · `carencias` vacío donde él no lo dijo — DUDA ABIERTA para preguntarle —,
  //    salvo los tres recobros: los dictó como «ejercicios de técnica de
  //    RECOBRO», y la carencia `entrada_mano` se llama literalmente «Entrada y
  //    recobro». Esa asignación es una INFERENCIA de esa etiqueta, pendiente de
  //    que él la confirme.
  //  Sin carencia, `pickDrills` no los elige solo; el escritor sí los puede
  //  nombrar (`matchDrillsInText` los reconoce) y el lector los lee.
  {
    id: "un_brazo_el_otro",
    name: "nado a un brazo, el otro",
    // `N1BZO`: «O» = otro/opuesto. Otro ejercicio que `N1BZ` (dictado 22-oct-2026).
    aka: ["n1bzo", "nado a un brazo el otro", "a un brazo el otro"],
    carencias: [],
    focus: "ejercicio suyo (N1BZO): nado a un brazo, el otro brazo; carencias sin dictar",
    cues: [],
    equipment: [],
    mode: "tecnica",
    stroke: "crol",
    repHintM: 25,
    zoneMax: "Z2",
    why: "es un ejercicio suyo (dictado 22-oct-2026); a qué carencias va no lo ha dicho todavía y no se inventa",
  },
  {
    id: "remada",
    name: "remada",
    // `REM` = REMADA, sculling (dictado 22-oct-2026). De VARIOS tipos, con o sin
    // palas o material (él, 26-oct-2026): por eso `equipment` vacío y sin
    // restringir. Genérica: «remada frontal»
    // y «remada en vertical» siguen siendo los otros dos, más largos, y ganan.
    aka: ["rem", "remadas"],
    carencias: [],
    focus: "ejercicio suyo (REM): remada / sculling, de varios tipos, con o sin palas o material; carencias sin dictar",
    cues: [],
    equipment: [],
    mode: "tecnica",
    repHintM: 25,
    zoneMax: "Z2",
    why: "es un ejercicio suyo (dictado 22-oct-2026); a qué carencias va no lo ha dicho todavía y no se inventa",
  },
  {
    id: "subacuatico",
    name: "subacuático",
    // `SUB` = bajo el agua (dictado 22-oct-2026).
    aka: ["sub"],
    carencias: [],
    focus: "ejercicio suyo (SUB): nado bajo el agua; carencias sin dictar",
    cues: [],
    equipment: [],
    mode: "nado",
    repHintM: 25,
    zoneMax: "Z2",
    why: "es un ejercicio suyo (dictado 22-oct-2026); a qué carencias va no lo ha dicho todavía y no se inventa",
  },
  {
    id: "ondulacion",
    name: "ondulación",
    // `OND` = ONDULACIÓN, patada delfín (dictado 22-oct-2026).
    aka: ["ond", "ondulaciones"],
    carencias: [],
    focus: "ejercicio suyo (OND): ondulación, patada delfín; carencias sin dictar",
    cues: [],
    equipment: [],
    mode: "patada",
    repHintM: 25,
    zoneMax: "Z2",
    why: "es un ejercicio suyo (dictado 22-oct-2026); a qué carencias va no lo ha dicho todavía y no se inventa",
  },
  {
    id: "ondulacion_subacuatica",
    name: "ondulación subacuática",
    // `SUB OND` (y `OND SUB`): las dos de arriba juntas (dictado 22-oct-2026).
    aka: ["sub ond", "ond sub"],
    carencias: [],
    focus: "ejercicio suyo (SUB OND): ondulación bajo el agua; carencias sin dictar",
    cues: [],
    equipment: [],
    mode: "patada",
    repHintM: 25,
    zoneMax: "Z2",
    why: "es un ejercicio suyo (dictado 22-oct-2026); a qué carencias va no lo ha dicho todavía y no se inventa",
  },
  {
    id: "recobro_tocando_cabeza",
    name: "recobro tocando cabeza",
    aka: ["recobro tocando la cabeza"],
    carencias: ["entrada_mano"],
    focus: "ejercicio suyo de técnica de recobro (dictado 22-oct-2026)",
    cues: [],
    equipment: [],
    mode: "tecnica",
    stroke: "crol",
    repHintM: 25,
    zoneMax: "Z2",
    why: "es un ejercicio suyo de técnica de recobro (dictado 22-oct-2026); sin indicaciones de ejecución, no se inventan",
  },
  {
    id: "recobro_tocando_agua",
    name: "recobro tocando agua",
    aka: ["recobro tocando el agua"],
    carencias: ["entrada_mano"],
    focus: "ejercicio suyo de técnica de recobro (dictado 22-oct-2026)",
    cues: [],
    equipment: [],
    mode: "tecnica",
    stroke: "crol",
    repHintM: 25,
    zoneMax: "Z2",
    why: "es un ejercicio suyo de técnica de recobro (dictado 22-oct-2026); sin indicaciones de ejecución, no se inventan",
  },
  {
    id: "recobro_brazo_estirado",
    name: "recobro brazo estirado",
    aka: ["recobro con brazo estirado", "recobro con el brazo estirado"],
    carencias: ["entrada_mano"],
    focus: "ejercicio suyo de técnica de recobro (dictado 22-oct-2026)",
    cues: [],
    equipment: [],
    mode: "tecnica",
    stroke: "crol",
    repHintM: 25,
    zoneMax: "Z2",
    why: "es un ejercicio suyo de técnica de recobro (dictado 22-oct-2026); sin indicaciones de ejecución, no se inventan",
  },

  {
    id: "conteo_brazadas",
    name: "conteo de brazadas",
    aka: ["stroke count", "contar brazadas", "golpes por largo", "dps"],
    carencias: ["deslizamiento"],
    focus: "misma velocidad con menos brazadas",
    cues: ["cuenta las brazadas de cada largo", "quita una por largo sin frenar", "cuando no puedas, vuelve al número anterior"],
    equipment: [],
    mode: "nado",
    stroke: "crol",
    repHintM: 50,
    zoneMax: "Z2",
    why: "convierte la distancia por ciclo en un número que el atleta puede ver largo a largo, que es la única forma de que deje de ser una idea abstracta",
  },
  {
    id: "palas_longitud",
    name: "brazada con palas",
    aka: ["palas", "paletas", "paddles", "brazada con paletas"],
    carencias: ["deslizamiento", "agarre_codo_caido"],
    focus: "alargar la brazada notando toda la superficie de apoyo",
    cues: ["palas pequeñas, no grandes", "frecuencia baja a propósito", "si la pala patina, has perdido el codo"],
    equipment: ["palas"],
    mode: "brazada",
    stroke: "crol",
    repHintM: 50,
    zoneMax: "Z2",
    why: "las palas casi duplican la superficie de tracción y bajan la frecuencia subiendo la longitud de brazada, pero concentran el estrés en hombro y dorsal: dosis corta y con adaptación previa",
    ragAnchor: "Palas y Paletas de Natación: Sobrecarga de la Eficiencia Propulsiva",
  },

  /* ── Entrada de la mano / recobro ───────────────────────────────────────── */
  {
    id: "arrastre_dedos",
    name: "arrastre de dedos",
    aka: ["fingertip drag", "roce de dedos", "arrastre de yemas"],
    carencias: ["entrada_mano"],
    focus: "recobro con el codo alto y la mano relajada",
    cues: ["las yemas rozan el agua todo el recobro", "codo por encima de la mano", "mano floja, sin tensión"],
    equipment: [],
    mode: "tecnica",
    stroke: "crol",
    repHintM: 25,
    zoneMax: "Z2",
    why: "obliga al codo a ir por delante en el recobro, que es lo que coloca la mano para entrar en su carril en vez de cruzada",
  },
  {
    id: "cremallera",
    name: "cremallera",
    aka: ["zip up", "zip-up", "subir la cremallera"],
    carencias: ["entrada_mano", "rolido_cadera"],
    focus: "recobro pegado al cuerpo con el giro acompañando",
    cues: ["el pulgar sube rozando el costado", "como si te subieras una cremallera", "la cadera gira mientras sube la mano"],
    equipment: [],
    mode: "tecnica",
    stroke: "crol",
    repHintM: 25,
    zoneMax: "Z2",
    why: "ata el recobro al rolido: si la cadera no gira, el pulgar no puede subir por el costado y el error se hace evidente",
  },
  {
    id: "entrada_pausada",
    name: "entrada con pausa delante",
    aka: ["front quadrant", "pausa delante", "cuadrante frontal"],
    carencias: ["entrada_mano", "deslizamiento"],
    focus: "entrar en el carril del hombro y esperar ahí",
    cues: ["la mano entra a la anchura del hombro", "se estira DEBAJO del agua, no encima", "espera a que llegue la otra al frente"],
    equipment: [],
    mode: "tecnica",
    stroke: "crol",
    repHintM: 50,
    zoneMax: "Z2",
    why: "corrige el cruce de la línea media en el momento exacto en que ocurre —la entrada—, que es antes de que el cuerpo empiece a serpentear",
  },
];

/** Índice por id, para lookups baratos. */
const DRILL_BY_ID = new Map(SWIM_DRILL_REPERTOIRE.map((d) => [d.id, d]));

export function drillById(id: string): SwimDrill | undefined {
  return DRILL_BY_ID.get(id);
}

/* -------------------------------------------------------------------------- */
/* Selección                                                                   */
/* -------------------------------------------------------------------------- */

export interface DrillPickOptions {
  /** Material disponible. Un drill cuyo material obligatorio falte se descarta. */
  equipmentAvailable?: readonly SwimEquipment[];
  /** Cuántos ejercicios como mucho. Default 3. */
  count?: number;
  /** Rotación del punto de entrada, para que dos peticiones iguales varíen. Manda sobre `seed`. */
  rng?: () => number;
  /**
   * Semilla de la rotación: con la misma semilla, la misma elección (tests y
   * reproducibilidad). Sin `rng` ni `seed`, la rotación es `Math.random`
   * (comportamiento histórico).
   */
  seed?: number | string;
  /**
   * MEMORIA: ids de ejercicios usados hace poco (en la conversación, en la
   * sesión anterior…). Se evitan mientras la carencia tenga otros; si una
   * carencia solo tiene ejercicios ya usados, se repite antes que dejarla sin
   * atender — la carencia manda sobre la variedad.
   */
  avoidIds?: readonly string[];
}

/** Hash FNV-1a de 32 bits: semilla estable a partir de un número o un texto. */
export function seedHash(seed: number | string): number {
  const text = String(seed);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** PRNG determinista (mulberry32) sembrado con `seedHash`. */
export function seededRng(seed: number | string): () => number {
  let a = seedHash(seed);
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Ejercicios del repertorio que atacan una carencia. */
export function drillsForCarencia(code: SwimCarenciaCode): SwimDrill[] {
  return SWIM_DRILL_REPERTOIRE.filter((d) => d.carencias.includes(code));
}

/**
 * ¿Se puede hacer este ejercicio con el material que hay? Los que tienen
 * `equipmentOptional` sí (el material ayuda pero no es la condición).
 */
export function drillIsAvailable(
  drill: SwimDrill,
  equipmentAvailable?: readonly SwimEquipment[],
): boolean {
  if (drill.equipment.length === 0) return true;
  if (drill.equipmentOptional) return true;
  // Sin lista de material declarada asumimos piscina equipada: filtrar aquí
  // dejaría al coach sin la mitad del repertorio por no haber rellenado un campo.
  if (!equipmentAvailable || equipmentAvailable.length === 0) return true;
  return drill.equipment.every((e) => equipmentAvailable.includes(e));
}

/**
 * Elige los ejercicios del bloque. Rota el punto de entrada con `rng` (o con
 * `seed`, determinista) para que dos peticiones seguidas por la misma carencia
 * no devuelvan siempre los mismos —el coach quiere variedad real, igual que en
 * los calentamientos—, evita los usados hace poco (`avoidIds`) y respeta el
 * material disponible.
 *
 * Si hay varias carencias detectadas, entran ejercicios de todas empezando por
 * la dominante: un atleta al que se le cae el codo Y respira mal necesita las
 * dos cosas, no dos bloques.
 */
export function pickDrills(
  carencias: readonly SwimCarenciaCode[],
  opts: DrillPickOptions = {},
): SwimDrill[] {
  const count = Math.max(1, Math.min(5, opts.count ?? 3));
  const rng = opts.rng ?? (opts.seed !== undefined ? seededRng(opts.seed) : Math.random);
  const avoid = new Set(opts.avoidIds ?? []);
  const picked: SwimDrill[] = [];
  const seen = new Set<string>();

  // Sin carencia reconocida: bloque transversal con lo que arregla más cosas a
  // la vez (posición → agarre → rolido). Es el orden en que un entrenador
  // ataca una brazada que no ha visto nunca.
  const codes: readonly SwimCarenciaCode[] =
    carencias.length > 0 ? carencias : ["posicion_cuerpo", "agarre_codo_caido", "rolido_cadera"];

  // Reparto round-robin: primero uno de cada carencia (la dominante manda), y
  // solo después se rellena. Así una segunda carencia nunca se queda fuera.
  let round = 0;
  while (picked.length < count && round < 6) {
    let addedThisRound = false;
    for (const code of codes) {
      if (picked.length >= count) break;
      const available = drillsForCarencia(code).filter(
        (d) => !seen.has(d.id) && drillIsAvailable(d, opts.equipmentAvailable),
      );
      // Memoria: primero los NO usados hace poco; los usados solo si no queda otro.
      const fresh = available.filter((d) => !avoid.has(d.id));
      const pool = fresh.length > 0 ? fresh : available;
      if (pool.length === 0) continue;
      const offset = Math.floor(rng() * pool.length) % pool.length;
      const drill = pool[(offset + round) % pool.length];
      if (seen.has(drill.id)) continue;
      seen.add(drill.id);
      picked.push(drill);
      addedThisRound = true;
    }
    if (!addedThisRound) break;
    round += 1;
  }

  return picked;
}

/** La nota con la que un ejercicio del repertorio entra en un segmento: nombre exacto + foco. */
export function drillNote(drill: SwimDrill): string {
  return `${drill.name} — ${drill.focus}`;
}

/* ========================================================================== */
/* Verificación: que no se inventen ejercicios                                 */
/* ========================================================================== */

/** Todos los nombres aceptables (nombre + sinónimos) de un ejercicio. */
export function drillAliases(drill: SwimDrill): string[] {
  return [drill.name, ...drill.aka].map(normalizeForMatch);
}

/** Apariciones de `alias` en `hay` como palabra(s) completa(s): [inicio, fin). */
function aliasSpans(hay: string, alias: string): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  if (!alias) return out;
  const isWordChar = (ch: string | undefined) => !!ch && /[a-z0-9]/.test(ch);
  let from = 0;
  while (from <= hay.length - alias.length) {
    const at = hay.indexOf(alias, from);
    if (at === -1) break;
    const end = at + alias.length;
    if (!isWordChar(hay[at - 1]) && !isWordChar(hay[end])) out.push([at, end]);
    from = at + 1;
  }
  return out;
}

/**
 * Ejercicios del repertorio nombrados en un texto. La verificación que impide
 * que el modelo cuele un drill inventado: si escribe "6x50 técnica de
 * hipopresivos acuáticos", esto devuelve vacío y el motor lo trata como
 * violación.
 *
 * Dos reglas para que una coincidencia IDENTIFIQUE y no solo sugiera:
 *  · palabra completa: «pm» no muerde en «pmd», «tabla» no en «tablas» de
 *    otra cosa (antes era subcadena pura).
 *  · gana la coincidencia más larga: en «rolido con snorkel» el «snorkel»
 *    que lleva dentro NO cuenta además como «técnica con snorkel», y en
 *    «punto muerto doble» el «punto muerto» no cuenta como catch-up (el
 *    punto muerto doble es SU ejercicio propio, `punto_muerto_doble`).
 */
export function matchDrillsInText(text: string | null | undefined): SwimDrill[] {
  const hay = normalizeForMatch(text ?? "");
  if (!hay) return [];
  const spans: Array<{ id: string; start: number; end: number }> = [];
  for (const drill of SWIM_DRILL_REPERTOIRE) {
    for (const alias of drillAliases(drill)) {
      for (const [start, end] of aliasSpans(hay, alias)) spans.push({ id: drill.id, start, end });
    }
  }
  const survives = (s: { id: string; start: number; end: number }) =>
    !spans.some(
      (o) => o.id !== s.id && o.start <= s.start && o.end >= s.end && o.end - o.start > s.end - s.start,
    );
  const ids = new Set(spans.filter(survives).map((s) => s.id));
  return SWIM_DRILL_REPERTOIRE.filter((d) => ids.has(d.id));
}

/**
 * Palabras que un modelo perezoso usa para fingir un bloque de técnica sin
 * nombrar nada: "4x50 técnica", "drills variados", "ejercicios de brazada".
 * Es literalmente lo que el coach dijo que NO quería.
 */
const VAGUE_TECHNIQUE_WORDS = [
  "tecnica variada",
  "tecnica libre",
  "drills variados",
  "ejercicios variados",
  "ejercicios de tecnica",
  "trabajo tecnico",
];

/**
 * ¿Esta nota nombra un ejercicio de verdad? Se acepta si menciona un drill del
 * repertorio; se rechaza si es una vaguedad o si está vacía.
 */
export function noteNamesADrill(note: string | null | undefined): boolean {
  const n = normalizeForMatch(note ?? "");
  if (!n) return false;
  if (matchDrillsInText(n).length > 0) return true;
  return !VAGUE_TECHNIQUE_WORDS.some((w) => n.includes(w));
}

/* ========================================================================== */
/* Metros: de una duración a un metraje                                        */
/* ========================================================================== */

/**
 * Ritmo de referencia (s/100 m) para trabajo TÉCNICO, incluido el descanso
 * entre repeticiones. No es el ritmo de nado del atleta: la técnica va lenta a
 * propósito y con pausas para el cue. Se usa SOLO para convertir una duración
 * que el coach ha dicho en metros, y el resultado se avisa por warning — nunca
 * se presenta como si el coach hubiera dicho los metros.
 */
export function techniquePaceSecPer100(levelN: number): number {
  const n = Math.max(1, Math.min(10, Math.round(levelN)));
  return 170 - (n - 1) * 6; // N1 170" … N10 116" por 100 m
}

/** Convierte minutos de técnica en metros, redondeados a la piscina. */
export function metersFromDuration(
  durationMin: number,
  levelN: number,
  poolLengthM: number,
): number {
  const pace = techniquePaceSecPer100(levelN);
  const raw = (durationMin * 60 * 100) / pace;
  const pool = poolLengthM === 50 ? 50 : 25;
  return Math.max(pool, Math.round(raw / pool) * pool);
}

/** Pregunta que el agente le hace al coach cuando no dijo ni metros ni tiempo. */
export function missingTechniqueMetersQuestion(carenciaLabel: string | null): string {
  const foco = carenciaLabel ? ` para trabajar ${carenciaLabel.toLowerCase()}` : "";
  return `¿De cuántos metros quieres el bloque de técnica${foco}? (o dime los minutos y lo calculo)`;
}
