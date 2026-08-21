import "server-only";

/**
 * La lista de atletas del entrenador EN intervals.icu.
 *
 * `GET /api/v1/athletes` devuelve a todos los que le siguen o a los que
 * entrena, él incluido. Dos avisos de su propia documentación, y los dos
 * mandan sobre el diseño:
 *
 *  - **No admite bearer token**: exige la clave del entrenador. Así que esto no
 *    depende del alta de OAuth — funciona hoy — y a la vez NO puede hacerse
 *    desde la app del atleta, que no tiene ninguna clave.
 *  - Devuelve el objeto entero del atleta (dirección, peso, zonas…). Aquí se
 *    recorta a lo único que hace falta para emparejar: id, nombre y email. Lo
 *    demás no se guarda ni se pasea por la app.
 */

import { icuGet } from "@/lib/intervals/http";
import type { IcuFetchResult } from "@/lib/intervals/http";
import { coachApiKey } from "@/lib/intervals/credentials";
import type { IcuRosterEntry } from "@/lib/intervals/roster-match";

/** Forma cruda; su objeto trae decenas de campos más que aquí no interesan. */
interface RawRosterAthlete {
  id?: unknown;
  name?: unknown;
  email?: unknown;
}

function texto(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

/**
 * Los atletas del entrenador en intervals.icu. Requiere su clave: si no está
 * configurada, se devuelve el error correspondiente sin llamar a nadie.
 */
export async function fetchIcuRoster(input?: {
  apiKey?: string;
  fetchImpl?: typeof fetch;
}): Promise<IcuFetchResult<IcuRosterEntry[]>> {
  const key = input?.apiKey ?? coachApiKey();
  if (!key) {
    return {
      ok: false,
      reason: "unauthorized",
      message:
        "Falta tu clave de intervals.icu (INTERVALS_ICU_API_KEY). Se genera en su web, en Ajustes → Developer Settings.",
    };
  }

  const result = await icuGet<RawRosterAthlete[]>(
    "/api/v1/athletes",
    { kind: "coach-key", apiKey: key },
    input?.fetchImpl,
  );
  if (!result.ok) return result;

  const lista = Array.isArray(result.data) ? result.data : [];
  const entries: IcuRosterEntry[] = lista
    .map((a) => ({ id: texto(a.id), name: texto(a.name), email: texto(a.email) }))
    .filter((a): a is IcuRosterEntry => a.id !== null);

  return { ok: true, data: entries };
}
