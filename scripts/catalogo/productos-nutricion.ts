/**
 * scripts/catalogo/productos-nutricion.ts — CARGA los productos de nutrición de
 * la investigación del 29-nov-2026 en el catálogo común `productos_nutricion`
 * (migración 20261129120000) y enlaza lo que da cada carrera
 * (`carreras_catalogo.avituallamientos.productos_ref`, NUTRICION-TOMAS.md §1.2).
 *
 * LA PIEZA QUE CONVIERTE: `lib/preparacion-carrera/productos-desde-json.ts`
 * (pura, probada contra los dos ficheros reales). Aquí solo hay leer, comparar
 * con lo que ya hay y escribir.
 *
 * Ficheros (por defecto, los del repo; `--productos=` y `--carreras=` cambian la ruta):
 *   · docs/specs/preparar-carrera/datos/productos-2026-11.json — los productos
 *     de la investigación, en el formato NUEVO (una entrada por VARIANTE:
 *     marca, producto, sabor, sabores…; migración 20261129160000) o en el de
 *     ANTES (nombre con el sabor dentro). Los dos los lee
 *     `productosDesdeJson`; `imagen_url` se ignora (ni se guarda ni se
 *     enseña). El color de cada sabor sale de la tabla de
 *     `productos-variantes.ts`;
 *   · docs/specs/preparar-carrera/datos/valencia-2026-productos.json — por
 *     ficha (clave + edición): qué da cada puesto (`da`), el texto oficial, el
 *     producto (o null), la certeza (`confirmado` | `probable`) y los km de la
 *     investigación (solo para comprobar la ficha: no se guardan).
 *
 * LA CLAVE ES ESTABLE: una entrada sin `clave` que es la misma que una fila
 * de la base (marca + nombre, o producto + sabor) se queda con la clave de la
 * base (`reconciliarClaves`), y se enseña.
 *
 * Sin la migración 20261129160000 (las variantes) se puede pasar en seco; con
 * `--apply` se para (las columnas nuevas no existirían).
 *
 * IDEMPOTENTE: `upsert` por `clave`. Un producto igual no se toca; uno que
 * cambia se actualiza con lo del fichero (sin `activo`). No borra nada. Lo
 * único que toca `activo` es una entrada `{ clave, retirar: motivo }` del
 * fichero: esa fila pasa a `activo = false` (nunca al revés: reactivar es
 * del entrenador). Las versiones de los informes guardan su copia. Un puesto cuyos km no coinciden con los de la
 * ficha, o que la ficha no tiene, se INFORMA y no se toca; el `productos_ref`
 * de otros `da` se conserva.
 *
 * Credenciales (del entorno, nunca se imprimen): `NEXT_PUBLIC_SUPABASE_URL` y
 * `SUPABASE_SERVICE_ROLE_KEY`, como los demás scripts del catálogo.
 *
 * USO (por defecto NO escribe: lee, compara y enseña nuevos / cambian / iguales):
 *   npm run catalogo:productos-nutricion
 *   npm run catalogo:productos-nutricion -- --sin-base     (solo valida los ficheros)
 *   npm run catalogo:productos-nutricion -- --productos=<ruta.json> --carreras=<ruta.json>
 *   npm run catalogo:productos-nutricion -- --apply        (escribe; revisa antes la pasada en seco)
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { entradaDelCatalogoDeFila, TABLAS_PREPARAR } from "@/lib/preparacion-carrera/modelo";
import { TABLA_DE_PRODUCTOS } from "@/lib/preparacion-carrera/productos";
import {
  carrerasDesdeJson,
  productosDesdeJson,
  productosRefDeLaFicha,
  reconciliarClaves,
  type FilaDeProducto,
  type ProductoExistente,
  type ProductosDeUnaCarrera,
} from "@/lib/preparacion-carrera/productos-desde-json";

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const APPLY = process.argv.includes("--apply");
const SIN_BASE = process.argv.includes("--sin-base");
const DATOS = path.resolve(process.cwd(), "docs/specs/preparar-carrera/datos");
const F_PRODUCTOS = path.resolve(arg("productos") ?? path.join(DATOS, "productos-2026-11.json"));
const F_CARRERAS = path.resolve(arg("carreras") ?? path.join(DATOS, "valencia-2026-productos.json"));

const COLUMNAS: readonly (keyof FilaDeProducto)[] = [
  "marca", "nombre", "tipo", "unidad_ml", "unidad_g", "hidratos_g", "cafeina_mg", "sodio_mg", "sodio_origen",
  "verificado", "discrepancia", "fuente_url", "fuente_tipo", "verificado_at", "producto", "sabor", "sabores", "color",
];

/** JSON estable (claves ordenadas) para comparar contenido. */
function estable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(estable).join(",")}]`;
  if (v !== null && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${estable(o[k])}`).join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}

/** Qué columnas cambian entre la fila del fichero y la de la base (los numeric llegan como texto; la fecha, como fecha). */
function columnasQueCambian(nueva: FilaDeProducto, existente: Record<string, unknown>): string[] {
  return COLUMNAS.filter((c) => {
    const a = nueva[c];
    let b = existente[c];
    if (typeof a === "number" && typeof b === "string") b = Number(b);
    if (c === "verificado_at" && typeof b === "string") b = b.slice(0, 10);
    return estable(a) !== estable(b);
  });
}

function leer(ruta: string): unknown {
  return JSON.parse(readFileSync(ruta, "utf8"));
}

interface FichaLeida {
  id: string;
  clave: string;
  edicion: number;
  avituallamientos: ReturnType<typeof entradaDelCatalogoDeFila>["avituallamientos"];
}

async function leerFichas(sb: SupabaseClient, carreras: ProductosDeUnaCarrera[]): Promise<Map<string, FichaLeida>> {
  const fuera = new Map<string, FichaLeida>();
  for (const c of carreras) {
    const { data, error } = await sb
      .from(TABLAS_PREPARAR.catalogo)
      .select("id, clave, edicion, nombre, avituallamientos")
      .eq("clave", c.clave)
      .eq("edicion", c.edicion)
      .maybeSingle();
    if (error) throw new Error(`No se ha podido leer la ficha ${c.clave} ${c.edicion}: ${error.code} ${error.message}`);
    if (data) {
      const e = entradaDelCatalogoDeFila(data as Record<string, unknown>);
      fuera.set(`${c.clave}|${c.edicion}`, { id: e.id, clave: e.clave, edicion: e.edicion, avituallamientos: e.avituallamientos });
    }
  }
  return fuera;
}

/** Todo el catálogo de productos (son unas decenas; PostgREST corta en 1.000). `null` si la tabla no existe. */
async function idsPorClave(sb: SupabaseClient): Promise<{ ids: Map<string, string>; filas: Map<string, Record<string, unknown>> } | null> {
  const { data, error } = await sb.from(TABLA_DE_PRODUCTOS).select("*").limit(1000);
  if (error) {
    // La tabla no existe: la migración 20261129120000 aún no está aplicada.
    if (error.code === "42P01" || error.code === "PGRST205") return null;
    throw new Error(`No se ha podido leer ${TABLA_DE_PRODUCTOS}: ${error.code} ${error.message}`);
  }
  const filas = new Map((data ?? []).map((f) => [String(f.clave), f as Record<string, unknown>]));
  return { ids: new Map([...filas].map(([k, f]) => [k, String(f.id)])), filas };
}

/** Lo que quedaría en cada ficha; con `escribir`, lo escribe (solo lo que cambia). */
async function enlazarCarreras(
  sb: SupabaseClient,
  carreras: ProductosDeUnaCarrera[],
  ids: ReadonlyMap<string, string>,
  escribir: boolean,
): Promise<number> {
  const fichas = await leerFichas(sb, carreras);
  let escritas = 0;
  for (const c of carreras) {
    const ficha = fichas.get(`${c.clave}|${c.edicion}`);
    console.log(`\n· ${c.clave} ${c.edicion}`);
    if (!ficha) {
      console.log(`    ! no hay ficha ${c.clave} de ${c.edicion} en el catálogo: no se toca nada`);
      continue;
    }
    const r = productosRefDeLaFicha(c, ficha.avituallamientos, ids);
    for (const a of r.avisos) console.log(`    ! ${a}`);
    const antes = ficha.avituallamientos?.productos_ref ?? [];
    if (r.escritos.length === 0 || estable(antes) === estable(r.productos_ref)) {
      console.log(`    = productos_ref sin cambios (${antes.length})`);
      continue;
    }
    for (const p of r.productos_ref.filter((x) => r.escritos.includes(x.da))) {
      console.log(`    ~ «${p.da}»: «${p.texto_oficial}» → ${p.producto_id ?? "(la organización no dice cuál)"} · ${p.certeza} · cafeína ${p.cafeina ?? "?"}`);
    }
    if (!escribir) continue;
    if (!ficha.avituallamientos) continue;
    const { error } = await sb
      .from(TABLAS_PREPARAR.catalogo)
      .update({ avituallamientos: { ...ficha.avituallamientos, productos_ref: r.productos_ref } })
      .eq("id", ficha.id);
    if (error) throw new Error(`Falló la ficha ${c.clave} ${c.edicion}: ${error.code} ${error.message}`);
    escritas++;
  }
  return escritas;
}

async function main(): Promise<void> {
  const p = productosDesdeJson(leer(F_PRODUCTOS));
  const c = carrerasDesdeJson(leer(F_CARRERAS));
  const errores = [...p.errores.map((e) => `${path.basename(F_PRODUCTOS)} ${e}`), ...c.errores.map((e) => `${path.basename(F_CARRERAS)} ${e}`)];
  if (errores.length > 0) {
    for (const e of errores) console.error(`✗ ${e}`);
    console.error(`\n${errores.length} error(es): no se importa nada. Arregla el fichero y vuelve a pasarlo.`);
    process.exit(1);
  }
  const verificados = p.filas.filter((f) => f.verificado).length;
  console.log(`· ${path.basename(F_PRODUCTOS)}: ${p.filas.length} productos (${verificados} verificados) · ${p.descartados.length} descartados`);
  for (const d of p.descartados) console.log(`    ! descartado #${d.n} ${d.nombre}: ${d.motivo}`);
  for (const r of p.retirados) console.log(`    - a retirar #${r.n} ${r.clave}: ${r.motivo}`);
  console.log(`· ${path.basename(F_CARRERAS)}: ${c.carreras.length} fichas, ${c.carreras.reduce((n, x) => n + x.productos.length, 0)} puestos con producto`);
  if (SIN_BASE) {
    console.log("\n(--sin-base: no se ha mirado la base)");
    return;
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  const sb = createClient(url, key, { auth: { persistSession: false } });

  const leidos = await idsPorClave(sb);
  if (!leidos) {
    console.log(`\n! La tabla ${TABLA_DE_PRODUCTOS} aún no existe (migración 20261129120000 sin aplicar): los ${p.filas.length} productos serían NUEVOS.`);
    if (APPLY) throw new Error("No se puede escribir sin la migración 20261129120000.");
  } else {
    const sonda = await sb.from(TABLA_DE_PRODUCTOS).select("producto, sabor, sabores, color").limit(1);
    if (sonda.error) {
      console.log(`\n! Sin las columnas de las variantes (migración 20261129160000 sin aplicar): producto, sabor, sabores y color saldrían como «cambian».`);
      if (APPLY) throw new Error("No se puede escribir sin la migración 20261129160000.");
    }
  }
  const existentes = leidos?.filas ?? new Map<string, Record<string, unknown>>();
  const reconciliadas = reconciliarClaves(
    p,
    [...existentes.values()].map((e): ProductoExistente => ({
      clave: String(e.clave),
      marca: String(e.marca ?? ""),
      nombre: String(e.nombre ?? ""),
      producto: typeof e.producto === "string" ? e.producto : null,
      sabor: typeof e.sabor === "string" ? e.sabor : null,
    })),
  );
  for (const c of reconciliadas.cambiadas) console.log(`  = clave «${c.de}» → «${c.a}» (la que ya tiene en la base)`);
  for (const a of reconciliadas.avisos) console.log(`  ! ${a}`);
  const nuevos: FilaDeProducto[] = [];
  const cambian: Array<{ fila: FilaDeProducto; columnas: string[]; antes: Record<string, unknown> }> = [];
  let iguales = 0;
  for (const f of reconciliadas.filas) {
    const e = existentes.get(f.clave);
    if (!e) nuevos.push(f);
    else {
      const columnas = columnasQueCambian(f, e);
      if (columnas.length > 0) cambian.push({ fila: f, columnas, antes: e });
      else iguales++;
    }
  }
  console.log(`\nProductos: ${nuevos.length} nuevos · ${cambian.length} cambian · ${iguales} iguales`);
  for (const f of nuevos) {
    const cifras = `${f.hidratos_g ?? "?"} g · ${f.cafeina_mg ?? "?"} mg cafeína · ${f.sodio_mg ?? "?"} mg sodio${f.sodio_origen === "derivado_de_sal" ? " (de la sal)" : ""}`;
    console.log(`  + ${f.verificado ? "✓" : " "} ${f.clave}  ${f.marca} · ${f.producto ?? f.nombre}${f.producto && f.sabor ? ` · ${f.sabor}` : ""}${f.sabores.length > 1 ? ` [${f.sabores.join(", ")}]` : ""} · ${f.color} · ${f.unidad_ml ? `${f.unidad_ml} ml` : `${f.unidad_g} g`} · ${cifras}${f.discrepancia ? " · ⚠" : ""}`);
  }
  // Las cifras y lo corto, con lo de antes → lo de ahora; lo largo (fuente, discrepancia, nombre), solo el nombre de la columna.
  const LARGAS = new Set(["fuente_url", "discrepancia", "nombre"]);
  const valor = (v: unknown) => (v === null || v === undefined ? "∅" : Array.isArray(v) ? `[${v.join(", ")}]` : String(v));
  for (const x of cambian) {
    const detalle = x.columnas.map((c) => (LARGAS.has(c) ? c : `${c} ${valor(x.antes[c])} → ${valor(x.fila[c as keyof FilaDeProducto])}`));
    console.log(`  ~ ${x.fila.clave}: ${detalle.join(" · ")}`);
  }
  // Las que el fichero manda retirar: solo las que están en la base y siguen activas.
  const retirar = p.retirados.filter((r) => existentes.get(r.clave)?.activo === true);
  for (const r of p.retirados) {
    const e = existentes.get(r.clave);
    console.log(`  ${!e ? "! no está en la base:" : e.activo === true ? "- se desactiva:" : "= ya inactiva:"} ${r.clave}`);
  }

  // En seco, los productos nuevos se enlazan con un marcador (su id saldrá del alta).
  const ids = new Map(leidos?.ids ?? []);
  if (!APPLY) for (const f of nuevos) if (!ids.has(f.clave)) ids.set(f.clave, `(id de ${f.clave} tras el alta)`);

  if (!APPLY) {
    await enlazarCarreras(sb, c.carreras, ids, false);
    console.log(`\nEN SECO: no se ha escrito nada. Para escribir: -- --apply`);
    return;
  }

  const escribir = [...nuevos, ...cambian.map((x) => x.fila)];
  if (escribir.length > 0) {
    const r = await sb.from(TABLA_DE_PRODUCTOS).upsert(escribir, { onConflict: "clave" });
    if (r.error) throw new Error(`Falló el alta de productos: ${r.error.code} ${r.error.message}`);
  }
  console.log(`\nEscritos ${escribir.length} productos (${nuevos.length} nuevos, ${cambian.length} actualizados).`);
  if (retirar.length > 0) {
    const r = await sb.from(TABLA_DE_PRODUCTOS).update({ activo: false }).in("clave", retirar.map((x) => x.clave)).eq("activo", true).select("clave");
    if (r.error) throw new Error(`Falló la retirada: ${r.error.code} ${r.error.message}`);
    console.log(`Desactivados ${r.data?.length ?? 0} productos: ${(r.data ?? []).map((x) => x.clave).join(", ")}.`);
  }
  const releidos = await idsPorClave(sb);
  const fichas = await enlazarCarreras(sb, c.carreras, releidos?.ids ?? new Map(), true);
  console.log(`\nEscritas ${fichas} fichas del catálogo (productos_ref).`);
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
