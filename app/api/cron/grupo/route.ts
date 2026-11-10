/**
 * GET /api/cron/grupo — EL CRON de las insignias del grupo (Vercel Cron,
 * `vercel.json`, 06:00 UTC: después de la traída de intervals.icu de las
 * 05:00). Evalúa, otorga y avisa por push a quien ganó alguna
 * (`pasadaDeInsignias`, lib/grupo-social/cron-insignias.ts); y, de las metas
 * del mes del grupo, las insignias del mes cerrado y los avisos «Tu grupo»
 * (meta/récord, cierre del mes y empujón de los últimos días; uno al día).
 *
 * Seguridad: Vercel manda `Authorization: Bearer <CRON_SECRET>`; sin ese
 * secreto, 401. A la base se habla sin sesión y con `GRUPO_CRON_DB_SECRET`
 * (RPC con secreto `grupo_cron`, aparte del de la traída). Sin claves VAPID
 * otorga igual, sin avisar (ni apunta avisos de metas: saldrán cuando haya claves).
 *
 * Fino a propósito: valida el borde y delega.
 */
import { NextResponse } from "next/server";

import { pasadaDeInsignias } from "@/lib/grupo-social/cron-insignias";
import { secretoValido } from "@/lib/intervals/traida-automatica";
import { readVapidConfig } from "@/lib/push/config";
import { avisarDeInsignias } from "@/lib/push/insignia-push";
import { avisarDeMetas } from "@/lib/push/metas-push";
import { clienteSinSesion } from "@/lib/supabase/sin-sesion";

export const maxDuration = 300;

export async function GET(request: Request): Promise<Response> {
  const auth = request.headers.get("authorization") ?? "";
  const recibido = auth.startsWith("Bearer ") ? auth.slice(7) : null;
  if (!secretoValido(recibido, process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  }

  const secreto = process.env.GRUPO_CRON_DB_SECRET?.trim();
  if (!secreto) {
    console.error("[cron.grupo] falta GRUPO_CRON_DB_SECRET");
    return NextResponse.json({ error: "Sin configurar." }, { status: 500 });
  }

  const supabase = clienteSinSesion();
  const vapid = readVapidConfig();
  if (!vapid) console.warn("[cron.grupo] sin claves VAPID: se otorgan las insignias sin avisar.");

  const r = await pasadaDeInsignias({
    supabase,
    secreto,
    avisar: vapid ? (titulos) => avisarDeInsignias(supabase, secreto, titulos, vapid) : undefined,
    avisarMetas: vapid ? (avisos) => avisarDeMetas(supabase, secreto, avisos, vapid) : undefined,
  });
  if (!r.ok) return NextResponse.json({ ok: false, motivo: r.motivo, mensaje: r.mensaje }, { status: 500 });
  return NextResponse.json(r);
}
