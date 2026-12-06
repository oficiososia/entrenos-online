/**
 * GET `/competiciones/papel` — LA LETRA Y EL CSS DEL INFORME PERSONAL EN PAPEL
 * (`guia-recursos.ts`, `recursosDelInforme`: la letra de Nexo y SOLO el CSS
 * del informe, `informe-carrera.css`), en JSON. El HTML lo pinta el NAVEGADOR con el pintor de verdad
 * (`informe-html.ts` → `InformeCarrera`): en una ruta del servidor de Next no
 * hay `react-dom/server`. Los datos del informe ya los tiene la página que lo
 * enseña (la revisión, `/imprimir`); esto es solo el papel, igual para todos:
 * en producción se guarda una hora en el navegador. Lo pide `components/competiciones/informe-a4.tsx`.
 *
 * Con la sesión del entrenador. No lee ni escribe la base.
 */
import { coachDeLaRuta } from "@/lib/auth";
import { recursosDelInforme } from "@/lib/preparacion-carrera/guia-recursos";

export async function GET(): Promise<Response> {
  const puerta = await coachDeLaRuta();
  if (puerta.respuesta) return puerta.respuesta;
  return Response.json(recursosDelInforme(), { headers: { "Cache-Control": process.env.NODE_ENV === "production" ? "private, max-age=3600" : "no-store" } });
}
