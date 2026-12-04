/**
 * POST /api/preparar-carrera/vencidas — (55) EL BARRIDO de «Preparar carrera»:
 * entrega lo programado que ya está en hora y manda los avisos «ya está listo»
 * (`motor/avisos-listo.ts`). La llama pg_cron + pg_net de Supabase cada 5
 * minutos (gratis; docs/entregables/aplicar-en-supabase/55b-programador-aviso-listo.sql)
 * con la cabecera firmada con el secreto que ya comparten las apps
 * (`firmarVencidas`, la misma cuenta en SQL con el secreto en Vault). La
 * entrega NO depende de esto (es perezosa: la hace la base cuando alguien
 * mira); esto solo hace falta para MANDAR el correo a su hora.
 *
 * Fino a propósito: valida la firma y delega. Sin `PREPARAR_CARRERA_DB_SECRET`,
 * 503 y nada.
 */
import { NextResponse } from "next/server";

import { CABECERA_DE_LA_FIRMA, firmaDeVencidasValida } from "@/lib/preparacion-carrera/firma-al-recibir";
import { athleteAppUrl } from "@/lib/intervals/oauth";
import { barrerYAvisar, dependenciasDelBarrido } from "@/lib/preparacion-carrera/motor/avisos-listo";
import { clienteSinSesion } from "@/lib/supabase/sin-sesion";

export const maxDuration = 60;

export async function POST(request: Request): Promise<Response> {
  const secreto = process.env.PREPARAR_CARRERA_DB_SECRET?.trim();
  if (!secreto || secreto.length < 24) return NextResponse.json({ ok: false, sin_configurar: true }, { status: 503 });
  if (!firmaDeVencidasValida(secreto, request.headers.get(CABECERA_DE_LA_FIRMA), Date.now())) {
    return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  }
  const r = await barrerYAvisar(clienteSinSesion() as never, secreto, dependenciasDelBarrido(athleteAppUrl()));
  return NextResponse.json({ ok: true, ...r });
}
