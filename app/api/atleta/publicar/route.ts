/**
 * POST /api/atleta/publicar — «Mandar a mi reloj», llamado por la app del
 * ATLETA (`entrenos-atleta`) con `Authorization: Bearer <JWT de Supabase del
 * atleta>` y `{ desde, hasta }` (YYYY-MM-DD, como mucho 14 días).
 *
 * Fina a propósito: la puerta (CORS, JWT, que sea UN atleta) es
 * `lib/publish/ruta-del-atleta.ts`; aquí el rango y el límite de frecuencia;
 * lo demás en `lib/publish/mandar-a-mi-reloj.ts`.
 *
 * Respuestas: 200 con `RespuestaMandar` (`mandar-a-mi-reloj-reglas.ts`) para
 * todo lo que el atleta tiene que ver; 400 rango, 401 JWT, 403 origen o no es
 * atleta, 429 límite.
 */
import type { NextRequest } from "next/server";

import { mandarAMiReloj } from "@/lib/publish/mandar-a-mi-reloj";
import { LimitadorPorAtleta, validarRango } from "@/lib/publish/mandar-a-mi-reloj-reglas";
import { atletaDeLaPeticion, opcionesDelAtleta, responder } from "@/lib/publish/ruta-del-atleta";

/** 5 envíos por minuto por atleta: de sobra para «el día» y «la semana». */
const limitador = new LimitadorPorAtleta(5, 60_000);

export async function OPTIONS(request: NextRequest) {
  return opcionesDelAtleta(request);
}

export async function POST(request: NextRequest) {
  const puerta = await atletaDeLaPeticion(request, "api/atleta/publicar");
  if (!puerta.ok) return puerta.respuesta;
  const { origen, supabase, athleteId } = puerta;

  const rango = validarRango(await request.json().catch(() => null));
  if (!rango.ok) return responder({ error: rango.error }, 400, origen);

  const espera = limitador.intentar(athleteId, Date.now());
  if (espera != null) {
    return responder({ resultado: "limitado", reintentarEnS: espera }, 429, origen, { "Retry-After": String(espera) });
  }

  const r = await mandarAMiReloj(supabase, athleteId, rango.desde, rango.hasta);
  return responder(r, 200, origen);
}
