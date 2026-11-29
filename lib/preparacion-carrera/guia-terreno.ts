/**
 * EL TERRENO DE UNA CARRERA, TRAMO A TRAMO (QA 29-nov: la guía de IRONMAN
 * 70.3 Mallorca decía «llano, sin cuestas» con +800 m en la bici, porque la
 * carrera a pie se da por «Flat» y bastaba UNA palabra en cualquier tramo).
 *
 * Cada tramo con perfil (bici, carrera a pie) se juzga POR SÍ SOLO, con lo
 * más fiable que haya, en este orden:
 *   1. las CIFRAS: la altimetría del catálogo (`extra.altimetria`,
 *      `perfil/altimetria.ts`: la oficial o la calculada de la línea) o el
 *      `desnivel_positivo_m` que publica la organización, por km del tramo;
 *   2. si no hay cifras, la PALABRA de la organización (`perfil`: «Flat»,
 *      «Rolling», «Hilly»…) y, en una carrera a pie, lo que digan sus notas.
 * Las cifras mandan sobre la palabra: un «Flat» con +400 m en 90 km de bici
 * NO es llano. La carrera entera solo es «llana» si TODOS sus tramos con
 * perfil se saben y son llanos (en triatlón, bici Y carrera a pie): un tramo
 * sin datos no se da por llano.
 *
 * LOS UMBRALES (m de subida por km del tramo), por disciplina, porque una
 * bici sube mucho más por km sin dejar de ser rápida:
 *   · bici: llana hasta 300 m por cada 90 km (3,33 m/km, el límite que fijó el QA);
 *     con desnivel desde 8 m/km (≈ 720 m en 90 km: Mallorca, 800 m, lo es);
 *     entre medias, «ondulada».
 *   · carrera a pie: llana hasta 4 m/km (≈ 170 m en una maratón; el umbral que
 *     ya usaba el motor con un GPX oficial); con desnivel desde 10 m/km
 *     (≈ 420 m en una maratón); entre medias, «ondulada».
 * La natación no tiene terreno.
 *
 * Puro. Lo usan el motor (`motor/redaccion.ts`, el rasgo `llano`) y la guía
 * (`guia-carrera.ts`, la ficha de «La carrera»).
 */

import type { AltimetriaDeLaCarrera } from "./perfil/altimetria";
import type { TramoConPerfil } from "./perfil/track";
import type { Recorrido } from "./modelo";

export type ClaseDeTerreno = "llano" | "ondulado" | "con_desnivel";

/** m de subida por km: hasta `llano` es llano; desde `desnivel`, con desnivel; entre medias, ondulado. */
export const UMBRALES_DEL_TERRENO: Record<TramoConPerfil, { llano: number; desnivel: number }> = {
  bici: { llano: 300 / 90, desnivel: 8 },
  carrera: { llano: 4, desnivel: 10 },
};

export interface TerrenoDelTramo {
  tramo: TramoConPerfil;
  /** `null`: no se sabe (ni cifras ni palabra que se entienda). */
  clase: ClaseDeTerreno | null;
  /** La subida que se usó (m) y su km; `null` si se juzgó por la palabra. */
  subida_m: number | null;
  distancia_km: number | null;
  /** De dónde sale la clase. */
  por: "cifras" | "palabra" | null;
  /** La palabra de la organización, tal cual («Hilly»), si la hay. */
  palabra: string | null;
}

const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** La clase por la palabra de la organización (en inglés o castellano); `null` si no se entiende. */
export function claseDeLaPalabra(texto: string | null | undefined): ClaseDeTerreno | null {
  const t = sinTildes(texto ?? "");
  if (!t.trim()) return null;
  // Lo que habla de subir manda sobre «flat» («rolling flats», «flat with one climb»).
  if (/\bhill|mountain|montan|climb|subida|puerto|\bduro\b|exigente|challenging/.test(t)) return "con_desnivel";
  if (/rolling|undulat|ondulad|rompepiernas/.test(t)) return "ondulado";
  if (/\bflat\b|\bllan[oa]s?\b|\bplan[oa]s?\b|\bfast\b|rapido/.test(t)) return "llano";
  return null;
}

/**
 * Las notas de la ficha son texto largo y suelto («la web no da cifra de
 * desnivel (solo «circuito plano»)»): de ellas solo vale que digan, con esas
 * palabras, que el circuito o el recorrido es llano.
 */
export const DICEN_LLANO = /\b(circuito|recorrido|trazado) (muy )?(plano|llano)\b|\bflat (course|route)\b/;

/** La clase por la subida (m) en `km` del tramo. */
export function claseDeLasCifras(tramo: TramoConPerfil, subida_m: number, km: number): ClaseDeTerreno {
  const u = UMBRALES_DEL_TERRENO[tramo];
  const porKm = subida_m / Math.max(1, km);
  return porKm <= u.llano ? "llano" : porKm >= u.desnivel ? "con_desnivel" : "ondulado";
}

export interface EntradaDelTerreno {
  recorrido: Recorrido;
  /** ¿Triatlón? (bici y carrera a pie; si no, solo la carrera a pie). */
  triatlon: boolean;
  /** La altimetría del catálogo (`altimetriaDe(extra)`), si la hay. */
  altimetria?: AltimetriaDeLaCarrera | null;
  /** La distancia de la carrera a pie si el recorrido no la trae (maratón: 42,195). */
  km_de_la_carrera?: number | null;
  /** Un perfil medido de un GPX oficial pasado a mano: el de la carrera a pie (no triatlón). */
  medido?: { subida_m: number; distancia_km: number } | null;
  /** Texto suelto de la ficha (notas, circuito) que puede decir «llano»: solo la carrera a pie y solo sin palabra propia. */
  notas?: string | null;
}

/** El terreno de cada tramo con perfil, en el orden de la carrera (bici y carrera a pie). */
export function terrenoDeLaCarrera(e: EntradaDelTerreno): TerrenoDelTramo[] {
  const tramos: TramoConPerfil[] = e.triatlon ? ["bici", "carrera"] : ["carrera"];
  return tramos.map((tramo) => {
    const r = e.recorrido[tramo];
    const a = e.altimetria?.[tramo] ?? null;
    const kmDelTramo = typeof r?.distancia_m === "number" && r.distancia_m > 0 ? r.distancia_m / 1000 : tramo === "carrera" ? (e.km_de_la_carrera ?? null) : null;
    const palabra = typeof r?.perfil === "string" && r.perfil.trim() ? r.perfil.trim() : null;
    // 1. Las cifras: lo medido a mano, la altimetría guardada o el D+ de la organización.
    const cifras =
      tramo === "carrera" && !e.triatlon && e.medido
        ? { subida_m: e.medido.subida_m, km: e.medido.distancia_km }
        : a?.subida_m != null && (a.distancia_km ?? kmDelTramo)
          ? { subida_m: a.subida_m, km: (a.distancia_km ?? kmDelTramo)! }
          : typeof r?.desnivel_positivo_m === "number" && r.desnivel_positivo_m >= 0 && kmDelTramo
            ? { subida_m: r.desnivel_positivo_m, km: kmDelTramo }
            : null;
    if (cifras) return { tramo, clase: claseDeLasCifras(tramo, cifras.subida_m, cifras.km), subida_m: Math.round(cifras.subida_m), distancia_km: cifras.km, por: "cifras", palabra };
    // 2. La palabra del tramo; en la carrera a pie sin palabra, sus notas.
    const deLasNotas = tramo === "carrera" && !palabra && DICEN_LLANO.test(sinTildes(e.notas ?? "")) ? ("llano" as const) : null;
    const deLaPalabra = claseDeLaPalabra(palabra) ?? deLasNotas;
    return { tramo, clase: deLaPalabra, subida_m: null, distancia_km: kmDelTramo, por: deLaPalabra ? "palabra" : null, palabra };
  });
}

/** ¿Se puede decir que la carrera es llana? Solo si todos sus tramos con perfil se saben y son llanos. */
export function esLlana(terreno: readonly TerrenoDelTramo[]): boolean {
  return terreno.length > 0 && terreno.every((t) => t.clase === "llano");
}

const coma = (x: number, dec = 0) => x.toLocaleString("es-ES", { minimumFractionDigits: 0, maximumFractionDigits: dec });

const NOMBRE_DE_LA_CLASE: Record<ClaseDeTerreno, string> = { llano: "llano", ondulado: "ondulado", con_desnivel: "con desnivel" };

/** «+800 m · con desnivel»; «Llano, según la organización»; `null` si no se sabe. */
export function textoDelTerreno(t: TerrenoDelTramo): string | null {
  if (!t.clase) return null;
  const clase = NOMBRE_DE_LA_CLASE[t.clase];
  if (t.por === "cifras" && t.subida_m != null) return `+${coma(t.subida_m)} m · ${clase}`;
  return `${clase[0]!.toUpperCase()}${clase.slice(1)}, según la organización`;
}
