/**
 * ORIGINAL; `entrenos-atleta/lib/preparacion-carrera/hotel/hotel-del-informe.ts`
 * es su ESPEJO idéntico (`npm run espejo:check` del atleta; lo pinta
 * `logistica-del-informe.tsx`, también espejo).
 *
 * «MI HOTEL» EN EL INFORME (nota del dueño del 30-nov, PROPUESTA-MEJORAS-
 * 2026-11-30.md): con el punto de `respuestas.hotel` (`respuesta.ts`), lo que va
 * en `entradas.entorno.hotel` y cómo se dice:
 *   · los TRAYECTOS a la salida, la consigna y la meta: metros por las calles de
 *     OpenStreetMap (los calcula `rutas-a-pie.ts`, nuestro, sin servidor de
 *     rutas de nadie), el tiempo ANDANDO (`ANDAR_M_S`) y el tiempo TROTANDO a
 *     su ritmo de calentamiento (`troteDelCalentamiento`, calentamiento.ts:
 *     su ritmo de carrera y la regla CA), para que el trayecto cuente como
 *     calentamiento;
 *   · los supermercados (y una farmacia) más cercanos ANDANDO, con lo que dice
 *     su horario de OSM la víspera y el día de la carrera (`abiertoEn`, el
 *     único lector de `opening_hours`: lo que no entiende es «sin horario»).
 * Se calcula AL GENERAR (`motor/servidor.ts` pide a OSM, `motor/preparar.ts`
 * le pone el trote) y queda en la versión: NO se pide nada al pintar.
 *
 * LICENCIA: lo que pinta esto lleva `ATRIBUCION_OSM` (ODbL 1.0).
 * Puro: sin red ni reloj.
 */

import { enlaceDelSitio, enlaceParaLlegar, type EnlaceAlMapa } from "../enlace-al-mapa";
import { diasDeApertura, fmtDistancia } from "../entorno-del-informe";
import { abiertoEn } from "../horario-osm";
import { fmtEntre, fmtReloj } from "../rango";
import type { Rango } from "../reglas";
import type { HotelDeLaRespuesta } from "./respuesta";

/**
 * Andar: 1,3 m/s (≈ 4,7 km/h), el extremo bajo de la velocidad «cómoda» de los
 * adultos de 20 a 59 años (Bohannon 1997, Age Ageing 26:15-19: 1,39-1,47 m/s);
 * la mañana de una carrera, con gente y una bolsa, mejor por lo bajo.
 */
export const ANDAR_M_S = 1.3;

/** Más lejos que esto en línea recta no se calcula el camino a pie: se dice la distancia y «en transporte». */
export const TOPE_A_PIE_M = 6_000;

/** Cuántas tiendas entran en el informe: los supermercados y las farmacias más cercanos andando. */
export const TIENDAS_EN_EL_INFORME = { supermercado: 3, farmacia: 1 } as const;

export const DESTINOS_DEL_HOTEL = ["salida", "consigna", "meta"] as const;
export type DestinoDelHotel = (typeof DESTINOS_DEL_HOTEL)[number];
const NOMBRE_DEL_DESTINO: Record<DestinoDelHotel, string> = { salida: "Salida", consigna: "Consigna", meta: "Meta" };

/** Del hotel a un sitio de la carrera (o a varios que caen en el mismo sitio). */
export interface TrayectoDelHotel {
  destinos: DestinoDelHotel[];
  /** Dónde está (de la logística de la carrera: público). */
  lat: number;
  lon: number;
  linea_m: number;
  /** Por las calles de OSM; `null` = no se calculó (lejos o sin camino): se dice la línea recta. */
  calles_m: number | null;
}

export interface TiendaDelHotel {
  tipo: "supermercado" | "farmacia";
  nombre: string;
  /** Andando por calles; `null` = sin camino (entonces cuenta la línea recta). */
  calles_m: number | null;
  linea_m: number;
  /** «node/123» en openstreetmap.org. */
  osm: string | null;
  /**
   * Dónde está la TIENDA (pública; para su enlace al mapa, `enlace-al-mapa.ts`).
   * Opcional: los informes de antes del 1-dic no la traen (entonces, sin enlace).
   */
  lat?: number;
  lon?: number;
  /** `opening_hours` tal cual. */
  horario?: string;
  marca?: string;
}

/** Lo que sale de OSM (lo que se reaprovecha entre versiones si el punto y la logística no cambian). */
export interface DatosDelHotel {
  punto: HotelDeLaRespuesta;
  trayectos: TrayectoDelHotel[];
  tiendas: TiendaDelHotel[];
  /** Cuándo se pidió a OSM (AAAA-MM-DD). */
  calculado: string;
  /** La fecha de los datos de OSM del servidor, si la dio. */
  datos_osm: string | null;
}

/** El trote de calentamiento (de `troteDelCalentamiento`) y los minutos suaves de su calentamiento (CA). */
export interface TroteDelHotel {
  s_km: { rapido: number; lento: number };
  suave_min: Rango | null;
}

/** `entradas.entorno.hotel`. */
export interface HotelDelInforme extends DatosDelHotel {
  /** `null` = sin ritmo de carrera (sin marca ni objetivo, o triatlón): solo andando. */
  trote: TroteDelHotel | null;
}

export function hotelDelInforme(datos: DatosDelHotel, trote: TroteDelHotel | null): HotelDelInforme {
  return { ...soloLosDatos(datos), trote };
}

/** Lo de OSM, sin el trote (para reaprovecharlo en otra versión). */
export function soloLosDatos(h: DatosDelHotel): DatosDelHotel {
  return { punto: { ...h.punto }, trayectos: h.trayectos.map((t) => ({ ...t, destinos: [...t.destinos] })), tiendas: h.tiendas.map((t) => ({ ...t })), calculado: h.calculado, datos_osm: h.datos_osm };
}

const esNumero = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

/** ¿Tiene forma de `HotelDelInforme`? (lo que llega de la base: un informe viejo o roto no pinta nada). */
export function esHotelDelInforme(v: unknown): v is HotelDelInforme {
  if (!v || typeof v !== "object") return false;
  const h = v as Partial<HotelDelInforme>;
  return (
    !!h.punto &&
    esNumero(h.punto.lat) &&
    esNumero(h.punto.lon) &&
    Array.isArray(h.trayectos) &&
    h.trayectos.every((t) => Array.isArray(t?.destinos) && esNumero(t.linea_m) && (t.calles_m === null || esNumero(t.calles_m))) &&
    Array.isArray(h.tiendas) &&
    h.tiendas.every((t) => typeof t?.nombre === "string" && esNumero(t.linea_m))
  );
}

/* ── Las cuentas ─────────────────────────────────────────────────────────── */

/** Los metros que cuentan: por calles si los hay; si no, la línea recta. */
export const metrosDe = (x: { calles_m: number | null; linea_m: number }) => x.calles_m ?? x.linea_m;

/** Minutos andando (al menos 1). */
export const minutosAndando = (m: number) => Math.max(1, Math.round(m / ANDAR_M_S / 60));

/** Minutos trotando, del extremo rápido al lento del trote. */
export function minutosTrotando(m: number, s_km: TroteDelHotel["s_km"]): Rango {
  const a = Math.max(1, Math.round(((m / 1000) * s_km.rapido) / 60));
  const b = Math.max(a, Math.round(((m / 1000) * s_km.lento) / 60));
  return { min: a, max: b };
}

/** {rapido: 365, lento: 405} → «6:05–6:45 /km». */
export const fmtTrote = (s: TroteDelHotel["s_km"]) => fmtEntre(fmtReloj(s.rapido), fmtReloj(s.lento), "/km");

const fmtMin = (r: Rango) => fmtEntre(String(r.min), String(r.max), "min");

/** «Salida», «Salida y consigna», «Consigna y meta». */
export function nombreDelTrayecto(t: Pick<TrayectoDelHotel, "destinos">): string {
  const n = t.destinos.map((d) => NOMBRE_DEL_DESTINO[d]);
  if (n.length <= 1) return n[0] ?? "—";
  return `${n.slice(0, -1).join(", ")} y ${n[n.length - 1]!.toLowerCase()}`;
}

/** Una fila de la tabla de trayectos (texto plano: la prueban sin pintar). */
export interface FilaDelTrayecto {
  que: string;
  distancia: string;
  andando: string;
  /** `null` = sin trote (la columna no sale). */
  trotando: string | null;
  /** «Cómo llegar» al DESTINO (de la carrera, público), desde donde esté el móvil: nunca con el hotel. */
  mapa: EnlaceAlMapa | null;
}

export function filasDeLosTrayectos(h: HotelDelInforme): FilaDelTrayecto[] {
  return h.trayectos.map((t) => {
    if (t.calles_m === null && t.linea_m > TOPE_A_PIE_M) {
      return { que: nombreDelTrayecto(t), distancia: `${fmtDistancia(t.linea_m)} en línea recta`, andando: "en transporte", trotando: h.trote ? "—" : null, mapa: enlaceParaLlegar(t) };
    }
    const m = metrosDe(t);
    return {
      que: nombreDelTrayecto(t),
      distancia: t.calles_m === null ? `${fmtDistancia(m)} en línea recta` : fmtDistancia(m),
      andando: `${minutosAndando(m)} min`,
      trotando: h.trote ? fmtMin(minutosTrotando(m, h.trote.s_km)) : null,
      mapa: enlaceParaLlegar(t),
    };
  });
}

/** El trayecto que cuenta para el calentamiento: el de la salida. */
const alaSalida = (h: HotelDelInforme) => h.trayectos.find((t) => t.destinos.includes("salida")) ?? null;

/**
 * La frase del trote (un sitio; tuteando): si ir trotando a la salida cabe en
 * los minutos suaves de su calentamiento, cuenta como tal; si no, andar la
 * primera parte y trotar los últimos metros. Sin trote o sin salida, nada.
 */
export function fraseDelTrote(h: HotelDelInforme): string | null {
  const t = alaSalida(h);
  if (!h.trote || !t || (t.calles_m === null && t.linea_m > TOPE_A_PIE_M)) return null;
  const m = metrosDe(t);
  const trotando = minutosTrotando(m, h.trote.s_km);
  const ritmo = fmtTrote(h.trote.s_km);
  const suave = h.trote.suave_min;
  if (!suave) return `Trotando suave, a ${ritmo}, llegas a la salida en ${fmtMin(trotando)}.`;
  if (trotando.max < suave.min) return `Trotando suave, a ${ritmo}, llegas a la salida en ${fmtMin(trotando)}: es parte del trote de tu calentamiento (${fmtMin(suave)}); el resto, allí.`;
  if (trotando.max <= suave.max) return `Trotando suave, a ${ritmo}, llegas a la salida en ${fmtMin(trotando)}: es el trote de tu calentamiento (${fmtMin(suave)}).`;
  // Lo que se trota: los minutos suaves de su calentamiento, al extremo lento.
  const trote_m = Math.round(((suave.max * 60) / h.trote.s_km.lento) * 1000);
  return `Hasta la salida hay más que el trote de tu calentamiento (${fmtMin(suave)}): ve andando y trota suave, a ${ritmo}, los últimos ${fmtDistancia(trote_m)}.`;
}

/** Lo que dice el horario de OSM ese día, sin suponer nada (`abiertoEn`). */
export function aperturaDelDia(horario: string | null | undefined, fecha: string): string {
  const a = abiertoEn(horario ?? null, fecha);
  if (a.estado === "desconocido") return "sin horario en OSM";
  const texto = a.estado === "cerrado" ? "cerrado" : a.franjas.join(", ") || "abierto";
  return a.salvoFestivo ? `${texto} (salvo festivo)` : texto;
}

/** Las tiendas del informe: los supermercados y las farmacias más cercanos andando, hasta el tope de cada tipo. */
export function tiendasDelInforme(h: Pick<DatosDelHotel, "tiendas">): TiendaDelHotel[] {
  const fuera: TiendaDelHotel[] = [];
  for (const tipo of ["supermercado", "farmacia"] as const) {
    const deEste = h.tiendas.filter((t) => t.tipo === tipo).sort((a, b) => metrosDe(a) - metrosDe(b) || a.nombre.localeCompare(b.nombre, "es"));
    fuera.push(...deEste.slice(0, TIENDAS_EN_EL_INFORME[tipo]));
  }
  return fuera;
}

/** El espacio que no parte una línea (escrito así para que se vea en el código). */
const NBSP = String.fromCharCode(0xa0);

/** Una fila de la tabla de tiendas (texto plano). */
export interface FilaDeLaTienda {
  que: string;
  nombre: string;
  andando: string;
  /** La víspera y el día D (sin fecha de carrera, vacío). */
  dias: string[];
  url: string | null;
  /** «Mapa»: la TIENDA en Google Maps (sin el hotel); `null` si el informe no guardó dónde está. */
  mapa: EnlaceAlMapa | null;
}

/** Las dos columnas de días: la víspera y el día de la carrera («Sáb 5», «Dom 6 · carrera»); vacío sin fecha. */
export function columnasDeLosDias(fecha: string | null | undefined): { fecha: string; titulo: string }[] {
  const d = diasDeApertura(fecha);
  if (!d) return [];
  const corto = (iso: string) => {
    const dt = new Date(`${iso}T00:00:00Z`);
    return `${["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"][dt.getUTCDay()]} ${dt.getUTCDate()}`;
  };
  return [
    { fecha: d.dia_antes, titulo: corto(d.dia_antes) },
    { fecha: d.dia_d, titulo: `${corto(d.dia_d)} · carrera` },
  ];
}

export function filasDeLasTiendas(h: HotelDelInforme, fecha: string | null | undefined): FilaDeLaTienda[] {
  const dias = columnasDeLosDias(fecha);
  return tiendasDelInforme(h).map((t) => {
    const m = metrosDe(t);
    return {
      que: t.tipo === "supermercado" ? "Súper" : "Farmacia",
      nombre: t.nombre,
      // Sin partir «300 m» ni «4 min» en dos líneas (la columna es estrecha en el móvil).
      andando: `${minutosAndando(m)}${NBSP}min · ${fmtDistancia(m).replace(" ", NBSP)}`,
      dias: dias.map((d) => aperturaDelDia(t.horario, d.fecha)),
      url: t.osm ? `https://www.openstreetmap.org/${t.osm}` : null,
      mapa: enlaceDelSitio(t),
    };
  });
}

/** ¿Hay algo que pintar del hotel? */
export const hayHotelQuePintar = (h: unknown): h is HotelDelInforme => esHotelDelInforme(h) && (h.trayectos.length > 0 || h.tiendas.length > 0);
