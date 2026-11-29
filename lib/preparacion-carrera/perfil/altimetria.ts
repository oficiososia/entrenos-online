/**
 * LA ALTIMETRÍA DE UN TRAMO DEL RECORRIDO (bici o carrera a pie): el perfil
 * compacto que pinta la guía (`[km, m]`, ~180 puntos), el desnivel positivo y
 * negativo, la altitud mínima y máxima y de DÓNDE sale cada cosa.
 *
 * LO OFICIAL MANDA EN EL DESNIVEL. El D+ y el D− que da la organización
 * (leídos en su web, su guía o su certificado) se enseñan siempre que existan;
 * lo calculado queda al lado como CONTRASTE, y si se separa más de
 * `AVISO_DE_CONTRASTE` se avisa (no se corrige: manda la organización). Las
 * reglas de lo que se enseña (decisión del 29-nov-2026, como regla):
 *   · D+ y D− de la MISMA fuente: si la organización da algo del desnivel, los
 *     dos son suyos (el que no dé queda vacío; nunca un oficial con un
 *     calculado al lado); si no da nada, los dos calculados.
 *   · Las ALTITUDES (máxima y mínima) salen siempre de la línea que se pinta:
 *     una cifra no puede contradecir la gráfica. Las oficiales solo se enseñan
 *     sin línea; con línea, si se separan más de `ALTITUD_DISCREPANTE_M`, se
 *     guardan aparte (`altitudes_oficiales_discrepantes`) y no se enseñan.
 * Una cifra «oficial dudosa» (una ficha de la que no hay certeza de que el
 * número sea el de esa etiqueta) solo se publica si lo calculado la confirma
 * dentro de `DUDOSA_CONFIRMADA`; si no, se descarta y se lista.
 *
 * EL MÉTODO DEL DESNIVEL es el de Mis rutas, sin otro (`lib/rutas/forma-de-
 * la-ruta.ts` + `lib/actividades/altitud.ts`): remuestreo de la línea cada
 * `pasoM` por distancia, media móvil de `suavizadoM` y desnivel con
 * histéresis (`desnivel`: solo cuenta lo que se aleja `umbralM` del último
 * extremo; una ondulación de 2 m no es una subida). Con la altitud del TRACK
 * del organizador valen los de Mis rutas: 25 m · 150 m · 3 m. Con la del DEM
 * (EU-DEM 25 m, que en ciudad sube y baja con edificios, puentes y arboledas)
 * el mismo método con una ventana de 300 m (`METODO_DEL_DESNIVEL.dem`).
 * MEDIDO el 29-nov-2026 en 6 recorridos con track del organizador y DEM a la
 * vez (Toledo, bicis de Barcelona, Valencia, Vitoria, Tours y Vilamoura): con
 * 300 m el DEM da lo que el track con 150 m (mediana |dif.| 9 %; Toledo +14 %);
 * con 150 m, 14 % (Toledo +38 %: el DEM infla en ciudad). Subir el umbral a
 * 5-8 m se come cuestas de verdad (Tours −50 %). Los casos del test: uno llano
 * con ruido de ±2 m (no debe sumar casi nada) y uno con cuestas.
 *
 * LA DISTANCIA tiene que casar con la oficial (±`TOLERANCIA_DE_DISTANCIA`):
 * tal cual, o multiplicada por las vueltas que declara la organización (un
 * GPX de una vuelta de un circuito de cuatro). Si no casa, no se publica: un
 * KMZ de 395 km para un Ironman es otra cosa (varias líneas juntas, ida y
 * vuelta repetida) y pintarlo sería inventar.
 *
 * Lo llaman `scripts/catalogo/perfiles-de-desnivel.ts` (calcula y guarda en
 * `carreras_catalogo.extra.altimetria`) y la guía (`guia-carrera.ts`, que lee
 * lo guardado con `altimetriaDe`). Puro, con su test al lado.
 */
import { desnivel, suavizar } from "@/lib/actividades/altitud";
import { REMUESTREO_DE_RUTA, remuestrearRuta, type PuntoDeRuta } from "@/lib/rutas/forma-de-la-ruta";

import type { TramoConPerfil } from "./track";

/* ── Parámetros (con nombre; son nuestros) ───────────────────────────────── */

export interface MetodoDelDesnivel {
  pasoM: number;
  suavizadoM: number;
  umbralM: number;
}

export const METODO_DEL_DESNIVEL: Record<"track" | "dem", MetodoDelDesnivel> = {
  /** El de Mis rutas, tal cual. */
  track: { pasoM: REMUESTREO_DE_RUTA.pasoM, suavizadoM: REMUESTREO_DE_RUTA.suavizadoM, umbralM: 3 },
  /** El DEM tiembla más que un track en ciudad: ventana de 300 m (medido, ver la cabecera). */
  dem: { pasoM: REMUESTREO_DE_RUTA.pasoM, suavizadoM: 300, umbralM: 3 },
};

/** Cada cuántos metros se pide la altitud al DEM (100 puntos por llamada: 10 km por llamada). */
export const PASO_DEL_DEM_M = 100;
/** Puntos del perfil que se guarda y se pinta. */
export const PUNTOS_DEL_PERFIL = 180;
/** La línea (o la línea por las vueltas) tiene que medir la distancia oficial ±10 %. */
export const TOLERANCIA_DE_DISTANCIA = 0.1;
/** Lo calculado que se separa de lo oficial más de esto (y más de `AVISO_MINIMO_M`) se avisa. */
export const AVISO_DE_CONTRASTE = 0.25;
export const AVISO_MINIMO_M = 20;
/** Altitudes oficiales que se separan de las de la línea más que esto se guardan aparte y no se enseñan. */
export const ALTITUD_DISCREPANTE_M = 30;
/** Una cifra oficial dudosa solo se publica si lo calculado la confirma dentro de esto. */
export const DUDOSA_CONFIRMADA = 0.3;
/** Más de esta parte de puntos sin altitud en el DEM (mar, fuera de cobertura): no hay perfil. */
export const DEM_SIN_DATO_MAXIMO = 0.1;
/** Para fiarse de la altitud del track: desfase con el DEM y error del 90 % de los puntos. */
export const COTAS_FIABLES = { desfaseMaxM: 20, errorMinM: 10, errorRelativo: 0.2 } as const;

/* ── Tipos ───────────────────────────────────────────────────────────────── */

export interface CifrasDelDesnivel {
  subida_m: number | null;
  bajada_m: number | null;
  min_m: number | null;
  max_m: number | null;
}

export type CalidadDeLasCifras = "oficial" | "oficial_dudosa";

export interface CifrasOficiales extends CifrasDelDesnivel {
  calidad: CalidadDeLasCifras;
  /** La página o el documento de la organización donde se leyeron. */
  url: string | null;
  /** Lo que dice, tal cual («Elevation gain: 1169 m»). */
  cita: string | null;
}

/**
 * De dónde sale la línea: el track del organizador; una relación de rutas de OSM; o
 * `osm_reconstruido`, la rehecha sobre las calles de OSM con la descripción OFICIAL del
 * recorrido (`reconstruir-trazado.ts`; `track_url` es entonces esa descripción).
 */
export type FuenteDelTrack = "organizador_gpx" | "organizador_kml" | "organizador_kmz" | "organizador_tcx" | "osm_relacion" | "osm_reconstruido";

/** ¿La línea es de OpenStreetMap (y se atribuye «© OpenStreetMap»)? */
export const esLineaDeOsm = (f: FuenteDelTrack | null | undefined): boolean => f === "osm_relacion" || f === "osm_reconstruido";

export interface ProcedenciaDeLaAltimetria {
  /** De dónde salen el D+ y el D− que se enseñan (los dos de la misma). */
  fuente: "oficial" | "calculado_track" | "calculado_dem";
  /** De dónde sale la línea (y la forma del perfil); `null` sin línea (solo cifras). */
  track_fuente: FuenteDelTrack | null;
  track_url: string | null;
  /** Las cifras oficiales: dónde y qué dicen. */
  cifras_url: string | null;
  cita: string | null;
  /** El modelo de elevación, si la altitud del perfil sale de él. */
  dem: string | null;
  /** AAAA-MM-DD. */
  recogido_at: string;
  nota: string | null;
}

export interface AltimetriaDelTramo extends CifrasDelDesnivel {
  /** Lo que mide el perfil (por las vueltas); `null` sin línea. */
  distancia_km: number | null;
  /** `[km, m]`; vacío sin línea (entonces solo hay cifras). */
  puntos: Array<[number, number]>;
  /** El track era de una vuelta y se repitió estas veces (1 si no). */
  vueltas: number;
  /** Lo calculado de la línea, siempre que la haya (el contraste de lo oficial). */
  calculado: CifrasDelDesnivel | null;
  /** Lo calculado contra lo oficial; `null` si no hay los dos. */
  contraste: { subida_pct: number | null; aviso: string | null } | null;
  /** Las altitudes oficiales que no casan con la línea (más de `ALTITUD_DISCREPANTE_M`): se guardan, no se enseñan. */
  altitudes_oficiales_discrepantes?: { min_m: number | null; max_m: number | null } | null;
  procedencia: ProcedenciaDeLaAltimetria;
  /**
   * La MISMA línea del perfil, simplificada para el mapa del recorrido (Douglas-Peucker,
   * ≤ 350 puntos, polilínea codificada 1e-5: `mapa/trazado.ts`; MAPA-RECORRIDO.md §1).
   * Una vuelta si `vueltas > 1`. Fuera de la IA como el perfil: no va en `recorrido`.
   */
  trazado?: string | null;
}

export type AltimetriaDeLaCarrera = Partial<Record<TramoConPerfil, AltimetriaDelTramo>>;

/** Dónde vive en el catálogo: `carreras_catalogo.extra.altimetria` (ver la cabecera del script). */
export const CLAVE_EN_EXTRA = "altimetria";

/* ── El perfil calculado de una línea con altitud ────────────────────────── */

export interface PerfilCalculado {
  distancia_m: number;
  puntos: Array<[number, number]>;
  subida_m: number;
  bajada_m: number;
  min_m: number;
  max_m: number;
}

const r1 = (x: number) => Math.round(x * 10) / 10;

/**
 * El perfil de una línea con altitud (`ele`): remuestreo, suavizado y
 * desnivel con el `metodo`, repetido `vueltas` veces. `null` si la línea no
 * tiene altitud o es demasiado corta.
 */
export function perfilCalculado(puntos: readonly PuntoDeRuta[], metodo: MetodoDelDesnivel, vueltas = 1, maximo = PUNTOS_DEL_PERFIL): PerfilCalculado | null {
  const r = remuestrearRuta(puntos, metodo.pasoM);
  if (!r || !r.conAltura) return null;
  const largo = r.muestras.at(-1)!.m;
  const una = r.muestras.map((m) => m.ele);
  const n = Math.max(1, Math.round(vueltas));
  const eles: number[] = [];
  const metros: number[] = [];
  for (let v = 0; v < n; v++) {
    // De la segunda vuelta en adelante no se repite el primer punto (es el último de la anterior).
    una.forEach((e, i) => {
      if (v > 0 && i === 0) return;
      eles.push(e);
      metros.push(v * largo + r.muestras[i]!.m);
    });
  }
  const alt = suavizar(eles, Math.max(1, Math.round(metodo.suavizadoM / metodo.pasoM)));
  const d = desnivel(alt, metodo.umbralM);
  const cada = Math.max(1, Math.ceil(alt.length / maximo));
  const compactos: Array<[number, number]> = [];
  for (let i = 0; i < alt.length; i += cada) compactos.push([Math.round(metros[i]!) / 1000, r1(alt[i]!)]);
  if (compactos.at(-1)![0] !== Math.round(metros.at(-1)!) / 1000) compactos.push([Math.round(metros.at(-1)!) / 1000, r1(alt.at(-1)!)]);
  let min = Infinity;
  let max = -Infinity;
  for (const a of alt) {
    if (a < min) min = a;
    if (a > max) max = a;
  }
  return { distancia_m: metros.at(-1)!, puntos: compactos, subida_m: Math.round(d.subida), bajada_m: Math.round(d.bajada), min_m: Math.round(min), max_m: Math.round(max) };
}

/* ── El DEM: qué preguntar y cuándo fiarse del track ─────────────────────── */

/** Los puntos de la línea cada `paso` metros (lo que se le pregunta al DEM). */
export function puntosParaElDem(puntos: readonly PuntoDeRuta[], paso = PASO_DEL_DEM_M): Array<{ lat: number; lon: number }> {
  const r = remuestrearRuta(
    puntos.map((p) => ({ ...p, ele: null })),
    paso,
  );
  return r ? r.muestras.map((m) => ({ lat: m.lat, lon: m.lon })) : [];
}

/** Los puntos con la altitud del DEM; `null` si le faltan demasiadas (`DEM_SIN_DATO_MAXIMO`). */
export function conCotasDelDem(lugares: ReadonlyArray<{ lat: number; lon: number }>, cotas: ReadonlyArray<number | null>): PuntoDeRuta[] | null {
  if (lugares.length !== cotas.length || lugares.length < 2) return null;
  const sin = cotas.filter((c) => c == null || !Number.isFinite(c)).length;
  if (sin / cotas.length > DEM_SIN_DATO_MAXIMO) return null;
  return lugares.map((l, i) => ({ lat: l.lat, lon: l.lon, ele: cotas[i] != null && Number.isFinite(cotas[i]!) ? cotas[i]! : null }));
}

/** `n` puntos repartidos por la línea con SU altitud (para contrastarla con el DEM en una sola llamada). */
export function muestraParaContrastar(puntos: readonly PuntoDeRuta[], n = 100): PuntoDeRuta[] {
  const r = remuestrearRuta(puntos, 1);
  if (!r || !r.conAltura) return [];
  const largo = r.muestras.at(-1)!.m;
  const r2 = remuestrearRuta(puntos, Math.max(1, largo / (n - 1)));
  return r2 ? r2.muestras.slice(0, n).map((m) => ({ lat: m.lat, lon: m.lon, ele: m.ele })) : [];
}

const percentil = (v: number[], p: number) => {
  const s = [...v].sort((a, b) => a - b);
  return s.length === 0 ? Number.NaN : s[Math.min(s.length - 1, Math.floor(p * (s.length - 1) + 0.5))]!;
};

export interface ContrasteDeCotas {
  fiable: boolean;
  /** Mediana de (track − DEM): un GPS de altura elipsoidal da un desfase fijo. */
  desfase_m: number;
  /** El error del 90 % de los puntos una vez quitado el desfase. */
  error_p90_m: number;
  rango_dem_m: number;
  motivo: string | null;
}

/**
 * ¿Es altitud de verdad la del track? Se compara con el DEM en ~100 puntos:
 * un desfase grande o una forma que no se parece (el GPX de Toledo da 444-534
 * donde el terreno y la organización dicen 467-648) es altitud basura.
 */
export function contrastarCotas(muestra: readonly PuntoDeRuta[], dem: ReadonlyArray<number | null>): ContrasteDeCotas {
  const pares = muestra.map((p, i) => [p.ele, dem[i]] as const).filter((x): x is readonly [number, number] => x[0] != null && x[1] != null && Number.isFinite(x[1]));
  if (pares.length < Math.max(5, muestra.length / 2)) return { fiable: false, desfase_m: Number.NaN, error_p90_m: Number.NaN, rango_dem_m: Number.NaN, motivo: "el DEM no da altitud en esos puntos" };
  const desfase = percentil(
    pares.map(([t, d]) => t - d),
    0.5,
  );
  const error = percentil(
    pares.map(([t, d]) => Math.abs(t - desfase - d)),
    0.9,
  );
  const demes = pares.map(([, d]) => d);
  const rango = Math.max(...demes) - Math.min(...demes);
  const tope = Math.max(COTAS_FIABLES.errorMinM, COTAS_FIABLES.errorRelativo * rango);
  const motivo =
    Math.abs(desfase) > COTAS_FIABLES.desfaseMaxM
      ? `desfase de ${Math.round(desfase)} m con el terreno`
      : error > tope
        ? `la forma no casa con el terreno (error p90 ${Math.round(error)} m, tope ${Math.round(tope)} m)`
        : null;
  return { fiable: motivo === null, desfase_m: r1(desfase), error_p90_m: r1(error), rango_dem_m: Math.round(rango), motivo };
}

/* ── La distancia ────────────────────────────────────────────────────────── */

export type CasaLaDistancia = { casa: true; vueltas: number; nota: string | null } | { casa: false; motivo: string };

const fmtKm = (m: number) => `${(m / 1000).toFixed(1).replace(".", ",")} km`;

/** ¿Mide la línea lo que dice la organización, tal cual o por sus vueltas? */
export function casarDistancia(largoM: number, esperadaM: number | null, vueltasDeclaradas: number | null): CasaLaDistancia {
  if (!(largoM > 0)) return { casa: false, motivo: "la línea no mide nada" };
  if (!esperadaM || !(esperadaM > 0)) return { casa: true, vueltas: 1, nota: "sin distancia oficial con la que comparar" };
  const cerca = (x: number) => Math.abs(x / esperadaM - 1) <= TOLERANCIA_DE_DISTANCIA;
  if (cerca(largoM)) return { casa: true, vueltas: 1, nota: null };
  const v = vueltasDeclaradas != null && Number.isInteger(vueltasDeclaradas) && vueltasDeclaradas >= 2 ? vueltasDeclaradas : null;
  if (v && cerca(largoM * v)) return { casa: true, vueltas: v, nota: `el track es una vuelta (${fmtKm(largoM)}): el perfil la repite ${v} veces` };
  return {
    casa: false,
    motivo: `la línea mide ${fmtKm(largoM)} y la organización dice ${fmtKm(esperadaM)}${v ? ` (${v} vueltas: ${fmtKm(largoM * v)})` : ""}`,
  };
}

/* ── Lo oficial y lo calculado, juntos ───────────────────────────────────── */

const hay = (c: CifrasDelDesnivel | null | undefined) => !!c && (c.subida_m != null || c.bajada_m != null || c.min_m != null || c.max_m != null);
const pct = (calc: number, ofi: number) => (ofi > 0 ? (calc - ofi) / ofi : calc === 0 ? 0 : Number.POSITIVE_INFINITY);

export interface Combinacion {
  altimetria: AltimetriaDelTramo | null;
  /** Lo que el informe tiene que contar (contrastes, cifras descartadas). */
  avisos: string[];
  /** La cifra oficial dudosa que no se publica (lo calculado no la confirma o no hay con qué). */
  descartada: CifrasOficiales | null;
}

/**
 * La altimetría que se guarda: lo oficial (si lo hay y no se descarta) en las
 * cifras que se enseñan, lo calculado en `calculado`, el contraste y la
 * procedencia. `null` si no hay ni lo uno ni lo otro.
 */
export function combinarAltimetria(o: {
  oficiales: CifrasOficiales | null;
  calculado: PerfilCalculado | null;
  /** De dónde salió la altitud de lo calculado. */
  origenDelCalculo: "track" | "dem" | null;
  vueltas: number;
  procedencia: Omit<ProcedenciaDeLaAltimetria, "fuente" | "cifras_url" | "cita">;
}): Combinacion {
  const avisos: string[] = [];
  let ofi = hay(o.oficiales) ? o.oficiales! : null;
  const calc = o.calculado;
  let descartada: CifrasOficiales | null = null;

  if (ofi && ofi.calidad === "oficial_dudosa") {
    const confirma = calc && ofi.subida_m != null && Math.abs(pct(calc.subida_m, ofi.subida_m)) <= DUDOSA_CONFIRMADA;
    if (!confirma) {
      descartada = ofi;
      avisos.push(
        calc && ofi.subida_m != null
          ? `cifra dudosa +${ofi.subida_m} m descartada: lo calculado da +${calc.subida_m} m (más de ±${DUDOSA_CONFIRMADA * 100} %)`
          : `cifra dudosa${ofi.subida_m != null ? ` +${ofi.subida_m} m` : ""} descartada: no hay perfil calculado que la confirme`,
      );
      ofi = null;
    } else avisos.push(`cifra dudosa +${ofi.subida_m} m confirmada por lo calculado (+${calc!.subida_m} m)`);
  }
  if (!ofi && !calc) return { altimetria: null, avisos, descartada };

  const calculado: CifrasDelDesnivel | null = calc ? { subida_m: calc.subida_m, bajada_m: calc.bajada_m, min_m: calc.min_m, max_m: calc.max_m } : null;
  // D+ y D−: de la organización si da alguno de los dos (los dos suyos); si no, los dos calculados.
  const desnivelOficial = !!ofi && (ofi.subida_m != null || ofi.bajada_m != null);
  const desnivel = desnivelOficial ? { subida_m: ofi!.subida_m, bajada_m: ofi!.bajada_m } : { subida_m: calculado?.subida_m ?? null, bajada_m: calculado?.bajada_m ?? null };
  // Altitudes: las de la línea si hay línea; las oficiales solo sin ella.
  const altitudes = calculado ? { min_m: calculado.min_m, max_m: calculado.max_m } : { min_m: ofi?.min_m ?? null, max_m: ofi?.max_m ?? null };
  const separada = (o: number | null | undefined, l: number | null) => o != null && l != null && Math.abs(o - l) > ALTITUD_DISCREPANTE_M;
  const discrepantes = calculado && ofi && (separada(ofi.min_m, calculado.min_m) || separada(ofi.max_m, calculado.max_m)) ? { min_m: ofi.min_m, max_m: ofi.max_m } : null;
  if (discrepantes) avisos.push(`altitudes oficiales ${discrepantes.min_m ?? "—"}-${discrepantes.max_m ?? "—"} m apartadas: la línea da ${calculado!.min_m}-${calculado!.max_m} m`);

  let contraste: AltimetriaDelTramo["contraste"] = null;
  if (ofi && calculado) {
    const partes: string[] = [];
    let subidaPct: number | null = null;
    if (ofi.subida_m != null && calculado.subida_m != null) {
      subidaPct = Math.round(pct(calculado.subida_m, ofi.subida_m) * 1000) / 1000;
      if (Math.abs(subidaPct) > AVISO_DE_CONTRASTE && Math.abs(calculado.subida_m - ofi.subida_m) > AVISO_MINIMO_M) {
        partes.push(`desnivel: oficial +${ofi.subida_m} m, calculado +${calculado.subida_m} m (${subidaPct > 0 ? "+" : ""}${Math.round(subidaPct * 100)} %)`);
      }
    }
    if (ofi.max_m != null && ofi.min_m != null && calculado.max_m != null && calculado.min_m != null) {
      const rango = Math.max(1, ofi.max_m - ofi.min_m);
      const tope = Math.max(15, AVISO_DE_CONTRASTE * rango);
      if (Math.abs(calculado.max_m - ofi.max_m) > tope || Math.abs(calculado.min_m - ofi.min_m) > tope) {
        partes.push(`altitud: oficial ${ofi.min_m}-${ofi.max_m} m, calculada ${calculado.min_m}-${calculado.max_m} m`);
      }
    }
    contraste = { subida_pct: subidaPct, aviso: partes.length > 0 ? partes.join(" · ") : null };
    if (contraste.aviso) avisos.push(`contraste: ${contraste.aviso}`);
  }

  const fuente: ProcedenciaDeLaAltimetria["fuente"] = desnivelOficial || (ofi && !calc) ? "oficial" : o.origenDelCalculo === "dem" ? "calculado_dem" : "calculado_track";
  return {
    altimetria: {
      distancia_km: calc ? Math.round(calc.distancia_m) / 1000 : null,
      puntos: calc ? calc.puntos : [],
      ...desnivel,
      ...altitudes,
      vueltas: calc ? o.vueltas : 1,
      calculado,
      contraste,
      altitudes_oficiales_discrepantes: discrepantes,
      procedencia: { ...o.procedencia, fuente, cifras_url: ofi?.url ?? null, cita: ofi?.cita ?? null },
    },
    avisos,
    descartada,
  };
}

/* ── Leer lo guardado ────────────────────────────────────────────────────── */

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const txt = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);
const esObjeto = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

const FUENTES = ["oficial", "calculado_track", "calculado_dem"] as const;
const FUENTES_DEL_TRACK: readonly FuenteDelTrack[] = ["organizador_gpx", "organizador_kml", "organizador_kmz", "organizador_tcx", "osm_relacion", "osm_reconstruido"];

function tramoDe(v: unknown): AltimetriaDelTramo | null {
  if (!esObjeto(v) || !esObjeto(v.procedencia)) return null;
  const p = v.procedencia;
  const fuente = (FUENTES as readonly unknown[]).includes(p.fuente) ? (p.fuente as ProcedenciaDeLaAltimetria["fuente"]) : null;
  if (!fuente) return null;
  const puntos = Array.isArray(v.puntos)
    ? v.puntos.filter((q): q is [number, number] => Array.isArray(q) && q.length === 2 && num(q[0]) != null && num(q[1]) != null)
    : [];
  const cifras = (c: unknown): CifrasDelDesnivel | null =>
    esObjeto(c) ? { subida_m: num(c.subida_m), bajada_m: num(c.bajada_m), min_m: num(c.min_m), max_m: num(c.max_m) } : null;
  const t: AltimetriaDelTramo = {
    distancia_km: num(v.distancia_km),
    puntos,
    subida_m: num(v.subida_m),
    bajada_m: num(v.bajada_m),
    min_m: num(v.min_m),
    max_m: num(v.max_m),
    vueltas: num(v.vueltas) ?? 1,
    calculado: cifras(v.calculado),
    contraste: esObjeto(v.contraste) ? { subida_pct: num(v.contraste.subida_pct), aviso: txt(v.contraste.aviso) } : null,
    altitudes_oficiales_discrepantes: esObjeto(v.altitudes_oficiales_discrepantes)
      ? { min_m: num(v.altitudes_oficiales_discrepantes.min_m), max_m: num(v.altitudes_oficiales_discrepantes.max_m) }
      : null,
    procedencia: {
      fuente,
      track_fuente: (FUENTES_DEL_TRACK as readonly unknown[]).includes(p.track_fuente) ? (p.track_fuente as FuenteDelTrack) : null,
      track_url: txt(p.track_url),
      cifras_url: txt(p.cifras_url),
      cita: txt(p.cita),
      dem: txt(p.dem),
      recogido_at: txt(p.recogido_at) ?? "",
      nota: txt(p.nota),
    },
    // Solo caracteres de la polilínea codificada (63-126): nada más se cuela.
    ...(typeof v.trazado === "string" && /^[?-~]+$/.test(v.trazado) ? { trazado: v.trazado } : {}),
  };
  return puntos.length >= 2 || hay(t) ? t : null;
}

/** La altimetría guardada en `extra` de una fila del catálogo; `null` si no hay (o no se entiende). */
export function altimetriaDe(extra: unknown): AltimetriaDeLaCarrera | null {
  const a = esObjeto(extra) ? extra[CLAVE_EN_EXTRA] : null;
  if (!esObjeto(a)) return null;
  const out: AltimetriaDeLaCarrera = {};
  for (const t of ["bici", "carrera"] as const) {
    const x = tramoDe(a[t]);
    if (x) out[t] = x;
  }
  return Object.keys(out).length > 0 ? out : null;
}
