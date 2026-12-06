/**
 * ORIGINAL; `entrenos-atleta/lib/preparacion-carrera/modelo.ts` es su ESPEJO
 * idéntico (`npm run espejo:check` del atleta). Un cambio aquí se copia allí
 * en el mismo paso.
 *
 * «PREPARAR CARRERA»: LA FORMA de sus datos, en un solo sitio (spec
 * docs/specs/preparar-carrera/DISENO.md; migración 20261127100000):
 *   · una ENTRADA DEL CATÁLOGO común (`carreras_catalogo`): recorrido por
 *     tramo, avituallamientos, cortes, normativa, clima típico y fuentes;
 *   · un INFORME (`informes_carrera`): lo que se usó (entradas), los números
 *     (cifras: hidratos en g/h y bandas baja/moderada/alta de hidratación y
 *     sodio — brief docs/investigacion/hidratacion-y-calor-evidencia.md §10:
 *     NUNCA L/h ni mg/h personalizados), la prosa por secciones y su
 *     regeneración a D-7 con la previsión real.
 *
 * OJO CON LAS PALABRAS: aquí «carrera» como TRAMO es la carrera a pie (como
 * en los ficheros de datos y en lib/corpus); la carrera-evento es la entrada
 * del catálogo o la `carreras` del entrenador. La distancia «media» de los
 * ficheros (media maratón, media distancia) no se usa como banda: las bandas
 * son baja · moderada · alta.
 *
 * `deporte` y `distancia` del catálogo usan el vocabulario cerrado de
 * `carreras` (lib/periodization/vocabulario-modalidad.ts de la app del
 * entrenador; la base lo comprueba con su CHECK): aquí van como texto para
 * no duplicarlo en Nexo.
 *
 * LOS PRODUCTOS (nutrición por tomas, NUTRICION-TOMAS.md §1): la respuesta
 * `productos` y el `productos_ref` de los avituallamientos tienen su forma en
 * `productos.ts`; aquí solo se enchufan.
 *
 * Lo usan: el importador (`catalogo-desde-json.ts`, solo entrenador), las
 * lecturas de las dos apps (`*-queries.ts`), la solicitud pública de Nexo, las
 * reglas (`reglas.ts`), el motor (`informe.ts`, `motor/preparar.ts`) y el cron
 * de D-7. Puro: sin red, sin base, sin reloj propio.
 */

import type { DiaD } from "./dia-d";
import type { TramoDeAvituallamientos } from "./estrategia-avituallamientos";
import { logisticaDesdeJson, type Logistica } from "./logistica";
import type { EntornoDelInforme } from "./entorno-del-informe";
import type { LuzDeLaCarrera } from "./luz";
import type { MaterialDelInforme } from "./material";
import type { Alcance, ClaveDeSeccion } from "./motor/secciones";
import type { PlanDelInforme } from "./plan";
import { productosDeLaCarreraDesdeJson, validarProductosElegidos, type ProductoDeLaCarrera, type ProductoElegido } from "./productos";
import type { ParametrosDelEntrenador } from "./reglas";
import { CLAVE_DEL_HOTEL, validarHotel, type HotelDeLaRespuesta } from "./hotel/respuesta";

/** La clave de una sección: la tabla `SECCIONES` (`motor/secciones.ts`) es su único sitio. */
export type { ClaveDeSeccion };

/* ── Los nombres en la base (un sitio) ───────────────────────────────────── */

export const TABLAS_PREPARAR = {
  catalogo: "carreras_catalogo",
  informes: "informes_carrera",
  peticiones: "peticiones_informe",
  destinatarios: "destinatarios_comerciales",
} as const;

/**
 * LA DIRECCIÓN PÚBLICA de un entrenador en Nexo, `/preparar/<entrenador>/<carrera>`
 * («borja»): la misma forma que el CHECK de `formularios_publicos.slug` (la
 * 49): minúsculas, cifras y guiones, 3–40, sin guion en los bordes. Nunca el uuid.
 */
export const FORMA_DEL_ENTRENADOR = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;

/** La forma de la clave de una carrera del catálogo en la dirección («maraton-valencia»). */
export const FORMA_DE_LA_CLAVE = /^[a-z0-9-]{3,80}$/;

/**
 * La ruta del formulario público de un entrenador para una carrera
 * (`/preparar/borja/maraton-valencia`), o null si falta o no vale algo: sin
 * dirección no hay enlace (nunca uno roto).
 */
export function rutaDelFormularioPublico(entrenador: string | null | undefined, clave: string | null | undefined): string | null {
  if (!entrenador || !clave || !FORMA_DEL_ENTRENADOR.test(entrenador) || !FORMA_DE_LA_CLAVE.test(clave)) return null;
  return `/preparar/${entrenador}/${clave}`;
}

/**
 * Las RPC de las migraciones 20261127100000, 20261127110000 (la segunda, «a
 * mano») y 20261128160000 (el motor único). Las del entrenador del motor
 * (abrir, guardar y aprobar versiones, entregar…) viven en `motor/servidor.ts`.
 */
export const RPC_PREPARAR = {
  // Servidor, secreto `preparar_carrera`.
  // El formulario sin correo (migración 20261130100000): pedir = queda pedida y
  // la ficha del enlace personal se enseña en pantalla. Las de antes
  // (`informe_publico_solicitar`, `informe_publico_confirmar`) están retiradas.
  // Por entrenador (migración 20261201190000, la 49): pedir lleva la DIRECCIÓN
  // del entrenador (`p_entrenador_slug`) y la base resuelve a quién va.
  pedir: "informe_publico_pedir",
  /** ¿Está encendido el formulario en esta dirección? (el proxy da 404 si no). */
  entrenador: "informe_publico_entrenador",
  /** La página del formulario: `{ nombre }` del entrenador de esta dirección si está encendida; si no, null (la 50). */
  formulario: "informe_publico_formulario",
  /** (58) El proxy suma 1 a las visitas de la guía o del formulario con `?o=` (solo totales; `visitas.ts`). */
  contarVisita: "preparar_contar_visita",
  /** El nombre del entrenador de una petición, para su enlace personal (la 50). */
  entrenadorDeLaFicha: "peticion_informe_entrenador",
  /** El entrenador, con su sesión (o el script, con la clave de servicio): su dirección y si está encendida. */
  formularioDelEntrenador: "formulario_publico_del_entrenador",
  ver: "peticion_informe_ver",
  sinD7: "peticion_informe_sin_d7",
  registrarEnvio: "preparar_carrera_registrar_envio",
  paraRegenerar: "informes_carrera_para_regenerar",
  borrar: "peticion_informe_borrar",
  bajaComercial: "peticion_informe_baja_comercial",
  bajaDestinatario: "destinatario_comercial_baja",
  // El atleta, con su sesión: se lo pide a su entrenador (no genera ni toca lo entregado, D6).
  solicitarDelAtleta: "informe_carrera_solicitar",
  // El cron RGPD, secreto `rgpd_purga`.
  purgar: "preparar_carrera_purgar",
} as const;

/* ── El catálogo ─────────────────────────────────────────────────────────── */

/** Lo seguro que es la fecha (vocabulario de docs/specs/preparar-carrera/datos/LEEME.md; CHECK en la base). */
export const ESTADOS_DE_FECHA = [
  "confirmada_oficial",
  "confirmada_fuente_institucional",
  "confirmada_nota_patrocinador",
  "confirmada_fuente_prensa",
  "confirmada_agregador",
  "pendiente_anuncio",
] as const;
export type EstadoDeFecha = (typeof ESTADOS_DE_FECHA)[number];

/** Los tramos de un recorrido. «carrera» = a pie. */
export const TRAMOS = ["natacion", "bici", "carrera"] as const;
export type Tramo = (typeof TRAMOS)[number];

/** Un tramo del recorrido, con lo que publique la organización (lo demás, `null` o ausente). */
export interface TramoDelRecorrido {
  distancia_m?: number | null;
  desnivel_positivo_m?: number | null;
  /** «Flat», «Rolling», «Hilly»: tal cual lo dice la organización. */
  perfil?: string | null;
  vueltas?: number | string | null;
  circuito?: string | null;
  tipo_circuito?: string | null;
  /** Solo natación: «mar», «lago», «río», «embalse». */
  agua?: string | null;
  temperatura_agua_c?: number | null;
  neopreno_habitual?: boolean | string | null;
  /** Solo bici. */
  drafting_permitido?: boolean | null;
  /** El texto oficial del recorrido y su idioma. */
  texto_oficial?: string | null;
  idioma_texto?: string | null;
  notas?: string[];
}

export type Recorrido = Partial<Record<Tramo, TramoDelRecorrido>>;

/** Un punto (o una serie) de avituallamiento: en qué tramo, en qué km (como lo publican) y qué dan. */
export interface PuntoDeAvituallamiento {
  tramo: Tramo | null;
  /** «5, 10, 15 y meta», «aprox. cada 2 km»: el texto publicado, sin interpretar. */
  km: string;
  da: string[];
  nota?: string | null;
}

export interface Avituallamientos {
  puntos: PuntoDeAvituallamiento[];
  /** Productos oficiales por clase (agua, isotónica, geles, barritas, sal): el texto publicado, lo que pinta Nexo. */
  productos: Record<string, string | null> | null;
  textos_oficiales: string[];
  nota: string | null;
  /**
   * El enlace ESTRUCTURADO de lo que da un puesto (`puntos[].da`) a un producto
   * del catálogo, con su certeza (`productos.ts`; lo escribe
   * `scripts/catalogo/productos-nutricion.ts`). Los km no se duplican: siguen
   * en `puntos[].km`. Opcional: las fichas de antes no lo traen.
   */
  productos_ref?: ProductoDeLaCarrera[];
}

export interface Cortes {
  resumen: string | null;
  textos_oficiales: string[];
  url: string | null;
  nota: string | null;
}

/** Lo TÍPICO del mes en la sede (no una previsión). */
export interface ClimaTipico {
  mes: string | null;
  aire_max_c: number | null;
  aire_min_c: number | null;
  aire_medio_c: number | null;
  agua_c: number | null;
  viento_kmh: number | null;
  humedad_pct: number | null;
  nota: string | null;
}

/**
 * LA LOGÍSTICA OFICIAL (`carreras_catalogo.logistica`): su forma y su lectura
 * son de `logistica.ts` (un sitio; contrato en DISENO-chatbot-y-entorno.md §7.2).
 */
/** La columna nueva (migración del entorno y la logística, 28-nov): se pide aparte para tolerar que aún no exista. */
export const COLUMNA_LOGISTICA = "logistica";

/** Una fila de `carreras_catalogo`. */
export interface EntradaDelCatalogo {
  id: string;
  clave: string;
  edicion: number;
  nombre: string;
  organizador: string | null;
  deporte: string;
  distancia: string | null;
  distancia_oficial: string | null;
  fecha: string | null;
  fecha_anterior: string | null;
  fecha_estado: EstadoDeFecha;
  ciudad: string | null;
  provincia: string | null;
  comunidad: string | null;
  pais: string;
  region: string | null;
  lat: number | null;
  lon: number | null;
  hora_salida: string | null;
  web_oficial: string | null;
  guia_atleta_url: string | null;
  descripcion: string | null;
  recorrido: Recorrido;
  avituallamientos: Avituallamientos | null;
  cortes: Cortes | null;
  normativa_url: string | null;
  normativa_general_url: string | null;
  normativa_texto: string | null;
  normativa_resumen: string | null;
  clima_tipico: ClimaTipico | null;
  participantes_aprox: number | null;
  inscripcion_estado: string | null;
  sello: string | null;
  notas: string[];
  extra: Record<string, unknown>;
  /** La URL de cada dato: `{ "fecha": "https://…", "recorrido.bici.perfil": "https://…" }`. */
  fuentes: Record<string, string>;
  verificado_at: string | null;
  /** La logística oficial; `null` si no hay (o la columna aún no existe en la base). */
  logistica: Logistica | null;
}

/** Lo que se pide a la base de una entrada del catálogo (todas sus columnas de contenido). */
export const COLUMNAS_CATALOGO =
  "id, clave, edicion, nombre, organizador, deporte, distancia, distancia_oficial, fecha, fecha_anterior, fecha_estado, " +
  "ciudad, provincia, comunidad, pais, region, lat, lon, hora_salida, web_oficial, guia_atleta_url, descripcion, recorrido, " +
  "avituallamientos, cortes, normativa_url, normativa_general_url, normativa_texto, normativa_resumen, clima_tipico, " +
  "participantes_aprox, inscripcion_estado, sello, notas, extra, fuentes, verificado_at";

/* ── El informe ──────────────────────────────────────────────────────────── */

/** Las bandas de hidratación y sodio (Baker 2017: low · moderate · high). Nunca una cifra personal. */
export const BANDAS = ["baja", "moderada", "alta"] as const;
export type Banda = (typeof BANDAS)[number];

/** Una banda, o por qué no la hay (menos de 60 min no se dice nada: brief §10.a). */
export interface BandaDelInforme {
  banda: Banda | null;
  motivo: "menos_de_60_min" | "sin_datos" | null;
}

/** Hidratos por hora, en gramos. */
export interface RangoGramosHora {
  min: number;
  max: number;
}

export const ORIGENES_DEL_CLIMA = ["tipico", "prevision"] as const;
export type OrigenDelClima = (typeof ORIGENES_DEL_CLIMA)[number];

/** El tiempo que usó el informe: lo típico del mes o la previsión real (D-7). */
export interface ClimaDelInforme {
  origen: OrigenDelClima;
  aire_max_c: number | null;
  aire_min_c: number | null;
  agua_c: number | null;
  humedad_pct: number | null;
  viento_kmh: number | null;
  /** WBGT estimado (Liljegren), si se calculó: brief §10.b. */
  wbgt_c: number | null;
  /** Cuándo se pidió la previsión (ISO), si es previsión. */
  consultado_at: string | null;
  fuente: string | null;
  /**
   * La previsión HORA A HORA de la ventana de la carrera (de la primera salida a la
   * última llegada típica), solo si es previsión. Opcional: las versiones de antes
   * del 30-nov no la traen. Lo típico del mes no tiene horas.
   */
  horas?: HoraDelClima[];
}

/** Una hora de la previsión de la carrera (hora de Madrid), tal y como la da Open-Meteo. */
export interface HoraDelClima {
  /** «10:00», hora de Madrid. */
  hora: string;
  temp_c: number;
  sensacion_c: number | null;
  humedad_pct: number;
  viento_kmh: number;
  racha_kmh: number | null;
  /** De dónde VIENE el viento (0° = norte, 90° = este). */
  viento_dir: number;
  /** Lluvia de la hora anterior (mm) y su probabilidad (%), como la da Open-Meteo. */
  lluvia_mm: number | null;
  lluvia_prob: number | null;
}

export interface CifrasDelInforme {
  duracion_estimada_min: number | null;
  hidratos_g_h: RangoGramosHora | null;
  hidratacion: BandaDelInforme;
  sodio: BandaDelInforme;
  clima: ClimaDelInforme | null;
  /** Claves de avisos fijos («calor_alto», «sin_coordenadas»…), sin texto libre. */
  avisos: string[];
  /** El día de la carrera por horas (`dia-d.ts`): solo con hora de salida. Opcional: las filas de antes no lo traen. */
  dia_d?: DiaD | null;
  /** Amanecer, puesta de sol y diferencia horaria con la península (`luz.ts`). */
  luz?: LuzDeLaCarrera | null;
  /** La lista de material por claves y el neopreno (`material.ts`). */
  material?: MaterialDelInforme | null;
  /**
   * TODO lo que calcularon las reglas R1–R12 y H1–H2 (`reglas.ts`), cada
   * salida con su regla y su grado de evidencia: lo que pinta el informe
   * (tablas, calendario, ritmos, avituallamientos). La prosa se escribe
   * ENCIMA y no cambia ningún número. Opcional: las filas de antes no lo traen.
   */
  plan?: PlanDelInforme | null;
  /** Los rasgos de la carrera que eligen los textos por reglas (`motor/redaccion.ts`). Opcional: las filas de antes no lo traen. */
  rasgos?: RasgosDeLaCarrera | null;
  /** Los puestos por km con lo que dan (`estrategia-avituallamientos.ts`, la tabla de la guía). Opcional. */
  avituallamientos?: TramoDeAvituallamientos[] | null;
}

/* ── Los rasgos de una carrera (eligen los textos por reglas) ────────────── */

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

/**
 * Un trozo del informe (o de la guía), con las URL de las que sale. Las claves,
 * su orden y sus títulos son de `SECCIONES` (`motor/secciones.ts`). Las tablas
 * (logística, día D, material, entorno) las pinta el código desde `cifras`; su
 * fila aquí solo lleva, si acaso, una frase y si se ve.
 */
export interface SeccionDelInforme {
  clave: ClaveDeSeccion;
  titulo: string;
  texto: string;
  fuentes: string[];
  /** Quién redactó el texto: la IA (validada), las reglas (sin IA, o si la IA no pasó el validador) o el entrenador (una enmienda). */
  origen?: "ia" | "reglas" | "entrenador";
  /** `false` = el entrenador la ocultó: no se pinta y el chat no la cuenta. Ausente = se ve (filas de antes). */
  visible?: boolean;
  /** Los `{{marcadores}}` que usó el texto (para el conflicto de §3.3: si cambia su valor). */
  marcadores?: string[];
}

export const ESTADOS_DEL_INFORME = ["pendiente", "listo", "error"] as const;
export type EstadoDelInforme = (typeof ESTADOS_DEL_INFORME)[number];

/**
 * Lo que contesta la persona en el formulario (y el atleta en Nexo): SOLO
 * estas claves, en TRAMOS, y NADA DE SALUD — ni peso, ni historial digestivo,
 * ni sexo, ni fecha de nacimiento, ni texto libre (docs/legal/preparar-carrera/
 * REGISTRO.md §2.1; DU-01 cerrado: no se pide). La carga de hidratos de los
 * días previos va en gramos por comida y una tabla general por kilos; con SU
 * peso, la cuenta la hace su navegador (`cargaConMiPeso`, VALIDACION-PESO): su
 * peso no se pide, no se recibe ni se guarda. La base lo comprueba igual
 * (`private.informes_respuestas_validas`; un test vigila que coinciden).
 */
export const VALORES_DE_RESPUESTA = {
  objetivo: ["terminar", "mejorar", "competir"],
  experiencia: ["primera_vez", "repite"],
  volumen_semanal_h: ["menos_de_3", "3_a_6", "6_a_10", "mas_de_10"],
  sesion_larga_min: ["menos_de_60", "60_a_120", "120_a_180", "mas_de_180"],
  /** Los hidratos que YA toma en entrenos (práctica de entreno, no un síntoma). */
  hidratos_entreno_g_h: ["nunca", "hasta_30", "30_a_60", "mas_de_60"],
  /** La distancia de su marca reciente (últimos 2 meses), para el rango de ritmo de Riegel (R7). */
  marca_distancia: ["5k", "10k", "media", "maraton"],
  /**
   * La cafeína en carrera (NUTRICION-TOMAS.md §3.5): si la quiere y si ya la
   * ha probado en entrenos (práctica de entreno, como `hidratos_entreno_g_h`:
   * no es dato de salud). Solo con las dos en «si» (y adulto) hay cafeína.
   */
  cafeina_quiere: ["si", "no"],
  cafeina_probada: ["si", "no"],
} as const;

type ClaveDeTramo = keyof typeof VALORES_DE_RESPUESTA;

/**
 * Además de los tramos, dos números enteros opcionales: el tiempo objetivo en
 * minutos y el de la marca reciente en SEGUNDOS (un minuto es un 4 % de un
 * 5 km: no basta). Rendimiento, no salud. La base repite estos límites.
 */
export const LIMITES_NUMERICOS_DE_RESPUESTA = {
  tiempo_objetivo_min: [10, 3000],
  marca_s: [600, 36000],
} as const;

type ClaveNumerica = keyof typeof LIMITES_NUMERICOS_DE_RESPUESTA;

/**
 * Lo que va a tomar en carrera: hasta 6 productos, del catálogo o escritos de
 * su envase (`ProductoElegido`, `validarProductosElegidos` en `productos.ts`;
 * la base, `private.productos_elegidos_validos`). Es una respuesta más: el
 * entrenador la corrige con la enmienda `respuesta.productos`. NO va a la IA.
 */
export const CLAVE_DE_PRODUCTOS = "productos";

/**
 * «Mi hotel» (`hotel/respuesta.ts`, `validarHotel`; la base,
 * `private.hotel_valido`, migración 46): SOLO un punto `{ lat, lon }` con 3
 * decimales (~110 m), nunca la dirección ni el nombre. Ubicación de la
 * persona: NO va a la IA (`entradasParaLaIA` la quita) y vive solo en el
 * informe (se borra con él).
 */
export { CLAVE_DEL_HOTEL };

export const CLAVES_DE_RESPUESTA = [
  ...(Object.keys(LIMITES_NUMERICOS_DE_RESPUESTA) as ClaveNumerica[]),
  ...(Object.keys(VALORES_DE_RESPUESTA) as ClaveDeTramo[]),
  CLAVE_DE_PRODUCTOS,
  CLAVE_DEL_HOTEL,
] as const;

export type RespuestasDelFormulario = { [K in ClaveNumerica]?: number | null } & {
  [K in ClaveDeTramo]?: (typeof VALORES_DE_RESPUESTA)[K][number] | null;
} & { productos?: ProductoElegido[] | null; hotel?: HotelDeLaRespuesta | null };

/** Solo el tramo que hace falta. Menos de 14 no se guarda (la RPC lo para). */
export const TRAMOS_DE_EDAD = ["18_o_mas", "14_a_17", "menos_de_14"] as const;
export type TramoDeEdad = (typeof TRAMOS_DE_EDAD)[number];

/**
 * ¿Usa el informe de Nexo el peso guardado del atleta (`body_weight_kg`)? NO
 * (DU-10 = no, mientras la calculadora local: docs/legal/preparar-carrera/
 * VALIDACION-PESO.md). La calculadora del informe no lee la ficha: el peso lo
 * escribe la persona en su dispositivo y no sale de él. El A4 lleva la tabla
 * general por kilos, como la página pública.
 */
export const USAR_PESO_DEL_ATLETA = false;

/** La foto de la carrera que usó el informe (sobrevive a cambios del catálogo). */
export type FotoDeLaCarrera = Pick<
  EntradaDelCatalogo,
  | "clave"
  | "edicion"
  | "nombre"
  | "deporte"
  | "distancia"
  | "fecha"
  | "ciudad"
  | "pais"
  | "hora_salida"
  | "recorrido"
  | "avituallamientos"
  | "cortes"
  | "clima_tipico"
  | "fuentes"
  | "distancia_oficial"
  | "descripcion"
  | "web_oficial"
  | "guia_atleta_url"
  | "normativa_url"
  | "normativa_general_url"
  | "normativa_resumen"
  | "logistica"
> &
  // Del motor único (28-nov): el chat lee la foto aprobada, no la ficha viva; la guía pinta el sello y la nota de la
  // salida (`notas`). Opcionales: las fotos de antes no los traen.
  Partial<Pick<EntradaDelCatalogo, "lat" | "lon" | "provincia" | "fecha_estado" | "participantes_aprox" | "sello" | "notas">>;

/** Lo que la IA ve de la carrera: la foto SIN la logística (esta tanda la IA no la recibe), las coordenadas, el sello ni las notas. */
export type FotoParaLaIA = Omit<FotoDeLaCarrera, "logistica" | "lat" | "lon" | "sello" | "notas">;

/** `informes_carrera.entradas`: lo que se usó para hacerlo (queda en la base, no va a la IA). */
export interface EntradasDelInforme {
  respuestas: RespuestasDelFormulario;
  carrera?: FotoDeLaCarrera;
  clima?: ClimaDelInforme;
  /**
   * Los lugares de OpenStreetMap que usó el informe (`entorno-del-informe.ts`):
   * leídos de `carreras_entorno` AL GENERAR (y al rehacer en D-7), recortados
   * a los que se pintan, con su horario de OSM tal cual. No va a la IA.
   */
  entorno?: EntornoDelInforme | null;
  /** Lo del atleta de Nexo que use el generador: tramos y umbrales, nunca salud ni peso (`USAR_PESO_DEL_ATLETA`). */
  atleta?: Record<string, unknown>;
  /** Del motor único: personal (atleta, petición, externo) o genérico (la guía). Ausente = personal. */
  alcance?: Alcance;
  /** Los parámetros del entrenador que se aplicaron (solo lo que cambia: `parametrosCon`). */
  parametros?: ParametrosDelEntrenador | null;
  /** La versión del motor que la hizo (`MOTOR_VERSION`, `motor/preparar.ts`). */
  motor_version?: string;
}

/**
 * LO ÚNICO QUE VE LA IA (`informes_carrera.entradas_ia`), ya minimizado:
 * la carrera (datos públicos), los tramos de la persona, las cifras YA
 * calculadas por el código y el tiempo. Ni nombre, ni correo, ni peso, ni IP,
 * ni identificadores (REGISTRO.md §2.3; también para los atletas de Nexo,
 * aunque hayan dado `ia_salud`). Se arma con `entradasParaLaIA`.
 */
export interface EntradasParaLaIA {
  carrera: FotoParaLaIA;
  respuestas: RespuestasDelFormulario;
  cifras: CifrasDelInforme;
  clima: ClimaDelInforme | null;
}

/**
 * Claves que NUNCA pueden aparecer, a ninguna profundidad, en lo que va a la
 * IA. La base las rechaza con la misma lista (CHECK de `entradas_ia`; un test
 * vigila que coinciden).
 */
export const CLAVES_PROHIBIDAS_PARA_LA_IA = [
  "email",
  // `nombre` NO: es el de la carrera. La persona no da nombre; si algún día lo da, `nombre_pila`.
  "nombre_pila",
  "peso",
  "peso_kg",
  "body_weight_kg",
  "ip",
  "id",
  "peticion_id",
  "athlete_id",
  "coach_id",
  "informe_id",
] as const;

/** Una fila de `informes_carrera`. */
export interface InformeDeCarrera {
  id: string;
  athlete_id: string | null;
  peticion_id: string | null;
  catalogo_id: string | null;
  carrera_id: string | null;
  fecha_carrera: string | null;
  version: number;
  estado: EstadoDelInforme;
  entradas: EntradasDelInforme;
  cifras: CifrasDelInforme | null;
  secciones: SeccionDelInforme[] | null;
  cambios: Record<string, unknown> | null;
  reglas_version: string | null;
  clima_origen: OrigenDelClima | null;
  regenerar_at: string | null;
  generado_at: string | null;
  notificado_at: string | null;
  /** El modelo que redactó la prosa y su coste (USD) de la última versión; null sin IA. */
  modelo: string | null;
  coste_usd: number | null;
  created_at: string;
  updated_at: string;
  /* El ciclo del expediente (20261128160000), lo que ve también el atleta. */
  /** La última petición (Nexo o el entrenador). */
  solicitado_at: string | null;
  /** El rechazo de la última petición (D12) y su motivo corto, que le llega al atleta. */
  rechazado_at: string | null;
  rechazo_motivo: string | null;
  /** Cuándo se entregó lo que hay en la fila. */
  entregado_at: string | null;
  /** Cuántas versiones DISTINTAS se le han entregado: «Actualizado» en Nexo = `entregas_n > 1`. */
  entregas_n: number;
  /**
   * (52) Lo que tiene delante lo ENTREGÓ EL SISTEMA al recibir su petición
   * pública («Generar y entregar al recibir»), sin que su entrenador lo haya
   * revisado: en vez de su firma, la línea del cierre (`lineaDeLaAutoria`). Solo `true` cuando lo es.
   */
  sin_revisar?: boolean;
}

/**
 * (52; 4-dic) LA LÍNEA DEL CIERRE que dice cómo se hizo el plan (VALIDACION-DATOS §14, nota del 4-dic;
 * TEXTOS §2.4 y §4.2): va AL FINAL, donde iría la firma del entrenador, nunca arriba ni antes de las
 * cifras. Sin revisar (lo entregó el sistema), ocupa el sitio de la firma y dice que es automático y,
 * si la hay, que parte del texto lo redacta una IA (RIA 50.1). Revisado, solo la IA, junto a su firma.
 * Sin IA ni nada que decir, `null`. NUNCA habla de la revisión, ni para decir que la hay ni que no
 * (decisión del dueño, 4-dic, VALIDACION-DATOS §14); por eso la firma en primera persona del
 * entrenador no sale cuando no la hay: esa sí lo afirmaría. La usan el informe personal (`informe-carrera.tsx`: el A4
 * del entrenador y Nexo) y la página del enlace personal de Nexo.
 */
export function lineaDeLaAutoria({ sinRevisar, conIa }: { sinRevisar: boolean; conIa: boolean; entrenador?: string | null }): string | null {
  const como = conIa ? "parte del texto lo redacta una IA sobre cifras calculadas con reglas" : "el texto y las cifras salen de reglas fijas";
  if (sinRevisar) return `Plan generado automáticamente a partir de tus respuestas; ${como}.`;
  return conIa ? "Parte del texto lo redacta una IA sobre cifras calculadas con reglas." : null;
}

export const COLUMNAS_INFORME =
  "id, athlete_id, peticion_id, catalogo_id, carrera_id, fecha_carrera, version, estado, entradas, cifras, secciones, " +
  "cambios, reglas_version, clima_origen, regenerar_at, generado_at, notificado_at, modelo, coste_usd, created_at, updated_at, " +
  "solicitado_at, rechazado_at, rechazo_motivo, entregado_at, entregas_n";

/* La D-7 (cuándo se rehace) la decide la base: `regenerar_at` lo pone `informe_entregar` (motor único). */

/* ── Lectura tolerante de filas ───────────────────────────────────────────── */

const texto = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);
const numero = (v: unknown): number | null => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};
const objeto = (v: unknown): Record<string, unknown> | null =>
  v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
const listaDeTextos = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

function deLista<T extends string>(v: unknown, lista: readonly T[], porDefecto: T): T;
function deLista<T extends string>(v: unknown, lista: readonly T[], porDefecto: null): T | null;
function deLista<T extends string>(v: unknown, lista: readonly T[], porDefecto: T | null): T | null {
  return typeof v === "string" && (lista as readonly string[]).includes(v) ? (v as T) : porDefecto;
}

function fuentesDe(v: unknown): Record<string, string> {
  const o = objeto(v);
  if (!o) return {};
  const fuera: Record<string, string> = {};
  for (const [k, url] of Object.entries(o)) if (typeof url === "string" && url !== "") fuera[k] = url;
  return fuera;
}

/** Los avituallamientos de la ficha, tal cual; del `productos_ref` se cae lo que no tiene forma (la foto lo congela así). */
function avituallamientosDeFila(v: unknown): Avituallamientos | null {
  const o = objeto(v);
  if (!o) return null;
  if (!("productos_ref" in o)) return o as unknown as Avituallamientos;
  return { ...(o as unknown as Avituallamientos), productos_ref: productosDeLaCarreraDesdeJson(o.productos_ref) };
}

/** Una fila de `carreras_catalogo` tal cual llega de la base → entrada tipada. */
export function entradaDelCatalogoDeFila(f: Record<string, unknown>): EntradaDelCatalogo {
  return {
    id: String(f.id ?? ""),
    clave: String(f.clave ?? ""),
    edicion: numero(f.edicion) ?? 0,
    nombre: String(f.nombre ?? ""),
    organizador: texto(f.organizador),
    deporte: String(f.deporte ?? "other"),
    distancia: texto(f.distancia),
    distancia_oficial: texto(f.distancia_oficial),
    fecha: texto(f.fecha),
    fecha_anterior: texto(f.fecha_anterior),
    fecha_estado: deLista(f.fecha_estado, ESTADOS_DE_FECHA, "pendiente_anuncio"),
    ciudad: texto(f.ciudad),
    provincia: texto(f.provincia),
    comunidad: texto(f.comunidad),
    pais: texto(f.pais) ?? "España",
    region: texto(f.region),
    lat: numero(f.lat),
    lon: numero(f.lon),
    hora_salida: texto(f.hora_salida),
    web_oficial: texto(f.web_oficial),
    guia_atleta_url: texto(f.guia_atleta_url),
    descripcion: texto(f.descripcion),
    recorrido: (objeto(f.recorrido) ?? {}) as Recorrido,
    avituallamientos: avituallamientosDeFila(f.avituallamientos),
    cortes: objeto(f.cortes) as Cortes | null,
    normativa_url: texto(f.normativa_url),
    normativa_general_url: texto(f.normativa_general_url),
    normativa_texto: texto(f.normativa_texto),
    normativa_resumen: texto(f.normativa_resumen),
    clima_tipico: objeto(f.clima_tipico) as ClimaTipico | null,
    participantes_aprox: numero(f.participantes_aprox),
    inscripcion_estado: texto(f.inscripcion_estado),
    sello: texto(f.sello),
    notas: listaDeTextos(f.notas),
    extra: objeto(f.extra) ?? {},
    fuentes: fuentesDe(f.fuentes),
    verificado_at: texto(f.verificado_at),
    logistica: logisticaDesdeJson(f.logistica).logistica,
  };
}

/** Una fila de `informes_carrera` → informe tipado. */
export function informeDeFila(f: Record<string, unknown>): InformeDeCarrera {
  const entradas = objeto(f.entradas) ?? {};
  return {
    id: String(f.id ?? ""),
    athlete_id: texto(f.athlete_id),
    peticion_id: texto(f.peticion_id),
    catalogo_id: texto(f.catalogo_id),
    carrera_id: texto(f.carrera_id),
    fecha_carrera: texto(f.fecha_carrera),
    version: numero(f.version) ?? 1,
    estado: deLista(f.estado, ESTADOS_DEL_INFORME, "pendiente"),
    entradas: { ...entradas, respuestas: (objeto(entradas.respuestas) ?? {}) as RespuestasDelFormulario } as EntradasDelInforme,
    cifras: objeto(f.cifras) as CifrasDelInforme | null,
    secciones: Array.isArray(f.secciones) ? (f.secciones as SeccionDelInforme[]) : null,
    cambios: objeto(f.cambios),
    reglas_version: texto(f.reglas_version),
    clima_origen: deLista(f.clima_origen, ORIGENES_DEL_CLIMA, null),
    regenerar_at: texto(f.regenerar_at),
    generado_at: texto(f.generado_at),
    notificado_at: texto(f.notificado_at),
    modelo: texto(f.modelo),
    coste_usd: numero(f.coste_usd),
    created_at: String(f.created_at ?? ""),
    updated_at: String(f.updated_at ?? ""),
    solicitado_at: texto(f.solicitado_at),
    rechazado_at: texto(f.rechazado_at),
    rechazo_motivo: texto(f.rechazo_motivo),
    entregado_at: texto(f.entregado_at),
    entregas_n: numero(f.entregas_n) ?? 0,
    ...(f.sin_revisar === true ? { sin_revisar: true } : {}),
  };
}

/**
 * LA FORMA DEL CORREO del formulario público, la MISMA que
 * `private.preparar_correo_valido` de la base (20261128140000; un test con una
 * batería vigila que coinciden). Estricta a propósito (SEGURIDAD-FORMULARIO.md
 * S-13): parte local de 1 a 64 de `a-z 0-9 . _ % + -` (nada de < > " ; , ' ni
 * espacios, que no llegan nunca a una cabecera de correo) y dominio de
 * etiquetas `a-z 0-9 -` con al menos un punto. Se mira ya en minúsculas y sin
 * espacios alrededor, como lo guarda la base.
 */
export const CORREO_VALIDO = /^[a-z0-9._%+-]{1,64}@[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;

/** El correo como lo guarda la base: sin espacios alrededor y en minúsculas. */
export const normalizarCorreo = (correo: string): string => correo.trim().toLowerCase();

export function correoValido(correo: string): boolean {
  const c = normalizarCorreo(correo);
  return c.length >= 3 && c.length <= 254 && CORREO_VALIDO.test(c);
}

/**
 * Las respuestas del formulario, validadas con la MISMA regla que la base;
 * `null` si algo sobra o no vale (la base lo rechazaría).
 */
export function validarRespuestas(v: unknown): RespuestasDelFormulario | null {
  const o = objeto(v);
  if (!o) return null;
  const fuera: Record<string, unknown> = {};
  for (const [k, valor] of Object.entries(o)) {
    if (valor === null || valor === undefined) continue;
    if (k === CLAVE_DE_PRODUCTOS) {
      const productos = validarProductosElegidos(valor);
      if (!productos) return null;
      fuera[k] = productos;
      continue;
    }
    if (k === CLAVE_DEL_HOTEL) {
      const hotel = validarHotel(valor);
      if (!hotel) return null;
      fuera[k] = hotel;
      continue;
    }
    if (k in LIMITES_NUMERICOS_DE_RESPUESTA) {
      const [min, max] = LIMITES_NUMERICOS_DE_RESPUESTA[k as ClaveNumerica];
      if (typeof valor !== "number" || !Number.isInteger(valor) || valor < min || valor > max) return null;
    } else if (k in VALORES_DE_RESPUESTA) {
      const permitidos = VALORES_DE_RESPUESTA[k as ClaveDeTramo] as readonly string[];
      if (typeof valor !== "string" || !permitidos.includes(valor)) return null;
    } else {
      return null;
    }
    fuera[k] = valor;
  }
  return fuera as RespuestasDelFormulario;
}

/** ¿Lleva `v`, a cualquier profundidad, alguna clave prohibida para la IA? */
export function tieneClavesProhibidasParaLaIA(v: unknown): boolean {
  if (Array.isArray(v)) return v.some(tieneClavesProhibidasParaLaIA);
  const o = objeto(v);
  if (!o) return false;
  return Object.entries(o).some(
    ([k, x]) => (CLAVES_PROHIBIDAS_PARA_LA_IA as readonly string[]).includes(k) || tieneClavesProhibidasParaLaIA(x),
  );
}

/**
 * Lo que va a la IA, armado por LISTA BLANCA desde lo que ya es público o
 * está en tramos. Lanza si algo prohibido se cuela (p. ej. una clave `id`
 * dentro de los `extra` de un recorrido): mejor no generar que filtrar.
 * SIN la respuesta `productos` (ni marcas ni nombres libres: la IA ve solo
 * las dos respuestas de cafeína y los recuentos de las tomas, NUTRICION-TOMAS
 * §1.3) ni el `productos_ref` de la carrera (ids y enlaces: no le hacen falta).
 */
export function entradasParaLaIA(
  carrera: EntradaDelCatalogo,
  respuestas: RespuestasDelFormulario,
  cifras: CifrasDelInforme,
  clima: ClimaDelInforme | null,
): EntradasParaLaIA {
  const validas = validarRespuestas(respuestas);
  if (!validas) throw new Error("entradasParaLaIA: respuestas no válidas");
  // Ni los productos ni el hotel (la ubicación de la persona) van a la IA.
  const { productos: _productos, hotel: _hotel, ...limpias } = validas;
  void _productos;
  void _hotel;
  const fuera: EntradasParaLaIA = { carrera: fotoParaLaIA(carrera), respuestas: limpias, cifras, clima };
  if (tieneClavesProhibidasParaLaIA(fuera)) throw new Error("entradasParaLaIA: lleva una clave prohibida");
  return fuera;
}

/** La foto de la carrera que se guarda en las entradas del informe. */
export function fotoDeLaCarrera(e: EntradaDelCatalogo): FotoDeLaCarrera {
  return {
    clave: e.clave,
    edicion: e.edicion,
    nombre: e.nombre,
    deporte: e.deporte,
    distancia: e.distancia,
    fecha: e.fecha,
    ciudad: e.ciudad,
    pais: e.pais,
    hora_salida: e.hora_salida,
    recorrido: e.recorrido,
    avituallamientos: e.avituallamientos,
    cortes: e.cortes,
    clima_tipico: e.clima_tipico,
    fuentes: e.fuentes,
    distancia_oficial: e.distancia_oficial,
    descripcion: e.descripcion,
    web_oficial: e.web_oficial,
    guia_atleta_url: e.guia_atleta_url,
    normativa_url: e.normativa_url,
    normativa_general_url: e.normativa_general_url,
    normativa_resumen: e.normativa_resumen,
    logistica: e.logistica,
    lat: e.lat,
    lon: e.lon,
    provincia: e.provincia,
    fecha_estado: e.fecha_estado,
    participantes_aprox: e.participantes_aprox,
    sello: e.sello,
    notas: e.notas,
  };
}

/**
 * La foto que ve la IA: la de siempre sin la logística, las coordenadas, el
 * sello ni las notas (igual que antes del 28-nov), y sin el `productos_ref` de
 * los avituallamientos (29-nov).
 */
export function fotoParaLaIA(e: EntradaDelCatalogo): FotoParaLaIA {
  const { logistica: _fuera, lat: _lat, lon: _lon, sello: _sello, notas: _notas, ...resto } = fotoDeLaCarrera(e);
  void [_fuera, _lat, _lon, _sello, _notas];
  if (resto.avituallamientos && "productos_ref" in resto.avituallamientos) {
    const { productos_ref: _ref, ...av } = resto.avituallamientos;
    void _ref;
    return { ...resto, avituallamientos: av };
  }
  return resto;
}
