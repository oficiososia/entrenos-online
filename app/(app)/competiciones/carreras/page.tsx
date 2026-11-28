import { CalendarioDeCarreras } from "@/components/carreras/calendario-de-carreras";
import { CabeceraDeCompeticiones } from "@/components/competiciones/cabecera";
import { requireCoachPage } from "@/lib/auth";
import { leerCalendarioDeCarreras } from "@/lib/carreras/carreras-queries";
import { todayIso } from "@/lib/periodization/utils";
import { leerEnlacesAlCatalogo, opcionesDelCatalogo } from "@/lib/preparacion-carrera/en-el-calendario";
import { createClient } from "@/lib/supabase/server";

/**
 * `/competiciones/carreras` — EL CALENDARIO DE CARRERAS del entrenador (antes
 * `/carreras`, que redirige aquí): una carrera es UNA aunque vayan diez (la
 * Copa del Rey del grupo, el Campeonato de España de un subgrupo), y cada
 * participante —un grupo o un atleta— lleva su prioridad. Lo que se ve aquí
 * es lo que lee el motor de periodización (`lib/carreras/`).
 *
 * «Preparar carrera» (migración 24): cada carrera abierta deja elegir su
 * ficha del catálogo común. Los informes de sus atletas están en la bandeja
 * (`/competiciones`). Sin la migración, la ficha no sale y el calendario
 * sigue igual.
 */
export default async function CarrerasPage() {
  const user = await requireCoachPage();
  const supabase = await createClient();
  const hoy = todayIso();
  const cal = await leerCalendarioDeCarreras(supabase, user.id);
  const [enlaces, opciones] =
    cal.estado === "activo"
      ? await Promise.all([leerEnlacesAlCatalogo(supabase, cal.carreras.map((c) => c.id)), opcionesDelCatalogo(supabase, hoy)])
      : [null, null];
  const preparar = enlaces?.ok && opciones?.ok ? { enlaces: enlaces.datos, opciones: opciones.datos } : null;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col px-4 py-6 sm:px-6">
      <CabeceraDeCompeticiones actual="carreras" />
      {cal.estado === "error" ? (
        <div role="alert" className="text-sm">
          <p className="font-medium text-destructive">No se pudo leer el calendario de carreras</p>
          <p className="mt-1 text-muted-foreground">Recarga la página para reintentar. ({cal.mensaje})</p>
        </div>
      ) : (
        <CalendarioDeCarreras carreras={cal.carreras} atletas={cal.atletas} grupos={cal.grupos} hoy={hoy} preparar={preparar} />
      )}
    </div>
  );
}
