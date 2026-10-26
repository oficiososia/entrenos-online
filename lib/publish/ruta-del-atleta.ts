import "server-only";

/**
 * ruta-del-atleta.ts — la puerta común de las rutas que llama la app del
 * ATLETA (`entrenos-atleta`) con su JWT de Supabase: CORS solo para su app,
 * `Authorization: Bearer`, y que la cuenta sea de UN atleta. Una sola puerta
 * para que las rutas no se separen:
 *
 *  - `app/api/atleta/publicar/route.ts` — «Mandar a mi reloj».
 *  - `app/api/atleta/conexiones/route.ts` — «¿le llega a mi reloj?».
 *  - `app/api/atleta/emparejar/route.ts` — «¿ya me ve mi entrenador?».
 *  - `app/api/atleta/traer/route.ts` — traer al momento lo entrenado.
 *
 * La app del atleta llama desde su SERVIDOR (server action), así que lo normal
 * es que no haya `Origin`; si lo hay, solo vale el de su app
 * (`NEXT_PUBLIC_ATHLETE_APP_URL`).
 */
import { NextResponse, type NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";

import { bearerDe, clienteConJwt, usuarioDelJwt } from "@/lib/supabase/con-jwt";
import { origenPermitido, origenesDeLaAppDelAtleta } from "@/lib/publish/mandar-a-mi-reloj-reglas";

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

/** JSON sin caché, con el CORS que toque. */
export function responder(cuerpo: unknown, status: number, origen: string | null, extra: Record<string, string> = {}) {
  return NextResponse.json(cuerpo, { status, headers: { ...cabecerasCors(origen), "Cache-Control": "no-store", ...extra } });
}

/** El preflight de una ruta del atleta. */
export function opcionesDelAtleta(request: NextRequest) {
  const origen = request.headers.get("origin");
  if (!origenPermitido(origen, permitidos())) return new NextResponse(null, { status: 403 });
  return new NextResponse(null, { status: 204, headers: cabecerasCors(origen) });
}

export type PuertaDelAtleta =
  | { ok: true; origen: string | null; supabase: SupabaseClient; athleteId: string }
  | { ok: false; respuesta: NextResponse };

/**
 * Origen, JWT y SU ficha de atleta (la de `user_id = auth.uid()`, explícito:
 * la RLS de un usuario que también fuese entrenador dejaría ver otras).
 * 403 origen o no es atleta; 401 sin JWT válido; 200 `{resultado:"error"}` si
 * la base falla (lo que el atleta tiene que ver va siempre en 200).
 */
export async function atletaDeLaPeticion(request: NextRequest, etiqueta: string): Promise<PuertaDelAtleta> {
  const origen = request.headers.get("origin");
  if (!origenPermitido(origen, permitidos())) return { ok: false, respuesta: responder({ error: "Origen no permitido." }, 403, null) };

  const jwt = bearerDe(request.headers.get("authorization"));
  if (!jwt) return { ok: false, respuesta: responder({ error: "Falta la sesión." }, 401, origen) };

  const supabase = clienteConJwt(jwt);
  const userId = await usuarioDelJwt(supabase, jwt);
  if (!userId) return { ok: false, respuesta: responder({ error: "Sesión no válida." }, 401, origen) };

  const { data: fichas, error } = await supabase.from("athletes").select("id").eq("user_id", userId).limit(2);
  if (error) {
    console.error(`[${etiqueta}] athletes`, error.code ?? "");
    return { ok: false, respuesta: responder({ resultado: "error" }, 200, origen) };
  }
  if (!fichas || fichas.length !== 1) return { ok: false, respuesta: responder({ error: "Esta cuenta no es de un atleta." }, 403, origen) };
  return { ok: true, origen, supabase, athleteId: fichas[0].id as string };
}
