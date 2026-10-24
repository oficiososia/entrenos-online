/**
 * POST /api/atleta/conexiones — «¿le llega a mi reloj?», llamado por la app
 * del ATLETA (`entrenos-atleta`) con `Authorization: Bearer <JWT del atleta>`
 * cuando pulsa «Ya lo he activado» en el paso «Activa “Upload planned
 * workouts”» del asistente de `/integraciones`.
 *
 * Vuelve a leer sus plataformas en intervals.icu con la MISMA credencial con
 * que se le publica (su token, o la clave del entrenador si le aceptó allí) y
 * las guarda: `lib/intervals/refrescar-plataformas.ts`. La puerta, en
 * `lib/publish/ruta-del-atleta.ts`.
 *
 * Respuestas: 200 con `{resultado: "comprobado", reloj, checkedAt}` o
 * `{resultado: "sin-icu" | "no-aceptado" | "limitado" | "error"}`; 401 JWT,
 * 403 origen o no es atleta, 429 límite.
 */
import type { NextRequest } from "next/server";

import { refrescarPlataformas } from "@/lib/intervals/refrescar-plataformas";
import { LimitadorPorAtleta } from "@/lib/publish/mandar-a-mi-reloj-reglas";
import { atletaDeLaPeticion, opcionesDelAtleta, responder } from "@/lib/publish/ruta-del-atleta";

/** 6 por minuto por atleta: es un botón; su API cuenta cada lectura. */
const limitador = new LimitadorPorAtleta(6, 60_000);

export async function OPTIONS(request: NextRequest) {
  return opcionesDelAtleta(request);
}

export async function POST(request: NextRequest) {
  const puerta = await atletaDeLaPeticion(request, "api/atleta/conexiones");
  if (!puerta.ok) return puerta.respuesta;
  const { origen, supabase, athleteId } = puerta;

  const espera = limitador.intentar(athleteId, Date.now());
  if (espera != null) {
    return responder({ resultado: "limitado", reintentarEnS: espera }, 429, origen, { "Retry-After": String(espera) });
  }

  const r = await refrescarPlataformas(supabase, athleteId);
  if (r.ok) return responder({ resultado: "comprobado", reloj: r.reloj, checkedAt: r.checkedAt }, 200, origen);
  return responder({ resultado: r.resultado, ...(r.reintentarEnS ? { reintentarEnS: r.reintentarEnS } : {}) }, 200, origen);
}
