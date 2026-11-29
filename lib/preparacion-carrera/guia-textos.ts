/**
 * LOS TEXTOS DE LA GUÍA DE CARRERA (docs/specs/preparar-carrera/GUIA-CARRERA.md §5):
 * su FORMA en la hoja (`TextosDeLaGuia`, lo que pinta cada página) y los textos
 * FIJOS de la media página de comer y beber (TEXTOS §4).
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
    return s && s.visible !== false ? s.texto : "";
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

