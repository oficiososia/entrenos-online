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
 * distintas tienen la misma estructura.
 *
 * Puro: la estructura y las opciones entran como datos. `estructuraAprobadaDe`
 * elige, de un expediente y sus versiones ya leídos, lo aprobado; la lectura
 * (clave de servicio, solo SELECT) la hace el script.
 */

import { REMUESTREO_DE_RUTA, remuestrearRuta, type PuntoDeRuta } from "@/lib/rutas/forma-de-la-ruta";

import type { DiaD } from "./dia-d";
import { delTipo, diasDeApertura, type EntornoDelInforme, type LugarDelEntorno, type TipoDelEntorno } from "./entorno-del-informe";
import type { TramoDeAvituallamientos } from "./estrategia-avituallamientos";
import { fmtDuracion, fmtFecha } from "./informe";
import type { Logistica } from "./logistica";
import type { LuzDeLaCarrera } from "./luz";
import { normativaDeLaCarrera, type FilaDeLaNormativa, type MaterialDelInforme } from "./material";
import { METODO_DEL_DESNIVEL, perfilCalculado, type AltimetriaDeLaCarrera, type AltimetriaDelTramo } from "./perfil/altimetria";
import type { TramoConPerfil } from "./perfil/track";
import type { ClimaDelInforme, DisciplinaDeLaGuia, FotoDeLaCarrera } from "./modelo";
import type { EstructuraDelInforme } from "./motor/preparar";
import { distanciaDeLaCarrera, disciplinaDe, notaDeSalida } from "./motor/redaccion";
import { diasEntre } from "./reglas";
import { textosDeLasSecciones, type TextosDeLaGuia } from "./guia-textos";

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
}

export interface OpcionesDeLaGuia {
  /** AAAA-MM-DD: el día en que se pinta («faltan N días»). */
  hoy: string;
  /** Los puntos de un GPX OFICIAL pasado a mano (el script, `--gpx`): manda sobre la altimetría. */
  ruta: readonly PuntoDeRuta[] | null;
  /** La altimetría del catálogo (`carreras_catalogo.extra.altimetria`, leída con `altimetriaDe`). */
  altimetria?: AltimetriaDeLaCarrera | null;
  abiertoEn: LectorDeHorario | null;
  entrenador: EntrenadorDeLaGuia;
  fotos?: FotosDeLaGuia;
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
}

/** Las hojas que el entrenador puede ocultar (sus secciones de `SECCIONES` con `visible: false`). */
export type HojaOcultable = "recorrido" | "logistica" | "dia_d" | "material" | "entorno" | "frase";

/** Las hojas con número en la cabecera, en su orden. */
export const HOJAS_NUMERADAS = ["carrera", "tiempo", "recorrido", "avituallamientos", "comer", "logistica", "dia_d", "material", "alrededores"] as const;
export type HojaNumerada = (typeof HOJAS_NUMERADAS)[number];

export interface GuiaDeCarrera {
  carrera: {
    clave: string;
    edicion: number;
    nombre: string;
    fecha: string | null;
    fecha_texto: string;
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
    normativa_url: string | null;
    sello: string | null;
    tipo_circuito: string | null;
    corte: string | null;
    corte_url: string | null;
    fuentes: Record<string, string>;
  };
  generada: string;
  dias_que_faltan: number | null;
  portada: DatoDePortada[];
  /** Los textos aprobados, por hoja (con las cifras ya puestas por el motor). */
  textos: TextosDeLaGuia;
  /** La nota del entrenador (la enmienda `nota.*`), si la escribió y se ve. */
  nota: string | null;
  /** Las secciones que el entrenador ocultó: su hoja no se pinta (la normativa del material sí). */
  ocultas: HojaOcultable[];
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
    linea: Array<[number, number]> | null;
    /** Lo que dice la ficha de cada tramo (circuito y vueltas), para la hoja sin perfil. */
    tramos: Array<{ tramo: TramoConPerfil; distancia_km: number | null; vueltas: number | string | null; circuito: string | null }>;
  };
  avituallamientos: TramoDeAvituallamientos[];
  logistica: Logistica | null;
  dia_d: DiaD | null;
  /** La media página de comer y beber: SIN cifras personales (NUTRICION-ESTADO.md §3). */
  comer_y_beber: {
    /** La ventana del desayuno del día D (`dia-d.ts`, R4: es una hora, no una cantidad). */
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
  contacto: { entrenador: string | null; whatsapp_url: string | null; correo_url: string | null; whatsapp: string | null; correo: string | null };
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
export function perfilDeLaRuta(ruta: readonly PuntoDeRuta[] | null, tramo: TramoConPerfil = "carrera"): { perfil: PerfilDeLaGuia | null; linea: Array<[number, number]> | null } {
  if (!ruta || ruta.length < 2) return { perfil: null, linea: null };
  const r = remuestrearRuta(ruta, REMUESTREO_DE_RUTA.pasoM);
  if (!r) return { perfil: null, linea: null };
  const paso = Math.max(1, Math.ceil(r.muestras.length / 600));
  const linea = r.muestras.filter((_, i) => i % paso === 0 || i === r.muestras.length - 1).map((m) => [m.lon, m.lat] as [number, number]);
  const p = perfilCalculado(ruta, METODO_DEL_DESNIVEL.track);
  if (!p) return { perfil: null, linea };
  return {
    linea,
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
      linea: p.track_fuente === null ? null : p.track_fuente === "osm_relacion" ? "osm" : "organizacion",
      dem: !!p.dem,
      url: p.cifras_url,
      nota: notas.length > 0 ? notas.join("; ") : null,
    },
  };
}

const ORDEN_DE_TRAMOS: readonly TramoConPerfil[] = ["bici", "carrera"];
const tramosDeLaDisciplina = (triatlon: boolean): readonly TramoConPerfil[] => (triatlon ? ORDEN_DE_TRAMOS : ["carrera"]);

/** Los perfiles de la guía: el GPX pasado a mano (si lo hay) manda; si no, la altimetría del catálogo. */
export function perfilesDeLaGuia(o: Pick<OpcionesDeLaGuia, "ruta" | "altimetria">, triatlon: boolean): { perfiles: PerfilDeLaGuia[]; linea: Array<[number, number]> | null } {
  const aMano = perfilDeLaRuta(o.ruta);
  if (aMano.perfil || aMano.linea) return { perfiles: aMano.perfil ? [aMano.perfil] : [], linea: aMano.linea };
  const a = o.altimetria ?? {};
  return { perfiles: tramosDeLaDisciplina(triatlon).flatMap((t) => (a[t] ? [perfilDeLaAltimetria(t, a[t]!)] : [])), linea: null };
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
export function estructuraAprobadaDe(e: ExpedienteDeLaGuia, versiones: readonly VersionDeLaGuia[]): GuiaAprobada {
  if (e.tipo !== "guia") return { ok: false, motivo: "no_es_guia" };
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

/**
 * La marca: el nombre del perfil del entrenador (`profiles.display_name`) si
 * lo tiene y, si no, el de los argumentos. El perfil no guarda teléfono ni
 * correo de contacto: salen siempre de los argumentos (nunca el correo con el
 * que entra en la app).
 */
export function marcaDelEntrenador(perfil: { display_name?: string | null } | null, args: EntrenadorDeLaGuia): EntrenadorDeLaGuia {
  const nombre = perfil?.display_name?.trim() || args.nombre?.trim() || null;
  return { nombre, whatsapp: args.whatsapp?.trim() || null, correo: args.correo?.trim() || null };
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
  const { perfiles, linea } = perfilesDeLaGuia(o, disciplina === "triatlon");
  const perfil = perfiles.find((p) => p.tramo === "carrera" && p.subida_m != null) ?? perfiles.find((p) => p.subida_m != null) ?? null;

  const entorno = s.entradas.entorno ?? null;
  const { alrededores, mapa: lugaresDelMapa } = entorno ? alrededoresDe(entorno, o.abiertoEn) : { alrededores: null, mapa: [] };
  const mapa: PuntoDelMapa[] = [
    ...(salida ? [{ lat: salida.lat, lon: salida.lon, clase: "salida" as const, n: null, nombre: salida.lugar ?? "Salida" }] : []),
    ...(meta ? [{ lat: meta.lat, lon: meta.lon, clase: "meta" as const, n: null, nombre: meta.lugar ?? "Meta" }] : []),
    ...lugaresDelMapa,
  ];

  const faltan = foto.fecha ? diasEntre(o.hoy, foto.fecha) : null;
  const consultada = clima?.origen === "prevision" && clima.consultado_at ? clima.consultado_at.slice(0, 10) : null;
  const vueltas = c.rasgos?.vueltas ?? null;
  const conGeles = todosLosPuestos.filter((p) => p.clases.includes("gel"));

  const ocultas = OCULTABLES.filter((k) => s.secciones.some((x) => x.clave === k && x.visible === false));
  const nota = s.secciones.find((x) => x.clave === "nota" && x.visible !== false)?.texto.trim() || null;

  // Ocultar el material quita la lista, no la normativa: su hoja sigue. Sin entorno no hay alrededores.
  const sale = (h: HojaNumerada) => !ocultas.includes(SECCION_DE_LA_HOJA[h] as HojaOcultable) && (h !== "alrededores" || alrededores !== null);
  const numeros = {} as Record<HojaNumerada, number>;
  let n = 0;
  for (const h of HOJAS_NUMERADAS) numeros[h] = sale(h) ? ++n : 0;

  const portada: DatoDePortada[] = [];
  if (dist.texto) portada.push({ icono: "distancia", valor: dist.texto.replace(" km", ""), etiqueta: "km" });
  if (foto.hora_salida) portada.push({ icono: "reloj", valor: foto.hora_salida, etiqueta: "salida" });
  if (todosLosPuestos.length > 0) portada.push({ icono: "avituallamiento", valor: String(todosLosPuestos.length), etiqueta: "avituallamientos" });
  if (foto.participantes_aprox) portada.push({ icono: "corredores", valor: foto.participantes_aprox.toLocaleString("es-ES"), etiqueta: "corredores" });
  else if (vueltas) portada.push({ icono: "vueltas", valor: String(vueltas), etiqueta: "vueltas" });
  else if (perfil) portada.push({ icono: "desnivel", valor: `+${perfil.subida_m}`, etiqueta: "m de desnivel" });
  if (portada.length < 4 && conGeles.length > 0) portada.push({ icono: "geles", valor: String(conGeles.length), etiqueta: "puntos con geles" });

  const nombre = o.entrenador.nombre;
  return {
    carrera: {
      clave: foto.clave,
      edicion: foto.edicion,
      nombre: foto.nombre,
      fecha: foto.fecha,
      fecha_texto: fmtFecha(foto.fecha),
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
      normativa_url: foto.normativa_url,
      sello: foto.sello ?? null,
      tipo_circuito: foto.recorrido.carrera?.tipo_circuito ?? null,
      corte: foto.cortes?.resumen ?? null,
      corte_url: foto.cortes?.url ?? foto.fuentes["cortes"] ?? foto.normativa_url,
      fuentes: foto.fuentes,
    },
    generada: o.hoy,
    dias_que_faltan: faltan,
    portada: portada.slice(0, 4),
    textos: textosDeLasSecciones(s.secciones),
    nota,
    ocultas,
    numeros,
    tiempo: { origen: clima?.origen ?? null, clima, dias_hasta: consultada && foto.fecha ? diasEntre(consultada, foto.fecha) : faltan },
    luz,
    duracion_tipica_min: c.duracion_estimada_min,
    recorrido: {
      salida,
      meta,
      perfiles,
      linea,
      tramos: tramosDeLaDisciplina(disciplina === "triatlon").flatMap((t) => {
        const x = foto.recorrido[t];
        if (!x) return [];
        const circuito = typeof x.circuito === "string" && x.circuito.trim() ? x.circuito.trim() : null;
        return [{ tramo: t, distancia_km: typeof x.distancia_m === "number" && x.distancia_m > 0 ? x.distancia_m / 1000 : null, vueltas: x.vueltas ?? null, circuito }];
      }),
    },
    avituallamientos,
    logistica: l,
    dia_d: diaD,
    comer_y_beber: {
      desayuno: (() => {
        const f = diaD?.filas.find((x) => x.clave === "desayuno");
        return f ? { desde: f.hora, hasta: f.hasta } : null;
      })(),
      geles_km: conGeles.map((p) => p.km),
      solido_km: todosLosPuestos.filter((p) => p.clases.includes("solido")).map((p) => p.km),
      corta: c.hidratacion.motivo === "menos_de_60_min" || (c.duracion_estimada_min !== null && c.duracion_estimada_min < 60),
    },
    material,
    normativa,
    alrededores,
    mapa,
    contacto: {
      entrenador: nombre,
      whatsapp: o.entrenador.whatsapp,
      correo: o.entrenador.correo,
      whatsapp_url: o.entrenador.whatsapp ? enlaceDeWhatsapp(o.entrenador.whatsapp, foto.nombre) : null,
      correo_url: o.entrenador.correo ? enlaceDeCorreo(o.entrenador.correo, foto.nombre) : null,
    },
    fotos: o.fotos ?? { portada: null, secciones: [] },
  };
}

/** «4 h 30 min» (la duración típica, para la luz). */
export const fmtDuracionTipica = (min: number) => fmtDuracion(min * 60);
