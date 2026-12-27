/**
 * GET /api/cron/intervals — EL CRON de la traída de intervals.icu (Vercel
 * Cron, `vercel.json`). Antes de traer, empareja solo a quien ya está en la
 * lista del entrenador de intervals.icu y sigue sin id
 * (`lib/intervals/emparejado-automatico.ts`). Trae los últimos `DIAS_DEL_CRON` días de cada atleta
 * emparejado y los guarda (`pasadaDelCron`, lib/intervals/traida-automatica.ts):
 * desde ahí los cuentan la carga, el PMC, la tabla «Carga» y el resumen de la
 * semana. Es el RESPALDO del webhook (`app/api/intervals/webhook/route.ts`),
 * que es el camino en cuanto intervals.icu dé de alta la app.
 *
 * Seguridad: Vercel manda `Authorization: Bearer <CRON_SECRET>`; sin ese
 * secreto, 401. A la base se habla con `ICU_TRAIDA_DB_SECRET` (RPC con
 * secreto) y a intervals.icu con el permiso de cada atleta.
 *
 * Lo que contesta (y lo que Vercel pinta): 200 y `ok: true` solo si se pudo con
 * todos; `ok: false` si con alguno no, y 500 si con ninguno (el 21-dic-2026
 * nadie tenía permiso y esto decía «bien» cada noche). Por atleta, su resultado
 * y cuántas nuevas, sin textos de la API de fuera ni datos de la actividad.
 *
 * Fino a propósito: valida el borde y delega.
 */
import { NextResponse } from "next/server";

import { coachApiKey } from "@/lib/intervals/credentials";
import { lineaDelResumen, resumenDeLaPasada } from "@/lib/intervals/resultado-de-la-traida";
import { permisoSinSesion } from "@/lib/intervals/token-sin-sesion";
import { pasadaDelCron, secretoValido } from "@/lib/intervals/traida-automatica";
import { clienteSinSesion } from "@/lib/supabase/sin-sesion";

export const maxDuration = 300;

export async function GET(request: Request): Promise<Response> {
  const auth = request.headers.get("authorization") ?? "";
  const recibido = auth.startsWith("Bearer ") ? auth.slice(7) : null;
  if (!secretoValido(recibido, process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  }

  const secreto = process.env.ICU_TRAIDA_DB_SECRET?.trim();
  const clave = coachApiKey();
  if (!secreto || !clave) {
    console.error("[cron.intervals] falta ICU_TRAIDA_DB_SECRET o INTERVALS_ICU_API_KEY");
    return NextResponse.json({ error: "Sin configurar." }, { status: 500 });
  }

  const supabase = clienteSinSesion();
  const respaldo = { kind: "coach-key" as const, apiKey: clave };
  const r = await pasadaDelCron({
    supabase,
    secreto,
    // La clave, solo para emparejar; a cada atleta, con SU token.
    credential: respaldo,
    permisoDe: permisoSinSesion(supabase, "icu_traida_token", secreto, respaldo),
  });
  if (!r.ok) {
    // «Ocupado» no es un fallo: otra pasada sigue en marcha.
    return NextResponse.json({ ok: false, motivo: r.motivo, mensaje: r.mensaje }, { status: r.motivo === "ocupado" ? 200 : 500 });
  }
  const resumen = resumenDeLaPasada(r.atletas);
  const linea = `[cron.intervals] ${lineaDelResumen(resumen)}`;
  if (resumen.estado === "bien") console.log(linea);
  else console.error(linea);
  return NextResponse.json(
    {
      ok: resumen.estado === "bien",
      ...resumen,
      emparejados: r.emparejados,
      detalle: r.atletas.map((a) => ({ athleteId: a.athleteId, resultado: a.resultado, nuevas: a.ok ? a.nuevas : 0 })),
    },
    { status: resumen.estado === "fallida" ? 500 : 200 },
  );
}
