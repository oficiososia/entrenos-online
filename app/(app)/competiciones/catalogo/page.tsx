import { CabeceraDeCompeticiones } from "@/components/competiciones/cabecera";
import { CatalogoTabla } from "@/components/competiciones/catalogo";
import { requireCoachPage } from "@/lib/auth";
import { todayIso } from "@/lib/periodization/utils";
import { leerCatalogo } from "@/lib/preparacion-carrera/catalogo-queries";
import { sumarDias } from "@/lib/preparacion-carrera/reglas";
import { createClient } from "@/lib/supabase/server";

/**
 * `/competiciones/catalogo` — EL CATÁLOGO COMÚN de carreras (MOTOR-UNICO.md
 * §10): las fichas de hace un mes en adelante, por fecha, y detrás las
 * ediciones que aún no tienen fecha (Valencia 2027). Cada una abre su
 * ficha (`/competiciones/catalogo/[id]`), desde donde se lanza un informe.
 */
export default async function CatalogoPage() {
  await requireCoachPage();
  const hoy = todayIso();
  const desde = sumarDias(hoy, -31);
  // Sin `desde` en la consulta: dejaría fuera las ediciones sin fecha (va por fecha, las nulas al final).
  const r = await leerCatalogo(await createClient());
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col px-4 py-6 sm:px-6">
      <CabeceraDeCompeticiones actual="catalogo" />
      {!r.ok ? (
        <p role="alert" className="text-sm text-muted-foreground">
          {r.sinActivar ? "Falta activar el catálogo en la base." : "No se pudo leer el catálogo."}
        </p>
      ) : (
        <CatalogoTabla
          hoy={hoy}
          filas={r.datos
            .filter((c) => c.fecha === null || c.fecha >= desde)
            .map((c) => ({
              id: c.id,
              nombre: c.nombre,
              edicion: c.edicion,
              fecha: c.fecha,
              ciudad: c.ciudad,
              deporte: c.deporte,
              distancia: c.distancia_oficial ?? c.distancia,
              confirmada: c.fecha_estado.startsWith("confirmada"),
            }))}
        />
      )}
    </div>
  );
}
