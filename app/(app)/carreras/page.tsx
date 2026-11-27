import { CalendarioDeCarreras } from "@/components/carreras/calendario-de-carreras";
import { InformesDeMisAtletas } from "@/components/preparacion-carrera/informes-de-mis-atletas";
import { requireCoachPage } from "@/lib/auth";
import { leerCalendarioDeCarreras } from "@/lib/carreras/carreras-queries";
import { todayIso } from "@/lib/periodization/utils";
import { leerInformesDeMisAtletas } from "@/lib/preparacion-carrera/del-entrenador-queries";
import { leerEnlacesAlCatalogo, opcionesDelCatalogo } from "@/lib/preparacion-carrera/en-el-calendario";
import { createClient } from "@/lib/supabase/server";

/**
 * `/carreras` — EL CALENDARIO DE CARRERAS del entrenador: una carrera es UNA
 * aunque vayan diez (la Copa del Rey del grupo, el Campeonato de España de un
 * subgrupo), y cada participante —un grupo o un atleta— lleva su prioridad.
 * Lo que se ve aquí es lo que lee el motor (`lib/carreras/`).
 *
 * «Preparar carrera» (migración 24): cada carrera abierta deja elegir su
 * ficha del catálogo común, y debajo van los informes de sus atletas (solo
 * lectura). Sin la migración, esas dos piezas no salen y el calendario sigue
 * igual.
 */
export default async function CarrerasPage() {
  const user = await requireCoachPage();
  const supabase = await createClient();
  const hoy = todayIso();
  const cal = await leerCalendarioDeCarreras(supabase, user.id);
  const [enlaces, opciones, informes] =
    cal.estado === "activo"
      ? await Promise.all([
          leerEnlacesAlCatalogo(supabase, cal.carreras.map((c) => c.id)),
          opcionesDelCatalogo(supabase, hoy),
          leerInformesDeMisAtletas(supabase, hoy),
        ])
      : [null, null, null];
  const preparar = enlaces?.ok && opciones?.ok ? { enlaces: enlaces.datos, opciones: opciones.datos } : null;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col px-4 py-6 sm:px-6">
      <h1 className="mb-6 text-[28px] font-bold tracking-[-0.025em] text-foreground">Carreras</h1>
      {cal.estado === "error" ? (
        <div role="alert" className="text-sm">
          <p className="font-medium text-destructive">No se pudo leer el calendario de carreras</p>
          <p className="mt-1 text-muted-foreground">Recarga la página para reintentar. ({cal.mensaje})</p>
        </div>
      ) : (
        <>
          <CalendarioDeCarreras carreras={cal.carreras} atletas={cal.atletas} grupos={cal.grupos} hoy={hoy} preparar={preparar} />
          {informes?.ok ? <InformesDeMisAtletas informes={informes.datos} nombres={new Map(cal.atletas.map((a) => [a.id, a.nombre]))} /> : null}
        </>
      )}
    </div>
  );
}
