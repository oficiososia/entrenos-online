/**
 * LOS TEXTOS DE LA GUÍA DE CARRERA (docs/specs/preparar-carrera/GUIA-CARRERA.md §5):
 * la explicación de la carrera, las frases de cada página y las motivadoras,
 * en tres capas de abajo arriba:
 *
 *   1. PLANTILLAS POR REGLAS (`textosPorPlantilla`): varias por pieza, elegidas
 *      por los RASGOS de la carrera (ciudad, llano, mar, calor, vueltas,
 *      multitud, triatlón…) y, entre las que valen, por una huella estable de
 *      la clave: la misma carrera da siempre el mismo texto.
 *   2. LA IA OPCIONAL (`peticionDeLaIa` + `textosDeLaIa`): reescribe encima con
 *      el mismo esquema; lo que no pasa el validador se queda con la plantilla.
 *      Ve solo datos públicos de la carrera, sus rasgos y los marcadores.
 *   3. LOS ESCRITOS A MANO (`--textos`, `leerTextosDeFichero`): mandan sobre
 *      todo; el que no pasa el validador PARA el script (se arregla, no se tira).
 *
 * Ningún texto lleva una cifra: las cifras van como `{{marcador}}` y las pone el
 * código (`validarTextoDeIa` y `ponerMarcadores`, frases-prohibidas.ts, el MISMO
 * validador que el informe). Nada de consejo médico, dosis, ritmos ni
 * nutrición: eso es el informe personal (el cierre lo vende).
 *
 * Puro. Lo llama `guia-carrera.ts`; el script `scripts/guia-carrera/generar.ts`
 * lee el fichero y llama a la IA (inyectada).
 */

import { z } from "zod";

import { ponerMarcadores, validarTextoDeIa, type ContextoDelValidador } from "./frases-prohibidas";

/* ── Los rasgos que eligen las plantillas ────────────────────────────────── */

export type DisciplinaDeLaGuia = "maraton" | "media" | "10k" | "5k" | "triatlon" | "otra";

export interface RasgosDeLaCarrera {
  disciplina: DisciplinaDeLaGuia;
  /** Recorrido por la ciudad (tipo «urbano» o una calle en la salida). */
  ciudad: boolean;
  /** La organización lo da por llano o plano. */
  llano: boolean;
  /** Cerca del mar: natación en el mar, puerto, paseo marítimo, playa. */
  mar: boolean;
  /** Máxima (prevista o típica) de 22 °C o más. */
  calor: boolean;
  /** Mínima de 8 °C o menos. */
  frio: boolean;
  /** Vueltas al circuito, si lo publica (2 o más). */
  vueltas: number | null;
  /** Más de 10.000 corredores. */
  multitud: boolean;
  /** La salida es antes de que salga el sol. */
  madrugada: boolean;
  /** La llegada típica cae de noche. */
  noche: boolean;
  /** Salida en oleadas. */
  oleadas: boolean;
  /** Hay puestos con geles. */
  geles: boolean;
  /** El tiempo es una previsión (no lo típico). */
  prevision: boolean;
}

/* ── El esquema de los textos ────────────────────────────────────────────── */

export interface TextosDeLaGuia {
  portada: { titular: string; subtitular: string };
  carrera: { entradilla: string; parrafos: string[] };
  tiempo: string;
  recorrido: string;
  avituallamientos: string;
  /** La entradilla de la media página de comer y beber (sin cifras personales). */
  comer_y_beber: string;
  logistica: string;
  dia_d: string;
  alrededores: string;
  /** Tres: la primera a toda página; las otras dos en cabeceras de sección. */
  frases: string[];
  cierre: string;
}

/** Los campos simples (un texto cada uno), por su ruta en el fichero. */
export const CAMPOS_SIMPLES = ["tiempo", "recorrido", "avituallamientos", "comer_y_beber", "logistica", "dia_d", "alrededores", "cierre"] as const;
type CampoSimple = (typeof CAMPOS_SIMPLES)[number];

/** Tope de caracteres por campo (con los marcadores ya puestos). */
export const TOPE_DE_CARACTERES = {
  titular: 90,
  subtitular: 160,
  entradilla: 320,
  parrafo: 600,
  simple: 400,
  frase: 140,
} as const;

export const MAX_PARRAFOS = 4;
export const MAX_FRASES = 3;

/**
 * El fichero de `--textos` (y lo que devuelve la IA): todo opcional; vacío o
 * ausente = la plantilla. SIN `.min()` ni `.max()`: los topes los mira la
 * validación (un mínimo en un campo opcional ya dejó atascado a un modelo).
 */
export const ESQUEMA_DE_TEXTOS = z.object({
  version: z.number().optional(),
  clave: z.string().optional(),
  edicion: z.number().optional(),
  portada: z.object({ titular: z.string().optional(), subtitular: z.string().optional() }).optional(),
  carrera: z.object({ entradilla: z.string().optional(), parrafos: z.array(z.string()).optional() }).optional(),
  tiempo: z.string().optional(),
  recorrido: z.string().optional(),
  avituallamientos: z.string().optional(),
  comer_y_beber: z.string().optional(),
  logistica: z.string().optional(),
  dia_d: z.string().optional(),
  alrededores: z.string().optional(),
  frases: z.array(z.string()).optional(),
  cierre: z.string().optional(),
});
export type TextosParciales = z.infer<typeof ESQUEMA_DE_TEXTOS>;

/** El ejemplo vacío (el de `docs/specs/preparar-carrera/datos/guia-textos-ejemplo.json`). */
export const EJEMPLO_DE_TEXTOS: TextosParciales = {
  version: 1,
  clave: "",
  edicion: 0,
  portada: { titular: "", subtitular: "" },
  carrera: { entradilla: "", parrafos: ["", "", ""] },
  tiempo: "",
  recorrido: "",
  avituallamientos: "",
  comer_y_beber: "",
  logistica: "",
  dia_d: "",
  alrededores: "",
  frases: ["", "", ""],
  cierre: "",
};

/* ── La huella estable (variedad sin azar) ───────────────────────────────── */

/** FNV-1a de 32 bits: la misma clave da siempre la misma elección. */
export function huella(texto: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

const elegir = <T>(lista: readonly T[], semilla: string): T => lista[huella(semilla) % lista.length]!;

/** Plantillas que valen para estos rasgos; si ninguna lleva condición que se cumpla, las generales. */
interface Plantilla {
  si?: (r: RasgosDeLaCarrera, m: Record<string, string>) => boolean;
  texto: string;
}

function una(lista: readonly Plantilla[], r: RasgosDeLaCarrera, m: Record<string, string>, semilla: string): string {
  const condicionadas = lista.filter((p) => p.si && p.si(r, m));
  const generales = lista.filter((p) => !p.si);
  const pool = condicionadas.length > 0 ? condicionadas : generales;
  return pool.length > 0 ? elegir(pool, semilla).texto : "";
}

const hay = (m: Record<string, string>, ...k: string[]) => k.every((x) => x in m);

/* ── Las plantillas ──────────────────────────────────────────────────────── */

const NOMBRE_DISCIPLINA: Record<DisciplinaDeLaGuia, string> = {
  maraton: "maratón",
  media: "media maratón",
  "10k": "10K",
  "5k": "5K",
  triatlon: "triatlón",
  otra: "carrera",
};

const TITULARES: readonly Plantilla[] = [
  { si: (r) => r.disciplina === "maraton" && r.llano, texto: "Llano, rápido y tuyo" },
  { si: (r) => r.disciplina === "maraton" && r.ciudad, texto: "La ciudad entera, a tu paso" },
  { si: (r) => r.disciplina === "media" && r.ciudad, texto: "Media ciudad, una sola meta" },
  { si: (r) => r.disciplina === "triatlon" && r.mar, texto: "Mar, asfalto y meta" },
  { si: (r) => r.disciplina === "triatlon", texto: "Tres deportes, un solo día" },
  { si: (r) => r.multitud, texto: "Miles de historias, una línea de salida" },
  { texto: "Todo lo que necesitas saber antes de salir" },
  { texto: "Tu carrera, sin sorpresas" },
  { texto: "Llega con todo resuelto" },
];

const SUBTITULARES: readonly Plantilla[] = [
  { si: (_r, m) => hay(m, "sede", "dia_semana"), texto: "{{sede}}, {{dia_semana}} {{fecha}}. La guía para llegar a la salida con todo resuelto." },
  { si: (_r, m) => hay(m, "sede"), texto: "{{sede}}, {{fecha}}. Recorrido, logística, el día por horas y lo que hay cerca." },
  { texto: "{{fecha}}. Recorrido, logística, el día por horas y lo que hay cerca." },
];

const ENTRADILLAS: readonly Plantilla[] = [
  {
    si: (r, m) => r.ciudad && r.llano && hay(m, "sede"),
    texto: "{{carrera}} recorre {{sede}} por un trazado que la organización da por llano: de los que invitan a ir cómodo desde el principio y a guardar fuerzas para el final.",
  },
  {
    si: (r, m) => r.ciudad && hay(m, "sede"),
    texto: "{{carrera}} convierte las calles de {{sede}} en un circuito para {{distancia}}. Esta guía junta en un solo sitio lo que la organización publica, para que llegues sin buscar nada.",
  },
  {
    si: (r, m) => r.disciplina === "triatlon" && hay(m, "sede"),
    texto: "{{carrera}} se disputa en {{sede}}: nadar, pedalear y correr el mismo día, con transiciones que también cuentan. Aquí está lo que necesitas tener claro antes de la salida.",
  },
  {
    si: (_r, m) => hay(m, "sede"),
    texto: "{{carrera}} se corre en {{sede}} el {{dia_semana}} {{fecha}}. Esta guía reúne lo que publica la organización y lo que hay alrededor, contado claro.",
  },
  { texto: "{{carrera}}, {{fecha}}. Esta guía reúne lo que publica la organización y lo que hay alrededor, contado claro." },
];

const PARRAFO_RECORRIDO: readonly Plantilla[] = [
  {
    si: (_r, m) => hay(m, "lugar_salida", "lugar_meta"),
    texto: "La salida está en {{lugar_salida}} y la meta en {{lugar_meta}}. Llega con margen: el acceso a la salida se llena antes de lo que parece.",
  },
  {
    si: (r, m) => hay(m, "lugar_salida") && r.vueltas !== null,
    texto: "Se sale desde {{lugar_salida}} y el circuito se repite {{vueltas}} veces: la segunda vuelta ya la conoces, úsalo a tu favor.",
  },
  { si: (_r, m) => hay(m, "lugar_salida"), texto: "La salida está en {{lugar_salida}}. Llega con margen: el acceso a los cajones se llena antes de lo que parece." },
  { texto: "El recorrido completo, con sus planos, está en la web oficial: mira dónde están la salida y la meta antes del día de la carrera." },
];

const PARRAFO_AMBIENTE: readonly Plantilla[] = [
  {
    si: (r, m) => r.multitud && hay(m, "corredores"),
    texto: "Seréis {{corredores}} corredores: los primeros metros van apretados, así que no gastes energía en adelantar; el sitio aparece solo.",
  },
  { si: (r) => r.oleadas, texto: "La salida va por oleadas: la tuya depende del tiempo que acreditaste. Mira a qué hora sale la tuya y cuenta con ella para todo lo demás." },
  { si: (r) => r.mar, texto: "El mar está cerca de todo el recorrido: mira la bandera y la previsión, porque el viento puede cambiar mucho la carrera." },
  { si: (r) => r.llano, texto: "Llano no significa fácil: sin cuestas que marquen el ritmo, lo difícil es no salir más rápido de lo que toca." },
  { texto: "Lee esta guía con calma unos días antes y otra vez la víspera: así el día de la carrera solo tendrás que correr." },
];

const PARRAFO_CORTE: readonly Plantilla[] = [
  { si: (_r, m) => hay(m, "corte"), texto: "El tiempo límite lo marca la organización: {{corte}}. Si vas justo, tenlo presente desde la salida." },
  { texto: "Consulta en el reglamento si hay tiempos de paso o de cierre: es lo único que no se puede recuperar en carrera." },
];

const TIEMPO: readonly Plantilla[] = [
  {
    si: (r, m) => r.prevision && hay(m, "aire"),
    texto: "Es la previsión para las horas de carrera, no lo típico del mes: {{aire}}. Vuelve a mirarla la víspera, porque a pocos días todavía cambia.",
  },
  {
    si: (r, m) => !r.prevision && hay(m, "aire"),
    texto: "Esto es lo típico del mes en la sede, no una previsión: {{aire}}. La previsión real llega cuando falten pocos días; pide entonces la guía de nuevo.",
  },
  { texto: "La ficha de la carrera no trae el clima típico del mes. La previsión real llega cuando falten pocos días; pide entonces la guía de nuevo." },
];

const RECORRIDO: readonly Plantilla[] = [
  { si: (r) => r.ciudad && r.llano, texto: "Un circuito urbano y llano: los avituallamientos y los cortes, sobre la regla de kilómetros." },
  { si: (r) => r.ciudad, texto: "Un circuito por la ciudad: dónde se sale, dónde se llega y qué te espera en cada tramo." },
  { texto: "Dónde se sale, dónde se llega y qué te espera en cada tramo." },
];

const AVITUALLAMIENTOS: readonly Plantilla[] = [
  {
    si: (r, m) => r.geles && hay(m, "avituallamientos", "primer_puesto"),
    texto: "Hay {{avituallamientos}} puntos publicados; el primero está en {{primer_puesto}}. Los marcados con gel dan geles: si vas a tomarlos, que sean como los que ya probaste.",
  },
  {
    si: (_r, m) => hay(m, "avituallamientos", "primer_puesto"),
    texto: "Hay {{avituallamientos}} puntos publicados; el primero está en {{primer_puesto}}. En carrera, nada que no hayas probado antes en un entreno.",
  },
  { texto: "Tal como los publica la organización. En carrera, nada que no hayas probado antes en un entreno." },
];

const COMER_Y_BEBER: readonly Plantilla[] = [
  {
    si: (r, m) => r.geles && hay(m, "puestos_con_geles"),
    texto: "Lo que da la organización y cuándo: hay geles en {{puestos_con_geles}}. Lo que vayas a tomar ese día, que lo hayas probado antes en tus entrenos.",
  },
  { texto: "Lo que da la organización y cuándo comer antes de salir. Lo que vayas a tomar ese día, que lo hayas probado antes en tus entrenos." },
];

const LOGISTICA: readonly Plantilla[] = [
  { si: (_r, m) => hay(m, "dorsal_lugar", "dorsal_dias"), texto: "El dorsal se recoge en {{dorsal_lugar}} ({{dorsal_dias}}). Llévalo resuelto antes de la víspera: ese día, mejor descansar." },
  { si: (_r, m) => hay(m, "dorsal_lugar"), texto: "El dorsal se recoge en {{dorsal_lugar}}. Llévalo resuelto antes de la víspera: ese día, mejor descansar." },
  { texto: "Lo que publica la organización sobre el dorsal, la feria, la consigna y cómo llegar." },
];

const DIA_D: readonly Plantilla[] = [
  {
    si: (r, m) => r.oleadas && hay(m, "hora_salida"),
    texto: "La salida va por oleadas: estas horas cuentan desde la primera, a las {{hora_salida}}. Si sales en otra, mueve todo el reloj lo mismo.",
  },
  { si: (r) => r.madrugada, texto: "Se sale antes de que amanezca: prepara la ropa y la bolsa la noche anterior y deja el despertador puesto con margen." },
  { si: (_r, m) => hay(m, "hora_salida"), texto: "Todo cuenta hacia atrás desde la salida, a las {{hora_salida}}. Las horas de la organización mandan; las demás son una guía general." },
  { texto: "Las horas de la organización mandan; las demás son una guía general." },
];

const ALREDEDORES: readonly Plantilla[] = [
  { texto: "Lo que hay cerca de la salida, según OpenStreetMap. Los horarios cambian en festivos y días de carrera: confírmalos antes de ir." },
  { texto: "Alojamiento, compra y salud cerca de la salida, según OpenStreetMap. Confirma los horarios antes de ir: en días de carrera cambian." },
];

const CIERRE: readonly Plantilla[] = [
  {
    si: (_r, m) => hay(m, "entrenador"),
    texto: "Esta guía es igual para todos. Lo que te hace correr mejor es tuyo: qué comer y beber, a qué ritmo salir y cómo llegar fresco. Eso lo prepara {{entrenador}} contigo.",
  },
  { texto: "Esta guía es igual para todos. Lo que te hace correr mejor es tuyo: qué comer y beber, a qué ritmo salir y cómo llegar fresco. Eso se prepara con tu entrenador." },
];

/* ── Las frases motivadoras (banco PROPIO: nada de citas de famosos) ─────── */

type EtiquetaDeFrase = "general" | DisciplinaDeLaGuia | "ciudad" | "llano" | "mar" | "calor" | "frio" | "madrugada" | "multitud" | "vueltas";

export const FRASES: ReadonlyArray<{ de: EtiquetaDeFrase; texto: string }> = [
  { de: "general", texto: "La parte difícil ya la hiciste: fueron los entrenos." },
  { de: "general", texto: "No tienes que ganar a nadie. Solo llegar a tu meta." },
  { de: "general", texto: "Sal con la cabeza, termina con el corazón." },
  { de: "general", texto: "Cada kilómetro que dejas atrás ya es tuyo." },
  { de: "general", texto: "Hoy no se entrena. Hoy se disfruta lo entrenado." },
  { de: "general", texto: "El plan es sencillo: empezar tranquilo, seguir firme, acabar entero." },
  { de: "general", texto: "Cuando dude la cabeza, que respondan las piernas que entrenaste." },
  { de: "general", texto: "La línea de salida es el premio por todo lo anterior." },
  { de: "maraton", texto: "La maratón empieza de verdad cuando el resto se para a pensarlo." },
  { de: "maraton", texto: "Paciencia al principio, valentía al final." },
  { de: "maraton", texto: "No corres una maratón: corres el kilómetro que tienes delante, muchas veces." },
  { de: "media", texto: "Ni tan corta para regalarla, ni tan larga para temerla." },
  { de: "media", texto: "La primera mitad se corre con la cabeza; la segunda, con las ganas." },
  { de: "triatlon", texto: "Agua, bici y asfalto: tres capítulos de la misma historia." },
  { de: "triatlon", texto: "Las transiciones también se entrenan; hoy se cobran." },
  { de: "ciudad", texto: "Hoy la ciudad es tuya: sus calles, su ruido y su meta." },
  { de: "ciudad", texto: "Cada esquina con gente es un empujón que no se ve." },
  { de: "llano", texto: "En llano no hay excusas ni cuestas: solo tu cabeza y tu paso." },
  { de: "mar", texto: "El mar al lado y la meta delante. No hace falta más." },
  { de: "calor", texto: "Con calor gana quien sabe esperar." },
  { de: "frio", texto: "Frío en la salida, calor en la meta." },
  { de: "madrugada", texto: "Mientras la ciudad duerme, tú ya estás en marcha." },
  { de: "multitud", texto: "Miles de dorsales, y cada uno con su propia historia." },
  { de: "vueltas", texto: "La siguiente vuelta ya la conoces: úsala." },
];

/** Tres frases para la guía: primero las de sus rasgos, luego las generales; estable por la clave. */
export function frasesDeLaGuia(r: RasgosDeLaCarrera, clave: string): string[] {
  const etiquetas = new Set<EtiquetaDeFrase>(["general", r.disciplina]);
  if (r.ciudad) etiquetas.add("ciudad");
  if (r.llano) etiquetas.add("llano");
  if (r.mar) etiquetas.add("mar");
  if (r.calor) etiquetas.add("calor");
  if (r.frio) etiquetas.add("frio");
  if (r.madrugada) etiquetas.add("madrugada");
  if (r.multitud) etiquetas.add("multitud");
  if (r.vueltas) etiquetas.add("vueltas");
  const propias = FRASES.filter((f) => f.de !== "general" && etiquetas.has(f.de));
  const generales = FRASES.filter((f) => f.de === "general");
  const ordenar = (l: typeof FRASES) => [...l].sort((a, b) => huella(clave + a.texto) - huella(clave + b.texto));
  const fuera: string[] = [];
  for (const f of [...ordenar(propias).slice(0, 2), ...ordenar(generales)]) {
    if (fuera.length >= MAX_FRASES) break;
    if (!fuera.includes(f.texto)) fuera.push(f.texto);
  }
  return fuera;
}

/* ── Los textos por plantilla (SIN marcadores puestos) ───────────────────── */

export function textosPorPlantilla(r: RasgosDeLaCarrera, m: Record<string, string>, clave: string): TextosDeLaGuia {
  const s = (pieza: string) => `${clave}:${pieza}`;
  const parrafos = [una(PARRAFO_RECORRIDO, r, m, s("p1")), una(PARRAFO_AMBIENTE, r, m, s("p2")), una(PARRAFO_CORTE, r, m, s("p3"))].filter(Boolean);
  return {
    portada: { titular: una(TITULARES, r, m, s("titular")), subtitular: una(SUBTITULARES, r, m, s("sub")) },
    carrera: { entradilla: una(ENTRADILLAS, r, m, s("entradilla")), parrafos },
    tiempo: una(TIEMPO, r, m, s("tiempo")),
    recorrido: una(RECORRIDO, r, m, s("recorrido")),
    avituallamientos: una(AVITUALLAMIENTOS, r, m, s("avituallamientos")),
    comer_y_beber: una(COMER_Y_BEBER, r, m, s("comer_y_beber")),
    logistica: una(LOGISTICA, r, m, s("logistica")),
    dia_d: una(DIA_D, r, m, s("dia_d")),
    alrededores: una(ALREDEDORES, r, m, s("alrededores")),
    frases: frasesDeLaGuia(r, clave),
    cierre: una(CIERRE, r, m, s("cierre")),
  };
}

/** Todas las plantillas (para la prueba: cada una tiene que pasar el validador con todos los marcadores). */
export const TODAS_LAS_PLANTILLAS: readonly string[] = [
  ...[TITULARES, SUBTITULARES, ENTRADILLAS, PARRAFO_RECORRIDO, PARRAFO_AMBIENTE, PARRAFO_CORTE, TIEMPO, RECORRIDO, AVITUALLAMIENTOS, COMER_Y_BEBER, LOGISTICA, DIA_D, ALREDEDORES, CIERRE]
    .flat()
    .map((p) => p.texto),
  ...FRASES.map((f) => f.texto),
];

/*
 * ── Comer y beber: las pautas GENERALES (NUTRICION-ESTADO.md §3) ──────────
 * Sin una sola cifra: las g/h, las bandas, la carga en g/kg y la cafeína son
 * del informe personal. Literales de `docs/legal/preparar-carrera/TEXTOS.md`
 * §4.1–§4.3 (sin lo que habla de bandas); un test las pasa por el validador.
 */
export const PAUTAS_DE_COMER_Y_BEBER: readonly string[] = [
  "No pruebes nada nuevo el día de la carrera: ensaya en tus entrenos lo que vayas a comer y beber.",
  "Bebe según la sed. No bebas por beber ni intentes reponer todo lo que sudas: beber de más no te protege del calor y puede ser peligroso.",
  "Si ganas peso durante la carrera, estás bebiendo de más.",
  "Con calor, sigue las indicaciones y las banderas de la organización.",
];

/** Las señales de alarma (TEXTOS §4.3): van aparte, destacadas. */
export const SENALES_DE_ALARMA =
  "Dolor de cabeza fuerte, náuseas o vómitos, confusión o hinchazón de manos: para y pide ayuda a la asistencia médica de la carrera.";

/** Para pruebas cortas (menos de una hora): no se da plan de bebida (TEXTOS §4.3). */
export const PRUEBA_CORTA = "En una prueba de esta duración no hace falta un plan de bebida: bebe si tienes sed.";

/** El descargo (TEXTOS §4.1) y a quién debe consultar antes (§4.2). */
export const DESCARGO_CORTO =
  "Pauta orientativa general, basada en consensos científicos publicados. No es consejo médico, dietético ni sanitario y no sustituye a tu médico ni a un dietista-nutricionista.";
export const CONSULTA_ANTES =
  "Consulta antes con un profesional sanitario si tienes una enfermedad del corazón, del riñón, diabetes o tensión alta; si estás embarazada; si tomas medicación; si tienes o has tenido un trastorno de la conducta alimentaria; si alguna vez sufriste un golpe de calor o una hiponatremia; o si tienes alergias o intolerancias.";

/** Lo que se dice de la disciplina en la portada («maratón», «triatlón»). */
export const nombreDeLaDisciplina = (d: DisciplinaDeLaGuia) => NOMBRE_DISCIPLINA[d];

/* ── Validar y aplicar ───────────────────────────────────────────────────── */

export interface RechazoDeTexto {
  /** «carrera.parrafos[1]», «frases[0]», «tiempo»… */
  campo: string;
  claves: string[];
}

type Validado = { ok: true; texto: string } | { ok: false; claves: string[] };

function validarUno(texto: string, tope: number, marcadores: Record<string, string>, ctx: ContextoDelValidador): Validado {
  const t = texto.replace(/\s+/g, " ").trim();
  const no = validarTextoDeIa(t, marcadores, ctx).map((x) => x.clave);
  const puesto = ponerMarcadores(t, marcadores);
  if (puesto.length > tope) no.push("demasiado_largo");
  return no.length > 0 ? { ok: false, claves: [...new Set(no)] } : { ok: true, texto: t };
}

/**
 * Pone ENCIMA de `base` cada campo no vacío de `parcial` que pase el
 * validador. Devuelve el resultado y lo rechazado (campo y claves, nunca el
 * texto: G-01). Lo vacío o ausente se queda con `base`.
 */
export function aplicarTextos(
  base: TextosDeLaGuia,
  parcial: TextosParciales | null | undefined,
  marcadores: Record<string, string>,
  ctx: ContextoDelValidador,
): { textos: TextosDeLaGuia; rechazos: RechazoDeTexto[]; aplicados: string[] } {
  const textos: TextosDeLaGuia = structuredClone(base);
  const rechazos: RechazoDeTexto[] = [];
  const aplicados: string[] = [];
  if (!parcial) return { textos, rechazos, aplicados };
  const probar = (campo: string, valor: string | undefined, tope: number, poner: (t: string) => void) => {
    if (valor === undefined || valor.trim() === "") return;
    const v = validarUno(valor, tope, marcadores, ctx);
    if (v.ok) {
      poner(v.texto);
      aplicados.push(campo);
    } else rechazos.push({ campo, claves: v.claves });
  };
  probar("portada.titular", parcial.portada?.titular, TOPE_DE_CARACTERES.titular, (t) => (textos.portada.titular = t));
  probar("portada.subtitular", parcial.portada?.subtitular, TOPE_DE_CARACTERES.subtitular, (t) => (textos.portada.subtitular = t));
  probar("carrera.entradilla", parcial.carrera?.entradilla, TOPE_DE_CARACTERES.entradilla, (t) => (textos.carrera.entradilla = t));
  const parrafos = (parcial.carrera?.parrafos ?? []).filter((p) => p.trim() !== "");
  if (parrafos.length > MAX_PARRAFOS) rechazos.push({ campo: "carrera.parrafos", claves: ["demasiados_parrafos"] });
  else if (parrafos.length > 0) {
    const nuevos: string[] = [];
    let todos = true;
    parrafos.forEach((p, i) => {
      const v = validarUno(p, TOPE_DE_CARACTERES.parrafo, marcadores, ctx);
      if (v.ok) nuevos.push(v.texto);
      else {
        todos = false;
        rechazos.push({ campo: `carrera.parrafos[${i}]`, claves: v.claves });
      }
    });
    // Los párrafos van juntos (son un texto): o todos o ninguno.
    if (todos) {
      textos.carrera.parrafos = nuevos;
      aplicados.push("carrera.parrafos");
    }
  }
  for (const c of CAMPOS_SIMPLES) probar(c, parcial[c as CampoSimple], TOPE_DE_CARACTERES.simple, (t) => (textos[c] = t));
  const frases = (parcial.frases ?? []).filter((f) => f.trim() !== "");
  if (frases.length > MAX_FRASES) rechazos.push({ campo: "frases", claves: ["demasiadas_frases"] });
  else {
    frases.forEach((f, i) =>
      probar(`frases[${i}]`, f, TOPE_DE_CARACTERES.frase, (t) => {
        textos.frases[i] = t;
      }),
    );
  }
  return { textos, rechazos, aplicados };
}

/** Los textos con las cifras ya puestas (lo que se pinta). */
export function conMarcadores(t: TextosDeLaGuia, m: Record<string, string>): TextosDeLaGuia {
  const p = (x: string) => ponerMarcadores(x, m);
  return {
    portada: { titular: p(t.portada.titular), subtitular: p(t.portada.subtitular) },
    carrera: { entradilla: p(t.carrera.entradilla), parrafos: t.carrera.parrafos.map(p) },
    tiempo: p(t.tiempo),
    recorrido: p(t.recorrido),
    avituallamientos: p(t.avituallamientos),
    comer_y_beber: p(t.comer_y_beber),
    logistica: p(t.logistica),
    dia_d: p(t.dia_d),
    alrededores: p(t.alrededores),
    frases: t.frases.map(p),
    cierre: p(t.cierre),
  };
}

/* ── El fichero de `--textos` ────────────────────────────────────────────── */

export type LecturaDeTextos = { ok: true; textos: TextosParciales } | { ok: false; error: string };

/** Lee el JSON de `--textos` y comprueba que es de ESTA carrera (si lo dice). */
export function leerTextosDeFichero(json: unknown, carrera: { clave: string; edicion: number }): LecturaDeTextos {
  const r = ESQUEMA_DE_TEXTOS.safeParse(json);
  if (!r.success) return { ok: false, error: `el fichero no tiene la forma de GUIA-CARRERA.md §5.3 (${r.error.issues.map((i) => i.path.join(".")).join(", ")})` };
  const t = r.data;
  if (t.clave && t.clave !== carrera.clave) return { ok: false, error: `los textos son de «${t.clave}», no de «${carrera.clave}»` };
  if (t.edicion && t.edicion !== carrera.edicion) return { ok: false, error: `los textos son de la edición ${t.edicion}, no de la ${carrera.edicion}` };
  return { ok: true, textos: t };
}

/* ── La IA opcional (independiente del proveedor) ────────────────────────── */

export interface UsoDeLaIaDeLaGuia {
  modelo: string;
  entrada: number;
  salida: number;
}

/** La llamada al modelo; la arma el script con Claude (`lib/ai/claude.ts`). Nunca lanza: si falla, `textos: null`. */
export type RedactorDeLaGuia = (peticion: { sistema: string; prompt: string }) => Promise<{ textos: unknown; uso: UsoDeLaIaDeLaGuia | null }>;

export const SISTEMA_DE_LA_GUIA = `Redactas en español de España, tuteando, los textos de una guía de carrera igual para todos los corredores (no es un plan personal). Recibes un JSON con datos públicos de la carrera, sus rasgos, los marcadores disponibles y unos textos de partida.

Reglas, sin excepción:
1. NO escribas ninguna cifra: ni dígitos ni números en letras. Cuando haga falta un dato, escribe EXACTAMENTE uno de los marcadores que se te dan, como {{hora_salida}}. No inventes marcadores ni datos.
2. Nada de consejo médico, dosis, cantidades de comida o bebida, ritmos, suplementos, medicamentos, horas de sueño, marcas comerciales ni «la ciencia dice». Esta guía no da plan de nutrición ni de ritmo.
3. Si el tiempo no es una previsión (rasgos.prevision = false), no digas que hará calor ni frío: di que es lo típico del mes.
4. No copies frases de la organización: escribe con tus palabras, claro y cercano, sin relleno ni saludos.
5. Respeta los topes: titular breve, subtitular de una línea, entradilla de dos frases, párrafos de dos o tres frases, el resto de una o dos. Frases motivadoras propias, cortas, sin citas de nadie.
6. Devuelve SOLO los campos que mejoras; lo que no, déjalo vacío ("").`;

/** Lo que se manda a la IA: datos públicos, rasgos, marcadores y los textos de partida. Nada de nadie. */
export function peticionDeLaIa(
  datos: Record<string, unknown>,
  rasgos: RasgosDeLaCarrera,
  marcadores: Record<string, string>,
  base: TextosDeLaGuia,
): { sistema: string; prompt: string } {
  const lista = Object.entries(marcadores)
    .map(([k, v]) => `{{${k}}} = ${v}`)
    .join("\n");
  return {
    sistema: SISTEMA_DE_LA_GUIA,
    prompt: `Marcadores (úsalos tal cual; su texto lo pone el código):\n${lista}\n\nDatos públicos (JSON):\n${JSON.stringify({ carrera: datos, rasgos })}\n\nTextos de partida (JSON, mejóralos sin cifras):\n${JSON.stringify(base)}`,
  };
}

/** Llama al redactor y pone encima lo que pase el validador; si no hay redactor o falla, la base. */
export async function textosDeLaIa(
  redactor: RedactorDeLaGuia | null,
  datos: Record<string, unknown>,
  rasgos: RasgosDeLaCarrera,
  marcadores: Record<string, string>,
  base: TextosDeLaGuia,
  ctx: ContextoDelValidador,
): Promise<{ textos: TextosDeLaGuia; rechazos: RechazoDeTexto[]; aplicados: string[]; uso: UsoDeLaIaDeLaGuia | null; conIa: boolean }> {
  if (!redactor) return { textos: base, rechazos: [], aplicados: [], uso: null, conIa: false };
  let r: Awaited<ReturnType<RedactorDeLaGuia>>;
  try {
    r = await redactor(peticionDeLaIa(datos, rasgos, marcadores, base));
  } catch {
    return { textos: base, rechazos: [], aplicados: [], uso: null, conIa: false };
  }
  const leido = ESQUEMA_DE_TEXTOS.safeParse(r.textos);
  if (!leido.success) return { textos: base, rechazos: [], aplicados: [], uso: r.uso, conIa: false };
  const { textos, rechazos, aplicados } = aplicarTextos(base, leido.data, marcadores, ctx);
  return { textos, rechazos, aplicados, uso: r.uso, conIa: true };
}
