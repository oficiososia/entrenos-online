/**
 * GET /api/cron/grupo-vispera — EL RECORDATORIO DE LA VÍSPERA del chat del
 * grupo (Vercel Cron, `vercel.json`, 18:00 UTC = 19:00 en invierno y 20:00 en
 * verano en Madrid; decisión D2 del 11-nov): recuerda en el chat las citas de
 * mañana con su hora y lugar y, si son al aire libre, el tiempo adverso
 * previsto a esa hora; y avisa por push si hay claves VAPID
 * (`pasadaDeLaVispera`, lib/grupo-chat/cron-chat.ts).
 *
 * Seguridad: como `/api/cron/grupo` — `Authorization: Bearer <CRON_SECRET>`
 * y, hacia la base, el secreto `grupo_cron` (`GRUPO_CRON_DB_SECRET`) con el
 * cliente sin sesión. Fino a propósito: valida el borde y delega.
 */
import { NextResponse } from "next/server";

import { pasadaDeLaVispera } from "@/lib/grupo-chat/cron-chat";
import { secretoValido } from "@/lib/intervals/traida-automatica";
import { obtenerPrevisionHoraria } from "@/lib/meteo/open-meteo";
import { readVapidConfig } from "@/lib/push/config";
import { avisoDelChatDesdeElCron } from "@/lib/push/grupo-chat-push";
import { clienteSinSesion } from "@/lib/supabase/sin-sesion";

export const maxDuration = 120;

export async function GET(request: Request): Promise<Response> {
  const auth = request.headers.get("authorization") ?? "";
  const recibido = auth.startsWith("Bearer ") ? auth.slice(7) : null;
  if (!secretoValido(recibido, process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  }
  const secreto = process.env.GRUPO_CRON_DB_SECRET?.trim();
  if (!secreto) {
    console.error("[cron.grupo-vispera] falta GRUPO_CRON_DB_SECRET");
    return NextResponse.json({ error: "Sin configurar." }, { status: 500 });
  }
  const supabase = clienteSinSesion();
  const vapid = readVapidConfig();
  const r = await pasadaDeLaVispera({
    supabase,
    secreto,
    prevision: obtenerPrevisionHoraria,
    avisar: vapid ? avisoDelChatDesdeElCron(supabase, secreto, vapid) : undefined,
  });
  if (!r.ok) return NextResponse.json(r, { status: 500 });
  return NextResponse.json(r);
}
