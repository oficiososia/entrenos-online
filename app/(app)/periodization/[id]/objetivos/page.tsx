import { notFound, permanentRedirect, redirect } from "next/navigation";

import { requireCoachPage } from "@/lib/auth";
import { destinoDelPlanViejo } from "@/lib/periodization/plan-viejo";
import { PlanViejoSinLeer } from "@/components/periodization/plan-viejo-sin-leer";

/**
 * `/periodization/[id]/objetivos` — ya no es una pantalla: redirige a la del dueño del plan
 * (`destinoDelPlanViejo`, lib/periodization/plan-viejo.ts). Las server
 * actions que viven en `app/(app)/periodization/[id]/` siguen en pie.
 */
export default async function PlanViejoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  await requireCoachPage();
  const { id } = await params;
  const { tab } = await searchParams;
  const r = await destinoDelPlanViejo(id, { subruta: "objetivos", pestana: tab });
  if (r === "no_existe") notFound();
  if (r === "error") return <PlanViejoSinLeer />;
  if (r.tipo === "temporal") redirect(r.destino);
  permanentRedirect(r.destino);
}
