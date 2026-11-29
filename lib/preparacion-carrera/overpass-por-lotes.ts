/**
 * PREGUNTAR A OVERPASS EN UNA CARGA POR LOTES del catálogo: un servidor, una
 * petición por segundo como mucho, el User-Agent obligatorio (sin él, 406) y
 * PARAR al primer 429/5xx o a un error dentro de un 200. La forma (servidor,
 * pausa, User-Agent, tiempo) es la de `entorno.ts`; aquí solo la llamada,
 * para que las dos cargas que la usan no la repitan:
 * `scripts/importar-entorno-carreras.ts` (el entorno de las sedes) y
 * `scripts/catalogo/perfiles-de-desnivel.ts` (las rutas de OSM de los
 * recorridos). El cliente de la app, con reintentos y caché, es otro a
 * propósito: `entrenos-atleta/lib/overpass.ts` (ver la cabecera de `entorno.ts`).
 *
 * Red: NO es puro. El `fetch` se inyecta para los tests.
 */
import { errorDeOverpass, OVERPASS_PAUSA_MS, OVERPASS_SERVIDOR, OVERPASS_TIMEOUT_S, OVERPASS_USER_AGENT } from "./entorno";

export type PreguntaAOverpass = (consulta: string) => Promise<unknown>;

export function preguntaAOverpass(o: { servidor?: string; fetch?: typeof fetch } = {}): PreguntaAOverpass {
  const servidor = o.servidor ?? OVERPASS_SERVIDOR;
  const pedir = o.fetch ?? fetch;
  let ultimaPeticion = 0;
  return async (consulta) => {
    const espera = ultimaPeticion + OVERPASS_PAUSA_MS - Date.now();
    if (espera > 0) await new Promise((listo) => setTimeout(listo, espera));
    ultimaPeticion = Date.now();
    const r = await pedir(servidor, {
      method: "POST",
      headers: { "User-Agent": OVERPASS_USER_AGENT, "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8" },
      body: new URLSearchParams({ data: consulta }).toString(),
      signal: AbortSignal.timeout((OVERPASS_TIMEOUT_S + 15) * 1000),
    });
    ultimaPeticion = Date.now();
    if (r.status === 429 || r.status >= 500) throw new Error(`Overpass respondió ${r.status}: se para la carga (la instancia pública no admite insistir).`);
    if (!r.ok) throw new Error(`Overpass respondió ${r.status} (¿falta el User-Agent? sin él da 406): se para la carga.`);
    const json: unknown = await r.json();
    const fallo = errorDeOverpass(json);
    if (fallo) throw new Error(`Overpass devolvió 200 pero con error («${fallo}»): se para la carga; esa respuesta no es «no hay nada».`);
    return json;
  };
}
