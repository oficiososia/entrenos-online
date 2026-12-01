/**
 * GET /api/cron/prevision-carrera — LA PREVISIÓN DE D-2 de «Preparar carrera»
 * (Vercel Cron, `vercel.json`, a diario a las 5:45 UTC, después de la D-7):
 * para cada expediente entregado con la carrera a 0–2 días, la previsión de
 * SU ventana y una foto con lo que cambiaría, que el entrenador envía (o no)
 * desde el informe (`pasadaDeLaPrevision`, lib/preparacion-carrera/prevision/pasada.ts).
 * Nada llega a la persona desde aquí.
 *
 * Seguridad: como los demás crons — `Authorization: Bearer <CRON_SECRET>`; a
 * la base, el secreto `preparar_carrera` (`PREPARAR_CARRERA_DB_SECRET`) con el
 * cliente sin sesión. `?seco=1`: no escribe nada y devuelve las fotos.
 *
 * Sin `PREPARAR_CARRERA_DB_SECRET` responde 200 con `sin_configurar` y no hace
 * nada. Fino a propósito: valida el borde y delega.
 */
import { NextResponse } from "next/server";

import { secretoValido } from "@/lib/intervals/traida-automatica";
import type { ClienteDelServidor } from "@/lib/preparacion-carrera/motor/servidor";
import { previsionDeLaSede } from "@/lib/preparacion-carrera/prevision-de-la-sede";
import { pasadaDeLaPrevision } from "@/lib/preparacion-carrera/prevision/pasada";
import { lectorDeLoEntregado } from "@/lib/preparacion-carrera/regenerar-d7";
import { clienteSinSesion } from "@/lib/supabase/sin-sesion";

export const maxDuration = 300;

export async function GET(request: Request): Promise<Response> {
  const auth = request.headers.get("authorization") ?? "";
  const recibido = auth.startsWith("Bearer ") ? auth.slice(7) : null;
  if (!secretoValido(recibido, process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  }
  const secreto = process.env.PREPARAR_CARRERA_DB_SECRET?.trim();
  if (!secreto || secreto.length < 24) {
    console.warn("[cron.prevision-carrera] sin PREPARAR_CARRERA_DB_SECRET: no se mira nada");
    return NextResponse.json({ ok: true, sin_configurar: true });
  }
  const seco = new URL(request.url).searchParams.get("seco") === "1";
  const ahora = new Date();
  // El cliente tipado de Supabase no encaja en la interfaz mínima del motor (`rpc(fn: string, …)`).
  const cliente = clienteSinSesion() as unknown as ClienteDelServidor;
  const r = await pasadaDeLaPrevision({
    cliente,
    secreto,
    ahora,
    prevision: previsionDeLaSede(ahora),
    leerLoEntregado: lectorDeLoEntregado(cliente, secreto),
    seco,
  });
  return NextResponse.json(r, { status: r.ok ? 200 : 500 });
}
