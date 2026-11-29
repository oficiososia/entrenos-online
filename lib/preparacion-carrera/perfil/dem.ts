/**
 * LA ALTITUD DEL TERRENO (DEM) por la API pública de OpenTopoData: gratis,
 * sin clave, con sus límites (100 puntos por llamada, 1 llamada por segundo,
 * 1.000 llamadas al día). Primero EU-DEM 25 m (Europa, Canarias incluidas) y,
 * donde no da dato, SRTM 30 m: la API prueba los conjuntos en ese orden.
 *
 * RESPETO A LA API: una llamada por segundo como mucho, un User-Agent propio
 * sin datos personales, un tope de llamadas por ejecución (`tope`) y una
 * caché que pone quien llama (el script la guarda en disco: repetir la pasada
 * en seco no gasta). Al primer 429 o 5xx se PARA todo: la instancia pública
 * no admite insistir.
 *
 * Red: NO es puro. Lo llama `scripts/catalogo/perfiles-de-desnivel.ts`; el
 * `fetch` se inyecta y el test lo simula.
 */

export const DEM = {
  url: "https://api.opentopodata.org/v1/",
  conjuntos: "eudem25m,srtm30m",
  /** Lo que se apunta en la procedencia del perfil. */
  nombre: "OpenTopoData (EU-DEM 25 m; SRTM 30 m donde no hay)",
  porLlamada: 100,
  pausaMs: 1_100,
  limiteDiario: 1_000,
  userAgent: "entrenos-catalogo-carreras/1.0 (perfiles de desnivel de las carreras; contacto vía github)",
} as const;

/** La caché de alturas por punto (5 decimales: ~1 m). */
export interface CacheDelDem {
  get(clave: string): number | null | undefined;
  set(clave: string, cota: number | null): void;
}

export interface ClienteDelDem {
  /** La altitud de cada punto, en orden; `null` donde el DEM no tiene dato (el mar). */
  alturas(puntos: ReadonlyArray<{ lat: number; lon: number }>): Promise<Array<number | null>>;
  /** Llamadas hechas en esta ejecución. */
  readonly llamadas: number;
}

export const claveDelPunto = (p: { lat: number; lon: number }) => `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`;

export function clienteDelDem(o: {
  fetch?: typeof fetch;
  cache?: CacheDelDem;
  /** Llamadas como mucho en esta ejecución (por debajo del límite diario). */
  tope?: number;
  esperar?: (ms: number) => Promise<void>;
  ahora?: () => number;
}): ClienteDelDem {
  const pedir = o.fetch ?? fetch;
  const cache = o.cache ?? new Map<string, number | null>();
  const tope = o.tope ?? 800;
  const esperar = o.esperar ?? ((ms: number) => new Promise<void>((listo) => setTimeout(listo, ms)));
  const ahora = o.ahora ?? Date.now;
  let llamadas = 0;
  let ultima = 0;

  async function lote(claves: string[]): Promise<void> {
    if (llamadas >= tope) throw new Error(`DEM: tope de ${tope} llamadas alcanzado en esta ejecución (límite diario de la API: ${DEM.limiteDiario})`);
    const espera = ultima + DEM.pausaMs - ahora();
    if (espera > 0) await esperar(espera);
    ultima = ahora();
    llamadas++;
    const r = await pedir(`${DEM.url}${DEM.conjuntos}?locations=${claves.join("|")}`, {
      headers: { "User-Agent": DEM.userAgent },
      signal: AbortSignal.timeout(30_000),
    });
    ultima = ahora();
    if (r.status === 429 || r.status >= 500) throw new Error(`DEM respondió ${r.status}: se para (la API pública no admite insistir)`);
    if (!r.ok) throw new Error(`DEM respondió ${r.status}`);
    const json = (await r.json()) as { status?: unknown; results?: Array<{ elevation?: unknown }> };
    if (json.status !== "OK" || !Array.isArray(json.results) || json.results.length !== claves.length) {
      throw new Error(`DEM: respuesta inesperada (${String(json.status)})`);
    }
    json.results.forEach((x, i) => cache.set(claves[i]!, typeof x.elevation === "number" && Number.isFinite(x.elevation) ? x.elevation : null));
  }

  return {
    get llamadas() {
      return llamadas;
    },
    async alturas(puntos) {
      const claves = puntos.map(claveDelPunto);
      const faltan = [...new Set(claves.filter((k) => cache.get(k) === undefined))];
      for (let i = 0; i < faltan.length; i += DEM.porLlamada) await lote(faltan.slice(i, i + DEM.porLlamada));
      return claves.map((k) => cache.get(k) ?? null);
    },
  };
}
