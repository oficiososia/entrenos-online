/**
 * GET /api/cron/preparar-carrera — LA D-7 de «Preparar carrera» (Vercel Cron,
 * `vercel.json`, a diario a las 5:15 UTC, después de la hora de
 * `regenerar_at`): para cada expediente entregado con el tiempo típico, abre
 * la versión de D-7 con la previsión real y decide si sale sola o se queda
 * «D-7 por revisar» (`pasadaDeLaD7`, lib/preparacion-carrera/regenerar-d7.ts).
 *
 * Seguridad: como los demás crons — `Authorization: Bearer <CRON_SECRET>`; a
 * la base, el secreto `preparar_carrera` (`PREPARAR_CARRERA_DB_SECRET`) con el
 * cliente sin sesión. El push va por el emisor del grupo (secreto
 * `grupo_cron`, `GRUPO_CRON_DB_SECRET`) y solo con claves VAPID.
 *
 * Lo entregado y las enmiendas del entrenador (que la RLS no deja leer sin
 * sesión) los lee con el mismo secreto por `informe_d7_contexto`
 * (`lectorDeLoEntregado`): así la de un atleta de Nexo con `d7_modo =
 * sola_si_no_cambia` y sin cambio material sale sola, con sus enmiendas. Sin
 * esa migración (la 33), toda D-7 queda por revisar. Desde el 29-nov (P-1) la
 * que sale sola NO llama a la IA: copia la prosa aprobada; si hay que redactar,
 * va a revisión. El modo por defecto al aprobar es `revisar` (motor/ciclo.ts).
 *
 * (55) Además, el BARRIDO de lo programado (`barrerYAvisar`): una red de
 * seguridad diaria; el de cada 5 minutos es pg_cron (`/api/preparar-carrera/vencidas`).
 *
 * Sin `PREPARAR_CARRERA_DB_SECRET` (la función aún no está activada) responde
 * 200 con `sin_configurar` y no hace nada: no es una avería diaria del cron.
 * Fino a propósito: valida el borde y delega.
 */
import { NextResponse } from "next/server";

import { secretoValido } from "@/lib/intervals/traida-automatica";
import { athleteAppUrl } from "@/lib/intervals/oauth";
import { barrerYAvisar, dependenciasDelBarrido } from "@/lib/preparacion-carrera/motor/avisos-listo";
import type { ClienteDelServidor } from "@/lib/preparacion-carrera/motor/servidor";
import { previsionDeLaSede } from "@/lib/preparacion-carrera/prevision-de-la-sede";
import { costeDeLaProsa, redactorDelCron } from "@/lib/preparacion-carrera/redactar-con-ia";
import { lectorDeLoEntregado, pasadaDeLaD7 } from "@/lib/preparacion-carrera/regenerar-d7";
import { readVapidConfig } from "@/lib/push/config";
import { avisarDelGrupoSinSesion } from "@/lib/push/insignia-push";
import { buildInformeCarreraPushPayload } from "@/lib/push/payload";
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
    console.warn("[cron.preparar-carrera] sin PREPARAR_CARRERA_DB_SECRET: no se rehace nada");
    return NextResponse.json({ ok: true, sin_configurar: true });
  }
  const cliente = clienteSinSesion();
  const ahora = new Date();
  const vapid = readVapidConfig();
  const secretoDelGrupo = process.env.GRUPO_CRON_DB_SECRET?.trim();
  // El cliente tipado de Supabase no encaja en la interfaz mínima del motor (`rpc(fn: string, …)`).
  const delMotor = cliente as unknown as ClienteDelServidor;
  const r = await pasadaDeLaD7({
    cliente: delMotor,
    secreto,
    ahora,
    prevision: previsionDeLaSede(ahora),
    redactor: redactorDelCron(),
    coste: costeDeLaProsa,
    leerLoEntregado: lectorDeLoEntregado(delMotor, secreto),
    avisarAtleta:
      vapid && secretoDelGrupo
        ? async (athleteId, informeId, carrera) => {
            const s = await avisarDelGrupoSinSesion(cliente, secretoDelGrupo, new Map([[athleteId, buildInformeCarreraPushPayload(informeId, carrera)]]), vapid, "aviso de preparar carrera");
            if (!s) return "fallo";
            return s.sent > 0 ? "ok" : s.failed > 0 ? "fallo" : "sin_suscripcion";
          }
        : undefined,
  });
  // (55) Red de seguridad del barrido (el de verdad, cada 5 min, es pg_cron): entrega lo vencido y manda los avisos pendientes.
  const vencidas = await barrerYAvisar(delMotor, secreto, dependenciasDelBarrido(athleteAppUrl()));
  if (!r.ok) return NextResponse.json({ ...r, vencidas }, { status: 500 });
  return NextResponse.json({ ...r, vencidas });
}
