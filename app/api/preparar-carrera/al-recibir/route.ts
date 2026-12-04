/**
 * POST /api/preparar-carrera/al-recibir — «GENERAR Y ENTREGAR AL RECIBIR»
 * (migración 52). Nexo lo llama, en segundo plano, al guardar una petición
 * pública: `{ informe_id }` con la cabecera firmada con el secreto que ya
 * comparten las dos apps (`firma-al-recibir.ts`; sin variables nuevas).
 *
 * Fino a propósito: valida el borde y delega en `motor/al-recibir.ts`. La base
 * decide si sale sola (`informe_auto_abrir`: interruptor, adulto, aviso visto,
 * primera versión, tope): si no, responde el motivo y la petición espera al
 * entrenador como siempre. Si sí, abre la versión, responde YA (202) y la
 * genera, valida y entrega DESPUÉS (`after`, hasta `maxDuration`); (55) con
 * retraso, la deja programada, y sin él, tras entregarla, manda el aviso por
 * correo si lo pidió (`barrerYAvisar`). Sin
 * `PREPARAR_CARRERA_DB_SECRET` (la función sin activar), 503 y nada.
 */
import { after, NextResponse } from "next/server";

import { CABECERA_DE_LA_FIRMA, firmaValida } from "@/lib/preparacion-carrera/firma-al-recibir";
import { athleteAppUrl } from "@/lib/intervals/oauth";
import { abrirAlRecibir, generarYEntregar } from "@/lib/preparacion-carrera/motor/al-recibir";
import { barrerYAvisar, dependenciasDelBarrido } from "@/lib/preparacion-carrera/motor/avisos-listo";
import type { ClienteDelServidor } from "@/lib/preparacion-carrera/motor/servidor";
import { clienteSinSesion } from "@/lib/supabase/sin-sesion";

export const maxDuration = 300;

export async function POST(request: Request): Promise<Response> {
  const secreto = process.env.PREPARAR_CARRERA_DB_SECRET?.trim();
  if (!secreto || secreto.length < 24) return NextResponse.json({ ok: false, sin_configurar: true }, { status: 503 });
  const cuerpo = (await request.json().catch(() => null)) as { informe_id?: unknown } | null;
  const informeId = cuerpo?.informe_id;
  if (!firmaValida(secreto, informeId, request.headers.get(CABECERA_DE_LA_FIRMA), Date.now())) {
    return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  }
  // El cliente tipado de Supabase no encaja en la interfaz mínima del motor (`rpc(fn: string, …)`).
  const cliente = clienteSinSesion() as unknown as ClienteDelServidor;
  const r = await abrirAlRecibir(cliente, secreto, informeId as string);
  if (!r.ok) return NextResponse.json({ ok: true, resultado: r.motivo });
  after(async () => {
    const d = await generarYEntregar(cliente, secreto, r.abierta);
    // (55) Sin retraso, ya está en su enlace: si pidió que le avisáramos por correo, ahora.
    if (d.resultado === "entregada") await barrerYAvisar(cliente, secreto, dependenciasDelBarrido(athleteAppUrl()));
  });
  return NextResponse.json({ ok: true, resultado: "generando", n: r.abierta.n }, { status: 202 });
}
