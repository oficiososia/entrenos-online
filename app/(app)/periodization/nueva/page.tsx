import { permanentRedirect } from "next/navigation";

import { rutaDePlanNuevo } from "@/lib/periodization/ruta-del-plan";

const UUID = /^[0-9a-f-]{36}$/i;

/**
 * `/periodization/nueva` — el alta de un plan es ahora el BORRADOR del mapa de
 * temporada del atleta («Borrador de un plan nuevo», `?nuevo=1`). Redirige de
 * forma permanente: con `?athlete=<id>`, al borrador de ese atleta; sin él, a
 * la temporada del equipo, desde donde se abre el de cada uno.
 */
export default async function PlanNuevoPage({
  searchParams,
}: {
  searchParams: Promise<{ athlete?: string | string[] }>;
}) {
  const { athlete } = await searchParams;
  const atleta = Array.isArray(athlete) ? athlete[0] : athlete;
  permanentRedirect(rutaDePlanNuevo(atleta && UUID.test(atleta) ? atleta : null));
}
