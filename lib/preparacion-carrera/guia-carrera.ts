/**
 * LA GUÍA DE CARRERA (docs/specs/preparar-carrera/GUIA-CARRERA.md): una por
 * carrera, IGUAL PARA TODOS y sin datos de nadie, en PDF, para que el
 * entrenador la reparta. Esto arma lo que pinta cada hoja a partir de una
 * entrada del catálogo; el HTML lo pone `components/preparacion-carrera/
 * guia-carrera.tsx` y el PDF `scripts/guia-carrera/generar.ts`.
 *
 * NO DUPLICA el informe: llama a `cifrasDelInforme` con respuestas VACÍAS (el
 * plan genérico) y se queda solo con lo que es igual para todos —el día D por
 * horas (`dia-d.ts`, SIN la fila de cafeína: es una dosis), la luz (`luz.ts`),
 * el material y la normativa (`material.ts`)—; los avituallamientos los lee
 * `estrategia-avituallamientos.ts` (`kmDelTexto`) y el entorno,
 * `entorno-del-informe.ts`. Nada de hidratos, bandas, ritmos ni carga: eso es
 * el informe personal.
 *
 * Puro: la fecha de hoy, el tiempo, el entorno, la ruta, las fotos y el lector
 * de horarios de OSM entran como datos (el lector es `abiertoEn` de Nexo,
 * `chat-horario.ts`; aquí solo su forma).
 */

import { desnivel, suavizar } from "@/lib/actividades/altitud";
import { REMUESTREO_DE_RUTA, remuestrearRuta, type PuntoDeRuta } from "@/lib/rutas/forma-de-la-ruta";

import type { DiaD } from "./dia-d";
import {
  delTipo,
  diasDeApertura,
  entornoDelInforme,
  type EntornoDelInforme,
  type LugarDelEntorno,
  type TipoDelEntorno,
} from "./entorno-del-informe";
import { cifrasDelInforme, fmtDuracion, fmtFecha } from "./informe";
import type { Logistica } from "./logistica";
import type { LuzDeLaCarrera } from "./luz";
import { normativaDeLaCarrera, type FilaDeLaNormativa, type MaterialDelInforme } from "./material";
import type { FilaDelCatalogo } from "./catalogo-desde-json";
import { fotoDeLaCarrera, type ClimaDelInforme, type EntradaDelCatalogo } from "./modelo";
import { distanciaDelMotor, ES_TRIATLON, METROS_DE_CARRERA, diasEntre } from "./reglas";
import {
  aplicarTextos,
  conMarcadores,
  textosPorPlantilla,
  type DisciplinaDeLaGuia,
  type RasgosDeLaCarrera,
  type RechazoDeTexto,
  type TextosDeLaGuia,
  type TextosParciales,
} from "./guia-textos";

/* ── Lo que entra ────────────────────────────────────────────────────────── */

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

export interface EntrenadorDeLaGuia {
  /** Nombre o club. */
  nombre: string | null;
  /** Teléfono en formato internacional (+34…). */
  whatsapp: string | null;
  correo: string | null;
}

export interface OpcionesDeLaGuia {
  /** AAAA-MM-DD. */
  hoy: string;
  /** La previsión de la sede (solo si la carrera cae en los próximos `DIAS_DE_PREVISION`); si no, lo típico. */
  prevision: ClimaDelInforme | null;
  entorno: readonly LugarDelEntorno[];
  /** Los puntos del GPX OFICIAL, si lo hay. */
  ruta: readonly PuntoDeRuta[] | null;
  abiertoEn: LectorDeHorario | null;
  entrenador: EntrenadorDeLaGuia;
  fotos?: FotosDeLaGuia;
  /** Los textos ya validados de la IA o de `--textos` (se aplican encima de las plantillas, en ese orden). */
  textos?: TextosParciales[];
}

/** Open-Meteo da 16 días de previsión. */
export const DIAS_DE_PREVISION = 16;

/* ── Lo que sale ─────────────────────────────────────────────────────────── */

export type ClaseDeAvituallamiento = "agua" | "isotonica" | "gel" | "solido" | "otro";

export interface PuestoDeLaGuia {
  km: number;
  da: string[];
  clases: ClaseDeAvituallamiento[];
  hueco_km: number;
}

export interface TramoDeAvituallamientos {
  tramo: "bici" | "carrera";
  puestos: PuestoDeLaGuia[];
  /** Lo que publica la organización sin km legible («meta», «cada puesto»). */
  sin_km: Array<{ texto: string; da: string[] }>;
  distancia_km: number | null;
}

export interface PerfilDeLaGuia {
  /** km y altitud (m), cada ~100 m. */
  puntos: Array<{ km: number; ele: number }>;
  subida_m: number;
  bajada_m: number;
  min_m: number;
  max_m: number;
  distancia_km: number;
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
  /** Días que faltan cuando se generó (para «previsión a N días»). */
  dias_hasta: number | null;
}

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
    /** Lo que la ficha dice además de la hora («08:15 (oleada 1; …)»). */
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
  rasgos: RasgosDeLaCarrera;
  marcadores: Record<string, string>;
  /** Con las cifras ya puestas: lo que se pinta. */
  textos: TextosDeLaGuia;
  /** Las plantillas SIN los marcadores puestos (lo que se le da a la IA como punto de partida). */
  plantillas: TextosDeLaGuia;
  /** Lo que no pasó el validador (IA o `--textos`), por campo. */
  rechazos: RechazoDeTexto[];
  tiempo: TiempoDeLaGuia;
  luz: LuzDeLaCarrera | null;
  /** La llegada de un tiempo TÍPICO de la distancia (para la luz): genérica, no la de nadie. */
  duracion_tipica_min: number | null;
  recorrido: {
    salida: { lat: number; lon: number; lugar: string | null } | null;
    meta: { lat: number; lon: number; lugar: string | null } | null;
    perfil: PerfilDeLaGuia | null;
    linea: Array<[number, number]> | null;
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

const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const coma = (x: number, dec = 1) => x.toLocaleString("es-ES", { maximumFractionDigits: dec });

export function disciplinaDe(e: Pick<EntradaDelCatalogo, "distancia" | "deporte">): DisciplinaDeLaGuia {
  const d = distanciaDelMotor(e.distancia);
  if (d === "marathon") return "maraton";
  if (d === "half_marathon") return "media";
  if (d === "10k") return "10k";
  if (d === "5k") return "5k";
  if (d && ES_TRIATLON[d]) return "triatlon";
  return e.deporte === "triathlon" ? "triatlon" : "otra";
}

/** «42,195 km»; en triatlón, «3,8 + 180 + 42,2 km». */
export function distanciaDeLaCarrera(e: Pick<EntradaDelCatalogo, "distancia" | "recorrido" | "deporte">): { texto: string | null; km: number | null } {
  const d = distanciaDelMotor(e.distancia);
  const r = e.recorrido;
  if (d && ES_TRIATLON[d]) {
    const partes = [r.natacion?.distancia_m, r.bici?.distancia_m, r.carrera?.distancia_m];
    if (partes.every((x) => typeof x === "number" && x > 0)) {
      return { texto: `${partes.map((x) => coma(x! / 1000)).join(" + ")} km`, km: partes.reduce((a, b) => a! + b!, 0)! / 1000 };
    }
    return { texto: null, km: null };
  }
  const m = r.carrera?.distancia_m ?? (d ? METROS_DE_CARRERA[d] : null) ?? null;
  return m ? { texto: `${coma(m / 1000, 3)} km`, km: m / 1000 } : { texto: null, km: null };
}

/** Qué clase de cosa da un puesto (para los iconos de la tabla). */
export function claseDe(cosa: string): ClaseDeAvituallamiento {
  const t = sinTildes(cosa);
  if (/gel/.test(t)) return "gel";
  if (/isoton|bebida|sport|electrolit/.test(t)) return "isotonica";
  if (/agua/.test(t)) return "agua";
  if (/barrit|fruta|platan|naranja|orejon|frutos secos|dulce|gominola|sandia|solid/.test(t)) return "solido";
  return "otro";
}

const ORDEN_DE_CLASE: ClaseDeAvituallamiento[] = ["agua", "isotonica", "gel", "solido", "otro"];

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

/** «19 y 20 de febrero»; «3, 4 y 5 de diciembre»; meses distintos, cada uno con el suyo. */
export function diasEnTexto(fechas: readonly string[]): string | null {
  const v = fechas.filter((f) => /^\d{4}-\d{2}-\d{2}$/.test(f)).sort();
  if (v.length === 0) return null;
  const mismoMes = v.every((f) => f.slice(0, 7) === v[0]!.slice(0, 7));
  if (mismoMes) {
    const dias = v.map((f) => String(Number(f.slice(8, 10))));
    const lista = dias.length === 1 ? dias[0]! : `${dias.slice(0, -1).join(", ")} y ${dias.at(-1)}`;
    return `${lista} de ${fmtFecha(v[0]!, false, false).replace(/^\d+ de /, "")}`;
  }
  const t = v.map((f) => fmtFecha(f, false, false));
  return t.length === 1 ? t[0]! : `${t.slice(0, -1).join(", ")} y ${t.at(-1)}`;
}

/* ── Los avituallamientos ────────────────────────────────────────────────── */

function avituallamientosDe(
  e: EntradaDelCatalogo,
  tramos: ReadonlyArray<{ tramo: "bici" | "carrera"; puestos: ReadonlyArray<{ km: number; da: string[]; hueco_km: number }>; textos: string[] }>,
  distanciaKm: number | null,
): TramoDeAvituallamientos[] {
  const fuera: TramoDeAvituallamientos[] = [];
  const puntos = e.avituallamientos?.puntos ?? [];
  for (const t of tramos) {
    const puestos: PuestoDeLaGuia[] = t.puestos.map((p) => ({
      km: p.km,
      da: p.da,
      clases: [...new Set(p.da.map(claseDe))].sort((a, b) => ORDEN_DE_CLASE.indexOf(a) - ORDEN_DE_CLASE.indexOf(b)),
      hueco_km: p.hueco_km,
    }));
    const sin_km = puntos
      .filter((x) => (x.tramo ?? "carrera") === t.tramo && !/\d/.test(x.km))
      .map((x) => ({ texto: x.km, da: x.da ?? [] }));
    const tramoKm = t.tramo === "bici" ? (e.recorrido.bici?.distancia_m ?? null) : (e.recorrido.carrera?.distancia_m ?? null);
    fuera.push({ tramo: t.tramo, puestos, sin_km, distancia_km: tramoKm ? tramoKm / 1000 : t.tramo === "carrera" ? distanciaKm : null });
  }
  return fuera;
}

/* ── El perfil (solo con GPX oficial) ────────────────────────────────────── */

/** El perfil de desnivel con el método de Mis rutas (remuestreo cada 25 m y suavizado de 150 m). */
export function perfilDeLaRuta(ruta: readonly PuntoDeRuta[] | null, maximo = 240): { perfil: PerfilDeLaGuia | null; linea: Array<[number, number]> | null } {
  if (!ruta || ruta.length < 2) return { perfil: null, linea: null };
  const r = remuestrearRuta(ruta, REMUESTREO_DE_RUTA.pasoM);
  if (!r) return { perfil: null, linea: null };
  const paso = Math.max(1, Math.ceil(r.muestras.length / 600));
  const linea = r.muestras.filter((_, i) => i % paso === 0 || i === r.muestras.length - 1).map((m) => [m.lon, m.lat] as [number, number]);
  if (!r.conAltura) return { perfil: null, linea };
  const ancho = Math.max(1, Math.round(REMUESTREO_DE_RUTA.suavizadoM / REMUESTREO_DE_RUTA.pasoM));
  const alt = suavizar(
    r.muestras.map((m) => m.ele),
    ancho,
  );
  const d = desnivel(alt);
  const cada = Math.max(1, Math.ceil(alt.length / maximo));
  const puntos = alt.map((ele, i) => ({ km: r.muestras[i]!.m / 1000, ele })).filter((_, i) => i % cada === 0 || i === alt.length - 1);
  return {
    linea,
    perfil: {
      puntos,
      subida_m: Math.round(d.subida),
      bajada_m: Math.round(d.bajada),
      min_m: Math.round(Math.min(...alt)),
      max_m: Math.round(Math.max(...alt)),
      distancia_km: r.muestras.at(-1)!.m / 1000,
    },
  };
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

/**
 * Una fila de un fichero de datos (`catalogoDesdeJson`) como entrada del
 * catálogo: lo que la base añade (id, coordenadas de la sede, resumen de la
 * normativa) va vacío o lo da `extra` (p. ej. la sede que ya tiene la base).
 */
export function entradaDesdeFila(f: FilaDelCatalogo, extra: Partial<EntradaDelCatalogo> = {}): EntradaDelCatalogo {
  const { origen: _o, origen_detalle: _d, ...resto } = f;
  void [_o, _d];
  return {
    ...resto,
    id: "",
    lat: null,
    lon: null,
    descripcion: null,
    normativa_texto: null,
    normativa_resumen: null,
    verificado_at: null,
    ...extra,
  };
}

/* ── La guía ─────────────────────────────────────────────────────────────── */

/** ¿Qué tiempo se usa? La previsión solo si la carrera cae en los próximos 16 días (si no, lo típico). */
export function usarPrevision(fecha: string | null, hoy: string): boolean {
  if (!fecha) return false;
  const d = diasEntre(hoy, fecha);
  return d >= 0 && d <= DIAS_DE_PREVISION;
}

export function guiaDeLaCarrera(e: EntradaDelCatalogo, o: OpcionesDeLaGuia): GuiaDeCarrera {
  const prevision = o.prevision && usarPrevision(e.fecha, o.hoy) ? o.prevision : null;
  const { cifras, plan, clima } = cifrasDelInforme({ carrera: e, respuestas: {}, prevision, adulto: null, hoy: o.hoy });
  const disciplina = disciplinaDe(e);
  const triatlon = plan.triatlon;
  const dist = distanciaDeLaCarrera(e);
  const luz = cifras.luz ?? null;
  const diaD: DiaD | null = cifras.dia_d ? { ...cifras.dia_d, filas: cifras.dia_d.filas.filter((f) => f.clave !== "cafeina") } : null;
  const material = cifras.material ?? null;
  const normativa = normativaDeLaCarrera(fotoDeLaCarrera(e), material?.neopreno ?? null);
  const avituallamientos = avituallamientosDe(e, plan.avituallamientos.tramos, dist.km);
  const todosLosPuestos = avituallamientos.flatMap((t) => t.puestos);

  const l = e.logistica;
  const punto = (p: Logistica["salida"]) => (p && p.lat !== null && p.lon !== null ? { lat: p.lat, lon: p.lon, lugar: p.lugar } : null);
  const salida = punto(l?.salida);
  const meta = punto(l?.meta);
  const { perfil, linea } = perfilDeLaRuta(o.ruta);

  const entorno = entornoDelInforme(o.entorno, e.fecha);
  const { alrededores, mapa: lugaresDelMapa } = alrededoresDe(entorno, o.abiertoEn);
  const mapa: PuntoDelMapa[] = [
    ...(salida ? [{ lat: salida.lat, lon: salida.lon, clase: "salida" as const, n: null, nombre: salida.lugar ?? "Salida" }] : []),
    ...(meta ? [{ lat: meta.lat, lon: meta.lon, clase: "meta" as const, n: null, nombre: meta.lugar ?? "Meta" }] : []),
    ...lugaresDelMapa,
  ];

  const notas = [...e.notas, e.recorrido.carrera?.circuito ?? ""].join(" ");
  const textoDelRecorrido = sinTildes([e.recorrido.carrera?.circuito, e.recorrido.carrera?.tipo_circuito, l?.salida?.lugar, l?.meta?.lugar].filter(Boolean).join(" "));
  const perfiles = sinTildes(Object.values(e.recorrido).map((t) => t?.perfil ?? "").join(" ") + " " + sinTildes(notas));
  const vueltas = typeof e.recorrido.carrera?.vueltas === "number" && e.recorrido.carrera.vueltas >= 2 ? e.recorrido.carrera.vueltas : null;
  const notaSalida = e.notas.find((n) => /^Salida: /.test(n))?.replace(/^Salida: /, "") ?? null;
  const rasgos: RasgosDeLaCarrera = {
    disciplina,
    ciudad: /urban|urbano|ciudad|calle|avenida|plaza|paseo/.test(textoDelRecorrido),
    llano: /\bflat\b|\bllan[oa]\b|\bplan[oa]\b|circuito plano/.test(perfiles) || (perfil !== null && perfil.subida_m / Math.max(1, perfil.distancia_km) < 4),
    mar: sinTildes(e.recorrido.natacion?.agua ?? "") === "mar" || /\bplaya\b|\bmaritim|\bmar\b|malecon/.test(textoDelRecorrido),
    calor: (clima?.aire_max_c ?? -99) >= 22,
    frio: (clima?.aire_min_c ?? 99) <= 8,
    vueltas,
    multitud: (e.participantes_aprox ?? 0) >= 10_000,
    madrugada: luz?.salida_antes_del_amanecer === true,
    noche: luz?.llegada_despues_de_la_puesta === true,
    oleadas: /oleada/i.test(`${notaSalida ?? ""} ${notas}`),
    geles: todosLosPuestos.some((p) => p.clases.includes("gel")),
    prevision: clima?.origen === "prevision",
  };

  const faltan = e.fecha ? diasEntre(o.hoy, e.fecha) : null;
  const m: Record<string, string> = { carrera: e.nombre, fecha: fmtFecha(e.fecha, true, false) };
  if (e.fecha) m.dia_semana = fmtFecha(e.fecha).split(" ")[0]!;
  if (e.ciudad) m.sede = e.ciudad;
  if (dist.texto) m.distancia = dist.texto;
  if (e.hora_salida) m.hora_salida = e.hora_salida;
  if (e.participantes_aprox) m.corredores = `unos ${e.participantes_aprox.toLocaleString("es-ES")}`;
  if (todosLosPuestos.length > 0) {
    m.avituallamientos = String(todosLosPuestos.length);
    m.primer_puesto = `el km ${coma(todosLosPuestos[0]!.km)}`;
  }
  const conGeles = todosLosPuestos.filter((p) => p.clases.includes("gel"));
  if (conGeles.length > 0) m.puestos_con_geles = `km ${conGeles.map((p) => coma(p.km)).join(", ")}`;
  if (e.cortes?.resumen) m.corte = e.cortes.resumen.replace(/[.;]\s*$/, "");
  if (l?.salida?.lugar) m.lugar_salida = l.salida.lugar;
  if (l?.meta?.lugar) m.lugar_meta = l.meta.lugar;
  if (luz?.amanecer) m.amanecer = luz.amanecer;
  if (luz?.puesta) m.puesta = luz.puesta;
  if (l?.dorsal?.lugar) m.dorsal_lugar = l.dorsal.lugar;
  const diasDorsal = diasEnTexto(l?.dorsal?.dias.map((d) => d.fecha) ?? []);
  if (diasDorsal) m.dorsal_dias = diasDorsal;
  if (vueltas) m.vueltas = String(vueltas);
  if (clima && clima.aire_min_c !== null && clima.aire_max_c !== null) m.aire = `entre ${coma(clima.aire_min_c, 0)} y ${coma(clima.aire_max_c, 0)} °C`;
  if (clima?.agua_c != null) m.agua = `${coma(clima.agua_c)} °C`;
  if (faltan !== null && faltan >= 0) m.dias_que_faltan = String(faltan);
  if (o.entrenador.nombre) m.entrenador = o.entrenador.nombre;

  const ctx = { hayCarga: false, hayPrevision: rasgos.prevision };
  const plantillas = textosPorPlantilla(rasgos, m, e.clave);
  let textos = plantillas;
  const rechazos: RechazoDeTexto[] = [];
  for (const capa of o.textos ?? []) {
    const r = aplicarTextos(textos, capa, m, ctx);
    textos = r.textos;
    rechazos.push(...r.rechazos);
  }

  const portada: DatoDePortada[] = [];
  if (dist.texto) portada.push({ icono: "distancia", valor: dist.texto.replace(" km", ""), etiqueta: "km" });
  if (e.hora_salida) portada.push({ icono: "reloj", valor: e.hora_salida, etiqueta: "salida" });
  if (todosLosPuestos.length > 0) portada.push({ icono: "avituallamiento", valor: String(todosLosPuestos.length), etiqueta: "avituallamientos" });
  if (e.participantes_aprox) portada.push({ icono: "corredores", valor: e.participantes_aprox.toLocaleString("es-ES"), etiqueta: "corredores" });
  else if (vueltas) portada.push({ icono: "vueltas", valor: String(vueltas), etiqueta: "vueltas" });
  else if (perfil) portada.push({ icono: "desnivel", valor: `+${perfil.subida_m}`, etiqueta: "m de desnivel" });
  if (portada.length < 4 && conGeles.length > 0) portada.push({ icono: "geles", valor: String(conGeles.length), etiqueta: "puntos con geles" });

  const nombre = o.entrenador.nombre;
  return {
    carrera: {
      clave: e.clave,
      edicion: e.edicion,
      nombre: e.nombre,
      fecha: e.fecha,
      fecha_texto: fmtFecha(e.fecha),
      ciudad: e.ciudad,
      pais: e.pais,
      disciplina,
      triatlon,
      distancia_texto: dist.texto,
      distancia_km: dist.km,
      hora_salida: e.hora_salida,
      nota_salida: notaSalida,
      participantes: e.participantes_aprox,
      web_oficial: e.web_oficial,
      normativa_url: e.normativa_url,
      sello: e.sello,
      tipo_circuito: e.recorrido.carrera?.tipo_circuito ?? null,
      corte: e.cortes?.resumen ?? null,
      corte_url: e.cortes?.url ?? e.fuentes["cortes"] ?? e.normativa_url,
      fuentes: e.fuentes,
    },
    generada: o.hoy,
    dias_que_faltan: faltan,
    portada: portada.slice(0, 4),
    rasgos,
    marcadores: m,
    textos: conMarcadores(textos, m),
    plantillas,
    rechazos,
    tiempo: { origen: clima?.origen ?? null, clima, dias_hasta: faltan },
    luz,
    duracion_tipica_min: plan.duracion.origen === "tipica" ? plan.duracion.min : null,
    recorrido: { salida, meta, perfil, linea },
    avituallamientos,
    logistica: l,
    dia_d: diaD,
    comer_y_beber: {
      desayuno: (() => {
        const f = diaD?.filas.find((x) => x.clave === "desayuno");
        return f ? { desde: f.hora, hasta: f.hasta } : null;
      })(),
      geles_km: todosLosPuestos.filter((p) => p.clases.includes("gel")).map((p) => p.km),
      solido_km: todosLosPuestos.filter((p) => p.clases.includes("solido")).map((p) => p.km),
      corta: plan.duracion.min !== null && plan.duracion.min < 60,
    },
    material,
    normativa,
    alrededores,
    mapa,
    contacto: {
      entrenador: nombre,
      whatsapp: o.entrenador.whatsapp,
      correo: o.entrenador.correo,
      whatsapp_url: o.entrenador.whatsapp ? enlaceDeWhatsapp(o.entrenador.whatsapp, e.nombre) : null,
      correo_url: o.entrenador.correo ? enlaceDeCorreo(o.entrenador.correo, e.nombre) : null,
    },
    fotos: o.fotos ?? { portada: null, secciones: [] },
  };
}

/** «4 h 30 min» (la duración típica, para la luz). */
export const fmtDuracionTipica = (min: number) => fmtDuracion(min * 60);

