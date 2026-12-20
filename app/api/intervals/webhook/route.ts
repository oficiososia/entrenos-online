/**
 * POST /api/intervals/webhook — EL WEBHOOK de intervals.icu. PREPARADO: solo
 * empieza a recibir cuando intervals.icu dé de alta nuestra app OAuth (los
 * webhooks se configuran en «Manage App» de la app registrada) y se le dé esta
 * URL y el secreto.
 *
 * Por qué vive en la app del ENTRENADOR y no en la del atleta (donde está el
 * OAuth): un webhook es por APP registrada, no por atleta, y su URL puede ser
 * cualquiera; aquí ya están la traída, las RPC con secreto y el cron de
 * respaldo, y así hay UN solo sitio que guarda lo que llega de intervals.icu.
 *
 * Lo que manda (su cookbook): `{ secret, events: [{ athlete_id, type,
 * timestamp, activity? }] }`. El origen se verifica con `secret` (lo eligen
 * ellos al configurar el webhook y lo copiamos en `INTERVALS_ICU_WEBHOOK_SECRET`).
 * Se responde 200 EN EL ACTO y se procesa después (`after`): si no contestamos
 * 2xx, lo reintentan con espera exponencial, y guardar es idempotente.
 */
import { after, NextResponse } from "next/server";

import { coachApiKey } from "@/lib/intervals/credentials";
import { resolvedorSinSesion } from "@/lib/intervals/token-sin-sesion";
import { procesarWebhook, secretoValido, type CuerpoWebhookIcu } from "@/lib/intervals/traida-automatica";
import { clienteSinSesion } from "@/lib/supabase/sin-sesion";

export const maxDuration = 60;

export async function POST(request: Request): Promise<Response> {
  let cuerpo: CuerpoWebhookIcu;
  try {
    cuerpo = (await request.json()) as CuerpoWebhookIcu;
  } catch {
    return NextResponse.json({ error: "Cuerpo inválido." }, { status: 400 });
  }
  const recibido = typeof cuerpo?.secret === "string" ? cuerpo.secret : null;
  if (!secretoValido(recibido, process.env.INTERVALS_ICU_WEBHOOK_SECRET)) {
    return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  }

  const secreto = process.env.ICU_TRAIDA_DB_SECRET?.trim();
  if (!secreto) {
    console.error("[icu.webhook] falta ICU_TRAIDA_DB_SECRET");
    return NextResponse.json({ error: "Sin configurar." }, { status: 500 });
  }

  const clave = coachApiKey();
  after(async () => {
    const supabase = clienteSinSesion();
    const respaldo = clave ? ({ kind: "coach-key", apiKey: clave } as const) : null;
    const r = await procesarWebhook({
      supabase,
      secreto,
      credential: respaldo,
      credencialDe: resolvedorSinSesion(supabase, "icu_traida_token", secreto, respaldo),
      cuerpo,
    });
    const fallos = r.filter((x) => !x.ok);
    if (fallos.length > 0) console.error("[icu.webhook]", JSON.stringify(fallos));
  });
  return NextResponse.json({ ok: true });
}
