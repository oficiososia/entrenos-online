/**
 * GET `/competiciones/[id]/guia?v=n` — LO QUE HACE FALTA PARA PINTAR LA GUÍA
 * DE CARRERA de una versión, en JSON: la guía ya armada (`GuiaDeCarrera`, de
 * `lib/preparacion-carrera/guia-de-la-version.ts`), si está aprobada, y la
 * letra y el CSS (`guia-recursos.ts`). El HTML lo pinta el NAVEGADOR con el
 * pintor de verdad (`guia-html.ts` → `GuiaCarrera`), el mismo que el PDF del
 * script: en una ruta del servidor de Next no hay `react-dom/server` (capa de
 * React Server Components). Lo piden la revisión y `/imprimir`
 * (`components/competiciones/vista-de-la-guia.tsx`).
 *
 * Con la sesión del entrenador y la RLS de siempre: uno ajeno, 404. Con los mapas del recorrido (SVG del catálogo, MAPA-RECORRIDO.md), sin el PNG de «Alrededores»
 * ni GPX; las fotos, las públicas de Wikimedia. No escribe nada.
 */
import { coachDeLaRuta } from "@/lib/auth";
import { esUuid } from "@/lib/grupo-chat/validar";
import { leerGuiaParaVer } from "@/lib/preparacion-carrera/guia-de-la-version";
import { recursosDeLaGuia } from "@/lib/preparacion-carrera/guia-recursos";
import { createClient } from "@/lib/supabase/server";

const SIN_CACHE = { "Cache-Control": "private, no-store" };

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const puerta = await coachDeLaRuta();
  if (puerta.respuesta) return puerta.respuesta;
  const { id } = await params;
  if (!esUuid(id)) return Response.json({ error: "No hay ninguna guía con ese id." }, { status: 404, headers: SIN_CACHE });
  const v = Number(new URL(request.url).searchParams.get("v"));

  const r = await leerGuiaParaVer(await createClient(), id, Number.isInteger(v) && v > 0 ? v : null);
  if (!r.ok) return Response.json({ error: r.error }, { status: r.estado, headers: SIN_CACHE });
  return Response.json({ ...r.datos, recursos: recursosDeLaGuia() }, { headers: SIN_CACHE });
}
