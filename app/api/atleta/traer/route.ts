/**
 * POST /api/atleta/traer — traer al momento lo que el atleta ha entrenado,
 * llamado por la app del ATLETA (`entrenos-atleta`) con `Authorization: Bearer
 * <JWT del atleta>` al abrir «Hoy» y al pulsar «Marcar hecho». Cuerpo:
 * `{ aMano?: boolean }` (a mano = al pulsar: límite corto).
 *
 * Vive aquí y no en su app porque la clave del entrenador
 * (`INTERVALS_ICU_API_KEY`) y el secreto de las RPC (`ICU_TRAIDA_DB_SECRET`)
 * solo los tiene este servidor. Si el atleta dio su token de intervals.icu, se
 * trae con el suyo. La lógica, la del cron por atleta:
 * `lib/intervals/traer-al-momento.ts`. La puerta, `lib/publish/ruta-del-atleta.ts`.
 *
 * Respuestas: 200 `{resultado: "traidas", nuevas, guardadas}` · `{resultado:
 * "al-dia" | "sin-emparejar" | "sin-configurar" | "error"}`; 401 JWT, 403
 * origen o no es atleta, 429 límite.
 */
import type { NextRequest } from "next/server";

import { LimitadorPorAtleta } from "@/lib/publish/mandar-a-mi-reloj-reglas";
import { atletaDeLaPeticion, opcionesDelAtleta, responder } from "@/lib/publish/ruta-del-atleta";
import { depsDelServidor, traerAlMomento } from "@/lib/intervals/traer-al-momento";

export const maxDuration = 30;

/** 6 por minuto por atleta: la base pone el límite de verdad; esto frena el bucle. */
const limitador = new LimitadorPorAtleta(6, 60_000);

export async function OPTIONS(request: NextRequest) {
  return opcionesDelAtleta(request);
}

export async function POST(request: NextRequest) {
  const puerta = await atletaDeLaPeticion(request, "api/atleta/traer");
  if (!puerta.ok) return puerta.respuesta;
  const { origen, athleteId, supabase } = puerta;

  const espera = limitador.intentar(athleteId, Date.now());
  if (espera != null) {
    return responder({ resultado: "limitado", reintentarEnS: espera }, 429, origen, { "Retry-After": String(espera) });
  }

  const cuerpo = (await request.json().catch(() => null)) as { aMano?: unknown } | null;
  const r = await traerAlMomento(depsDelServidor(supabase), { athleteId, aMano: cuerpo?.aMano === true });
  if (r.estado === "error") {
    console.error("[api/atleta/traer]", athleteId, r.motivo);
    return responder({ resultado: "error" }, 200, origen);
  }
  if (r.estado === "traidas") {
    return responder({ resultado: "traidas", nuevas: r.nuevas, guardadas: r.guardadas }, 200, origen);
  }
  return responder({ resultado: r.estado }, 200, origen);
}
