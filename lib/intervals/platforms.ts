/**
 * Catálogo de las plataformas que intervals.icu sabe enchufar. PURO (sin red,
 * sin BD).
 *
 * Por qué existe este fichero: publicar el plan en intervals.icu no lo pone en
 * el reloj de nadie por sí solo. intervals.icu es el CONCENTRADOR — el atleta
 * enlaza allí su Garmin Connect, su COROS o su Wahoo, y solo entonces el plan
 * baja al dispositivo. Sin esa segunda mitad, "Al reloj" es una promesa vacía:
 * el entreno se queda en un calendario que el atleta no mira.
 *
 * Su API expone el estado real de esos enchufes en
 * `GET /api/v1/athlete/{id}/connections`, que devuelve una bandera booleana por
 * plataforma (`garmin_training_connected`, `coros_connected`, …). No sale ni en
 * el hilo de la API ni en su cookbook —las dos guías que suele leer todo el
 * mundo— pero SÍ está en su OpenAPI (`https://intervals.icu/api/v1/docs`, modelo
 * `AthleteConnections`). Las 20 plataformas de abajo son exactamente las de ese
 * modelo, contrastadas además contra una llamada real el 21-ago-2026.
 *
 * Qué plataforma RECIBE el plan (`recibePlan`) sale de lo que ellos publican, y
 * se distingue de lo que no está confirmado a propósito: la interfaz no puede
 * prometerle al entrenador que un entreno va a bajar a un sitio donde no
 * sabemos si baja.
 *   - `"si"`  — Garmin Connect, Wahoo, COROS, Suunto y Hammerhead: documentado
 *               por ellos (foro de intervals.icu, y la propia ayuda de Hammerhead).
 *   - `"quiza"` — plataformas virtuales de rodillo: aceptan entrenos, pero no
 *               hemos verificado que intervals.icu se los empuje solo.
 *   - `"no"`  — enlaces de LECTURA: traen actividad o salud, no llevan plan.
 *
 * Límite conocido y heredado, no nuestro: intervals.icu empuja UNA SEMANA por
 * delante (lo dice su autor: la decisión es "arbitraria" y la ata a los límites
 * de la API de Garmin). Coincide con que nosotros publicamos por semanas.
 */

/** Claves tal y como las nombra su API, sin el sufijo `_connected`. */
export type IcuPlatformKey =
  | "garmin_health"
  | "garmin_training"
  | "polar"
  | "suunto"
  | "coros"
  | "concept2"
  | "zepp"
  | "huawei"
  | "wahoo"
  | "zwift"
  | "oura"
  | "whoop"
  | "strava"
  | "dropbox"
  | "hammerhead"
  | "tp_virtual"
  | "rouvy"
  | "mywhoosh"
  | "biketerra"
  | "tymewear";

/** Para qué sirve el enlace, desde el punto de vista del entrenador. */
export type IcuPlatformRole =
  /** Reloj o ciclocomputador: el destino final del entreno. */
  | "dispositivo"
  /** Rodillo virtual: ejecuta el entreno en casa. */
  | "virtual"
  /** Trae actividad hecha (no lleva plan). */
  | "actividad"
  /** Trae salud y recuperación (sueño, HRV). */
  | "salud"
  /** Archivo o utilidad. */
  | "otro";

/** ¿Le baja el entreno planificado? */
export type RecibePlan = "si" | "quiza" | "no";

export interface IcuPlatform {
  key: IcuPlatformKey;
  /** Nombre como lo conoce el atleta, no como lo llama su API. */
  label: string;
  role: IcuPlatformRole;
  recibePlan: RecibePlan;
  /** Una línea de contexto para la interfaz. Vacío cuando no aporta nada. */
  nota?: string;
}

/**
 * Las 20 plataformas, en el orden en que le importan al entrenador: primero lo
 * que lleva el entreno al reloj, luego lo virtual, luego lo que solo lee.
 */
export const ICU_PLATFORMS: readonly IcuPlatform[] = [
  {
    key: "garmin_training",
    label: "Garmin Connect (entrenos)",
    role: "dispositivo",
    recibePlan: "si",
    nota: "La vía a Garmin mientras no haya conexión directa (Garmin reabrió su programa el 21-oct-2026; el alta está en preparación).",
  },
  {
    key: "coros",
    label: "COROS",
    role: "dispositivo",
    recibePlan: "si",
  },
  {
    key: "wahoo",
    label: "Wahoo",
    role: "dispositivo",
    recibePlan: "si",
    nota: "Empuja los 7 días siguientes; hay que marcar la casilla de subir entrenos en su apartado de ajustes.",
  },
  {
    key: "suunto",
    label: "Suunto",
    role: "dispositivo",
    recibePlan: "si",
  },
  {
    key: "hammerhead",
    label: "Hammerhead Karoo",
    role: "dispositivo",
    recibePlan: "si",
  },
  {
    key: "garmin_health",
    label: "Garmin Connect (salud)",
    role: "salud",
    recibePlan: "no",
    nota: "Trae sueño y datos de salud. NO es el enlace que baja el entreno: ese es el de entrenos.",
  },
  { key: "zwift", label: "Zwift", role: "virtual", recibePlan: "quiza" },
  { key: "rouvy", label: "Rouvy", role: "virtual", recibePlan: "quiza" },
  { key: "mywhoosh", label: "MyWhoosh", role: "virtual", recibePlan: "quiza" },
  { key: "biketerra", label: "BikeTerra", role: "virtual", recibePlan: "quiza" },
  {
    key: "tp_virtual",
    label: "TrainingPeaks Virtual",
    role: "virtual",
    recibePlan: "quiza",
  },
  {
    key: "strava",
    label: "Strava",
    role: "actividad",
    recibePlan: "no",
    nota: "Solo trae lo entrenado. Su licencia choca con el copiloto (§5.3), así que conviene no depender solo de aquí.",
  },
  { key: "polar", label: "Polar", role: "actividad", recibePlan: "no" },
  { key: "concept2", label: "Concept2", role: "actividad", recibePlan: "no" },
  { key: "zepp", label: "Zepp (Amazfit)", role: "actividad", recibePlan: "no" },
  { key: "huawei", label: "Huawei Health", role: "actividad", recibePlan: "no" },
  { key: "whoop", label: "Whoop", role: "salud", recibePlan: "no" },
  { key: "oura", label: "Oura", role: "salud", recibePlan: "no" },
  { key: "tymewear", label: "Tymewear", role: "salud", recibePlan: "no" },
  { key: "dropbox", label: "Dropbox", role: "otro", recibePlan: "no" },
] as const;

/** Índice por clave, para no recorrer el array en cada consulta. */
const BY_KEY = new Map<IcuPlatformKey, IcuPlatform>(
  ICU_PLATFORMS.map((p) => [p.key, p]),
);

export function platformByKey(key: IcuPlatformKey): IcuPlatform | null {
  return BY_KEY.get(key) ?? null;
}

/** Estado de cada plataforma: la bandera cruda de su API, ya normalizada. */
export type IcuPlatformFlags = Partial<Record<IcuPlatformKey, boolean>>;

/**
 * Respuesta cruda de `/connections` → banderas nuestras.
 *
 * Tolerante por diseño en las dos direcciones: si mañana añaden una plataforma
 * que no conocemos, se ignora (no rompe); si quitan una, cuenta como no
 * conectada. Un cambio suyo no debe tumbar la ficha del atleta.
 */
export function parseIcuConnections(raw: unknown): IcuPlatformFlags {
  const flags: IcuPlatformFlags = {};
  if (!raw || typeof raw !== "object") return flags;
  const obj = raw as Record<string, unknown>;
  for (const platform of ICU_PLATFORMS) {
    flags[platform.key] = obj[`${platform.key}_connected`] === true;
  }
  return flags;
}

/**
 * Banderas tal y como las GUARDAMOS nosotros (ya sin el sufijo `_connected`).
 *
 * Existe separada de `parseIcuConnections` porque son dos formas distintas del
 * mismo dato y confundirlas es silencioso: al releer de nuestra base de datos
 * con el parser de su API, todo salía `false` —una plataforma conectada se
 * enseñaba como desconectada— y nada fallaba a la vista. Se cazó comparando la
 * fila guardada con lo que pintaba la ficha.
 */
export function flagsFromStored(raw: unknown): IcuPlatformFlags {
  const flags: IcuPlatformFlags = {};
  if (!raw || typeof raw !== "object") return flags;
  const obj = raw as Record<string, unknown>;
  for (const platform of ICU_PLATFORMS) {
    flags[platform.key] = obj[platform.key] === true;
  }
  return flags;
}

/** Lectura del estado de la cadena plan → intervals.icu → dispositivo. */
export interface EstadoCadena {
  /** Plataformas enchufadas, en el orden del catálogo. */
  conectadas: IcuPlatform[];
  /** De ésas, las que además LE BAJAN el entreno al atleta. */
  destinosDelPlan: IcuPlatform[];
  /** Las que aceptan el plan pero no hemos podido confirmarlo. */
  destinosSinConfirmar: IcuPlatform[];
  /**
   * `true` sólo si hay al menos un destino confirmado. Es la pregunta que
   * decide si "Al reloj" dice la verdad para este atleta.
   */
  llegaAlDispositivo: boolean;
  /** Fuentes de actividad hecha (para no depender solo de Strava). */
  fuentesDeActividad: IcuPlatform[];
  /**
   * Garmin enlazado SOLO para salud y actividades (`garmin_health`), sin el
   * permiso de entrenos (`garmin_training`). Es el caso más común de «publico y
   * no le llega» (2 de los 4 atletas con intervals.icu el 20-dic-2026), y su
   * arreglo es una casilla concreta, así que se avisa con esas instrucciones.
   */
  garminSinEntrenos: boolean;
}

export function resumirCadena(flags: IcuPlatformFlags): EstadoCadena {
  const conectadas = ICU_PLATFORMS.filter((p) => flags[p.key] === true);
  const destinosDelPlan = conectadas.filter((p) => p.recibePlan === "si");
  const destinosSinConfirmar = conectadas.filter((p) => p.recibePlan === "quiza");
  const fuentesDeActividad = conectadas.filter(
    (p) => p.role === "actividad" || p.role === "dispositivo",
  );

  return {
    conectadas,
    destinosDelPlan,
    destinosSinConfirmar,
    llegaAlDispositivo: destinosDelPlan.length > 0,
    fuentesDeActividad,
    garminSinEntrenos: flags.garmin_health === true && flags.garmin_training !== true,
  };
}

/**
 * ¿Le llega el entreno a SU reloj? La pregunta que el atleta necesita
 * contestada, en tres respuestas:
 *
 *  - `"recibe"` — tiene enlazado un destino que recibe el plan
 *    (`recibePlan: "si"`).
 *  - `"garmin-sin-entrenos"` — tiene Garmin enlazado solo para traer
 *    actividades (`garmin_health`) y NO el envío de entrenos
 *    (`garmin_training`, la casilla «Upload planned workouts» del apartado
 *    Garmin de https://intervals.icu/settings). Es exactamente lo que le pasó a
 *    un atleta el 24-oct: «Mandar a mi reloj» publicaba en su calendario de
 *    intervals.icu y al Garmin no llegaba nada. Se distingue porque la
 *    solución es una casilla concreta, no «enlaza tu reloj».
 *  - `"sin-reloj"` — nada que reciba el plan.
 *
 * Límite honesto: solo Garmin separa en dos banderas «trae actividades» y
 * «recibe entrenos». En COROS, Wahoo y Suunto su API da UNA bandera por marca,
 * así que con ellas `"recibe"` significa «enlazado», no «casilla marcada».
 */
export type RelojDelAtleta = "recibe" | "garmin-sin-entrenos" | "sin-reloj";

export function relojDelAtleta(flags: IcuPlatformFlags): RelojDelAtleta {
  if (resumirCadena(flags).llegaAlDispositivo) return "recibe";
  if (flags.garmin_health === true) return "garmin-sin-entrenos";
  return "sin-reloj";
}

/**
 * Frase corta y honesta para la interfaz. Se separa del componente porque la
 * usan dos sitios —la ficha del atleta y el aviso al publicar— y tienen que
 * decir exactamente lo mismo.
 */
/**
 * Qué tiene que hacer el atleta para que Garmin reciba los entrenos. Una sola
 * redacción para la ficha, el aviso al publicar y la app del atleta.
 */
export const COMO_ACTIVAR_GARMIN_ENTRENOS =
  "En intervals.icu, Ajustes → Garmin, marcar «Upload planned workouts» y aceptar en Garmin Connect el permiso de entrenos (Training).";

export function frasePorCadena(estado: EstadoCadena): string {
  if (estado.garminSinEntrenos && !estado.llegaAlDispositivo) {
    return `Su Garmin solo está enlazado para salud y actividades: los entrenos no le llegan. ${COMO_ACTIVAR_GARMIN_ENTRENOS}`;
  }
  if (estado.llegaAlDispositivo) {
    const nombres = estado.destinosDelPlan.map((p) => p.label).join(", ");
    return `El plan le baja a ${nombres}.`;
  }
  if (estado.destinosSinConfirmar.length > 0) {
    const nombres = estado.destinosSinConfirmar.map((p) => p.label).join(", ");
    return `Solo tiene ${nombres}. Ahí el entreno puede quedarse en el calendario: no está confirmado que baje solo.`;
  }
  if (estado.conectadas.length > 0) {
    return "Lo que tiene enlazado solo TRAE datos; ninguna plataforma le lleva el entreno al reloj.";
  }
  return "No tiene ninguna plataforma enlazada en intervals.icu: el plan se queda en su calendario y no llega a ningún reloj.";
}

/**
 * Coletilla para el mensaje de "semana publicada". Vacía cuando la cadena está
 * entera: si el entreno va a bajar al reloj, no hay nada que avisar y añadir
 * texto solo entrena al entrenador a no leer los avisos.
 *
 * `null` significa "nunca lo hemos comprobado", que NO es lo mismo que "no
 * tiene nada": no se puede afirmar ninguna de las dos cosas y se dice así.
 */
export function avisoDeCadena(estado: EstadoCadena | null): string {
  if (estado === null) {
    return " Ojo: no hemos comprobado si tiene algún reloj enlazado allí — míralo en su ficha, en Conexiones.";
  }
  if (estado.llegaAlDispositivo) return "";
  if (estado.garminSinEntrenos) {
    return " Ojo: su Garmin no tiene activado recibir entrenos, así que no le llegará al reloj. Tiene que marcar «Upload planned workouts» en el apartado Garmin de los ajustes de intervals.icu.";
  }
  if (estado.destinosSinConfirmar.length > 0) {
    return " Ojo: solo tiene plataformas virtuales enlazadas; no está confirmado que el entreno les baje solo.";
  }
  return " Ojo: no tiene ningún reloj enlazado en intervals.icu, así que se queda en su calendario y no llega al dispositivo.";
}

/** Ajustes de intervals.icu, pestaña Conexiones — donde el atleta enchufa su reloj. */
export const ICU_CONNECTIONS_URL = "https://intervals.icu/settings";

/** Alta de cuenta, para el atleta que todavía no la tiene. */
export const ICU_SIGNUP_URL = "https://intervals.icu/signup";
