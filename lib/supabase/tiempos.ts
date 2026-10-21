/**
 * Medidor de consultas a Supabase, APAGADO por defecto: con `PERF_SUPABASE=1`
 * en el entorno del servidor, cada petición del cliente (PostgREST, Auth, RPC)
 * deja una línea `[perf-sb]` con su inicio, su duración, el recurso, el estado
 * y las filas devueltas. Sirve para ver cuántas consultas hace una página, si
 * van en serie o en paralelo (con el inicio y el fin de cada una) y cuál pesa.
 *
 * Sin la variable, `fetchConTiempos()` devuelve `undefined` y el cliente usa el
 * `fetch` de siempre: en producción no cuesta nada.
 *
 * Lo usan `lib/supabase/server.ts` y `lib/supabase/middleware.ts`; las líneas
 * las agrega `scripts/perf/agregar-perf-sb.mjs`.
 */

/** Lo que se sabe de una petición terminada, para escribir su línea. */
export interface PeticionMedida {
  /** `Date.now()` al salir la petición. */
  inicio: number;
  /** Milisegundos hasta la respuesta (cabeceras; el cuerpo llega en streaming). */
  ms: number;
  metodo: string;
  url: string;
  estado: number | "error";
  /** La cabecera `content-range` de PostgREST (`0-999/*`), si la hay. */
  contentRange: string | null;
}

/**
 * El recurso de la URL sin el host ni los valores de los filtros: `rest/v1/
 * trainingpeaks_activities?select&athlete_id&order&limit`. Los valores se
 * quitan para no volcar ids ni fechas en el log y para que las consultas
 * iguales se agrupen.
 */
export function recursoDeLaUrl(url: string): string {
  try {
    const u = new URL(url);
    const claves = [...new Set([...u.searchParams.keys()])];
    const ruta = u.pathname.replace(/^\/+/, "");
    return claves.length > 0 ? `${ruta}?${claves.join("&")}` : ruta;
  } catch {
    return url.slice(0, 120);
  }
}

/** Filas devueltas según `content-range` (`0-999/*` → 1000, `*\/0` → 0). */
export function filasDelContentRange(cr: string | null): number | null {
  if (!cr) return null;
  const m = /^(\d+)-(\d+)\//.exec(cr);
  if (m) return Number(m[2]) - Number(m[1]) + 1;
  if (cr.startsWith("*/")) return 0;
  return null;
}

/** La línea del log: `[perf-sb] inicio=… ms=… GET 200 filas=… recurso`. */
export function lineaDePeticion(p: PeticionMedida): string {
  const filas = filasDelContentRange(p.contentRange);
  return `[perf-sb] inicio=${p.inicio} ms=${Math.round(p.ms)} ${p.metodo} ${p.estado} filas=${
    filas ?? "-"
  } ${recursoDeLaUrl(p.url)}`;
}

/** El `fetch` medido, o `undefined` (el de siempre) si no se ha pedido medir. */
export function fetchConTiempos(): typeof fetch | undefined {
  if (process.env.PERF_SUPABASE !== "1") return undefined;
  return async (input, init) => {
    const url =
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const metodo = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    const inicio = Date.now();
    const t0 = performance.now();
    try {
      // `globalThis.fetch` en la llamada, no al cargar el módulo: Next lo parchea.
      const res = await globalThis.fetch(input, init);
      console.log(
        lineaDePeticion({
          inicio,
          ms: performance.now() - t0,
          metodo,
          url,
          estado: res.status,
          contentRange: res.headers.get("content-range"),
        }),
      );
      return res;
    } catch (err) {
      console.log(
        lineaDePeticion({ inicio, ms: performance.now() - t0, metodo, url, estado: "error", contentRange: null }),
      );
      throw err;
    }
  };
}
