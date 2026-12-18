/**
 * GET /api/cron/rgpd — EL CRON de los plazos de conservación (Vercel Cron,
 * `vercel.json`, a diario). Vacía los datos de las altas resueltas, borra por
 * completo a los atletas de baja que cumplieron su plazo y registra como
 * PENDIENTES los ficheros que no puede quitar (`lib/rgpd/purga.ts`; los plazos,
 * en `lib/rgpd/plazos.ts`; la decisión abierta, en docs/legal/PENDIENTE-responsable.md).
 * Después, la conservación del chat del grupo (`lib/rgpd/purga-chat-grupo.ts`:
 * mensajes 12 meses, fotos 90 días, avisos 90 días), que no tumba la pasada.
 * Y los plazos de «Preparar carrera» (`lib/rgpd/purga-preparar-carrera.ts`:
 * peticiones públicas, sus informes, la lista comercial), que tampoco, y el
 * chat «Pregúntale a tu carrera» a los 30 días (`lib/rgpd/purga-chat-carrera.ts`),
 * y las decisiones del entrenador sobre lo que le propone la IA a los 24 meses
 * (`lib/rgpd/purga-decisiones.ts`), que tampoco la tumban.
 *
 * Seguridad: Vercel manda `Authorization: Bearer <CRON_SECRET>`; sin ese
 * secreto, 401. A la base se habla con `RGPD_PURGA_DB_SECRET` (RPC con
 * secreto, cliente sin sesión), como el cron de intervals.icu.
 *
 * Fino a propósito: valida el borde y delega.
 */
import { NextResponse } from "next/server";

import { secretoValido } from "@/lib/intervals/traida-automatica";
import { pasadaDeLaPurga } from "@/lib/rgpd/purga";
import { pasadaDelChatDeLaCarrera } from "@/lib/rgpd/purga-chat-carrera";
import { pasadaDelChatDelGrupo } from "@/lib/rgpd/purga-chat-grupo";
import { pasadaDeLasDecisiones } from "@/lib/rgpd/purga-decisiones";
import { pasadaDePrepararCarrera } from "@/lib/rgpd/purga-preparar-carrera";
import { clienteSinSesion } from "@/lib/supabase/sin-sesion";

export const maxDuration = 300;

export async function GET(request: Request): Promise<Response> {
  const auth = request.headers.get("authorization") ?? "";
  const recibido = auth.startsWith("Bearer ") ? auth.slice(7) : null;
  if (!secretoValido(recibido, process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  }

  const secreto = process.env.RGPD_PURGA_DB_SECRET?.trim();
  if (!secreto) {
    console.error("[cron.rgpd] falta RGPD_PURGA_DB_SECRET");
    return NextResponse.json({ error: "Sin configurar." }, { status: 500 });
  }

  const cliente = clienteSinSesion();
  const ahora = new Date();
  const r = await pasadaDeLaPurga({ cliente, secreto, ahora });
  const chat = await pasadaDelChatDelGrupo({ cliente, secreto, ahora });
  const prepararCarrera = await pasadaDePrepararCarrera({ cliente, secreto, ahora });
  const chatCarrera = await pasadaDelChatDeLaCarrera({ cliente, secreto, ahora });
  const decisiones = await pasadaDeLasDecisiones({ cliente, secreto, ahora });
  if (!r.ok) return NextResponse.json({ ok: false, mensaje: r.mensaje, chat, prepararCarrera, chatCarrera, decisiones }, { status: 500 });
  return NextResponse.json({ ...r, chat, prepararCarrera, chatCarrera, decisiones });
}
