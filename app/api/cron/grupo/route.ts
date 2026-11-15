/**
 * GET /api/cron/grupo — EL CRON de las insignias del grupo (Vercel Cron,
 * `vercel.json`, 06:00 UTC: después de la traída de intervals.icu de las
 * 05:00). Evalúa, otorga y avisa por push a quien ganó alguna
 * (`pasadaDeInsignias`, lib/grupo-social/cron-insignias.ts); y, de las metas
 * del mes del grupo, las insignias del mes cerrado y los avisos «Tu grupo»
 * (meta/récord, cierre del mes y empujón de los últimos días; uno al día).
 * Antes de nada abre el mes de las metas del grupo (`abrirMetasDelMes`: el
 * día 1 congela la foto del mes; las lecturas de Nexo y del entrenador ya no
 * escriben).
 * Y el CHAT DEL GRUPO (`pasadaDelDia`, lib/grupo-chat/cron-chat.ts): el tiempo
 * adverso de las citas que quedan hoy y los logros recién otorgados (en el
 * chat aunque no haya claves VAPID; el push, solo con ellas).
 *
 * Seguridad: Vercel manda `Authorization: Bearer <CRON_SECRET>`; sin ese
 * secreto, 401. A la base se habla sin sesión y con `GRUPO_CRON_DB_SECRET`
 * (RPC con secreto `grupo_cron`, aparte del de la traída). Sin claves VAPID
 * otorga igual, sin avisar (ni apunta avisos de metas: saldrán cuando haya claves).
 *
 * Fino a propósito: valida el borde y delega.
 */
import { NextResponse } from "next/server";

import { pasadaDelDia } from "@/lib/grupo-chat/cron-chat";
import { pasadaDeInsignias } from "@/lib/grupo-social/cron-insignias";
import { abrirMetasDelMes } from "@/lib/grupo-social/metas-abrir-mes";
import { obtenerPrevisionHoraria } from "@/lib/meteo/open-meteo";
import { avisoDelChatDesdeElCron } from "@/lib/push/grupo-chat-push";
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

  // El mes de las metas, abierto antes de los hitos y avisos (que también lo abrirían). Nunca tumba el cron.
  const metas = await abrirMetasDelMes(supabase, secreto);

  const otorgadas: { athlete_id: string; clave: string; periodo: string }[] = [];
  const r = await pasadaDeInsignias({
    supabase,
    secreto,
    avisar: vapid ? (titulos) => avisarDeInsignias(supabase, secreto, titulos, vapid) : undefined,
    avisarMetas: vapid ? (avisos) => avisarDeMetas(supabase, secreto, avisos, vapid) : undefined,
    alOtorgar: (filas) => {
      otorgadas.push(...filas);
    },
  });
  // El chat va aparte: un fallo de las insignias no lo apaga, ni al revés.
  const chat = await pasadaDelDia(
    {
      supabase,
      secreto,
      prevision: obtenerPrevisionHoraria,
      avisar: vapid ? avisoDelChatDesdeElCron(supabase, secreto, vapid) : undefined,
    },
    otorgadas,
  ).catch((e) => ({ ok: false as const, mensaje: String(e) }));
  if (!r.ok) return NextResponse.json({ ok: false, motivo: r.motivo, mensaje: r.mensaje, chat, metas }, { status: 500 });
  return NextResponse.json({ ...r, chat, metas });
}
