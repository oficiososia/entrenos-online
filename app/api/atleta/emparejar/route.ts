/**
 * POST /api/atleta/emparejar — «¿ya me ve mi entrenador?», llamado por la app
 * del ATLETA (`entrenos-atleta`) con `Authorization: Bearer <JWT del atleta>`
 * cuando pulsa «Ya lo he hecho» en el paso «Añade a tu entrenador» del
 * asistente de `/integraciones`.
 *
 * Busca su cuenta en la lista del entrenador de intervals.icu y, si el
 * casamiento es inequívoco, escribe su id en la ficha y guarda sus plataformas
 * en el acto (`lib/intervals/emparejado-automatico.ts`). Es el camino
 * principal; el cron diario es el respaldo.
 *
 * Va con la clave del entrenador y las RPC con secreto (el atleta no puede
 * escribir en `athletes`, y no debe: apuntarse a la cuenta de otro le traería
 * sus actividades). La puerta, en `lib/publish/ruta-del-atleta.ts`.
 *
 * Respuestas: 200 con `RespuestaEmparejarAtleta` (o `{resultado:
 * "sin-configurar"}` si a esta app le falta la clave de intervals.icu o el
 * secreto de la base); 401 JWT, 403 origen o no es atleta, 429 límite.
 */
import type { NextRequest } from "next/server";

import { coachApiKey } from "@/lib/intervals/credentials";
import { emparejarPendientes, puertoSinSesion, respuestaAlAtleta } from "@/lib/intervals/emparejado-automatico";
import { LimitadorPorAtleta } from "@/lib/publish/mandar-a-mi-reloj-reglas";
import { atletaDeLaPeticion, opcionesDelAtleta, responder } from "@/lib/publish/ruta-del-atleta";
import { clienteSinSesion } from "@/lib/supabase/sin-sesion";

/** 6 por minuto por atleta: es un botón; cada pulsación lee la lista del entrenador. */
const limitador = new LimitadorPorAtleta(6, 60_000);

export async function OPTIONS(request: NextRequest) {
  return opcionesDelAtleta(request);
}

export async function POST(request: NextRequest) {
  const puerta = await atletaDeLaPeticion(request, "api/atleta/emparejar");
  if (!puerta.ok) return puerta.respuesta;
  const { origen, athleteId } = puerta;

  const espera = limitador.intentar(athleteId, Date.now());
  if (espera != null) {
    return responder({ resultado: "limitado", reintentarEnS: espera }, 429, origen, { "Retry-After": String(espera) });
  }

  const secreto = process.env.ICU_TRAIDA_DB_SECRET?.trim();
  const apiKey = coachApiKey();
  if (!secreto || !apiKey) {
    console.error("[api/atleta/emparejar] falta ICU_TRAIDA_DB_SECRET o INTERVALS_ICU_API_KEY");
    // No es culpa suya ni se arregla reintentando: que siga, y que le enlace su entrenador.
    return responder({ resultado: "sin-configurar" }, 200, origen);
  }

  const r = await emparejarPendientes({
    puerto: puertoSinSesion(clienteSinSesion(), secreto),
    apiKey,
    soloAtleta: athleteId,
  });
  return responder(respuestaAlAtleta(r, athleteId), 200, origen);
}
