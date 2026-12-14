/**
 * LA TABLA COMPLETA de los productos de nutrición, para el entrenador
 * (`/competiciones/productos`; decisión del dueño, 29-nov): densa, por marca →
 * producto → sabor (`marcasDelCatalogo`, el mismo árbol que los selectores),
 * con NUESTRO dibujo de cada variante (`DibujoDelProducto`), tipo, unidad,
 * hidratos, cafeína, sodio y su origen, si está verificado, la fuente con su
 * fecha y las notas que solo ve él (`discrepancia`). Las inactivas, en gris.
 * Solo lectura y sin textos explicativos (su regla: tabla densa).
 * La monta `app/(app)/competiciones/productos/page.tsx`.
 */
import { DibujoDelProducto } from "@/components/preparacion-carrera/dibujo-del-producto";
import { fmtKm, TIPO_DEL_PRODUCTO, unidadDelProducto } from "@/lib/preparacion-carrera/pintar-tomas";
import type { OrigenDelSodio, ProductoDeNutricion } from "@/lib/preparacion-carrera/productos";
import { colorDeLaVariante, etiquetaDelSabor, marcasDelCatalogo } from "@/lib/preparacion-carrera/productos-variantes";
import { cn } from "@/lib/utils";

const ORIGEN: Record<OrigenDelSodio, string> = { etiqueta: "etiqueta", derivado_de_sal: "de la sal", sin_dato: "—" };

const fecha = (iso: string) => iso.split("-").reverse().join("-");

/** «enervit.com» de la fuente (sin «www.»); la URL entera, si no se puede leer. */
function sitio(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

const cifra = (v: number | null, unidad: string) => (v === null ? "?" : `${fmtKm(v)}${unidad}`);

const th = "px-2 py-1.5 text-left font-medium whitespace-nowrap";
const td = "px-2 py-1 align-middle";
const num = "px-2 py-1 text-right align-middle tabular-nums whitespace-nowrap";

export function TablaDeProductos({ productos }: { productos: readonly ProductoDeNutricion[] }) {
  const marcas = marcasDelCatalogo(productos);
  if (marcas.length === 0) return <p className="text-sm text-muted-foreground">Sin productos.</p>;
  return (
    <div className="overflow-x-auto rounded-md border border-border">
      <table className="w-full min-w-[960px] text-xs" aria-label="Productos de nutrición">
        <thead className="bg-muted/50 text-muted-foreground">
          <tr>
            <th scope="col" className={th}>Marca</th>
            <th scope="col" className={th}>Producto</th>
            <th scope="col" className="w-8 px-1 py-1.5">
              <span className="sr-only">Dibujo</span>
            </th>
            <th scope="col" className={th}>Sabor</th>
            <th scope="col" className={th}>Tipo</th>
            <th scope="col" className={cn(th, "text-right")}>Unidad</th>
            <th scope="col" className={cn(th, "text-right")}>Hidratos</th>
            <th scope="col" className={cn(th, "text-right")}>Cafeína</th>
            <th scope="col" className={cn(th, "text-right")}>Sodio</th>
            <th scope="col" className={th}>Origen</th>
            <th scope="col" className={th}>Verificado</th>
            <th scope="col" className={th}>Fuente</th>
            <th scope="col" className={th}>Notas</th>
          </tr>
        </thead>
        <tbody>
          {marcas.flatMap((m) => {
            const filasDeLaMarca = m.productos.reduce((n, p) => n + p.variantes.length, 0);
            return m.productos.flatMap((p, ip) =>
              p.variantes.map((v: ProductoDeNutricion, iv) => (
                <tr key={v.id} className={cn("border-t border-border", ip === 0 && iv === 0 ? "border-t-foreground/20" : null, v.activo ? null : "text-muted-foreground opacity-60")}>
                  {ip === 0 && iv === 0 ? (
                    <th scope="rowgroup" rowSpan={filasDeLaMarca} className={cn(td, "align-top font-semibold text-foreground")}>
                      {m.marca}
                    </th>
                  ) : null}
                  {iv === 0 ? (
                    <td rowSpan={p.variantes.length} className={cn(td, "min-w-36 align-top font-medium text-foreground")}>
                      {p.producto}
                    </td>
                  ) : null}
                  <td className="px-1 py-0.5 align-middle">
                    <DibujoDelProducto tipo={v.tipo} color={colorDeLaVariante(v)} tamano={22} />
                  </td>
                  <td className={td}>{etiquetaDelSabor(v) ?? "—"}</td>
                  <td className={td}>{TIPO_DEL_PRODUCTO[v.tipo]}</td>
                  <td className={num}>{unidadDelProducto(v) ?? "?"}</td>
                  <td className={num}>{cifra(v.hidratos_g, " g")}</td>
                  <td className={num}>{v.cafeina_mg === 0 ? "—" : cifra(v.cafeina_mg, " mg")}</td>
                  <td className={num}>{cifra(v.sodio_mg, " mg")}</td>
                  <td className={cn(td, "whitespace-nowrap")}>{ORIGEN[v.sodio_origen]}</td>
                  <td className={cn(td, "whitespace-nowrap")}>
                    {v.verificado ? "✓" : <span className="text-amber-700 dark:text-amber-400">sin verificar</span>}
                    {v.activo ? null : " · inactivo"}
                  </td>
                  {/* Con el dedo, 8 px más de alto: con filas de 41 px el área de 44 del
                      enlace de la fila de abajo pisaba la de arriba (QA 14-dic #12). */}
                  <td className={cn(td, "whitespace-nowrap pointer-coarse:py-2")}>
                    <a href={v.fuente_url} target="_blank" rel="noreferrer noopener" className="touch-target underline underline-offset-2 foco">
                      {sitio(v.fuente_url)}
                    </a>
                    <span className="block text-muted-foreground">
                      {v.fuente_tipo ? `${v.fuente_tipo} · ` : ""}
                      <span className="tabular-nums">{fecha(v.verificado_at)}</span>
                    </span>
                  </td>
                  <td className={cn(td, "min-w-48 text-amber-700 dark:text-amber-400")}>{v.discrepancia ?? ""}</td>
                </tr>
              )),
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
