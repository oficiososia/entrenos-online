import * as React from "react";

import { createClient } from "@/lib/supabase/server";
import { leerTemporadasPasadas } from "@/lib/corpus/temporadas-pasadas";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ReadErrorBanner } from "@/components/errores/read-error-banner";
import { TablaTemporadasPasadas } from "@/components/athletes/temporadas-pasadas/tabla-temporadas-pasadas";

/**
 * «Temporadas pasadas» en la pestaña Periodizaciones de la ficha (server
 * component): lee sus temporadas del corpus (`leerTemporadasPasadas`) y las
 * pinta (`TablaTemporadasPasadas`).
 *
 * Va en su propio `<Suspense fallback={null}>`: la ficha no espera a esta
 * lectura. Un atleta sin histórico importado no pinta nada (no hay sección
 * vacía que explicar). Lo que SÍ se dice: que falta la migración (nunca «no
 * hay temporadas») y que la lectura falló (un fallo no es un atleta sin
 * histórico).
 *
 * Lo pinta `app/(app)/athletes/[id]/page.tsx`.
 */
export function TemporadasPasadasDeLaFicha({ athleteId, coachId }: { athleteId: string; coachId: string }) {
  return (
    <React.Suspense fallback={null}>
      <Contenido athleteId={athleteId} coachId={coachId} />
    </React.Suspense>
  );
}

async function Contenido({ athleteId, coachId }: { athleteId: string; coachId: string }) {
  const supabase = await createClient();
  const lectura = await leerTemporadasPasadas(supabase, { athleteId, coachId });
  if (lectura.ok && lectura.filas.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Temporadas pasadas</CardTitle>
      </CardHeader>
      <CardContent>
        {lectura.ok ? (
          <TablaTemporadasPasadas athleteId={athleteId} filas={lectura.filas} />
        ) : lectura.motivo === "falta_migracion" ? (
          <p className="text-xs text-muted-foreground">{lectura.mensaje}</p>
        ) : (
          <ReadErrorBanner
            titulo="No se pudieron leer sus temporadas pasadas"
            queNoConcluir={
              <>
                <strong>No significa que no tenga histórico</strong> — no se pudo confirmar.
              </>
            }
            queFallo={[lectura.mensaje]}
          />
        )}
      </CardContent>
    </Card>
  );
}
