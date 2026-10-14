import { PageHeader } from "@/components/layout/page-header";
import { CalendarioDeCarreras } from "@/components/carreras/calendario-de-carreras";
import { requireUser } from "@/lib/auth";
import { leerCalendarioDeCarreras } from "@/lib/carreras/carreras-queries";
import { todayIso } from "@/lib/periodization/utils";
import { createClient } from "@/lib/supabase/server";

/**
 * `/carreras` — EL CALENDARIO DE CARRERAS del entrenador: una carrera es UNA
 * aunque vayan diez (la Copa del Rey del grupo, el Campeonato de España de un
 * subgrupo), y cada participante —un grupo o un atleta— lleva su prioridad.
 * Lo que se ve aquí es lo que lee el motor (`lib/carreras/`).
 */
export default async function CarrerasPage() {
  const user = await requireUser();
  const supabase = await createClient();
  const cal = await leerCalendarioDeCarreras(supabase, user.id);
  const hoy = todayIso();

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col px-4 py-6 sm:px-6">
      <PageHeader
        title="Carreras"
        description={
          cal.estado === "error"
            ? undefined
            : `${cal.carreras.length} ${cal.carreras.length === 1 ? "carrera" : "carreras"} en tu calendario · quién va a cada una y con qué prioridad`
        }
      />
      {cal.estado === "error" ? (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm">
          <p className="font-medium text-destructive">No se pudo leer el calendario de carreras</p>
          <p className="mt-1 text-muted-foreground">Recarga la página para reintentar. ({cal.mensaje})</p>
        </div>
      ) : (
        <CalendarioDeCarreras carreras={cal.carreras} atletas={cal.atletas} grupos={cal.grupos} hoy={hoy} />
      )}
    </div>
  );
}
