import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { atletaDelPlan, leerMapaDelAtleta } from "@/lib/periodization/mapa-temporada/fuente-del-atleta-queries";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { VistaDelAtleta } from "./vista-del-atleta";

/**
 * `/periodization/[id]/temporada` — EL MAPA DE TEMPORADA del plan de un
 * atleta: el mismo mapa que el del grupo (`/athletes/grupos/[id]/temporada`),
 * con sus bloques, la casilla de cada deporte, sus carreras encima y su forma
 * prevista. Los datos salen de `leerMapaDelAtleta`
 * (lib/periodization/mapa-temporada/fuente-del-atleta-queries.ts) y la
 * escritura está en `app/(app)/periodization/temporada-actions.ts`.
 *
 * Hoy se pinta en solo lectura (`vista-del-atleta.tsx`, provisional): la
 * pantalla con gestos y guardar se cablea al juntar con la del grupo.
 */
export default async function TemporadaDelAtletaPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const dueno = await atletaDelPlan(supabase, id);
  if (dueno === null) notFound();
  const datos = dueno === "error" ? null : await leerMapaDelAtleta(supabase, dueno.athleteId, { planId: id });
  if (datos?.estado === "no_existe") notFound();

  return (
    <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-3 px-4 py-4 sm:px-6">
      <Button variant="ghost" size="sm" render={<Link href={`/periodization/${id}`} />} className="-ml-2 min-h-11 self-start">
        <ArrowLeft aria-hidden="true" />
        Volver al plan
      </Button>
      <PageHeader
        className="mb-2"
        title={datos?.estado === "ok" ? `Temporada · ${datos.plan?.nombre ?? datos.atleta.nombre}` : "Temporada"}
        description={datos?.estado === "ok" ? datos.atleta.nombre : undefined}
      />
      {datos?.estado === "ok" ? (
        <VistaDelAtleta datos={datos} />
      ) : (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm">
          <p className="font-medium text-destructive">No se pudo leer el mapa del plan</p>
          <p className="mt-1 text-muted-foreground">
            Recarga la página para reintentar.{datos?.estado === "error" ? ` (${datos.mensaje})` : ""}
          </p>
        </div>
      )}
    </div>
  );
}
