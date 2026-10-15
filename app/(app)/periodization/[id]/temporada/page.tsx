import { notFound, redirect } from "next/navigation";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { duenoDelPlan } from "@/lib/periodization/mapa-temporada/fuente-del-atleta-queries";

/**
 * `/periodization/[id]/temporada` — abre EL MAPA DE TEMPORADA de este plan en
 * la pantalla de su dueño: el del atleta (`/athletes/[id]/temporada?plan=…`) o
 * el del grupo (su ficha, pestaña Temporada: `/athletes/grupos/[id]?tab=temporada&plan=…`). Un solo mapa
 * (`MapaDeTemporada`), una pantalla por dueño; aquí no se pinta nada.
 */
export default async function TemporadaDelPlanPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const dueno = await duenoDelPlan(supabase, id);
  if (dueno === null) notFound();
  if (dueno === "error") {
    return (
      <div className="mx-auto w-full max-w-screen-2xl px-4 py-4 sm:px-6">
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm">
          <p className="font-medium text-destructive">No se pudo leer el plan</p>
          <p className="mt-1 text-muted-foreground">Recarga la página para reintentar.</p>
        </div>
      </div>
    );
  }
  if ("athleteId" in dueno) redirect(`/athletes/${dueno.athleteId}/temporada?plan=${id}`);
  redirect(`/athletes/grupos/${dueno.grupoId}?tab=temporada&plan=${id}`);
}
