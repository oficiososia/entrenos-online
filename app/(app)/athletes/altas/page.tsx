import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { BandejaDeAltas } from "@/components/athletes/altas/bandeja-de-altas";
import { ReadErrorBanner } from "@/components/errores/read-error-banner";
import { Button } from "@/components/ui/button";
import { leerBandeja } from "@/lib/altas/bandeja-queries";
import { requireUser } from "@/lib/auth";
import { athleteAppUrl } from "@/lib/intervals/oauth";
import { createClient } from "@/lib/supabase/server";

/**
 * LA BANDEJA DE ALTAS — los cuestionarios que mandan los atletas desde
 * `/alta/<código>` en su app, con el enlace para invitar, la ficha para
 * revisar, «Crear atleta», «Descartar» y el CSV. Se llega desde «Altas» en
 * `/athletes`. Lógica en `lib/altas/`; acciones al lado (`actions.ts`).
 */
export default async function AltasPage() {
  await requireUser();
  const supabase = await createClient();
  const [bandeja, grupos] = await Promise.all([
    leerBandeja(supabase),
    supabase.from("athlete_groups").select("id, name").order("name"),
  ]);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-4 sm:px-6">
      <Button variant="ghost" size="sm" render={<Link href="/athletes" />} className="-ml-2 min-h-11 self-start">
        <ArrowLeft aria-hidden="true" />
        Atletas
      </Button>

      {bandeja.ok ? (
        <BandejaDeAltas
          altas={bandeja.altas}
          invitaciones={bandeja.invitaciones}
          grupos={(grupos.data ?? []).map((g) => ({ id: g.id, nombre: g.name }))}
          baseDelEnlace={`${athleteAppUrl()}/alta/`}
        />
      ) : (
        <>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Altas</h1>
          <ReadErrorBanner
            titulo="No se pudo leer la bandeja de altas"
            queNoConcluir="Que no salga ninguna no significa que no haya altas."
            queFallo={[bandeja.error]}
          />
        </>
      )}
    </div>
  );
}
