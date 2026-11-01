/**
 * GET /api/cron/rgpd — EL CRON de los plazos de conservación (Vercel Cron,
 * `vercel.json`, a diario). Vacía los datos de las altas resueltas, borra por
 * completo a los atletas de baja que cumplieron su plazo y registra como
 * PENDIENTES los ficheros que no puede quitar (`lib/rgpd/purga.ts`; los plazos,
 * en `lib/rgpd/plazos.ts`; la decisión abierta, en docs/legal/PENDIENTE-responsable.md).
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

  const r = await pasadaDeLaPurga({ cliente: clienteSinSesion(), secreto, ahora: new Date() });
  if (!r.ok) return NextResponse.json({ ok: false, mensaje: r.mensaje }, { status: 500 });
  return NextResponse.json(r);
}
