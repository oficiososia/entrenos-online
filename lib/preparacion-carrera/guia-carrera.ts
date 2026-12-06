/**
 * LA GUÍA DE CARRERA (docs/specs/preparar-carrera/GUIA-CARRERA.md): una por
 * carrera, IGUAL PARA TODOS y sin datos de nadie, en PDF, para que el
 * entrenador la reparta. Esto NO CALCULA: recibe la ESTRUCTURA que hizo el
 * motor único (`motor/preparar.ts`, alcance genérico) y que el entrenador
 * APROBÓ en Competiciones (MOTOR-UNICO.md §2.5, decisión D7), y arma lo que
 * pinta cada hoja. El HTML lo pone `components/preparacion-carrera/
 * guia-carrera.tsx` y el PDF `scripts/guia-carrera/generar.ts`.
 *
 * De la estructura sale todo lo que es igual para todos: la foto de la carrera
 * (`entradas.carrera`), el tiempo (`cifras.clima`, con el umbral único D8 ya
 * aplicado), la luz, el día D SIN la fila de cafeína, el material, la tabla de
 * avituallamientos, los rasgos, el entorno guardado (`entradas.entorno`) y los
 * textos aprobados (`secciones`, con las enmiendas y las ocultas). Lo que NO
 * es de la estructura es del PINTADO: la marca y el contacto del entrenador,
 * las fotos, el perfil de desnivel (la altimetría del catálogo,
 * `perfil/altimetria.ts`, o un GPX oficial que se pase a mano), el lector de
 * horarios de OSM y la fecha de hoy («faltan N días»). Dos guías de la misma carrera con marcas
 * distintas tienen la misma estructura. Lo único que se calcula aquí es el plan de ritmo del
 * corredor de referencia (`plan-de-ritmo.ts`, puro), porque su perfil es el del pintado.
 *
 * Puro: la estructura y las opciones entran como datos. `estructuraAprobadaDe`
 * elige, de un expediente y sus versiones ya leídos, lo aprobado; la lectura
 * (clave de servicio, solo SELECT) la hace el script.
 */

import type { PuntoDeRuta } from "@/lib/rutas/forma-de-la-ruta";

import type { DiaD } from "./dia-d";
import { delTipo, diasDeApertura, type EntornoDelInforme, type LugarDelEntorno, type TipoDelEntorno } from "./entorno-del-informe";
import { kmDeLosPuntos, puestosDeAguaDe, type TramoDeAvituallamientos } from "./estrategia-avituallamientos";
import { decodificarTrazado } from "./mapa/trazado";
import { ventanaDelTiempo } from "./ventana-del-tiempo";
import { planDeRitmo, type PlanDeRitmo } from "./plan-de-ritmo";
import { fmtDuracion, fmtFecha } from "./informe";
import type { Logistica } from "./logistica";
import type { LuzDeLaCarrera } from "./luz";
import { normativaDeLaCarrera, type FilaDeLaNormativa, type MaterialDelInforme } from "./material";
import { esLineaDeOsm, METODO_DEL_DESNIVEL, perfilCalculado, type AltimetriaDeLaCarrera, type AltimetriaDelTramo } from "./perfil/altimetria";
import type { TramoConPerfil } from "./perfil/track";
import type { MapaBaseDeLaCarrera } from "./mapa/base";
import { planosDeLaCarrera, type LineaDelMapa, type PlanoParaPintar, type TramoDelMapa } from "./mapa/plano";
import type { ClimaDelInforme, DisciplinaDeLaGuia, FotoDeLaCarrera, HoraDelClima, Tramo } from "./modelo";
import type { EstructuraDelInforme } from "./motor/preparar";
import type { ClaveDeSeccion } from "./motor/secciones";
import { distanciaDeLaCarrera, disciplinaDe, notaDeSalida } from "./motor/redaccion";
import { diasEntre, parametrosCon } from "./reglas";
import { terrenoDeLaCarrera, textoDelTerreno } from "./guia-terreno";
import { contactoPublico, llamadaDelCierre, textosDeLasSecciones, type TextosDeLaGuia } from "./guia-textos";
import { seccionesDeLaIa } from "./marca-de-ia";

/* ── Lo que entra ────────────────────────────────────────────────────────── */

/** Lo que el pintado lee de la estructura (`entradas_ia` no hace falta). */
export type EstructuraDeLaGuia = Pick<EstructuraDelInforme, "entradas" | "cifras" | "secciones">;

/** El lector de `opening_hours` (Nexo: `chat-horario.ts`, `abiertoEn`). */
export type LectorDeHorario = (
  texto: string | null | undefined,
  fecha: string,
  hora?: string | null,
) => { estado: "abierto" | "cerrado" | "desconocido"; franjas: string[]; salvoFestivo: boolean };

/** Una foto de banco libre (Wikimedia Commons…), con lo que pide su licencia. */
export interface FotoDeLaGuia {
  /** `data:` o ruta local; lo pone el script. */
  src: string;
  autor: string;
  licencia: string;
  licencia_url: string | null;
  /** La página de la foto en su banco. */
  origen_url: string;
  titulo: string | null;
}

export interface FotosDeLaGuia {
  portada: FotoDeLaGuia | null;
  /** Para las cabeceras de sección y la página de la frase (en orden). */
  secciones: FotoDeLaGuia[];
}

/** La marca del pintado: quién la presenta y cómo contactarle. */
export interface EntrenadorDeLaGuia {
  /** Nombre o club. */
  nombre: string | null;
  /** Teléfono en formato internacional (+34…). */
  whatsapp: string | null;
  correo: string | null;
  /**
   * Cómo pedirle el plan personal, lo que sigue a «Escríbeme» en el
   * cierre («por Instagram, @club»). Lo da cada entrenador; sin él, «por
   * privado» (`CONTACTO_POR_DEFECTO`). Nunca se inventa un teléfono ni una red.
   */
  contacto_publico?: string | null;
  /**
   * El enlace del formulario público donde dejar los datos para el plan (Nexo,
   * `/preparar/<entrenador>/<carrera>`, armado de SU dirección:
   * `formulario-del-entrenador.ts`). Mientras no esté encendido, ninguno: el
   * cierre dice que le escriban y él lo manda. Solo `https://`; nunca se inventa.
   */
  enlace_formulario?: string | null;
}

export interface OpcionesDeLaGuia {
  /** AAAA-MM-DD: el día en que se pinta («faltan N días»). */
  hoy: string;
  /** Los puntos de un GPX OFICIAL pasado a mano (el script, `--gpx`): manda sobre la altimetría. */
  ruta: readonly PuntoDeRuta[] | null;
  /** La altimetría del catálogo (`carreras_catalogo.extra.altimetria`, leída con `altimetriaDe`). */
  altimetria?: AltimetriaDeLaCarrera | null;
  /** La base del mapa del catálogo (`carreras_catalogo.mapa_base`, `mapa/mapa-base-queries.ts`); sin ella, no hay mapa. */
  mapaBase?: MapaBaseDeLaCarrera | null;
  abiertoEn: LectorDeHorario | null;
  entrenador: EntrenadorDeLaGuia;
  fotos?: FotosDeLaGuia;
  /**
   * «Faltan N días» en la portada: SOLO si se pide (el script, `--con-dias`). Por
   * defecto no, ni en el PDF ni en la vista web de la app: la guía se comparte sin
   * fecha y llega días después (el dueño, 30-nov y 2-dic).
   */
  cuentaAtras?: boolean;
}

/* ── Lo que sale ─────────────────────────────────────────────────────────── */

export interface PerfilDeLaGuia {
  tramo: TramoConPerfil;
  /** km y altitud (m), ~180 puntos; vacío si solo hay cifras (sin línea). */
  puntos: Array<{ km: number; ele: number }>;
  /** Lo que mide la línea; `null` sin línea. */
  distancia_km: number | null;
  subida_m: number | null;
  bajada_m: number | null;
  min_m: number | null;
  max_m: number | null;
  /** De quién son las cifras y la línea (el crédito que pinta la hoja). */
  credito: {
    /** De quién son el D+ y el D− (los dos de la misma fuente); `null` si no hay ninguno. */
    desnivel: "organizacion" | "calculado" | null;
    /** De dónde salen las altitudes: de la línea pintada o, sin línea, de la organización. */
    altitudes: "linea" | "organizacion" | null;
    linea: "organizacion" | "osm" | null;
    /** La altitud de la línea sale del modelo de elevación (OpenTopoData). */
    dem: boolean;
    /** La página o el documento de las cifras oficiales. */
    url: string | null;
    /** Lo que hay que decir de la línea («una vuelta repetida 4 veces», «trazado de OSM…»). */
    nota: string | null;
  };
}

export interface PuntoDelMapa {
  lat: number;
  lon: number;
  clase: "salida" | "meta" | TipoDelEntorno;
  /** Número en el mapa y en la lista (los lugares); `null` en salida y meta. */
  n: number | null;
  nombre: string;
}

export interface AperturaDeLaGuia {
  lugar: LugarDelEntorno;
  n: number;
  dia_antes: string;
  dia_d: string;
}

export interface AlrededoresDeLaGuia {
  referencia: EntornoDelInforme["referencia"];
  hoteles: Array<{ lugar: LugarDelEntorno; n: number }>;
  supermercados: AperturaDeLaGuia[];
  farmacias: AperturaDeLaGuia[];
  urgencias: Array<{ lugar: LugarDelEntorno; n: number }>;
  estaciones: Array<{ lugar: LugarDelEntorno; n: number }>;
  dias: { dia_antes: string; dia_d: string } | null;
}

export interface DatoDePortada {
  icono: "distancia" | "reloj" | "avituallamiento" | "corredores" | "vueltas" | "desnivel" | "geles";
  valor: string;
  etiqueta: string;
}

export interface TiempoDeLaGuia {
  origen: "prevision" | "tipico" | null;
  clima: ClimaDelInforme | null;
  /** Días que faltaban cuando se consultó la previsión (para «previsión a N días»); sin previsión, los de hoy. */
  dias_hasta: number | null;
  /** La previsión hora a hora (de la primera salida a la última llegada típica); vacía con lo típico del mes. */
  horas: HoraDelClima[];
  /** Desde cuántos días antes se da la previsión (`R10.horizonte_prevision_dias`, el umbral único D8). */
  horizonte_dias: number;
  /**
   * Sin previsión, por qué: `lejos` (la carrera, el día que se pinta, está a más del
   * horizonte: «a partir de N días») o `sin_consultar` (ya dentro, pero la versión se hizo
   * sin ella: generada antes o la consulta no llegó). Con previsión, null.
   */
  sin_prevision: "lejos" | "sin_consultar" | null;
}

/** Las hojas que el entrenador puede ocultar (sus secciones de `SECCIONES` con `visible: false`). */
export type HojaOcultable = "recorrido" | "logistica" | "dia_d" | "material" | "entorno" | "frase";

/**
 * EL ORDEN DE LA GUÍA, en UN sitio (QA 29-nov: la tabla de secciones de la
 * revisión iba en el orden de `SECCIONES` y la guía en el suyo). Cada hoja con
 * la sección de la que sale (`ClaveDeSeccion`, motor/secciones.ts), en el
 * orden en que se pinta (GUIA-CARRERA.md §3). De aquí salen las hojas
 * numeradas (`HOJAS_NUMERADAS`), el orden del pintor (`guia-carrera.tsx`) y el
 * de la tabla de la revisión (`enElOrdenDeLaGuia`). La nota del entrenador no
 * tiene hoja: va arriba en la de «La carrera», y por eso va justo detrás de la
 * portada. (Mejora 10, 4-dic) Las numeradas siguen el ORDEN CANÓNICO
 * (`CLAVES_DE_SECCION`, el mismo del plan de Nexo y del A4; lo comprueba
 * `guia-carrera.test.ts`); la frase es una pausa sin número y va donde respira.
 */
export const HOJAS_DE_LA_GUIA = [
  { hoja: "portada", seccion: "portada", numerada: false },
  { hoja: "carrera", seccion: "prueba", numerada: true },
  { hoja: "tiempo", seccion: "tiempo", numerada: true },
  { hoja: "recorrido", seccion: "recorrido", numerada: true },
  { hoja: "frase", seccion: "frase", numerada: false },
  { hoja: "avituallamientos", seccion: "avituallamientos", numerada: true },
  { hoja: "comer", seccion: "nutricion", numerada: true },
  { hoja: "logistica", seccion: "logistica", numerada: true },
  { hoja: "material", seccion: "material", numerada: true },
  { hoja: "dia_d", seccion: "dia_d", numerada: true },
  { hoja: "alrededores", seccion: "entorno", numerada: true },
  { hoja: "cierre", seccion: "cierre", numerada: false },
] as const satisfies ReadonlyArray<{ hoja: string; seccion: ClaveDeSeccion; numerada: boolean }>;
export type HojaDeLaGuia = (typeof HOJAS_DE_LA_GUIA)[number]["hoja"];

/** Las secciones de la guía en el orden en que salen sus hojas (la nota, tras la portada). */
export const ORDEN_DE_LA_GUIA: readonly ClaveDeSeccion[] = ["portada", "nota", ...HOJAS_DE_LA_GUIA.filter((h) => h.hoja !== "portada").map((h) => h.seccion)];

/** Las secciones en el orden de la guía; las que no salen en ella, al final y en su orden. Para la tabla de la revisión. */
export function enElOrdenDeLaGuia<T extends { clave: string }>(secciones: readonly T[]): T[] {
  const pos = (c: string) => {
    const i = ORDEN_DE_LA_GUIA.indexOf(c as ClaveDeSeccion);
    return i < 0 ? ORDEN_DE_LA_GUIA.length : i;
  };
  return secciones.map((s, i) => ({ s, i })).sort((a, b) => pos(a.s.clave) - pos(b.s.clave) || a.i - b.i).map((x) => x.s);
}

/**
 * Las secciones de una guía que, VISIBLES, no tienen hoja por FALTA DE DATOS
 * (QA 29-nov, Mallorca: la tabla decía «visible» y la guía no traía
 * «Alrededores», porque la carrera no tiene entorno de OSM en
 * `carreras_entorno`). Regla: lo que la tabla da por visible sale en la guía;
 * si no hay con qué pintarlo, la hoja no sale y la tabla dice «sin datos».
 *   · `entorno`: sin lugares guardados en la versión (`entradas.entorno`), no
 *     hay «Alrededores» ni «Compra y salud» (lo carga
 *     `scripts/importar-entorno-carreras.ts`);
 *   · `frase`: sin ninguna frase, no hay hoja de la frase.
 * Las ocultas no cuentan (ya dicen «oculta»). La usan `guiaDeLaCarrera` (los
 * números de las hojas), el pintor (`guia-carrera.tsx`, por `sin_datos`) y la
 * tabla de la revisión (`app/(app)/competiciones/[id]/page.tsx`).
 */
export type SeccionSinDatos = "entorno" | "frase";

export function seccionesSinDatos(s: { entradas: Pick<EstructuraDeLaGuia["entradas"], "entorno">; secciones: EstructuraDeLaGuia["secciones"] }): SeccionSinDatos[] {
  const visible = (k: string) => s.secciones.some((x) => x.clave === k && x.visible !== false);
  const fuera: SeccionSinDatos[] = [];
  if (visible("entorno") && (s.entradas.entorno?.lugares.length ?? 0) === 0) fuera.push("entorno");
  if (visible("frase") && textosDeLasSecciones(s.secciones).frases.length === 0) fuera.push("frase");
  return fuera;
}

type HojaConNumero = Extract<(typeof HOJAS_DE_LA_GUIA)[number], { numerada: true }>["hoja"];

/** Las hojas con número en la cabecera, en su orden. */
export const HOJAS_NUMERADAS: readonly HojaConNumero[] = HOJAS_DE_LA_GUIA.filter((h): h is Extract<(typeof HOJAS_DE_LA_GUIA)[number], { numerada: true }> => h.numerada).map((h) => h.hoja);
export type HojaNumerada = HojaConNumero;

/** Un tramo en la ficha de «La carrera» (en triatlón, los tres; si no, la carrera a pie). */
export interface TramoDeLaFicha {
  tramo: Tramo;
  distancia_km: number | null;
  /** «+800 m · con desnivel», «Llano, según la organización» (`guia-terreno.ts`); `null` si no se sabe o es natación. */
  terreno: string | null;
  /** La subida (m) cuando el terreno sale de cifras (de la organización o del catálogo); `null` si no las hay. */
  desnivel_m: number | null;
  /** «3 vueltas», «1 vuelta». */
  vueltas: string | null;
  /** Natación: el agua («en el mar»); bici: el drafting. */
  detalle: string | null;
}

export interface GuiaDeCarrera {
  carrera: {
    clave: string;
    edicion: number;
    nombre: string;
    fecha: string | null;
    fecha_texto: string;
    /** Cuánto está confirmada la fecha («confirmada por la organización», «pendiente de anuncio»); `null` si la foto no lo trae. */
    fecha_estado: string | null;
    ciudad: string | null;
    pais: string;
    disciplina: DisciplinaDeLaGuia;
    triatlon: boolean;
    distancia_texto: string | null;
    distancia_km: number | null;
    hora_salida: string | null;
    /** Lo que la ficha dice además de la hora («08:15 (oleada 1; …)»), si la foto trae las notas. */
    nota_salida: string | null;
    participantes: number | null;
    web_oficial: string | null;
    /** La guía del atleta de la organización (horarios, cortes y avituallamientos definitivos). */
    guia_atleta_url: string | null;
    normativa_url: string | null;
    sello: string | null;
    tipo_circuito: string | null;
    /** La ficha tramo a tramo: distancia, terreno por sus cifras, vueltas (`tramosDeLaFicha`). */
    tramos: TramoDeLaFicha[];
    corte: string | null;
    corte_url: string | null;
    fuentes: Record<string, string>;
  };
  generada: string;
  dias_que_faltan: number | null;
  portada: DatoDePortada[];
  /** Los textos aprobados, por hoja (con las cifras ya puestas por el motor). */
  textos: TextosDeLaGuia;
  /** Las claves de las secciones visibles que redactó la IA (`seccionesDeLaIa`): la marca legible por máquina del HTML y del PDF (RIA art. 50.2). */
  secciones_ia?: string[];
  /** La nota del entrenador (la enmienda `nota.*`), si la escribió y se ve. */
  nota: string | null;
  /** Las secciones que el entrenador ocultó: su hoja no se pinta (la normativa del material sí). */
  ocultas: HojaOcultable[];
  /** Las visibles que no tienen hoja por falta de datos (`seccionesSinDatos`): la tabla de la revisión dice «sin datos». */
  sin_datos: SeccionSinDatos[];
  /** El número de cada hoja de contenido en su cabecera («01»…), sin huecos por las ocultas. */
  numeros: Record<HojaNumerada, number>;
  tiempo: TiempoDeLaGuia;
  luz: LuzDeLaCarrera | null;
  /** La llegada de un tiempo TÍPICO de la distancia (para la luz): genérica, no la de nadie. */
  duracion_tipica_min: number | null;
  recorrido: {
    salida: { lat: number; lon: number; lugar: string | null } | null;
    meta: { lat: number; lon: number; lugar: string | null } | null;
    /** Los perfiles que hay, en el orden de la carrera (bici y luego carrera a pie). */
    perfiles: PerfilDeLaGuia[];
    /** Los mapas del recorrido (MAPA-RECORRIDO.md): uno por tramo con línea o el de la salida y la meta; vacío sin base. */
    mapas: PlanoParaPintar[];
    /** Lo que dice la ficha de cada tramo (circuito y vueltas), para la hoja sin perfil. */
    tramos: Array<{ tramo: TramoConPerfil; distancia_km: number | null; vueltas: number | string | null; circuito: string | null }>;
    /**
     * EL PLAN DE RITMO del corredor de referencia (`plan-de-ritmo.ts`, el mismo del informe
     * personal; decisión del dueño, 1-dic): la duración típica repartida por la pendiente y,
     * con previsión por horas, por el viento a su paso. La guía enseña solo su FORMA
     * (`GraficaDelRitmo generica`: dónde aflojar, dónde se va más rápido, en %), nunca
     * tiempos ni horas; si sale `llano` (un tramo, sin viento que marque), la misma hoja lo
     * dice en una línea. `null` en triatlón (la hora de la carrera a pie depende de la bici)
     * o sin duración típica.
     */
    ritmo: PlanDeRitmo | null;
    /** El corredor de referencia del plan: la primera salida y la duración típica de la distancia. */
    referencia: { salida: string | null; duracion_min: number } | null;
  };
  avituallamientos: TramoDeAvituallamientos[];
  logistica: Logistica | null;
  dia_d: DiaD | null;
  /** La media página de comer y beber: SIN cifras personales (NUTRICION-ESTADO.md §3). */
  comer_y_beber: {
    /** La ventana del desayuno del día D (`dia-d.ts`, R4: es una hora, no una cantidad). Por oleadas, null: va en el día D «según tu oleada». */
    desayuno: { desde: string; hasta: string | null } | null;
    /** Los km con geles y los que dan algo sólido (datos del catálogo). */
    geles_km: number[];
    solido_km: number[];
    /** Prueba de menos de una hora: no se da plan de bebida. */
    corta: boolean;
  };
  material: MaterialDelInforme | null;
  normativa: FilaDeLaNormativa[];
  alrededores: AlrededoresDeLaGuia | null;
  mapa: PuntoDelMapa[];
  /**
   * Lo que la organización dice que dan (`avituallamientos.productos_ref`), con SU
   * texto literal y los km de su punto. Sin marca: la marca deducida es solo para
   * el entrenador (VALIDACION-SALUD-CONSUMO §3.3).
   */
  productos_de_la_organizacion: Array<{ texto: string; cafeina: boolean | null; km: number[]; fuente_url: string | null }>;
  contacto: {
    entrenador: string | null;
    whatsapp_url: string | null;
    correo_url: string | null;
    whatsapp: string | null;
    correo: string | null;
    /** «por privado» si el entrenador no dio otro (`contactoPublico`). */
    contacto_publico: string;
    /** La pregunta, qué hacer y la lista del cierre (`llamadaDelCierre`). */
    llamada: ReturnType<typeof llamadaDelCierre>;
  };
  fotos: FotosDeLaGuia;
}

/* ── Utilidades ──────────────────────────────────────────────────────────── */

/** El enlace de WhatsApp con un mensaje ya escrito (solo el número; nada de quién lo abre). */
export function enlaceDeWhatsapp(telefono: string, carrera: string): string | null {
  const n = telefono.replace(/[^\d]/g, "");
  if (n.length < 8 || n.length > 15) return null;
  const texto = `Hola, he visto la guía de ${carrera} y me gustaría prepararla contigo.`;
  return `https://wa.me/${n}?text=${encodeURIComponent(texto)}`;
}

export function enlaceDeCorreo(correo: string, carrera: string): string | null {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo.trim())) return null;
  const asunto = `Preparar ${carrera}`;
  const cuerpo = `Hola, he visto la guía de ${carrera} y me gustaría prepararla contigo.`;
  return `mailto:${correo.trim()}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(cuerpo)}`;
}

/* ── El perfil ───────────────────────────────────────────────────────────── */

/** El perfil de desnivel de un GPX oficial pasado a mano, con el método de Mis rutas (`perfil/altimetria.ts`). */
export function perfilDeLaRuta(ruta: readonly PuntoDeRuta[] | null, tramo: TramoConPerfil = "carrera"): { perfil: PerfilDeLaGuia | null } {
  if (!ruta || ruta.length < 2) return { perfil: null };
  const p = perfilCalculado(ruta, METODO_DEL_DESNIVEL.track);
  if (!p) return { perfil: null };
  return {
    perfil: {
      tramo,
      puntos: p.puntos.map(([km, ele]) => ({ km, ele })),
      distancia_km: p.distancia_m / 1000,
      subida_m: p.subida_m,
      bajada_m: p.bajada_m,
      min_m: p.min_m,
      max_m: p.max_m,
      credito: { desnivel: "calculado", altitudes: "linea", linea: "organizacion", dem: false, url: null, nota: null },
    },
  };
}

/** El perfil de la guía de lo guardado en el catálogo (lo oficial ya va en las cifras). */
export function perfilDeLaAltimetria(tramo: TramoConPerfil, a: AltimetriaDelTramo): PerfilDeLaGuia {
  const p = a.procedencia;
  const notas = [
    a.vueltas > 1 ? `el track oficial es una vuelta: repetida ${a.vueltas} veces` : null,
    p.track_fuente === "osm_relacion" ? "trazado de OpenStreetMap, puede no ser el de esta edición" : null,
    p.track_fuente === "osm_reconstruido" ? "trazado reconstruido sobre calles de OpenStreetMap con la descripción oficial del recorrido" : null,
  ].filter(Boolean);
  return {
    tramo,
    puntos: a.puntos.map(([km, ele]) => ({ km, ele })),
    distancia_km: a.distancia_km,
    subida_m: a.subida_m,
    bajada_m: a.bajada_m,
    min_m: a.min_m,
    max_m: a.max_m,
    credito: {
      desnivel: a.subida_m == null && a.bajada_m == null ? null : p.fuente === "oficial" ? "organizacion" : "calculado",
      altitudes: a.puntos.length >= 2 ? "linea" : a.min_m != null || a.max_m != null ? "organizacion" : null,
      linea: p.track_fuente === null ? null : esLineaDeOsm(p.track_fuente) ? "osm" : "organizacion",
      dem: !!p.dem,
      url: p.cifras_url,
      nota: notas.length > 0 ? notas.join("; ") : null,
    },
  };
}

const ORDEN_DE_TRAMOS: readonly TramoConPerfil[] = ["bici", "carrera"];
const tramosDeLaDisciplina = (triatlon: boolean): readonly TramoConPerfil[] => (triatlon ? ORDEN_DE_TRAMOS : ["carrera"]);

/** Los perfiles de la guía: el GPX pasado a mano (si lo hay) manda; si no, la altimetría del catálogo. */
export function perfilesDeLaGuia(o: Pick<OpcionesDeLaGuia, "ruta" | "altimetria">, triatlon: boolean): { perfiles: PerfilDeLaGuia[] } {
  const aMano = perfilDeLaRuta(o.ruta);
  if (aMano.perfil) return { perfiles: [aMano.perfil] };
  const a = o.altimetria ?? {};
  return { perfiles: tramosDeLaDisciplina(triatlon).flatMap((t) => (a[t] ? [perfilDeLaAltimetria(t, a[t]!)] : [])) };
}

/** La línea del mapa de cada tramo, de la altimetría del catálogo (la misma del perfil). */
function lineasDeLaAltimetria(a: AltimetriaDeLaCarrera | null | undefined): Partial<Record<TramoDelMapa, LineaDelMapa>> {
  const fuera: Partial<Record<TramoDelMapa, LineaDelMapa>> = {};
  for (const t of ORDEN_DE_TRAMOS) {
    const x = a?.[t];
    if (x?.trazado) fuera[t] = { trazado: x.trazado, vueltas: x.vueltas, distancia_km: x.distancia_km, de_osm: esLineaDeOsm(x.procedencia.track_fuente), reconstruido: x.procedencia.track_fuente === "osm_reconstruido" };
  }
  return fuera;
}

/* ── La ficha de «La carrera», tramo a tramo ─────────────────────────────── */

const NUMEROS_EN_INGLES: Record<string, number> = { one: 1, single: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };

/** «3 vueltas», «1 vuelta» de lo que publica la organización (3, «three-loop», «single lap», «2 vueltas»); `null` si no se entiende. */
export function vueltasEnTexto(v: number | string | null | undefined): string | null {
  let n: number | null = typeof v === "number" && Number.isInteger(v) && v > 0 ? v : null;
  if (n === null && typeof v === "string") {
    const m = v.toLowerCase().match(/\b(\d+|one|single|two|three|four|five|six)[\s-]*(loops?|laps?|vueltas?)\b/);
    if (m) n = /^\d+$/.test(m[1]!) ? Number(m[1]) : (NUMEROS_EN_INGLES[m[1]!] ?? null);
  }
  return n === null || n > 20 ? null : `${n} ${n === 1 ? "vuelta" : "vueltas"}`;
}

/** Lo que se dice de la fecha según de dónde salió (`ESTADOS_DE_FECHA`, modelo.ts). */
const ESTADO_DE_LA_FECHA: Record<string, string> = {
  confirmada_oficial: "confirmada por la organización",
  confirmada_fuente_institucional: "confirmada por una fuente institucional",
  confirmada_nota_patrocinador: "sin confirmar por la organización",
  confirmada_fuente_prensa: "sin confirmar por la organización",
  confirmada_agregador: "sin confirmar por la organización",
  pendiente_anuncio: "pendiente de que la organización la anuncie",
};

const AGUA: Record<string, string> = { mar: "en el mar", lago: "en lago", rio: "en río", río: "en río", embalse: "en embalse", piscina: "en piscina" };

/**
 * Los tramos de la ficha: en triatlón los tres, si no la carrera a pie. El
 * terreno de cada uno por SUS cifras (`guia-terreno.ts`: la altimetría del
 * catálogo o el GPX pasado a mano, el D+ de la organización y, sin cifras, su
 * palabra), nunca el de otro tramo.
 */
export function tramosDeLaFicha(
  foto: Pick<FotoDeLaCarrera, "recorrido" | "notas">,
  triatlon: boolean,
  km: number | null,
  o: Pick<OpcionesDeLaGuia, "ruta" | "altimetria">,
): TramoDeLaFicha[] {
  const r = foto.recorrido;
  const aMano = !triatlon ? perfilDeLaRuta(o.ruta).perfil : null;
  const terreno = terrenoDeLaCarrera({
    recorrido: r,
    triatlon,
    altimetria: o.altimetria ?? null,
    km_de_la_carrera: km,
    medido: aMano?.subida_m != null && aMano.distancia_km ? { subida_m: aMano.subida_m, distancia_km: aMano.distancia_km } : null,
    notas: [...(foto.notas ?? []), r.carrera?.circuito ?? ""].join(" "),
  });
  const tramos: readonly Tramo[] = triatlon ? ["natacion", "bici", "carrera"] : ["carrera"];
  return tramos.flatMap((t) => {
    const x = r[t];
    if (triatlon && !x) return [];
    const dist = typeof x?.distancia_m === "number" && x.distancia_m > 0 ? x.distancia_m / 1000 : t === "carrera" && !triatlon ? km : null;
    const te = t === "natacion" ? null : terreno.find((y) => y.tramo === t);
    const agua = t === "natacion" && x?.agua ? (AGUA[x.agua.toLowerCase()] ?? null) : null;
    const drafting = t === "bici" && typeof x?.drafting_permitido === "boolean" ? (x.drafting_permitido ? "con drafting" : "sin drafting") : null;
    const vueltas = vueltasEnTexto(x?.vueltas ?? null) ?? vueltasEnTexto(x?.circuito ?? null);
    return [{ tramo: t, distancia_km: dist, terreno: te ? textoDelTerreno(te) : null, desnivel_m: te?.por === "cifras" ? te.subida_m : null, vueltas, detalle: agua ?? drafting }];
  });
}

/**
 * La cifra de desnivel de la PORTADA (QA 29-nov: Mallorca enseñaba «+47 m»,
 * los de la carrera a pie, con +800 m en la bici). En un multideporte manda la
 * bici («m de desnivel en bici»); en una carrera de un solo deporte, el suyo.
 * Sin la cifra del tramo que manda, no hay tarjeta: nunca la de otro tramo.
 */
export function desnivelDePortada(tramos: readonly TramoDeLaFicha[], triatlon: boolean): { valor: string; etiqueta: string } | null {
  const t = tramos.find((x) => x.tramo === (triatlon ? "bici" : "carrera"));
  if (!t || t.desnivel_m === null) return null;
  return { valor: `+${t.desnivel_m}`, etiqueta: triatlon ? "m de desnivel en bici" : "m de desnivel" };
}

/* ── Los alrededores ─────────────────────────────────────────────────────── */

const TOPES_DE_ALREDEDORES: Partial<Record<TipoDelEntorno, number>> = { hotel: 5, supermercado: 4, farmacia: 2, urgencias: 1, estacion: 2 };

function aperturaEn(lector: LectorDeHorario | null, horario: string | undefined, fecha: string): string {
  if (!lector) return "sin horario en OSM";
  const a = lector(horario ?? null, fecha);
  if (a.estado === "desconocido") return "sin horario en OSM";
  const texto = a.estado === "cerrado" ? "cerrado" : a.franjas.join(", ") || "abierto";
  return a.salvoFestivo ? `${texto} (salvo festivo)` : texto;
}

/** Lo que `aperturaEn` dice cuando no sabe el horario: en la guía no se pinta (decisión del dueño, 6-dic). */
const SIN_HORARIO = new Set(["sin horario en OSM", "sin fecha"]);

/**
 * Los horarios que se pintan junto a un súper o una farmacia: solo los que OSM
 * sabe. Sin ninguno, nada (solo el nombre y la distancia); si falta uno, el otro.
 */
export function horariosQueSeVen(a: Pick<AperturaDeLaGuia, "dia_antes" | "dia_d">): Array<{ dia: "vispera" | "dia_d"; texto: string }> {
  return [
    { dia: "vispera" as const, texto: a.dia_antes },
    { dia: "dia_d" as const, texto: a.dia_d },
  ].filter((x) => !SIN_HORARIO.has(x.texto));
}

/** Lo que va en la hoja «Compra y salud» del móvil (y en su mapa); lo demás, en «Alrededores». */
const DE_COMPRA_Y_SALUD = new Set<PuntoDelMapa["clase"]>(["supermercado", "farmacia", "urgencias"]);

/**
 * Los puntos del mapa de una hoja de los alrededores. En móvil no caben el mapa
 * entero y su lista en una página, así que van dos hojas y cada una con SU mapa
 * y SU lista: «alrededores» (la salida, la meta, dormir y transporte) y
 * «compra» (la salida, súper, farmacia y urgencias). «todos», el de A4.
 */
export function puntosDelMapaDe(mapa: readonly PuntoDelMapa[], hoja: "todos" | "alrededores" | "compra"): PuntoDelMapa[] {
  if (hoja === "todos") return [...mapa];
  return mapa.filter((p) => p.clase === "salida" || DE_COMPRA_Y_SALUD.has(p.clase) === (hoja === "compra"));
}

function alrededoresDe(entorno: EntornoDelInforme, lector: LectorDeHorario | null): { alrededores: AlrededoresDeLaGuia | null; mapa: PuntoDelMapa[] } {
  if (entorno.lugares.length === 0) return { alrededores: null, mapa: [] };
  const dias = diasDeApertura(entorno.fecha);
  let n = 0;
  const mapa: PuntoDelMapa[] = [];
  const numerar = (tipo: TipoDelEntorno) =>
    delTipo(entorno, tipo)
      .slice(0, TOPES_DE_ALREDEDORES[tipo] ?? 0)
      .map((lugar) => {
        n += 1;
        mapa.push({ lat: lugar.lat, lon: lugar.lon, clase: tipo, n, nombre: lugar.nombre });
        return { lugar, n };
      });
  const conApertura = (l: Array<{ lugar: LugarDelEntorno; n: number }>): AperturaDeLaGuia[] =>
    l.map((x) => ({
      ...x,
      dia_antes: dias ? aperturaEn(lector, x.lugar.datos.horario, dias.dia_antes) : "sin fecha",
      dia_d: dias ? aperturaEn(lector, x.lugar.datos.horario, dias.dia_d) : "sin fecha",
    }));
  const hoteles = numerar("hotel");
  const supermercados = conApertura(numerar("supermercado"));
  const farmacias = conApertura(numerar("farmacia"));
  const urgencias = numerar("urgencias");
  const estaciones = numerar("estacion");
  return { alrededores: { referencia: entorno.referencia, hoteles, supermercados, farmacias, urgencias, estaciones, dias }, mapa };
}

/* ── Lo aprobado: qué estructura se pinta ────────────────────────────────── */

/** Lo que hace falta del expediente (`informes_carrera`) y de sus versiones (`informes_carrera_versiones`). */
export interface ExpedienteDeLaGuia {
  tipo: "personal" | "guia";
  estado: string;
  version: number;
  entradas: EstructuraDeLaGuia["entradas"] | null;
  cifras: EstructuraDeLaGuia["cifras"] | null;
  secciones: EstructuraDeLaGuia["secciones"] | null;
}

export interface VersionDeLaGuia {
  n: number;
  estado: string;
  /** La estructura final aprobada (`informe_aprobar`); null sin aprobar. */
  final: Record<string, unknown> | null;
}

export type GuiaAprobada =
  | { ok: true; estructura: EstructuraDeLaGuia; n: number; de: "version" | "fila"; entregada: boolean }
  | { ok: false; motivo: "no_es_guia" | "sin_aprobar" | "no_es_generica" };

const esObjeto = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

function estructuraDe(v: { entradas?: unknown; cifras?: unknown; secciones?: unknown }): EstructuraDeLaGuia | null {
  if (!esObjeto(v.entradas) || !esObjeto(v.cifras) || !Array.isArray(v.secciones)) return null;
  return { entradas: v.entradas as unknown as EstructuraDeLaGuia["entradas"], cifras: v.cifras as unknown as EstructuraDeLaGuia["cifras"], secciones: v.secciones as EstructuraDeLaGuia["secciones"] };
}

/**
 * La estructura que pinta el PDF (D7: SOLO lo aprobado): la última versión
 * `aprobada` o `entregada` (su `final`, que ya lleva las enmiendas y las
 * ocultas) y, si no hay ninguna, la fila del expediente si está entregada
 * (`estado = listo`). Un borrador nunca se pinta. Solo guías (`tipo = guia`,
 * alcance genérico): un informe personal lleva datos de alguien.
 */
export function estructuraAprobadaDe(e: ExpedienteDeLaGuia, versiones: readonly VersionDeLaGuia[]): GuiaAprobada {  if (e.tipo !== "guia") return { ok: false, motivo: "no_es_guia" };
  let elegida: GuiaAprobada | null = null;
  const v = [...versiones].sort((a, b) => b.n - a.n).find((x) => (x.estado === "aprobada" || x.estado === "entregada") && x.final);
  const deVersion = v?.final ? estructuraDe(v.final) : null;
  if (v && deVersion) elegida = { ok: true, estructura: deVersion, n: v.n, de: "version", entregada: v.estado === "entregada" };
  else if (e.estado === "listo") {
    const deFila = estructuraDe(e);
    if (deFila) elegida = { ok: true, estructura: deFila, n: e.version, de: "fila", entregada: true };
  }
  if (!elegida) return { ok: false, motivo: "sin_aprobar" };
  if (elegida.ok && (elegida.estructura.entradas.alcance ?? "personal") !== "generico") return { ok: false, motivo: "no_es_generica" };
  return elegida;
}

/** La marca que lleva SIEMPRE un borrador pintado (`--borrador`): no es lo aprobado. */
export const MARCA_DEL_BORRADOR = "Borrador · sin aprobar · no repartir";

/** El borrador abierto de una guía: su contenido tal como lo guardó el motor (sin `final`). */
export interface BorradorDeLaGuia {
  n: number;
  estado: string;
  entradas: unknown;
  cifras: unknown;
  secciones: unknown;
}

export type GuiaEnBorrador =
  | { ok: true; estructura: EstructuraDeLaGuia; n: number; marca: typeof MARCA_DEL_BORRADOR }
  | { ok: false; motivo: "no_es_guia" | "sin_borrador" | "no_es_generica" };

/**
 * PARA REVISARLA ANTES DE APROBAR (`generar.ts --borrador`): el borrador abierto
 * (`borrador` o `en_revision`, con contenido) de una guía, con las enmiendas
 * vigentes ya encima (eso lo hace quien llama, con `aplicarEnmiendas`). Sale
 * SIEMPRE con `MARCA_DEL_BORRADOR`: el tipo no deja pintarlo sin ella. No es la
 * excepción a D7 (`estructuraAprobadaDe`): es una prueba que no se reparte.
 */
export function estructuraDelBorradorDe(e: Pick<ExpedienteDeLaGuia, "tipo">, v: BorradorDeLaGuia | null): GuiaEnBorrador {
  if (e.tipo !== "guia") return { ok: false, motivo: "no_es_guia" };
  if (!v || (v.estado !== "borrador" && v.estado !== "en_revision")) return { ok: false, motivo: "sin_borrador" };
  const estructura = estructuraDe(v);
  if (!estructura) return { ok: false, motivo: "sin_borrador" };
  if ((estructura.entradas.alcance ?? "personal") !== "generico") return { ok: false, motivo: "no_es_generica" };
  return { ok: true, estructura, n: v.n, marca: MARCA_DEL_BORRADOR };
}

/**
 * EL NOMBRE QUE SE ENSEÑA DEL ENTRENADOR, nunca su correo (juicio de calidad 29-nov:
 * el pie de la guía decía «miguelbenito2003 con Nexo»). `profiles.display_name` nace,
 * si no se escribe, de la parte local del correo (`split_part(email, '@', 1)`, el alta):
 * eso NO es un nombre. Fuera: lo vacío, lo que lleva «@», lo que es igual a la parte
 * local de su correo (si se sabe) y lo que tiene forma de usuario (sin espacios, en
 * minúsculas y con cifras, punto o guion bajo). Sin nombre, null: se pinta sin él.
 */
export function nombreVisibleDelEntrenador(displayName: string | null | undefined, correo?: string | null): string | null {
  const n = displayName?.trim() ?? "";
  if (!n || n.includes("@")) return null;
  const local = correo?.split("@")[0]?.trim().toLowerCase();
  if (local && n.toLowerCase() === local) return null;
  if (!/\s/.test(n) && n === n.toLowerCase() && /[\d._]/.test(n)) return null;
  return n;
}

/**
 * La marca. El nombre, por este orden: el de los argumentos (`--entrenador` del
 * script: lo pide quien imprime, manda); el de su formulario público
 * (`formularios_publicos.nombre`, la 50, leído con la 51: con el que firma el
 * formulario del QR); y el de su perfil (`profiles.display_name`, si es un
 * nombre de verdad). El perfil no guarda teléfono ni correo de contacto: salen
 * siempre de los argumentos (nunca el correo con el que entra en la app).
 */
export function marcaDelEntrenador(
  perfil: { display_name?: string | null; nombre_del_formulario?: string | null } | null,
  args: EntrenadorDeLaGuia,
  correo?: string | null,
): EntrenadorDeLaGuia {
  const nombre = args.nombre?.trim() || perfil?.nombre_del_formulario?.trim() || nombreVisibleDelEntrenador(perfil?.display_name, correo) || null;
  const contacto = args.contacto_publico?.trim();
  const formulario = args.enlace_formulario?.trim();
  return {
    nombre,
    whatsapp: args.whatsapp?.trim() || null,
    correo: args.correo?.trim() || null,
    ...(contacto ? { contacto_publico: contacto } : {}),
    ...(formulario ? { enlace_formulario: formulario } : {}),
  };
}

/**
 * Lo que la organización dice que dan, con SU texto («gel cítrico con cafeína») y
 * los km del punto que lo da (el `da` del producto es el de un punto de la ficha).
 * Nunca la marca: la deducida (`certeza: probable`) es solo para el entrenador, y
 * la guía no lee el catálogo de productos (VALIDACION-SALUD-CONSUMO §3.3).
 */
export function productosDeLaOrganizacion(foto: Pick<FotoDeLaCarrera, "avituallamientos">, distanciaKm: number | null): GuiaDeCarrera["productos_de_la_organizacion"] {
  const av = foto.avituallamientos;
  const refs = (av && "productos_ref" in av ? av.productos_ref : null) ?? [];
  if (refs.length === 0) return [];
  const puntos = av?.puntos ?? [];
  const kms = kmDeLosPuntos(puntos, distanciaKm);
  const igual = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  return refs
    .filter((r) => r.texto_oficial?.trim())
    .map((r) => ({
      texto: r.texto_oficial.trim(),
      cafeina: r.cafeina,
      km: [...new Set(puntos.flatMap((p, i) => ((p.da ?? []).some((d) => igual(d, r.da)) ? kms[i]! : [])))].sort((a, b) => a - b),
      fuente_url: r.fuente_url || null,
    }));
}

/* ── La guía ─────────────────────────────────────────────────────────────── */

const OCULTABLES: readonly HojaOcultable[] = ["recorrido", "logistica", "dia_d", "material", "entorno", "frase"];

/** La sección que, oculta, quita la hoja (el material no: queda la normativa). */
const SECCION_DE_LA_HOJA: Partial<Record<HojaNumerada, HojaOcultable>> = { recorrido: "recorrido", logistica: "logistica", dia_d: "dia_d", alrededores: "entorno" };

export function guiaDeLaCarrera(s: EstructuraDeLaGuia, o: OpcionesDeLaGuia): GuiaDeCarrera {
  // El sello y las notas van en la foto desde el 28-nov (`fotoDeLaCarrera`); las de antes no los traen.
  const foto: FotoDeLaCarrera | undefined = s.entradas.carrera;
  if (!foto) throw new Error("la estructura no trae la foto de la carrera (entradas.carrera)");
  const c = s.cifras;
  const clima = c.clima ?? s.entradas.clima ?? null;
  const disciplina = c.rasgos?.disciplina ?? disciplinaDe(foto);
  const dist = distanciaDeLaCarrera(foto);
  const luz = c.luz ?? null;
  // El motor ya la quita en el genérico; aquí otra vez, por si acaso (es una dosis).
  const diaD: DiaD | null = c.dia_d ? { ...c.dia_d, filas: c.dia_d.filas.filter((f) => f.clave !== "cafeina") } : null;
  const material = c.material ?? null;
  const normativa = normativaDeLaCarrera(foto, material?.neopreno ?? null);
  const avituallamientos = c.avituallamientos ?? [];
  const todosLosPuestos = avituallamientos.flatMap((t) => t.puestos);

  const l = foto.logistica ?? null;
  const punto = (p: Logistica["salida"] | undefined) => (p && p.lat !== null && p.lon !== null ? { lat: p.lat, lon: p.lon, lugar: p.lugar } : null);
  const salida = punto(l?.salida);
  const meta = punto(l?.meta);
  const { perfiles } = perfilesDeLaGuia(o, disciplina === "triatlon");
  const tramos = tramosDeLaFicha(foto, disciplina === "triatlon", dist.km, o);
  const desnivel = desnivelDePortada(tramos, disciplina === "triatlon");

  const entorno = s.entradas.entorno ?? null;
  const { alrededores, mapa: lugaresDelMapa } = entorno ? alrededoresDe(entorno, o.abiertoEn) : { alrededores: null, mapa: [] };
  const mapa: PuntoDelMapa[] = [
    ...(salida ? [{ lat: salida.lat, lon: salida.lon, clase: "salida" as const, n: null, nombre: salida.lugar ?? "Salida" }] : []),
    ...(meta ? [{ lat: meta.lat, lon: meta.lon, clase: "meta" as const, n: null, nombre: meta.lugar ?? "Meta" }] : []),
    ...lugaresDelMapa,
  ];

  // El plan de ritmo del corredor de referencia (no en triatlón: la hora de la carrera a pie depende de la bici):
  // la primera salida y la duración típica, el perfil de la carrera a pie, su línea y, con previsión, sus horas.
  const horasDelTiempo = clima?.origen === "prevision" ? (clima.horas ?? []) : [];
  const ventana = ventanaDelTiempo(foto, c.duracion_estimada_min);
  const lineaAPie = disciplina !== "triatlon" ? lineasDeLaAltimetria(o.altimetria).carrera : undefined;
  const referencia = disciplina !== "triatlon" && c.duracion_estimada_min ? { salida: ventana.hora ?? null, duracion_min: c.duracion_estimada_min } : null;
  const perfilAPie = perfiles.find((p) => p.tramo === "carrera");
  const ritmo = referencia
    ? planDeRitmo(
        {
          perfil: perfilAPie?.puntos.map((q) => [q.km, q.ele] as const) ?? null,
          distancia_km: dist.km,
          objetivo_s: referencia.duracion_min * 60,
          banda_s: 0,
          trazado: lineaAPie ? decodificarTrazado(lineaAPie.trazado) : null,
          vueltas: lineaAPie?.vueltas ?? 1,
          salida: referencia.salida,
          horas: horasDelTiempo,
        },
        parametrosCon(s.entradas.parametros ?? null),
      )
    : null;
  const conPlan = ritmo?.aplica ? ritmo : null;

  // Los mapas: la línea y la base del catálogo; encima los puestos y los sitios numerados como en su lista.
  const fichaDe = (t: TramoDelMapa) => {
    const x = foto.recorrido[t];
    return typeof x?.distancia_m === "number" && x.distancia_m > 0 ? x.distancia_m / 1000 : t === "carrera" && disciplina !== "triatlon" ? dist.km : null;
  };
  const mapas = planosDeLaCarrera({
    mapaBase: o.mapaBase ?? null,
    lineas: lineasDeLaAltimetria(o.altimetria),
    triatlon: disciplina === "triatlon",
    salida,
    meta,
    distancias: Object.fromEntries(ORDEN_DE_TRAMOS.map((t) => [t, avituallamientos.find((x) => x.tramo === t)?.distancia_km ?? fichaDe(t)])),
    puestos: Object.fromEntries(ORDEN_DE_TRAMOS.map((t) => [t, avituallamientos.find((x) => x.tramo === t)?.puestos ?? []])),
    // Sin sitios: en el mapa del recorrido un súper numerado se leía como un km (el dueño, 6-dic). Van en «Alrededores».
    lugares: [],
  });

  const faltan = foto.fecha ? diasEntre(o.hoy, foto.fecha) : null;
  const horizonte = parametrosCon(s.entradas.parametros ?? null).R10.horizonte_prevision_dias.valor;
  const consultada = clima?.origen === "prevision" && clima.consultado_at ? clima.consultado_at.slice(0, 10) : null;
  const vueltas = c.rasgos?.vueltas ?? null;
  const conGeles = todosLosPuestos.filter((p) => p.clases.includes("gel"));

  const ocultas = OCULTABLES.filter((k) => s.secciones.some((x) => x.clave === k && x.visible === false));
  const nota = s.secciones.find((x) => x.clave === "nota" && x.visible !== false)?.texto.trim() || null;

  // Ocultar el material quita la lista, no la normativa: su hoja sigue. Sin entorno no hay alrededores (`seccionesSinDatos`).
  const sinDatos = seccionesSinDatos(s);
  const sale = (h: HojaNumerada) => {
    const k = SECCION_DE_LA_HOJA[h];
    return !k || (!ocultas.includes(k) && !(sinDatos as readonly string[]).includes(k));
  };
  const numeros = {} as Record<HojaNumerada, number>;
  let n = 0;
  for (const h of HOJAS_NUMERADAS) numeros[h] = sale(h) ? ++n : 0;

  const portada: DatoDePortada[] = [];
  if (dist.texto) portada.push({ icono: "distancia", valor: dist.texto.replace(" km", ""), etiqueta: "km" });
  if (foto.hora_salida) portada.push({ icono: "reloj", valor: foto.hora_salida, etiqueta: "salida" });
  // Los de AGUA (juicio 29-nov: los de geles no son «avituallamientos» de beber); sin ninguno de agua, todos.
  const deAgua = puestosDeAguaDe(avituallamientos);
  if (todosLosPuestos.length > 0) portada.push({ icono: "avituallamiento", valor: String(deAgua || todosLosPuestos.length), etiqueta: deAgua ? "puestos de agua" : "avituallamientos" });
  if (foto.participantes_aprox) portada.push({ icono: "corredores", valor: foto.participantes_aprox.toLocaleString("es-ES"), etiqueta: "corredores" });
  else if (vueltas) portada.push({ icono: "vueltas", valor: String(vueltas), etiqueta: "vueltas" });
  else if (desnivel) portada.push({ icono: "desnivel", valor: desnivel.valor, etiqueta: desnivel.etiqueta });
  if (portada.length < 4 && conGeles.length > 0) portada.push({ icono: "geles", valor: String(conGeles.length), etiqueta: "puntos con geles" });

  const nombre = o.entrenador.nombre;
  return {
    carrera: {
      clave: foto.clave,
      edicion: foto.edicion,
      nombre: foto.nombre,
      fecha: foto.fecha,
      fecha_texto: fmtFecha(foto.fecha),
      fecha_estado: foto.fecha && foto.fecha_estado ? (ESTADO_DE_LA_FECHA[foto.fecha_estado] ?? null) : null,
      ciudad: foto.ciudad,
      pais: foto.pais,
      disciplina,
      triatlon: disciplina === "triatlon",
      distancia_texto: dist.texto,
      distancia_km: dist.km,
      hora_salida: foto.hora_salida,
      nota_salida: foto.notas ? notaDeSalida(foto.notas) : null,
      participantes: foto.participantes_aprox ?? null,
      web_oficial: foto.web_oficial,
      guia_atleta_url: foto.guia_atleta_url ?? null,
      normativa_url: foto.normativa_url,
      sello: foto.sello ?? null,
      tipo_circuito: foto.recorrido.carrera?.tipo_circuito ?? null,
      tramos,
      corte: foto.cortes?.resumen ?? null,
      corte_url: foto.cortes?.url ?? foto.fuentes["cortes"] ?? foto.normativa_url,
      fuentes: foto.fuentes,
    },
    generada: o.hoy,
    dias_que_faltan: o.cuentaAtras === true ? faltan : null,
    portada: portada.slice(0, 4),
    textos: textosDeLasSecciones(s.secciones),
    secciones_ia: seccionesDeLaIa(s.secciones),
    nota,
    ocultas,
    sin_datos: sinDatos,
    numeros,
    tiempo: {
      origen: clima?.origen ?? null,
      clima,
      dias_hasta: consultada && foto.fecha ? diasEntre(consultada, foto.fecha) : faltan,
      horas: horasDelTiempo,
      horizonte_dias: horizonte,
      sin_prevision: clima?.origen === "prevision" || (faltan !== null && faltan < 0) ? null : faltan !== null && faltan <= horizonte ? "sin_consultar" : "lejos",
    },
    luz,
    duracion_tipica_min: c.duracion_estimada_min,
    recorrido: {
      salida,
      meta,
      perfiles,
      mapas,
      tramos: tramosDeLaDisciplina(disciplina === "triatlon").flatMap((t) => {
        const x = foto.recorrido[t];
        if (!x) return [];
        const circuito = typeof x.circuito === "string" && x.circuito.trim() ? x.circuito.trim() : null;
        return [{ tramo: t, distancia_km: typeof x.distancia_m === "number" && x.distancia_m > 0 ? x.distancia_m / 1000 : null, vueltas: x.vueltas ?? null, circuito }];
      }),
      ritmo: conPlan,
      referencia: conPlan ? referencia : null,
    },
    avituallamientos,
    logistica: l,
    dia_d: diaD,
    comer_y_beber: {
      desayuno: (() => {
        const f = diaD?.filas.find((x) => x.clave === "desayuno");
        // Por oleadas no hay una hora de desayuno para todos (juicio de calidad 29-nov): va «según tu oleada» en el día D.
        return f && !f.relativa ? { desde: f.hora, hasta: f.hasta } : null;
      })(),
      geles_km: conGeles.map((p) => p.km),
      solido_km: todosLosPuestos.filter((p) => p.clases.includes("solido")).map((p) => p.km),
      corta: c.hidratacion.motivo === "menos_de_60_min" || (c.duracion_estimada_min !== null && c.duracion_estimada_min < 60),
    },
    material,
    normativa,
    alrededores,
    mapa,
    productos_de_la_organizacion: productosDeLaOrganizacion(foto, dist.km),
    contacto: {
      entrenador: nombre,
      whatsapp: o.entrenador.whatsapp,
      correo: o.entrenador.correo,
      whatsapp_url: o.entrenador.whatsapp ? enlaceDeWhatsapp(o.entrenador.whatsapp, foto.nombre) : null,
      correo_url: o.entrenador.correo ? enlaceDeCorreo(o.entrenador.correo, foto.nombre) : null,
      contacto_publico: contactoPublico(o.entrenador.contacto_publico),
      llamada: llamadaDelCierre({ contacto: o.entrenador.contacto_publico, formulario: o.entrenador.enlace_formulario ?? null, oleadas: c.rasgos?.oleadas === true || (l?.cajones?.oleadas?.length ?? 0) > 1 }),
    },
    fotos: o.fotos ?? { portada: null, secciones: [] },
  };
}

/*
 * ── La hoja del material: ¿cabe con las normas? ─────────────────────────
 * La hoja es una página EXACTA. Con la lista de un triatlón con bolsas (20
 * cosas en 5 grupos) y tres normas, el móvil se pasaba ~270 px (QA 29-nov,
 * Mallorca). Como los alrededores (mapa y «Compra y salud»), la hoja sigue en
 * otra: la lista en la suya y «Lo que puede descalificarte» en la siguiente,
 * con el mismo número. Se mide en RENGLONES de la lista (una cosa ≈ 23 px en
 * el móvil); lo demás, en lo que ocupa medido en la hoja: la cabecera de un
 * grupo y su caja ≈ 2,4; una norma ≈ 2,6; la nota del neopreno 2; el título
 * de las normas 2. Caben 30 renglones en el móvil (~750 px útiles, con
 * margen) y 26 en A4 (la letra va al 130 %: cada renglón ocupa más; las cajas
 * van a tres columnas y cuenta la más alta de cada fila).
 */
export const RENGLONES_DE_LA_HOJA_DE_MATERIAL = { movil: 30, a4: 26 } as const;

/** Los renglones que ocupa la hoja del material entera (lista, neopreno y normas) en un formato. */
export function renglonesDelMaterial(g: Pick<GuiaDeCarrera, "material" | "normativa" | "ocultas">, formato: "movil" | "a4"): number {
  const conLista = g.material && !g.ocultas.includes("material") ? g.material.grupos : [];
  const caja = (n: number) => n + 2.4;
  let lista = conLista.reduce((s, gr) => s + caja(gr.items.length), 0);
  if (formato === "a4" && conLista.length > 0) {
    // A tres columnas: la más alta de cada fila de tres cajas.
    lista = 0;
    for (let i = 0; i < conLista.length; i += 3) lista += Math.max(...conLista.slice(i, i + 3).map((gr) => caja(gr.items.length)));
  }
  return lista + (g.material?.neopreno ? 2 : 0) + 2 + 2.6 * g.normativa.length;
}

/** ¿Van las normas en una hoja aparte (la continuación del material)? Solo si con ellas la hoja no cabe. */
export const normasEnOtraHoja = (g: Pick<GuiaDeCarrera, "material" | "normativa" | "ocultas">, formato: "movil" | "a4"): boolean =>
  renglonesDelMaterial(g, formato) > RENGLONES_DE_LA_HOJA_DE_MATERIAL[formato];

/** «4 h 30 min» (la duración típica, para la luz). */
export const fmtDuracionTipica = (min: number) => fmtDuracion(min * 60);
