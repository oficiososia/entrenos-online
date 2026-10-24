import { permanentRedirect } from "next/navigation";

import { destinoDelAnalisisViejo } from "@/lib/athletes/pestanas-de-la-ficha";

/**
 * `/athletes/[id]/analysis` — ya no es una pantalla: «Análisis y carga» se
 * partió el 24-oct-2026 en las pestañas PMC, Carga y Actividades de la ficha
 * (y su «Calendario» se retiró). Los enlaces viejos siguen funcionando:
 * con periodo de Carga van a `/carga`, si no al PMC.
 */
export default async function AnalisisViejoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  permanentRedirect(destinoDelAnalisisViejo(id, sp));
}
