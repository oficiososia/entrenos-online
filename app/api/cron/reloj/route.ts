/**
 * GET /api/cron/reloj — EL ENVÍO CONTINUO AL RELOJ (fase 9, decisión 20;
 * Vercel Cron, `vercel.json`, 05:30 UTC). Manda a intervals.icu lo que ya cae
 * en el horizonte de cada plan («Semanas por delante», 2 si no se tocó) y
 * quedó PREPARADO en la cola al abrir su Temporada (`pasadaDelReloj`,
 * lib/publish/envio-continuo.ts). Nunca nada de antes de hoy; como mucho
 * `LIMITE_EVENTOS_POR_PASADA` sesiones y `LIMITE_PLANES_POR_PASADA` planes.
 *
 * Seguridad: Vercel manda `Authorization: Bearer <CRON_SECRET>`; sin ese
 * secreto, 401. A la base se habla sin sesión y con `RELOJ_CRON_DB_SECRET`
 * (RPC con secreto `reloj_cron`); a intervals.icu, con el token de cada atleta
 * (`reloj_cron_token`, revisión del 20-dic-2026).
 *
 * Fino a propósito: valida el borde y delega.
 */
import { NextResponse } from "next/server";

import { coachApiKey } from "@/lib/intervals/credentials";
import { resolvedorSinSesion } from "@/lib/intervals/token-sin-sesion";
import { secretoValido } from "@/lib/intervals/traida-automatica";
import { pasadaDelReloj } from "@/lib/publish/envio-continuo";
import { puertosDelCron, SinMigracionDelReloj } from "@/lib/publish/envio-continuo-sin-sesion";
import { todayIso } from "@/lib/periodization/utils";
import { clienteSinSesion } from "@/lib/supabase/sin-sesion";

export const maxDuration = 300;

export async function GET(request: Request): Promise<Response> {
  const auth = request.headers.get("authorization") ?? "";
  const recibido = auth.startsWith("Bearer ") ? auth.slice(7) : null;
  if (!secretoValido(recibido, process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  }

  const secreto = process.env.RELOJ_CRON_DB_SECRET?.trim();
  if (!secreto) {
    console.error("[cron.reloj] falta RELOJ_CRON_DB_SECRET");
    return NextResponse.json({ error: "Sin configurar." }, { status: 500 });
  }
  // A cada atleta con SU token; la clave solo si falta la migración del token.
  const clave = coachApiKey();
  const respaldo = clave ? ({ kind: "coach-key", apiKey: clave } as const) : null;
  const supabase = clienteSinSesion();

  try {
    const r = await pasadaDelReloj(
      puertosDelCron({
        supabase,
        secreto,
        credential: respaldo,
        credencialDe: resolvedorSinSesion(supabase, "reloj_cron_token", secreto, respaldo),
      }),
      { hoy: todayIso() },
    );
    if (!r.ok) return NextResponse.json({ ok: false, mensaje: r.message }, { status: 500 });
    const fallidos = r.planes.filter((p) => !p.ok).length;
    const enviadas = r.planes.reduce((n, p) => n + p.enviadas, 0);
    return NextResponse.json({ ok: true, planes: r.planes.length, enviadas, fallidos, aplazados: r.aplazados, detalle: r.planes });
  } catch (err) {
    // Sin la migración no hay cola: nada que hacer, y no es un fallo del cron.
    if (err instanceof SinMigracionDelReloj) return NextResponse.json({ ok: true, sinMigracion: true, planes: 0, enviadas: 0 });
    throw err;
  }
}
