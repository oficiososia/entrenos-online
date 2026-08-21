import "server-only";

/**
 * Leer qué plataformas tiene el atleta enchufadas en intervals.icu.
 *
 * `GET /api/v1/athlete/{id}/connections` devuelve una bandera por plataforma.
 * Está en su OpenAPI (modelo `AthleteConnections`) aunque no en las dos guías
 * que suele leer todo el mundo, y se verificó con una llamada real el
 * 21-ago-2026: las 20 banderas que lista `lib/intervals/platforms.ts`.
 *
 * Aun así se lee con desconfianza: `parseIcuConnections` solo acepta el booleano
 * `true`, e ignora lo que no conoce. Si un día cambia la forma, la interfaz dirá
 * "no hay nada conectado" —comprobable de un vistazo— en vez de inventarse un sí.
 *
 * Para qué sirve: es lo único que convierte "he publicado la semana" en "la
 * semana le va a llegar al reloj". Sin esto, el botón «Al reloj» publica a
 * ciegas en un calendario que puede no estar conectado a nada — que es
 * exactamente lo que pasaba (21-ago-2026: las 20 banderas en `false`).
 */

import { icuGet } from "@/lib/intervals/http";
import type { IcuCredential } from "@/lib/intervals/auth";
import {
  parseIcuConnections,
  resumirCadena,
  type EstadoCadena,
  type IcuPlatformFlags,
} from "@/lib/intervals/platforms";
import type { IcuFetchResult } from "@/lib/intervals/http";

export interface IcuConnectionsSnapshot {
  /** Id tal y como lo devuelve su API (útil para detectar un id mal copiado). */
  icuAthleteId: string | null;
  flags: IcuPlatformFlags;
  estado: EstadoCadena;
  /** Momento de la lectura, para que la interfaz pueda decir "hace X". */
  checkedAt: string;
}

/** Forma mínima de su respuesta. El resto de campos se ignoran. */
interface RawConnections {
  id?: string;
  [key: string]: unknown;
}

/**
 * Lee el estado de las conexiones de un atleta de intervals.icu.
 *
 * `now` se inyecta para que el test no dependa del reloj.
 */
export async function fetchIcuConnections(input: {
  icuAthleteId: string;
  credential: IcuCredential;
  fetchImpl?: typeof fetch;
  now?: () => Date;
}): Promise<IcuFetchResult<IcuConnectionsSnapshot>> {
  const { icuAthleteId, credential, fetchImpl, now = () => new Date() } = input;

  const id = icuAthleteId.trim();
  if (!id) {
    return {
      ok: false,
      reason: "not-found",
      message: "Este atleta no tiene id de intervals.icu.",
    };
  }

  const result = await icuGet<RawConnections>(
    `/api/v1/athlete/${encodeURIComponent(id)}/connections`,
    credential,
    fetchImpl,
  );
  if (!result.ok) return result;

  const flags = parseIcuConnections(result.data);
  return {
    ok: true,
    data: {
      icuAthleteId: typeof result.data?.id === "string" ? result.data.id : null,
      flags,
      estado: resumirCadena(flags),
      checkedAt: now().toISOString(),
    },
  };
}
