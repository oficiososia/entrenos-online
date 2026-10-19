/**
 * catalog.ts — El CATALOGO de ejercicios de fuerza para triatlon.
 *
 * El hueco que cierra (verificado en BD el 2026-08-07 antes de escribirlo):
 * `workout_blocks` con `discipline_id = 4` (gimnasio) = 0 filas, `workouts` de
 * gimnasio = 0 filas, y las 149 asignaciones de fuerza que existen tienen solo
 * 3 textos distintos — los peldanos de `strengthDoseForStep`. NO habia ni un
 * nombre de ejercicio en toda la base de datos: el atleta veia una tarjeta
 * titulada "Entreno" que ponia `4 x 5 (10) ~80% 1RM. R:2m30` y nada mas.
 *
 * Este catalogo NO sale de un dataset externo: se deriva de
 * `docs/metodologias/fuerza-resistencia.md`, que es la doctrina del entrenador
 * ya ingestada al RAG. Criterio de inclusion (§ "Especificidad por deporte"):
 *
 *   1. Tren inferior primero — sirve a bici y carrera, "muy rentable por unidad
 *      de tiempo" (evidencia moderada y favorable en triatlon).
 *   2. Pliometria para carrera — el metodo COMBINADO (pesado + pliometria) es el
 *      mejor para economia (~2-8%).
 *   3. Core y cadena posterior — transversal, sostiene la posicion en las tres.
 *   4. Seco de natacion al final — evidencia mas debil en fondo, prioridad menor.
 *   5. FUERA todo lo de hipertrofia o aislamiento estetico: la metodologia lo
 *      prohibe explicitamente ("no buscar hipertrofia/fallo muscular
 *      sistematico").
 *
 * Catalogo AMPLIO, prescripcion ESTRECHA (decision del entrenador, 2026-08-07):
 * tener un P3 aqui no significa prescribirlo. El motor tira de P1 y P2; los P3
 * quedan disponibles para edicion manual y para atletas con limitaciones.
 *
 * Puro (sin BD, sin LLM, determinista) — se siembra en `strength_exercises`
 * desde aqui, que es la unica fuente de verdad.
 *
 * ORTOGRAFIA (2026-08-26): los `name` y los `note` VAN A PANTALLA tal cual —
 * a la tabla del entrenador en Biblioteca > Gimnasio y a la ficha del atleta.
 * Por eso llevan tildes, aunque el resto de comentarios de este fichero no las
 * lleve: los comentarios los lee un programador y esos dos campos los lee el
 * coach. Se corrigieron 11 nombres y 17 avisos, solo tildes y enes — ni una
 * palabra distinta.
 *
 * La BASE YA LOS TIENE CON TILDE. La correccion se aplico el 2026-08-27 como
 * `supabase/migrations/20260827154224_gimnasio_ortografia.sql`; comprobado
 * contra remoto el 2026-08-29 con las guardas de la propia migracion: 23 filas
 * con el valor nuevo, 0 con el viejo. Aqui ponia que la base los tenia sin
 * tilde y que la migracion «NO se ha aplicado» — las dos cosas eran falsas, y
 * el nombre de fichero que se citaba ya no existe.
 *
 * El contador de divergencia de la pantalla (Biblioteca > Gimnasio) se calcula
 * VIVO contra la base, asi que hoy sale a cero y el aviso no aparece. Lo que
 * sigue mal esta en `components/library/gym-catalog-view.tsx`: el texto de
 * «Ver cuales» lleva escrito a mano que la migracion no se ha aplicado, asi
 * que en cuanto haya UNA divergencia cualquiera —basta con que el coach edite
 * un texto desde la pantalla— vuelve a mandarle aplicar un fichero muerto.
 */

/**
 * Patron de movimiento. Es el eje por el que se compone una sesion: se elige UN
 * ejercicio por patron, no varios del mismo (dos sentadillas en la misma sesion
 * es volumen redundante, no estimulo distinto).
 */
export const STRENGTH_PATTERNS = [
  "rodilla_dominante",
  "cadera_dominante",
  "tobillo",
  "pliometria",
  "empuje",
  "traccion",
  "core",
  "natacion_seco",
] as const;

export type StrengthPattern = (typeof STRENGTH_PATTERNS)[number];

/**
 * Prioridad en el plan de triatlon.
 *   P1 — nucleo: lo que la doctrina nombra explicitamente.
 *   P2 — complemento habitual.
 *   P3 — accesorio/opcional; el motor no lo prescribe solo.
 */
export type StrengthPriority = 1 | 2 | 3;

/**
 * REGIMEN de prescripcion — cuatro, excluyentes. La decision de modelo mas
 * importante del catalogo: dentro de una sesion la sentadilla va al 85% y la
 * plancha no va a ningun %. Forzar un %1RM en todo obligaria a mentir en los
 * accesorios.
 *
 *   carga     — series x reps x %1RM x descanso. El unico con `pct_1rm`.
 *   reps      — series x reps con peso corporal, sin carga externa medible.
 *   tiempo    — series x segundos (isometricos).
 *   contactos — pliometria: series x saltos, por altura e intencion, sin %.
 *
 * Mismo criterio que `planned_tss: null` en assign-strength-sessions.ts:241-245:
 * "sin %" y "0%" no son lo mismo para un entrenador.
 */
export const STRENGTH_REGIMENS = ["carga", "reps", "tiempo", "contactos"] as const;

export type StrengthRegimen = (typeof STRENGTH_REGIMENS)[number];

/**
 * Fase de fuerza (`docs/metodologias/fuerza-resistencia.md`, tabla de fases).
 * Distinta de `MotorPhase`: varias fases del plan mapean a la misma fase de
 * fuerza. El mapeo vive en `session-plan.ts`.
 */
export const STRENGTH_PHASES = ["aa", "mxs", "conversion", "mantenimiento"] as const;

export type StrengthPhase = (typeof STRENGTH_PHASES)[number];

/**
 * Etiquetas de coach para `STRENGTH_PHASES`. Términos ya usados en los
 * comentarios de este fichero ("fuerza maxima" línea ~168, "adaptacion
 * anatomica" en la nota de sentadilla goblet) — no son vocabulario nuevo,
 * solo la primera vez que se muestran en una pantalla.
 */
export const STRENGTH_PHASE_LABELS: Record<StrengthPhase, string> = {
  aa: "Adaptación anatómica",
  mxs: "Fuerza máxima",
  conversion: "Conversión",
  mantenimiento: "Mantenimiento",
};

/**
 * Material necesario. Vocabulario controlado y deliberadamente GRUESO: es el
 * que habra que espejar en la ficha del atleta, donde hoy `EQUIPMENT_FLAGS`
 * (lib/athletes/injuries.ts:183-194) no tiene NINGUN material de gimnasio.
 * Sin saber si el atleta tiene barra o solo mancuernas, el motor no puede
 * elegir entre sentadilla trasera y goblet.
 */
export const STRENGTH_EQUIPMENT = [
  "ninguno",
  "barra",
  "mancuernas",
  "maquina",
  "polea",
  "gomas",
  "cajon",
  "comba",
  "barra_fija",
  "rueda",
] as const;

export type StrengthEquipment = (typeof STRENGTH_EQUIPMENT)[number];

/**
 * Etiquetas de coach para `STRENGTH_PATTERNS` — usadas por la pantalla
 * Biblioteca > Gimnasio (components/library/gym-catalog-view.tsx) para
 * mostrar el patrón de cada ejercicio del catálogo. No existían antes de esa
 * pantalla (el motor solo comparaba codes, nunca los mostraba).
 */
export const STRENGTH_PATTERN_LABELS: Record<StrengthPattern, string> = {
  rodilla_dominante: "Rodilla dominante",
  cadera_dominante: "Cadera dominante",
  tobillo: "Tobillo",
  pliometria: "Pliometría",
  empuje: "Empuje",
  traccion: "Tracción",
  core: "Core",
  natacion_seco: "Natación en seco",
};

/**
 * Etiquetas de coach para `STRENGTH_REGIMENS`. El régimen es del EJERCICIO
 * (esta tabla), no de la prescripción — ver el comentario de `regimen` más
 * arriba. Mismo vocabulario que ya usa `strength-actions.ts` en sus mensajes
 * de validación, solo que ahí es texto libre y aquí es un lookup reusable.
 */
export const STRENGTH_REGIMEN_LABELS: Record<StrengthRegimen, string> = {
  carga: "Carga (%1RM)",
  reps: "Repeticiones",
  tiempo: "Tiempo",
  contactos: "Contactos (pliometría)",
};

export interface StrengthExercise {
  /** Identificador estable. Es la clave del seed: NO renombrar. */
  code: string;
  /** Nombre en el idioma del entrenador. */
  name: string;
  pattern: StrengthPattern;
  priority: StrengthPriority;
  equipment: StrengthEquipment;
  regimen: StrengthRegimen;
  /**
   * Fases en las que este ejercicio tiene sentido. Un ejercicio ausente de una
   * fase NO se prescribe en ella — p.ej. el peso muerto no entra en conversion
   * (no se convierte a potencia un movimiento con esa carga excentrica).
   */
  phases: readonly StrengthPhase[];
  /** Aviso de ejecucion del entrenador. Solo cuando aporta algo. */
  note?: string;
  /**
   * Otros nombres con los que el entrenador lo escribe (su TrainingPeaks:
   * «Dorsal remo», «paso profundo», «Sentadillas»…). Solo TS: sirven para
   * reconocer su texto (`strengthExerciseByName`), no van a la base.
   */
  aliases?: readonly string[];
  /**
   * Id de la ficha en ExerciseDB (AscendAPI), para enlazar su GIF y su ficha.
   * OPCIONAL: solo lo llevan los ejercicios con equivalente fiel (35 de 50);
   * el resto queda sin enlace a proposito. NO sustituye al ejercicio ni a su
   * nombre: los del entrenador mandan, esto solo apunta fuera. Las URLs y la
   * licencia viven en `exercisedb.ts`. Sin columna en la base todavia.
   */
  externalRef?: string;
}

/**
 * El catalogo: 50 ejercicios (10 P1, 21 P2, 19 P3). Los 11 anadidos el
 * 2026-10-18 (y los nombres «Sentadilla», «Press de banca», «Press de hombro»,
 * «Dominadas», «Remo dorsal», «Pasos profundos») salen del corpus de
 * TrainingPeaks del entrenador: son los que el manda de verdad, con SU nombre.
 * En la base entran con `20261018200000_gimnasio_ejercicios_del_entrenador.sql`.
 *
 * Aviso de granularidad: las FASES de cada ejercicio son interpretacion de la
 * doctrina, no medicion — el historico del entrenador no registra que ejercicio
 * hizo en cada fase (solo la dosis: `4 x 5 (10) ~80% 1RM`). Es lo que el
 * entrenador revisa.
 */
export const STRENGTH_CATALOG: readonly StrengthExercise[] = [
  // -------------------------------------------------------------------------
  // RODILLA DOMINANTE — el motor de bici y carrera (P1 por doctrina:
  // "prioriza fuerza maxima de tren inferior (sentadilla/prensa)").
  // -------------------------------------------------------------------------
  {
    code: "sentadilla_trasera",
    externalRef: "qXTaZnJ",
    name: "Sentadilla",
    aliases: ["Sentadilla trasera", "Sentadillas"],
    pattern: "rodilla_dominante",
    priority: 1,
    equipment: "barra",
    regimen: "carga",
    phases: ["aa", "mxs", "conversion", "mantenimiento"],
    note: "El movimiento principal del plan. Profundidad hasta paralelo o algo más, sin perder la curva lumbar.",
  },
  {
    code: "prensa_piernas",
    externalRef: "2Qh2J1e",
    name: "Prensa de piernas",
    pattern: "rodilla_dominante",
    priority: 1,
    equipment: "maquina",
    regimen: "carga",
    phases: ["aa", "mxs", "conversion", "mantenimiento"],
    note: "Alternativa a la sentadilla cuando no hay barra o hay historial lumbar.",
  },
  {
    code: "sentadilla_goblet",
    externalRef: "yn8yg1r",
    name: "Sentadilla goblet",
    pattern: "rodilla_dominante",
    priority: 2,
    equipment: "mancuernas",
    regimen: "carga",
    phases: ["aa"],
    note: "Enseña el patrón antes de cargarlo. Solo adaptación anatómica.",
  },
  {
    code: "sentadilla_frontal",
    externalRef: "zG0zs85",
    name: "Sentadilla frontal",
    pattern: "rodilla_dominante",
    priority: 2,
    equipment: "barra",
    regimen: "carga",
    phases: ["aa", "mxs", "conversion", "mantenimiento"],
  },
  {
    code: "sentadilla_bulgara",
    externalRef: "qx4fgX7",
    name: "Sentadilla búlgara",
    pattern: "rodilla_dominante",
    priority: 2,
    equipment: "mancuernas",
    regimen: "carga",
    phases: ["aa", "mxs", "conversion", "mantenimiento"],
    note: "Unilateral: corrige asimetrías que la sentadilla bilateral esconde.",
  },
  {
    code: "zancada_caminando",
    externalRef: "IZVHb27",
    name: "Pasos profundos",
    aliases: ["Paso profundo", "Zancada caminando", "Zancada trasera", "Zancadas"],
    pattern: "rodilla_dominante",
    priority: 2,
    equipment: "mancuernas",
    regimen: "carga",
    // mxs y mantenimiento desde 2026-10-18: en su historico los pasos
    // profundos alternan con la sentadilla en sesiones al 65-80 %.
    phases: ["aa", "mxs", "conversion", "mantenimiento"],
    note: "Caminando hacia delante, paso largo y rodilla de atrás casi al suelo.",
  },
  {
    code: "zancada_trasera_kb_cabeza",
    name: "Zancada trasera con kettlebell sobre la cabeza",
    aliases: ["Zancada trasera con kettlebell encima de la cabeza"],
    pattern: "rodilla_dominante",
    priority: 2,
    equipment: "mancuernas",
    regimen: "reps",
    phases: ["conversion", "mantenimiento"],
    note: "Kettlebell bloqueada con el brazo estirado: estabilidad de hombro y tronco en cada zancada.",
  },
  {
    code: "sentadilla_sin_carga",
    externalRef: "6YUfHPL",
    name: "Sentadilla sin carga",
    aliases: ["Sentadilla con peso corporal"],
    pattern: "rodilla_dominante",
    priority: 3,
    equipment: "ninguno",
    regimen: "reps",
    phases: ["aa", "mxs", "conversion", "mantenimiento"],
    note: "La de las autocargas: sin material, a ritmo.",
  },
  {
    code: "step_up_cajon",
    externalRef: "aXtJhlg",
    name: "Step-up al cajón",
    pattern: "rodilla_dominante",
    priority: 3,
    equipment: "mancuernas",
    regimen: "carga",
    phases: ["aa", "conversion"],
  },

  // -------------------------------------------------------------------------
  // CADERA DOMINANTE — cadena posterior. Protege isquios y lumbar, que es donde
  // se lesiona el corredor de fondo.
  // -------------------------------------------------------------------------
  {
    code: "peso_muerto",
    externalRef: "ila4NZS",
    name: "Peso muerto",
    aliases: ["Pesos muertos"],
    pattern: "cadera_dominante",
    priority: 1,
    equipment: "barra",
    regimen: "carga",
    phases: ["aa", "mxs", "mantenimiento"],
    note: "Fuera de conversión: la carga excéntrica no se convierte a potencia sin coste de fatiga.",
  },
  {
    code: "peso_muerto_rumano",
    externalRef: "o6LqKKP",
    name: "Peso muerto rumano",
    pattern: "cadera_dominante",
    priority: 1,
    equipment: "barra",
    regimen: "carga",
    phases: ["aa", "mxs", "mantenimiento"],
    note: "Recorrido corto, tensión en isquios. El más rentable de la cadena posterior para el corredor.",
  },
  {
    code: "hip_thrust",
    externalRef: "qg2PGl6",
    name: "Hip thrust",
    aliases: ["Empuje de cadera"],
    pattern: "cadera_dominante",
    priority: 1,
    equipment: "barra",
    regimen: "carga",
    phases: ["aa", "mxs", "conversion", "mantenimiento"],
    note: "Extensión de cadera con poca carga lumbar: entra bien en semanas de mucho volumen aeróbico.",
  },
  {
    // Tiron olimpico: el ejercicio que mas repite en su historico (32 de 83
    // sesiones). Va con la cadera porque es una extension de cadera explosiva;
    // detras de los otros P1 para no cambiar lo que elige el motor por patron.
    code: "cargada",
    externalRef: "SiWCcTN",
    name: "Cargada",
    aliases: ["Cargada de potencia", "Power clean"],
    pattern: "cadera_dominante",
    priority: 1,
    equipment: "barra",
    regimen: "carga",
    phases: ["aa", "mxs", "conversion", "mantenimiento"],
    note: "Extensión explosiva de cadera y recepción en cuarto de sentadilla. La técnica manda sobre la carga.",
  },
  {
    code: "peso_muerto_una_pierna",
    externalRef: "gKozT8X",
    name: "Peso muerto a una pierna",
    pattern: "cadera_dominante",
    priority: 2,
    equipment: "mancuernas",
    regimen: "carga",
    phases: ["aa", "mxs", "mantenimiento"],
  },
  {
    code: "puente_gluteo",
    externalRef: "u0cNiij",
    name: "Puente de glúteo",
    pattern: "cadera_dominante",
    priority: 3,
    equipment: "ninguno",
    regimen: "reps",
    phases: ["aa"],
  },
  {
    code: "curl_femoral_nordico",
    name: "Curl femoral nórdico",
    pattern: "cadera_dominante",
    priority: 3,
    equipment: "ninguno",
    regimen: "reps",
    phases: ["aa", "mxs", "mantenimiento"],
    note: "Excéntrico puro de isquios. Muy exigente: empezar con recorrido asistido.",
  },

  // -------------------------------------------------------------------------
  // TOBILLO Y PIE — rigidez musculo-tendinosa, que es la VIA por la que la
  // fuerza mejora la economia ("adaptaciones neuromusculares y de rigidez
  // musculo-tendinosa, no metabolicas").
  // -------------------------------------------------------------------------
  {
    code: "elevacion_talones_pie",
    externalRef: "8ozhUIZ",
    name: "Elevación de talones de pie",
    pattern: "tobillo",
    priority: 2,
    equipment: "barra",
    regimen: "carga",
    phases: ["aa", "mxs", "conversion", "mantenimiento"],
    note: "Gemelo con rodilla extendida. Recorrido completo, pausa abajo.",
  },
  {
    code: "elevacion_talones_sentado",
    externalRef: "bOOdeyc",
    name: "Elevación de talones sentado",
    pattern: "tobillo",
    priority: 3,
    equipment: "maquina",
    regimen: "carga",
    phases: ["aa", "mxs"],
    note: "Con rodilla flexionada entra el sóleo, que es el que sostiene la zancada de fondo.",
  },
  {
    code: "elevacion_talones_una_pierna",
    externalRef: "1kB3Wmk",
    name: "Elevación de talones a una pierna",
    pattern: "tobillo",
    priority: 3,
    equipment: "mancuernas",
    regimen: "carga",
    phases: ["aa"],
  },

  // -------------------------------------------------------------------------
  // PLIOMETRIA — regimen `contactos`, sin %1RM. P1 en carrera: el metodo
  // combinado (pesado + pliometria) es el mejor para economia.
  //
  // AVISO DE DOCTRINA: drop jumps y multisaltos son la mayor carga excentrica
  // del catalogo. No deberian caer pegados a un largo de carrera duro — lo
  // aplica la regla de interferencia que ya tiene `placeStrengthSessions`.
  // -------------------------------------------------------------------------
  {
    code: "salto_cajon",
    name: "Salto al cajón",
    pattern: "pliometria",
    priority: 1,
    equipment: "cajon",
    regimen: "contactos",
    phases: ["aa", "conversion", "mantenimiento"],
    note: "Subir saltando y BAJAR andando: la caída es la que acumula daño excéntrico.",
  },
  {
    code: "cmj",
    name: "Salto con contramovimiento (CMJ)",
    pattern: "pliometria",
    priority: 1,
    equipment: "ninguno",
    regimen: "contactos",
    phases: ["aa", "conversion", "mantenimiento"],
    note: "Sin material. Máxima intención en cada salto; si baja la altura, se corta la serie.",
  },
  {
    code: "multisaltos_horizontales",
    name: "Multisaltos horizontales",
    pattern: "pliometria",
    priority: 2,
    equipment: "ninguno",
    regimen: "contactos",
    phases: ["conversion"],
  },
  {
    code: "drop_jump",
    name: "Drop jump",
    pattern: "pliometria",
    priority: 2,
    equipment: "cajon",
    regimen: "contactos",
    phases: ["conversion"],
    note: "Solo con base pliométrica previa. Contacto con el suelo lo más corto posible.",
  },
  {
    code: "salto_comba",
    externalRef: "e1e76I2",
    name: "Salto a la comba",
    pattern: "pliometria",
    priority: 2,
    equipment: "comba",
    regimen: "contactos",
    phases: ["aa", "conversion"],
    note: "La entrada más barata a la pliometría: rigidez de tobillo con carga baja.",
  },
  {
    code: "saltos_longitud_max",
    externalRef: "uZKq7lo",
    name: "Saltos de longitud máxima",
    aliases: ["Saltos máxima longitud", "Salto de longitud"],
    pattern: "pliometria",
    priority: 2,
    equipment: "ninguno",
    regimen: "contactos",
    phases: ["aa", "conversion", "mantenimiento"],
    note: "Máxima intención en cada salto, de 2 en 2 (4 × 2 por serie), con recuperación completa.",
  },
  {
    code: "skipping_alto",
    name: "Skipping alto",
    pattern: "pliometria",
    priority: 3,
    equipment: "ninguno",
    regimen: "contactos",
    phases: ["aa", "conversion"],
  },

  // -------------------------------------------------------------------------
  // EMPUJE — postura en bici y traccion de nado. P2: util, pero nunca antes que
  // el tren inferior si hay que recortar.
  // -------------------------------------------------------------------------
  {
    code: "press_banca",
    externalRef: "EIeI8Vf",
    name: "Press de banca",
    aliases: ["Press banca"],
    pattern: "empuje",
    priority: 2,
    equipment: "barra",
    regimen: "carga",
    phases: ["aa", "mxs", "conversion", "mantenimiento"],
  },
  {
    code: "press_militar",
    externalRef: "kTbSH9h",
    name: "Press de hombro",
    aliases: ["Press militar", "Press hombro"],
    pattern: "empuje",
    priority: 2,
    equipment: "barra",
    regimen: "carga",
    // conversion desde 2026-10-18: va en todas sus sesiones de circuito.
    phases: ["aa", "mxs", "conversion", "mantenimiento"],
  },
  {
    code: "press_banca_velocidad",
    externalRef: "EIeI8Vf",
    name: "Press de banca a máxima velocidad",
    aliases: ["Press banca buscando máxima velocidad en la subida"],
    pattern: "empuje",
    priority: 2,
    equipment: "barra",
    regimen: "carga",
    phases: ["conversion", "mantenimiento"],
    note: "Carga moderada (en su histórico, 50 kg): lo que manda es la velocidad de la subida.",
  },
  {
    code: "flexiones",
    externalRef: "I4hDWkc",
    name: "Flexiones",
    aliases: ["Flexiones con rodillas"],
    pattern: "empuje",
    priority: 3,
    equipment: "ninguno",
    regimen: "reps",
    phases: ["aa"],
  },
  {
    code: "press_mancuernas",
    name: "Press con mancuernas",
    pattern: "empuje",
    priority: 3,
    equipment: "mancuernas",
    regimen: "carga",
    phases: ["aa", "mxs"],
  },

  // -------------------------------------------------------------------------
  // TRACCION — equilibra el empuje y es la base del nado.
  // -------------------------------------------------------------------------
  {
    code: "dominada",
    externalRef: "Qqi7bko",
    name: "Dominadas",
    aliases: ["Dominada", "Dominadas lastradas", "Dominada lastrada"],
    pattern: "traccion",
    priority: 2,
    equipment: "barra_fija",
    regimen: "reps",
    phases: ["aa", "mxs", "conversion", "mantenimiento"],
    note: "En fuerza máxima y mantenimiento se LASTRA; ahí el %1RM se calcula sobre peso corporal + lastre.",
  },
  {
    code: "remo_barra",
    externalRef: "eZyBC3j",
    name: "Remo dorsal",
    aliases: ["Remo con barra", "Dorsal remo"],
    pattern: "traccion",
    priority: 2,
    equipment: "barra",
    regimen: "carga",
    phases: ["aa", "mxs", "conversion", "mantenimiento"],
  },
  {
    code: "dominada_asistida",
    externalRef: "5ipN0iE",
    name: "Dominadas asistidas",
    aliases: ["Dominada asistida"],
    pattern: "traccion",
    priority: 2,
    equipment: "barra_fija",
    regimen: "reps",
    phases: ["aa", "mxs", "mantenimiento"],
    note: "Con goma o máquina: el paso previo a la dominada completa.",
  },
  {
    code: "remo_mancuerna",
    externalRef: "C0MA9bC",
    name: "Remo con mancuerna",
    pattern: "traccion",
    priority: 3,
    equipment: "mancuernas",
    regimen: "carga",
    phases: ["aa", "mxs"],
  },
  {
    code: "remo_valla",
    externalRef: "1YUWDNZ",
    name: "Remo en valla",
    aliases: ["Remo dorsal agarrado a una valla"],
    pattern: "traccion",
    priority: 3,
    equipment: "ninguno",
    regimen: "reps",
    phases: ["aa", "mxs", "conversion", "mantenimiento"],
    note: "Agarrado a una valla horizontal, cuerpo en tabla: la tracción de las autocargas.",
  },
  {
    code: "jalon_pecho",
    externalRef: "eYnzaCm",
    name: "Jalón al pecho",
    pattern: "traccion",
    priority: 3,
    equipment: "polea",
    regimen: "carga",
    phases: ["aa", "mxs"],
  },

  // -------------------------------------------------------------------------
  // CORE — regimen `tiempo` o `reps`, nunca %1RM. Transversal a las tres
  // disciplinas: sostiene la posicion aero en bici y la pelvis en carrera.
  // -------------------------------------------------------------------------
  {
    code: "plancha_frontal",
    name: "Plancha frontal",
    pattern: "core",
    priority: 1,
    equipment: "ninguno",
    regimen: "tiempo",
    phases: ["aa", "mxs", "mantenimiento"],
    note: "Antiextensión. Glúteo apretado; si la lumbar cede, se corta la serie.",
  },
  {
    code: "plancha_lateral",
    externalRef: "RKjH6Lt",
    name: "Plancha lateral",
    pattern: "core",
    priority: 1,
    equipment: "ninguno",
    regimen: "tiempo",
    phases: ["aa", "mxs", "mantenimiento"],
    note: "Antiflexión lateral. La que sostiene la pelvis en la zancada.",
  },
  {
    code: "pallof_press",
    externalRef: "9pa4H5m",
    name: "Pallof press",
    pattern: "core",
    priority: 2,
    equipment: "polea",
    regimen: "tiempo",
    phases: ["aa", "mxs", "mantenimiento"],
    note: "Antirrotación. Con goma si no hay polea.",
  },
  {
    code: "dead_bug",
    externalRef: "iny3m5y",
    name: "Dead bug",
    pattern: "core",
    priority: 2,
    equipment: "ninguno",
    regimen: "reps",
    phases: ["aa"],
  },
  {
    code: "plancha_rodilla_codo",
    name: "Plancha con rodilla a codo",
    aliases: ["Planchas abdominales rodillas a codos alternos"],
    pattern: "core",
    priority: 2,
    equipment: "ninguno",
    regimen: "reps",
    phases: ["aa", "mxs", "conversion", "mantenimiento"],
    note: "Rodilla al codo contrario, alternando, sin que suba la cadera.",
  },
  {
    code: "circuito_core",
    name: "Circuito de core",
    aliases: ["Circuito CORE", "Core"],
    pattern: "core",
    priority: 2,
    equipment: "ninguno",
    regimen: "tiempo",
    phases: ["aa", "mxs", "conversion", "mantenimiento"],
  },
  {
    code: "rueda_abdominal",
    externalRef: "NAgVB3t",
    name: "Rueda abdominal",
    pattern: "core",
    priority: 3,
    equipment: "rueda",
    regimen: "reps",
    phases: ["aa", "mxs"],
  },
  {
    code: "bird_dog",
    name: "Bird dog",
    pattern: "core",
    priority: 3,
    equipment: "ninguno",
    regimen: "reps",
    phases: ["aa"],
  },

  // -------------------------------------------------------------------------
  // SECO DE NATACION — P3 POR DOCTRINA, no por descuido: "en fondo la fuerza en
  // seco aislada tiene evidencia mas debil. Para el triatleta-nadador, el seco
  // es de MENOR prioridad que bici/carrera."
  // -------------------------------------------------------------------------
  {
    code: "tiron_gomas_nado",
    name: "Tirón con gomas (nado)",
    pattern: "natacion_seco",
    priority: 3,
    equipment: "gomas",
    regimen: "reps",
    phases: ["aa", "conversion"],
    note: "Imita la fase propulsiva. Codo alto, sin dejar caer el hombro.",
  },
  {
    code: "pull_over_mancuerna",
    externalRef: "9XjtHvS",
    name: "Pull-over con mancuerna",
    pattern: "natacion_seco",
    priority: 3,
    equipment: "mancuernas",
    regimen: "carga",
    phases: ["aa"],
  },
  {
    code: "rotacion_externa_hombro",
    externalRef: "FWdVhcW",
    name: "Rotación externa de hombro",
    pattern: "natacion_seco",
    priority: 3,
    equipment: "gomas",
    regimen: "reps",
    phases: ["aa"],
    note: "Preventivo de manguito rotador. Carga mínima, control máximo.",
  },
  {
    code: "aperturas_hombro",
    name: "Aperturas de hombro",
    aliases: ["Aperturas de hombros"],
    pattern: "natacion_seco",
    priority: 3,
    equipment: "gomas",
    regimen: "reps",
    phases: ["aa", "conversion", "mantenimiento"],
  },
  {
    code: "gomas_prevencion_hombro",
    name: "Gomas de prevención de hombro",
    aliases: ["Gomas", "Prevención de hombros con gomas"],
    pattern: "natacion_seco",
    priority: 3,
    equipment: "gomas",
    regimen: "tiempo",
    phases: ["aa", "mxs", "conversion", "mantenimiento"],
    note: "10' antes de nadar, con goma ligera.",
  },
] as const;

/** Indice por code. El catalogo es pequeno y estable: se construye una vez. */
const BY_CODE = new Map(STRENGTH_CATALOG.map((e) => [e.code, e]));

/** Ejercicio por `code`, o `undefined` si no existe. */
export function strengthExerciseByCode(code: string): StrengthExercise | undefined {
  return BY_CODE.get(code);
}

/** Minusculas, sin tildes y con los espacios colapsados: «Press de Hombro» = «press de hombro». */
export function normalizeStrengthName(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

const BY_NAME = new Map<string, StrengthExercise>();
for (const e of STRENGTH_CATALOG) {
  for (const n of [e.name, ...(e.aliases ?? [])]) {
    const key = normalizeStrengthName(n);
    if (!BY_NAME.has(key)) BY_NAME.set(key, e);
  }
}

/**
 * Ejercicio por NOMBRE o ALIAS, tal y como lo escribe el entrenador
 * («Dorsal remo», «paso profundo», «Press de Hombro»). Ignora mayusculas,
 * tildes y espacios; `undefined` si no lo reconoce.
 */
export function strengthExerciseByName(name: string): StrengthExercise | undefined {
  return BY_NAME.get(normalizeStrengthName(name));
}

/**
 * Ejercicios que sirven a una fase, opcionalmente filtrados por material
 * disponible y prioridad maxima.
 *
 * `availableEquipment` ausente = sin restriccion de material (el motor no sabe
 * que tiene el atleta; hoy es SIEMPRE el caso porque `EQUIPMENT_FLAGS` no tiene
 * material de gimnasio). `ninguno` siempre esta disponible.
 */
export function strengthExercisesForPhase(
  phase: StrengthPhase,
  opts?: {
    availableEquipment?: readonly StrengthEquipment[];
    maxPriority?: StrengthPriority;
    pattern?: StrengthPattern;
  },
): StrengthExercise[] {
  const equip = opts?.availableEquipment;
  const maxPriority = opts?.maxPriority ?? 3;
  return STRENGTH_CATALOG.filter((e) => {
    if (!e.phases.includes(phase)) return false;
    if (e.priority > maxPriority) return false;
    if (opts?.pattern != null && e.pattern !== opts.pattern) return false;
    if (equip != null && e.equipment !== "ninguno" && !equip.includes(e.equipment)) return false;
    return true;
  });
}
