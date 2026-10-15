import { permanentRedirect } from "next/navigation";

import { hrefDeVista } from "@/lib/athletes/vista-de-atletas";
import { parseIncludeTestAthletes } from "@/lib/athletes/test-visibility";

const UUID = /^[0-9a-f-]{36}$/i;

/**
 * `/periodization` — ya no es una pantalla (15-oct-2026: «Periodización» salió
 * del menú y la temporada vive en Atletas). Redirige, de forma permanente, a
 * la temporada del equipo (`/athletes?vista=temporada`), conservando
 * `?testAthletes=1`; con `?athlete=<id>` (los enlaces viejos del inicio), a la
 * temporada de ese atleta. El enlace a un plan concreto lo da `rutaDelPlan`
 * (lib/periodization/ruta-del-plan.ts).
 */
export default async function PeriodizacionPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = await searchParams;
  const atleta = Array.isArray(raw.athlete) ? raw.athlete[0] : raw.athlete;
  if (atleta && UUID.test(atleta)) permanentRedirect(`/athletes/${atleta}/temporada`);
  permanentRedirect(hrefDeVista(parseIncludeTestAthletes(raw) ? { testAthletes: "1" } : {}, "temporada"));
}
