/**
 * POST /api/atleta/publicar — «Mandar a mi reloj», llamado por la app del
 * ATLETA (`entrenos-atleta`) con `Authorization: Bearer <JWT de Supabase del
 * atleta>` y `{ desde, hasta }` (YYYY-MM-DD, como mucho 14 días).
 *
 * Fina a propósito: CORS, JWT, rango y límite de frecuencia; lo demás en
 * `lib/publish/mandar-a-mi-reloj.ts`. La app del atleta llama desde su
 * SERVIDOR (server action), así que lo normal es que no haya `Origin`; si lo
 * hay, solo se acepta el de la app del atleta (`NEXT_PUBLIC_ATHLETE_APP_URL`).
 *
 * Respuestas: 200 con `RespuestaMandar` (`mandar-a-mi-reloj-reglas.ts`) para
 * todo lo que el atleta tiene que ver; 400 rango, 401 JWT, 403 origen o no es
 * atleta, 429 límite.
 */
import { NextResponse, type NextRequest } from "next/server";

import { bearerDe, clienteConJwt, usuarioDelJwt } from "@/lib/supabase/con-jwt";
import { mandarAMiReloj } from "@/lib/publish/mandar-a-mi-reloj";
import {
  LimitadorPorAtleta,
  origenPermitido,
  origenesDeLaAppDelAtleta,
  validarRango,
  type RespuestaMandar,
} from "@/lib/publish/mandar-a-mi-reloj-reglas";

/** 5 envíos por minuto por atleta: de sobra para «el día» y «la semana». */
const limitador = new LimitadorPorAtleta(5, 60_000);

function permitidos(): string[] {
  return origenesDeLaAppDelAtleta(process.env.NEXT_PUBLIC_ATHLETE_APP_URL, process.env.NODE_ENV === "production");
}

function cabecerasCors(origen: string | null): Record<string, string> {
  if (!origen || !permitidos().includes(origen)) return { Vary: "Origin" };
  return {
    "Access-Control-Allow-Origin": origen,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  };
}

function responder(cuerpo: RespuestaMandar | { error: string }, status: number, origen: string | null, extra: Record<string, string> = {}) {
  return NextResponse.json(cuerpo, { status, headers: { ...cabecerasCors(origen), "Cache-Control": "no-store", ...extra } });
}

export async function OPTIONS(request: NextRequest) {
  const origen = request.headers.get("origin");
  if (!origenPermitido(origen, permitidos())) return new NextResponse(null, { status: 403 });
  return new NextResponse(null, { status: 204, headers: cabecerasCors(origen) });
}

export async function POST(request: NextRequest) {
  const origen = request.headers.get("origin");
  if (!origenPermitido(origen, permitidos())) return responder({ error: "Origen no permitido." }, 403, null);

  const jwt = bearerDe(request.headers.get("authorization"));
  if (!jwt) return responder({ error: "Falta la sesión." }, 401, origen);

  const supabase = clienteConJwt(jwt);
  const userId = await usuarioDelJwt(supabase, jwt);
  if (!userId) return responder({ error: "Sesión no válida." }, 401, origen);

  const rango = validarRango(await request.json().catch(() => null));
  if (!rango.ok) return responder({ error: rango.error }, 400, origen);

  // Su ficha de atleta: la de `user_id = auth.uid()`, explícito (la RLS de un
  // usuario que también fuese entrenador dejaría ver otras).
  const { data: fichas, error } = await supabase.from("athletes").select("id").eq("user_id", userId).limit(2);
  if (error) {
    console.error("[api/atleta/publicar] athletes", error.code ?? "");
    return responder({ resultado: "error" }, 200, origen);
  }
  if (!fichas || fichas.length !== 1) return responder({ error: "Esta cuenta no es de un atleta." }, 403, origen);
  const athleteId = fichas[0].id as string;

  const espera = limitador.intentar(athleteId, Date.now());
  if (espera != null) {
    return responder({ resultado: "limitado", reintentarEnS: espera }, 429, origen, { "Retry-After": String(espera) });
  }

  const r = await mandarAMiReloj(supabase, athleteId, rango.desde, rango.hasta);
  return responder(r, 200, origen);
}
