/**
 * LOS TEXTOS DE LA GUÍA DE CARRERA (docs/specs/preparar-carrera/GUIA-CARRERA.md §5):
 * su FORMA en la hoja (`TextosDeLaGuia`, lo que pinta cada página) y los textos
 * FIJOS de la media página de comer y beber (TEXTOS §4) y del cierre (la
 * llamada a pedir el plan personal y el contacto del entrenador).
 *
 * Quién escribe cada texto ya no es de aquí: las plantillas por reglas, la IA y
 * las enmiendas del entrenador son del motor único (`motor/redaccion.ts`,
 * `motor/enmiendas.ts`), y lo aprobado llega como `secciones` de la estructura.
 * `textosDeLasSecciones` solo las reparte en las piezas de cada hoja (la
 * portada en titular y subtitular, la carrera en entradilla y párrafos, las
 * frases), con las cifras YA puestas por el motor.
 *
 * Puro. Lo usan `guia-carrera.ts`, el motor (`motor/redaccion.ts`, la forma y
 * `MAX_FRASES`) y el pintor (`components/preparacion-carrera/guia-carrera.tsx`).
 */

import type { DisciplinaDeLaGuia, SeccionDelInforme } from "./modelo";
import { unidadesPegadas } from "./rango";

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

/** Una a toda página y dos en las cabeceras de sección. */
export const MAX_FRASES = 3;

const NOMBRE_DISCIPLINA: Record<DisciplinaDeLaGuia, string> = {
  maraton: "maratón",
  media: "media maratón",
  "10k": "10K",
  "5k": "5K",
  triatlon: "triatlón",
  otra: "carrera",
};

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

/** Lo primero de TEXTOS §4.3 en el informe PERSONAL (el que da bandas; la guía no da ninguna). */
export const LAS_CIFRAS_SON_BANDAS = "Las cifras son bandas, no una cantidad exacta para ti: la gente suda muy distinto.";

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

/**
 * Lo que la organización dice que da, en «Comer y beber» (junto a los km de los geles): su texto
 * literal entre comillas, sin marca ni calificativos (VALIDACION-SALUD-CONSUMO §3.3).
 */
export const PRODUCTOS_DE_LA_ORGANIZACION = {
  titulo: "Según la organización",
} as const;

/** El pie de la media página de comer y beber: lo personal no está aquí; cómo pedirlo, en el cierre. */
export const GANCHO_DE_COMER = "Cuánto comer y beber por hora, y qué los días antes, es personal: no va en esta guía (mira la última página).";

/** Lo fijo de «El tiempo y la luz» con la previsión hora a hora y el viento en el recorrido (QA 30-nov). */
export const TEXTOS_DEL_TIEMPO = {
  se_actualiza: "La previsión se actualiza: mírala otra vez el día antes.",
  /** Sin previsión y la carrera aún lejos: el horizonte de verdad (`R10.horizonte_prevision_dias`), no un número escrito a mano. */
  desde_n_dias: (n: number) => `La previsión real se puede dar a partir de ${n} días antes de la carrera.`,
  /** Sin previsión y ya dentro del horizonte (la guía se hizo antes, o la consulta no llegó). */
  sin_consultar: "Esta guía se hizo sin la previsión real: mírala los días antes de la carrera.",
  hora_a_hora: "Hora a hora",
  pie_de_las_horas: "Entre paréntesis, las rachas; la flecha, hacia dónde sopla.",
  lluvia_de_la_hora: "La lluvia es la de la hora anterior.",
  sin_lluvia: "Sin lluvia prevista en esas horas.",
} as const;

/** El título de la hoja del plan de ritmo de la guía (la continuación de «El recorrido»). */
export const TITULO_DEL_RITMO_DE_LA_GUIA = "El ritmo por tramos";

/** «El tiempo» solo señala dónde está el viento por tramos: en la gráfica del ritmo (una gráfica, no un segundo sitio). */
export const VIENTO_EN_EL_RITMO_DE_LA_GUIA = `El viento por tramos, a la hora de paso, va en «${TITULO_DEL_RITMO_DE_LA_GUIA}» (la hoja del recorrido): ya metido en el esfuerzo de cada tramo.`;

/** La hoja del ritmo con el plan LLANO (un tramo, sin viento que marque): en vez de la clave de los %. */
export function ritmoLlanoDeLaGuia(viento: "prevision" | "sin_prevision" | "sin_trazado"): string {
  const nota = viento === "sin_prevision" ? " (sin contar el viento: aún no hay previsión)" : viento === "sin_trazado" ? " (sin contar el viento: falta la línea del recorrido)" : "";
  return `Recorrido llano: con el mismo esfuerzo, el mismo ritmo de principio a fin${nota}.`;
}

/** Para quién vale el viento por tramos (una guía es igual para todos). */
export function referenciaDelViento(salida: string, duracion: string): string {
  return `El viento, a la hora de paso de quien sale a las ${salida} y tarda ${duracion}.`;
}


/**
 * Lo que dice el recuadro de la previsión del informe personal: SUS horas de carrera y
 * qué WBGT es (el máximo de la mañana, el del motor: R7 y H1), en frases enteras y en
 * la voz del entrenador (QA 2-dic: «El WBGT, el máximo de la mañana.» no era una frase).
 */
export function horasDeLaPrevisionPersonal(salida: string, llegada: string, consultada: string | null): string {
  return `En tus horas de carrera, de ${salida} a ${llegada}${consultada ? ` (consultada el ${consultada})` : ""}. El calor para correr es el de la hora más dura: con él te ajusto la bebida y, si aprieta, el ritmo.`;
}

/** El punto cardinal de DONDE VIENE el viento (0° = norte), en ocho: N, NE, E, SE, S, SO, O, NO. */
export function puntoCardinal(grados: number): string {
  const P = ["N", "NE", "E", "SE", "S", "SO", "O", "NO"] as const;
  return P[Math.round((((grados % 360) + 360) % 360) / 45) % 8]!;
}

/*
 * ── El cierre: la última hoja (decisión del dueño, 30-nov) ───────────────
 * La guía la reparte el entrenador a quien la quiera; el cierre, en su voz
 * (primera persona, firma él), dice qué NO tiene (lo personal) y cómo pedirlo:
 * escribirle por privado y él manda el enlace del formulario. Sin correo del servidor (no hay correos
 * automáticos) y sin inventar teléfonos ni redes: el contacto es de cada
 * entrenador (`EntrenadorDeLaGuia.contacto_publico`) y, sin él, «por privado».
 *
 * Es información de un servicio, no publicidad con declaraciones de salud
 * (VALIDACION-SALUD-CONSUMO §3: nada de «rinde más», «mejor», ni propiedades
 * de un alimento) y no se vende como consejo dietético (TEXTOS §4.1, AB-04):
 * por eso el título habla del día de la carrera, no de un «plan de nutrición».
 */

/** Lo que va tras «Escríbeme» si el entrenador no da otro contacto. */
export const CONTACTO_POR_DEFECTO = "por privado";

export const CIERRE_DE_LA_GUIA = {
  antetitulo: "Lo que esta guía no tiene",
  titulo: "Tu plan personal para el día de la carrera",
  /** Lo que lleva el informe personal (motor/secciones.ts: tomas, ritmo, día D, días previos). */
  lista: {
    tomas: "Qué tomar y cuándo, con lo que da la organización y tu tiempo objetivo",
    ritmo: "Tu ritmo en cada tramo del recorrido",
    dia_con_oleadas: "El día por horas, desde tu oleada",
    dia_sin_oleadas: "El día por horas, del despertador a la salida",
    previos: "Los días de antes y el desayuno de ese día",
  },
} as const;

/** El contacto público limpio: una frase corta que sigue a «Escríbeme» («por privado», «por Instagram, @club»). */
export function contactoPublico(texto: string | null | undefined): string {
  const t = (texto ?? "").replace(/\s+/g, " ").trim().replace(/[.;,:]+$/, "");
  return t || CONTACTO_POR_DEFECTO;
}

/** El enlace del formulario, si es un `https://` de verdad (nunca se inventa ni se acepta otro esquema). */
export function enlaceDelFormulario(texto: string | null | undefined): string | null {
  const t = (texto ?? "").trim();
  if (!t) return null;
  try {
    const u = new URL(t);
    return u.protocol === "https:" && u.hostname.includes(".") ? u.toString() : null;
  } catch {
    return null;
  }
}

/**
 * La llamada del cierre, en PRIMERA PERSONA: habla el entrenador, que firma
 * debajo (el dueño, 30-nov). «¿Quieres el tuyo, con tus tomas, tu ritmo por
 * tramos y tu oleada? Escríbeme por privado y te mando el formulario.» Con el
 * formulario público encendido (`enlace_formulario`): «Déjame tus datos aquí y
 * te lo preparo» y el enlace.
 */
export function llamadaDelCierre(o: { contacto: string | null | undefined; formulario?: string | null; oleadas: boolean }): {
  pregunta: string;
  accion: string;
  /** El formulario donde dejar los datos, si está encendido; si no, `null`. */
  enlace: string | null;
  /** La lista del cierre, en orden (el día por horas, desde la oleada si la carrera sale por oleadas). */
  lista: Array<keyof typeof CIERRE_DE_LA_GUIA.lista>;
} {
  const lo = o.oleadas ? "tus tomas, tu ritmo por tramos y tu oleada" : "tus tomas y tu ritmo por tramos";
  const enlace = enlaceDelFormulario(o.formulario);
  return {
    pregunta: `¿Quieres el tuyo, con ${lo}?`,
    accion: enlace ? "Déjame tus datos aquí y te lo preparo." : `Escríbeme ${contactoPublico(o.contacto)} y te mando el formulario.`,
    enlace,
    lista: ["tomas", "ritmo", o.oleadas ? "dia_con_oleadas" : "dia_sin_oleadas", "previos"],
  };
}

/*
 * ── «Pásala a tu grupo» (PROPUESTA-MEJORAS-2026-11-30 F1) ─────────────────
 * La guía viaja por los grupos de los clubes. El cierre lo pide en la voz del
 * entrenador y, con el formulario encendido (`llamada.enlace`, lo arma quien
 * arma el enlace: aquí solo se lee), lleva su QR (también pequeño en la
 * portada) y el mensaje de WhatsApp ya escrito que el corredor reenvía: `wa.me`
 * SIN número, elige él a quién. Sin rastreo ni cookies: el enlace va tal cual.
 */
export const PASALA_A_TU_GRUPO = {
  titulo: "Pásala a tu grupo",
  texto: "Reenvía este PDF a tu club o a tus amigos: la guía es igual para todos.",
  boton: "Mandarla por WhatsApp",
  /** Bajo el QR pequeño de la portada. */
  qr_portada: "Tu plan personal",
  /** Junto al QR del cierre (habla el entrenador). */
  qr_cierre: "Escanéalo y te preparo el tuyo",
} as const;

/** El `wa.me` con el mensaje para el grupo (sin número: lo manda el corredor a quien quiera), o `null` sin formulario. */
export function enlaceParaElGrupo(o: { carrera: string; entrenador: string | null; enlace: string | null }): string | null {
  if (!o.enlace) return null;
  const de = o.entrenador?.trim() ? `, de ${o.entrenador.trim()}` : "";
  const texto = `La guía de ${o.carrera}${de}: recorrido, avituallamientos, tiempo y logística. El plan personal se pide aquí: ${o.enlace}`;
  return `https://wa.me/?text=${encodeURIComponent(texto)}`;
}

/** Lo que se dice de la disciplina en la portada («maratón», «triatlón»). */
export const nombreDeLaDisciplina = (d: DisciplinaDeLaGuia) => NOMBRE_DISCIPLINA[d];

/* ── De las secciones aprobadas a las piezas de cada hoja ────────────────── */

/** Las piezas de un texto de varias (`SEPARADOR_DE_PIEZAS`: una línea en blanco), limpias. */
const piezas = (texto: string) =>
  texto
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean);

/**
 * Las secciones de la estructura (ya con las cifras puestas y las enmiendas
 * aplicadas) como los textos de cada hoja. Una sección oculta (`visible:
 * false`) da texto vacío; la hoja la quita el pintor. Las claves de la guía
 * se fundieron con las del informe (`CLAVE_DE_LA_GUIA`, motor/secciones.ts).
 */
export function textosDeLasSecciones(secciones: ReadonlyArray<Pick<SeccionDelInforme, "clave" | "texto" | "visible">> | null | undefined): TextosDeLaGuia {
  const de = (clave: string) => {
    const s = (secciones ?? []).find((x) => x.clave === clave);
    // Con cada cifra pegada a su unidad (`unidadesPegadas`): en la hoja, «42,195 km» no se parte.
    return s && s.visible !== false ? unidadesPegadas(s.texto) : "";
  };
  const portada = piezas(de("portada"));
  const prueba = piezas(de("prueba"));
  return {
    portada: { titular: portada[0] ?? "", subtitular: portada.slice(1).join(" ") },
    carrera: { entradilla: prueba[0] ?? "", parrafos: prueba.slice(1) },
    tiempo: piezas(de("tiempo")).join(" "),
    recorrido: piezas(de("recorrido")).join(" "),
    avituallamientos: piezas(de("avituallamientos")).join(" "),
    comer_y_beber: piezas(de("nutricion")).join(" "),
    logistica: piezas(de("logistica")).join(" "),
    dia_d: piezas(de("dia_d")).join(" "),
    alrededores: piezas(de("entorno")).join(" "),
    frases: piezas(de("frase")).slice(0, MAX_FRASES),
    cierre: piezas(de("cierre")).join(" "),
  };
}

