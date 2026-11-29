import { CabeceraDeCompeticiones } from "@/components/competiciones/cabecera";
import { TablaDeProductos } from "@/components/competiciones/tabla-de-productos";
import { requireCoachPage } from "@/lib/auth";
import { leerTablaDeProductos } from "@/lib/preparacion-carrera/motor/queries";
import { createClient } from "@/lib/supabase/server";

/**
 * `/competiciones/productos` — LA TABLA COMPLETA de los productos de
 * nutrición (decisión del dueño, 29-nov): por marca → producto → sabor, con
 * todas sus cifras, su fuente y las notas del entrenador. Solo lectura: el
 * catálogo lo carga `scripts/catalogo/productos-nutricion.ts`. Sin la tabla
 * en la base, una línea y nada más.
 */
export default async function ProductosPage() {
  await requireCoachPage();
  const r = await leerTablaDeProductos(await createClient());
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col px-4 py-6 sm:px-6">
      <CabeceraDeCompeticiones actual="productos" />
      {!r.ok ? (
        <p role="alert" className="text-sm text-muted-foreground">
          {r.sinActivar ? "Falta activar los productos en la base." : "No se pudieron leer los productos."}
        </p>
      ) : (
        <TablaDeProductos productos={r.datos} />
      )}
    </div>
  );
}
