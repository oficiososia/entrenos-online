// ESPEJO de entrenos-atleta/lib/actividades/detalle-reconstruido.ts — idéntico. Un arreglo aquí debe llevarse allí (y al revés).
/**
 * EL DETALLE RECONSTRUIDO de una actividad — lo que antes daba Strava y ahora
 * sale de la serie del reloj (los streams de intervals.icu o el .FIT):
 *
 *   · la SALIDA (instante, posición): de ella sale el clima (`lib/meteo/historico.ts`);
 *   · la TRAZA simplificada para el mapa (`traza.ts`);
 *   · el PERFIL de altitud y el desnivel +/− (`altitud.ts`);
 *   · los PARCIALES por km (carrera) o por 5 km (bici) y las VUELTAS (`parciales.ts`);
 *   · los LARGOS de natación en piscina (`largos.ts`).
 *
 * Las mejores marcas NO van aquí: son la MMP (`mmp-guardada.ts`) y el ritmo por
 * distancia (`mejores-marcas.ts`), que ya se guardan aparte
 * (`trainingpeaks_mmp`) y que la curva de «Carga» también lee.
 *
 * De una sesión de intervals.icu se calcula al pintar (de sus streams, que ya
 * están en la base). De un .FIT de TrainingPeaks se calcula EN EL NAVEGADOR
 * del entrenador al importarlo y solo viaja esto (unos KB; la serie son MB) a
 * `trainingpeaks_detalle` (migración 20261025100000). `leerDetalleReconstruido`
 * valida lo que vuelve de la base.
 *
 * Puro. ES EL MISMO FICHERO EN LAS DOS APPS.
 */
import { perfilDeAltitud, type PerfilDeAltitud } from "./altitud";
import type { Largo } from "./largos";
import { cadaCuantoParcial, parcialesPorDistancia, type Tramo } from "./parciales";
import type { SerieActividad } from "./serie";
import { decodificarPolilinea, esPosicion, puntosDeLaSerie, trazaDeLaSerie } from "./traza";

export const VERSION_DETALLE = 1;

/** Topes de lo que se guarda (lo que pase de aquí es un fichero raro, no una sesión). */
const MAX_TRAMOS = 500;
const MAX_LARGOS = 1000;
const MAX_TRAZA_CHARS = 20_000;

export interface SalidaDeActividad {
  /** ISO UTC del comienzo; `null` si no se sabe. */
  instante: string | null;
  lat: number | null;
  lng: number | null;
}

export interface DetalleReconstruido {
  v: typeof VERSION_DETALLE;
  salida: SalidaDeActividad;
  /** Polilínea codificada (precisión 5), simplificada; `null` sin GPS. */
  traza: string | null;
  altitud: PerfilDeAltitud | null;
  parciales: { cada_m: number; tramos: Tramo[] } | null;
  vueltas: Tramo[] | null;
  largos: Largo[] | null;
  /** Largo de la piscina (m), si es natación en piscina. */
  piscina_m: number | null;
}

export interface EntradaDetalle {
  serie: SerieActividad | null;
  /** `carrera`, `ciclismo`, `natacion` (`sportToDiscipline`) o `null`. */
  disciplina: string | null;
  inicioIso: string | null;
  /** Rodillo, cinta, Zwift: la «traza» de un mundo virtual no es un recorrido, ni su clima el del atleta. */
  enInterior?: boolean;
  vueltas?: Tramo[] | null;
  largos?: Largo[] | null;
  piscina_m?: number | null;
}

/** Con su forma acotada a los topes (y `null` lo vacío). */
export function reconstruirDetalle(e: EntradaDetalle): DetalleReconstruido {
  const interior = e.enInterior === true;
  const primer = interior ? undefined : puntosDeLaSerie(e.serie)[0];
  const cada = cadaCuantoParcial(e.disciplina);
  const tramos = cada ? parcialesPorDistancia(e.serie, cada) : [];
  // En piscina la altitud no dice nada, ni hay parciales de km.
  const piscina = e.disciplina === "natacion" && (e.piscina_m ?? 0) > 0;
  const traza = interior || piscina ? null : trazaDeLaSerie(e.serie);
  return {
    v: VERSION_DETALLE,
    salida: {
      instante: e.inicioIso,
      lat: primer ? Math.round(primer[0] * 1e5) / 1e5 : null,
      lng: primer ? Math.round(primer[1] * 1e5) / 1e5 : null,
    },
    traza: traza && traza.length <= MAX_TRAZA_CHARS ? traza : null,
    altitud: interior || piscina ? null : perfilDeAltitud(e.serie),
    parciales: tramos.length > 1 && tramos.length <= MAX_TRAMOS ? { cada_m: cada!, tramos } : null,
    vueltas: e.vueltas && e.vueltas.length > 1 ? e.vueltas.slice(0, MAX_TRAMOS) : null,
    largos: e.largos && e.largos.length > 0 ? e.largos.slice(0, MAX_LARGOS) : null,
    piscina_m: piscina ? e.piscina_m! : null,
  };
}

/** ¿Tiene algo que enseñar? */
export function detalleConAlgo(d: DetalleReconstruido | null | undefined): d is DetalleReconstruido {
  return !!d && !!(d.traza || d.altitud || d.parciales || d.vueltas || d.largos);
}

const esObjeto = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const numONull = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

function leerTramos(v: unknown): Tramo[] | null {
  if (!Array.isArray(v) || v.length === 0 || v.length > MAX_TRAMOS) return null;
  const out: Tramo[] = [];
  for (const t of v) {
    if (!esObjeto(t)) return null;
    const tiempo = numONull(t.tiempo_s);
    const n = numONull(t.n);
    if (tiempo == null || n == null) return null;
    out.push({
      n,
      desde_m: numONull(t.desde_m),
      distancia_m: numONull(t.distancia_m),
      tiempo_s: tiempo,
      velocidad_ms: numONull(t.velocidad_ms),
      fc: numONull(t.fc),
      vatios: numONull(t.vatios),
      cadencia: numONull(t.cadencia),
      desnivel_m: numONull(t.desnivel_m),
      subida_m: numONull(t.subida_m),
    });
  }
  return out;
}

function leerLargos(v: unknown): Largo[] | null {
  if (!Array.isArray(v) || v.length === 0 || v.length > MAX_LARGOS) return null;
  const out: Largo[] = [];
  for (const l of v) {
    if (!esObjeto(l)) return null;
    const tiempo = numONull(l.tiempo_s);
    if (tiempo == null) return null;
    out.push({
      n: numONull(l.n),
      descanso: l.descanso === true,
      tiempo_s: tiempo,
      distancia_m: numONull(l.distancia_m),
      brazadas: numONull(l.brazadas),
      estilo: typeof l.estilo === "string" ? l.estilo.slice(0, 20) : null,
      ritmo_100m_s: numONull(l.ritmo_100m_s),
      swolf: numONull(l.swolf),
    });
  }
  return out;
}

function leerPerfil(v: unknown): PerfilDeAltitud | null {
  if (!esObjeto(v) || !Array.isArray(v.puntos) || v.puntos.length < 2) return null;
  const puntos: Array<[number, number]> = [];
  for (const p of v.puntos) {
    if (!Array.isArray(p) || p.length !== 2 || numONull(p[0]) == null || numONull(p[1]) == null) return null;
    puntos.push([p[0], p[1]]);
  }
  const [s, b, mi, ma] = [numONull(v.subida_m), numONull(v.bajada_m), numONull(v.min_m), numONull(v.max_m)];
  if (s == null || b == null || mi == null || ma == null) return null;
  return { subida_m: s, bajada_m: b, min_m: mi, max_m: ma, puntos };
}

/** Lo que vuelve de la base (o llega del navegador) → el detalle, o `null` si no tiene la forma. */
export function leerDetalleReconstruido(v: unknown): DetalleReconstruido | null {
  if (!esObjeto(v) || v.v !== VERSION_DETALLE || !esObjeto(v.salida)) return null;
  const s = v.salida;
  const lat = numONull(s.lat);
  const lng = numONull(s.lng);
  const instante = typeof s.instante === "string" && !Number.isNaN(Date.parse(s.instante)) ? s.instante : null;
  const traza = typeof v.traza === "string" && v.traza.length <= MAX_TRAZA_CHARS && decodificarPolilinea(v.traza).length >= 2 ? v.traza : null;
  const parciales =
    esObjeto(v.parciales) && numONull(v.parciales.cada_m) != null && leerTramos(v.parciales.tramos)
      ? { cada_m: v.parciales.cada_m as number, tramos: leerTramos(v.parciales.tramos)! }
      : null;
  return {
    v: VERSION_DETALLE,
    salida: { instante, lat: esPosicion(lat, lng) ? lat : null, lng: esPosicion(lat, lng) ? lng : null },
    traza,
    altitud: leerPerfil(v.altitud),
    parciales,
    vueltas: leerTramos(v.vueltas),
    largos: leerLargos(v.largos),
    piscina_m: numONull(v.piscina_m),
  };
}
