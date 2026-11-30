"use client";

/**
 * LO QUE VA A TOMAR EN CARRERA, para el entrenador (NUTRICION-TOMAS.md §4 y
 * §5): el selector de la respuesta `productos` (hasta 6, del catálogo
 * `productos_nutricion` o escritos de su envase) y las dos respuestas de la
 * cafeína (`cafeina_quiere`, `cafeina_probada`). El MISMO selector en
 * «Lanzar» (`lanzar.tsx`) y en la revisión (`revision.tsx`, «✎ resp» de
 * Tomas y Cafeína, que enmiendan `respuesta.productos` / `respuesta.cafeina_*`
 * y abren otra versión).
 *
 * Del catálogo se elige por MARCA → PRODUCTO → SABOR (decisión del dueño,
 * 29-nov; `marcasDelCatalogo` de `lib/preparacion-carrera/productos-variantes.ts`,
 * el mismo árbol que el selector de Nexo): el sabor solo se pregunta si el
 * producto tiene más de una variante con cifras distintas. Tras elegir uno,
 * se queda en SU marca (`marcaTrasElegir`; «‹ Elegir otra marca» vuelve). Buscar es el
 * atajo (`variantesQueCasan`). Cada producto lleva NUESTRO dibujo
 * (`DibujoDelProducto`, por tipo y en el color del sabor; nunca la foto de la
 * marca). Se elige cualquiera activo: el «sin verificar» se marca y NO
 * cuenta en las tomas (`tomas.ts`); «Escribir sus cifras» lo convierte en
 * una entrada libre con su nombre ya puesto (las cifras del envase son las
 * que cuentan). Las marcas del entrenador (⚠: sin verificar, sodio derivado
 * de la sal, la discrepancia entre fuentes) las ve solo él: este componente
 * no va nunca a la persona. La forma y los límites son los de `productos.ts`
 * (`validarProductosElegidos`, el mismo que la base). iPad sin hover: todo
 * son toques de 44 px.
 */

import * as React from "react";

import { OptionButton } from "@/components/athletes/athlete-fields";
import { DibujoDelProducto } from "@/components/preparacion-carrera/dibujo-del-producto";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fmtKm, TIPO_DEL_PRODUCTO, unidadDelProducto } from "@/lib/preparacion-carrera/pintar-tomas";
import {
  esDelCatalogo,
  LIMITES_DEL_PRODUCTO,
  MAX_NOMBRE_LIBRE,
  MAX_PRODUCTOS_ELEGIDOS,
  NOMBRE_LIBRE,
  nombreConDatoDeSalud,
  nombreLibreValido,
  TIPOS_DE_PRODUCTO,
  validarProductosElegidos,
  type ProductoDeNutricion,
  type ProductoElegido,
  type ProductoLibre,
  type TipoDeProducto,
} from "@/lib/preparacion-carrera/productos";
import {
  cifrasCortas,
  COLOR_NEUTRO,
  colorDeLaVariante,
  etiquetaDelSabor,
  marcaTrasElegir,
  marcasDelCatalogo,
  nombreDeLaVariante,
  textoDeLosSabores,
  variantesQueCasan,
  type ProductoDeLaMarca,
} from "@/lib/preparacion-carrera/productos-variantes";

/* ── Lo puro (con sus pruebas) ───────────────────────────────────────────── */

/** Lo que se teclea de una entrada libre (texto tal cual). */
export interface CamposDelLibre {
  tipo: TipoDeProducto;
  nombre: string;
  hidratos: string;
  cafeina: string;
  sodio: string;
}

export const LIBRE_VACIO: CamposDelLibre = { tipo: "gel", nombre: "", hidratos: "", cafeina: "", sodio: "" };

const decimal = (s: string): number | null => {
  const t = s.trim().replace(",", ".");
  return /^\d{1,3}(\.\d)?$/.test(t) ? Number(t) : null;
};
const entero = (s: string): number | null => (/^\d{1,4}$/.test(s.trim()) ? Number(s.trim()) : null);

/** Los campos → una entrada libre válida (`validarProductosElegidos`), o el texto de lo que no vale. */
export function libreDeLosCampos(c: CamposDelLibre): { ok: true; libre: ProductoLibre } | { ok: false; error: string } {
  const nombre = c.nombre.trim().replace(/\s+/g, " ");
  if (nombre && !nombreLibreValido(nombre)) return { ok: false, error: `Nombre: hasta ${MAX_NOMBRE_LIBRE} letras y cifras, sin correo, enlace ni teléfono.` };
  // Art. 9 RGPD (VALIDACION-DATOS §5): nada de salud ni de dieta en el nombre (la base tampoco lo guarda).
  if (nombre && nombreConDatoDeSalud(nombre)) return { ok: false, error: "Nombre: sin datos de salud ni de dieta (gluten, lactosa, vegano…)." };
  const [hMin, hMax] = LIMITES_DEL_PRODUCTO.hidratos_g;
  const hidratos = decimal(c.hidratos);
  if (hidratos === null || hidratos < hMin || hidratos > hMax) return { ok: false, error: `Hidratos por unidad: de ${hMin} a ${hMax} g.` };
  const [cMin, cMax] = LIMITES_DEL_PRODUCTO.cafeina_mg;
  const cafeina = c.cafeina.trim() === "" ? null : entero(c.cafeina);
  if (c.cafeina.trim() !== "" && (cafeina === null || cafeina < cMin || cafeina > cMax)) return { ok: false, error: `Cafeína por unidad: de ${cMin} a ${cMax} mg.` };
  const [sMin, sMax] = LIMITES_DEL_PRODUCTO.sodio_mg;
  const sodio = c.sodio.trim() === "" ? null : entero(c.sodio);
  if (c.sodio.trim() !== "" && (sodio === null || sodio < sMin || sodio > sMax)) return { ok: false, error: `Sodio por unidad: de ${sMin} a ${sMax} mg.` };
  const libre: ProductoLibre = { tipo: c.tipo, nombre: nombre || null, hidratos_g: hidratos, cafeina_mg: cafeina, sodio_mg: sodio };
  return validarProductosElegidos([{ libre }]) ? { ok: true, libre } : { ok: false, error: "Ese producto no vale." };
}

/**
 * Uno del catálogo sin verificar → los campos de una entrada libre con su
 * nombre puesto (solo los caracteres que admite el nombre libre, hasta 40) y
 * sin cifras: las escribe quien tiene el envase delante.
 */
export function camposDesdeElCatalogo(p: Pick<ProductoDeNutricion, "tipo" | "nombre" | "marca">): CamposDelLibre {
  const limpio = (s: string) =>
    [...s]
      .filter((ch) => NOMBRE_LIBRE.test(ch))
      .join("")
      .replace(/\s+/g, " ")
      .trim();
  const conMarca = limpio(`${p.nombre} ${p.marca}`);
  const nombre = (conMarca.length <= MAX_NOMBRE_LIBRE ? conMarca : limpio(p.nombre).slice(0, MAX_NOMBRE_LIBRE)).trim();
  return { ...LIBRE_VACIO, tipo: p.tipo, nombre: nombreLibreValido(nombre) && !nombreConDatoDeSalud(nombre) ? nombre : "" };
}

/** ¿Son la misma lista? (para la marca «del atleta»). */
export const mismosProductos = (a: readonly ProductoElegido[] | null | undefined, b: readonly ProductoElegido[] | null | undefined): boolean =>
  JSON.stringify(a ?? []) === JSON.stringify(b ?? []);

/* ── Un producto elegido, en su fila ─────────────────────────────────────── */

const cifra = (v: number | null, unidad: string) => (v === null ? "?" : `${fmtKm(v)} ${unidad}`);

function FilaDelElegido({
  elegido,
  catalogo,
  conAvisos,
  disabled,
  quitar,
  escribirCifras,
}: {
  elegido: ProductoElegido;
  catalogo: readonly ProductoDeNutricion[];
  conAvisos: boolean;
  disabled: boolean;
  quitar: () => void;
  escribirCifras: (p: ProductoDeNutricion) => void;
}) {
  const del = esDelCatalogo(elegido) ? (catalogo.find((c) => c.id.toLowerCase() === elegido.ref.toLowerCase()) ?? null) : null;
  const libre = esDelCatalogo(elegido) ? null : elegido.libre;
  const nombre = del ? nombreDeLaVariante(del) : libre ? (libre.nombre ?? `${TIPO_DEL_PRODUCTO[libre.tipo]} sin nombre`) : "No está en el catálogo";
  const unidad = del ? unidadDelProducto(del) : null;
  // El sabor va en el nombre; los que comparten la fila («sabores: naranja, limón»), debajo.
  const sabores = del && !del.sabor && (del.sabores?.length ?? 0) > 1 ? textoDeLosSabores(del) : null;
  const tipo = del?.tipo ?? libre?.tipo ?? "gel";
  const hidratos = del ? (del.verificado ? del.hidratos_g : null) : (libre?.hidratos_g ?? null);
  const cafeina = del ? (del.verificado ? del.cafeina_mg : null) : (libre?.cafeina_mg ?? null);
  const sodio = del ? (del.verificado ? del.sodio_mg : null) : (libre?.sodio_mg ?? null);
  const derivado = !!del && del.verificado && del.sodio_origen === "derivado_de_sal" && del.sodio_mg !== null;
  return (
    <tr className="border-t border-border align-middle first:border-t-0">
      <td className="w-10 py-1.5 pl-2">
        <DibujoDelProducto tipo={tipo} color={del ? colorDeLaVariante(del) : COLOR_NEUTRO} tamano={32} />
      </td>
      <td className="px-2 py-1.5">
        <span className="font-medium text-foreground">{nombre}</span>
        <span className="block text-xs text-muted-foreground">
          {libre ? "escrito de su envase · " : ""}
          {TIPO_DEL_PRODUCTO[tipo]}
          {unidad ? ` · ${unidad}` : ""}
          {sabores ? ` · ${sabores}` : ""}
        </span>
        {del && !del.verificado ? (
          <span className="mt-1 flex flex-wrap items-center gap-1.5">
            <Badge variant="outline" className="border-amber-500/60 text-amber-700 dark:text-amber-400">
              sin verificar · no cuenta
            </Badge>
            <Button variant="outline" size="sm" className="min-h-11" disabled={disabled} onClick={() => escribirCifras(del)}>
              Escribir sus cifras
            </Button>
          </span>
        ) : null}
        {conAvisos && del ? (
          <span className="mt-1 flex flex-wrap gap-1">
            {derivado ? <Badge variant="outline">⚠ sodio calculado de la sal</Badge> : null}
            {del.discrepancia ? <span className="block w-full text-xs text-amber-700 dark:text-amber-400">⚠ {del.discrepancia}</span> : null}
          </span>
        ) : null}
      </td>
      <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{cifra(hidratos, "g")}</td>
      <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{cafeina === 0 ? "—" : cifra(cafeina, "mg")}</td>
      <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{derivado ? `≈ ${fmtKm(sodio!)} mg` : cifra(sodio, "mg")}</td>
      <td className="px-1 py-1 text-right">
        <Button variant="ghost" size="lg" className="min-h-11 min-w-11" disabled={disabled} onClick={quitar} aria-label={`Quitar ${nombre}`}>
          ✕
        </Button>
      </td>
    </tr>
  );
}

/* ── Elegir del catálogo: marca → producto → sabor ───────────────────────── */

const toque = "flex min-h-11 w-full items-center gap-3 rounded-md border border-border bg-background px-2.5 py-2 text-left text-sm foco hover:bg-muted/60 disabled:opacity-50";

/** Lo que se lee de una variante en una lista: tipo · unidad · cifras, o «sin verificar». */
function DetalleDeLaVariante({ p, conSabores = true }: { p: ProductoDeNutricion; conSabores?: boolean }) {
  const unidad = unidadDelProducto(p);
  const sabores = conSabores && !p.sabor && (p.sabores?.length ?? 0) > 1 ? textoDeLosSabores(p) : null;
  return (
    <span className="block text-xs text-muted-foreground">
      {TIPO_DEL_PRODUCTO[p.tipo]}
      {unidad ? ` · ${unidad}` : ""} · <span className="tabular-nums">{cifrasCortas(p)}</span>
      {sabores ? ` · ${sabores}` : ""}
      {p.verificado ? null : <span className="text-amber-700 dark:text-amber-400"> · sin verificar · no cuenta</span>}
    </span>
  );
}

function ElegirDelCatalogo({
  catalogo,
  elegidos,
  disabled,
  elegir,
}: {
  catalogo: readonly ProductoDeNutricion[];
  elegidos: ReadonlySet<string>;
  disabled: boolean;
  elegir: (p: ProductoDeNutricion) => void;
}) {
  const [busca, setBusca] = React.useState("");
  const [marca, setMarca] = React.useState<string | null>(null);
  const [producto, setProducto] = React.useState<string | null>(null);
  const arbol = React.useMemo(() => marcasDelCatalogo(catalogo), [catalogo]);
  const deLaMarca = arbol.find((m) => m.marca === marca) ?? null;
  const elProducto = deLaMarca?.productos.find((p) => p.clave === producto) ?? null;
  const libre = (p: ProductoDeNutricion) => !elegidos.has(p.id.toLowerCase());
  // Tras elegir, en su marca (el segundo gel de la misma, sin volver a abrirla); en las marcas si ya no queda nada de ella.
  const tomar = (p: ProductoDeNutricion) => {
    elegir(p);
    setBusca("");
    setMarca(marcaTrasElegir(arbol, elegidos, p));
    setProducto(null);
  };
  const tocarProducto = (p: ProductoDeLaMarca) => (p.preguntarSabor ? setProducto(p.clave) : tomar(p.unica));
  const casan = busca.trim() ? variantesQueCasan(catalogo, busca).filter(libre) : [];

  return (
    <div className="flex flex-col gap-2">
      <Input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar marca, producto o sabor…" disabled={disabled} className="h-11" autoComplete="off" aria-label="Buscar en el catálogo" />

      {busca.trim() ? (
        <ul aria-label="Lo que casa" className="flex max-h-72 flex-col gap-1 overflow-y-auto">
          {casan.length === 0 ? (
            <li className="px-1 py-2 text-sm text-muted-foreground">Nada.</li>
          ) : (
            casan.map((p) => (
              <li key={p.id}>
                <button type="button" disabled={disabled} onClick={() => tomar(p)} className={toque}>
                  <DibujoDelProducto tipo={p.tipo} color={colorDeLaVariante(p)} tamano={32} />
                  <span className="min-w-0">
                    <span className="font-medium text-foreground">{nombreDeLaVariante(p)}</span>
                    <DetalleDeLaVariante p={p} />
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      ) : (
        <>
          {marca ? (
            <nav aria-label="Dónde estás" className="flex flex-wrap items-center gap-1 text-sm">
              <Button variant="ghost" size="lg" className="min-h-11" disabled={disabled} onClick={() => {
                  setMarca(null);
                  setProducto(null);
                }}>
                ‹ Elegir otra marca
              </Button>
              {elProducto ? (
                <Button variant="ghost" size="lg" className="min-h-11" disabled={disabled} onClick={() => setProducto(null)}>
                  ‹ {marca}
                </Button>
              ) : null}
              <span className="font-medium text-foreground">{elProducto ? elProducto.producto : marca}</span>
            </nav>
          ) : null}

          {!deLaMarca ? (
            <ul aria-label="Marcas" className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
              {arbol.map((m) => {
                const primero = m.productos[0]!.unica;
                const quedan = m.productos.some((p) => p.variantes.some(libre));
                return (
                  <li key={m.marca}>
                    <button
                      type="button"
                      disabled={disabled || !quedan}
                      onClick={() => setMarca(m.marca)}
                      className="flex h-full min-h-24 w-full flex-col items-center justify-center gap-1 rounded-md border border-border bg-background p-2 text-center text-sm foco hover:bg-muted/60 disabled:opacity-50"
                    >
                      <DibujoDelProducto tipo={primero.tipo} color={colorDeLaVariante(primero)} marca={m.marca} tamano={48} />
                      <span className="font-medium leading-tight text-foreground">{m.marca}</span>
                      <span className="text-xs tabular-nums text-muted-foreground">{m.productos.length}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : !elProducto ? (
            <ul aria-label={`Productos de ${deLaMarca.marca}`} className="grid gap-1 sm:grid-cols-2">
              {deLaMarca.productos.map((p) => (
                <li key={p.clave}>
                  <button type="button" disabled={disabled || !p.variantes.some(libre)} onClick={() => tocarProducto(p)} className={toque}>
                    <DibujoDelProducto tipo={p.tipo} color={colorDeLaVariante(p.unica)} tamano={32} />
                    <span className="min-w-0">
                      <span className="font-medium text-foreground">{p.producto}</span>
                      {p.preguntarSabor ? (
                        <span className="block text-xs text-muted-foreground">
                          {TIPO_DEL_PRODUCTO[p.tipo]} · {p.variantes.length} sabores ›
                        </span>
                      ) : (
                        <DetalleDeLaVariante p={p.unica} />
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <ul aria-label={`Sabores de ${elProducto.producto}`} className="grid gap-1 sm:grid-cols-2">
              {elProducto.variantes.map((v) => (
                <li key={v.id}>
                  <button type="button" disabled={disabled || !libre(v)} onClick={() => tomar(v)} className={toque}>
                    <DibujoDelProducto tipo={v.tipo} color={colorDeLaVariante(v)} tamano={32} />
                    <span className="min-w-0">
                      <span className="font-medium text-foreground">{etiquetaDelSabor(v) ?? v.nombre}</span>
                      <DetalleDeLaVariante p={v} conSabores={false} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

/* ── El selector ─────────────────────────────────────────────────────────── */

export function EditorDeProductos({
  catalogo,
  valor,
  onChange,
  disabled = false,
  conAvisos = true,
}: {
  /** Los activos del catálogo (`leerCatalogoDeProductos`). */
  catalogo: readonly ProductoDeNutricion[];
  valor: readonly ProductoElegido[];
  onChange: (v: ProductoElegido[]) => void;
  disabled?: boolean;
  /** Las marcas ⚠ del entrenador (sodio derivado, discrepancia). */
  conAvisos?: boolean;
}) {
  const [libre, setLibre] = React.useState<CamposDelLibre | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const lleno = valor.length >= MAX_PRODUCTOS_ELEGIDOS;
  const elegidos = new Set(valor.filter(esDelCatalogo).map((x) => x.ref.toLowerCase()));

  const poner = (v: ProductoElegido[]) => {
    setError(null);
    onChange(v);
  };
  const anadirLibre = () => {
    if (!libre) return;
    const r = libreDeLosCampos(libre);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    poner([...valor, { libre: r.libre }]);
    setLibre(null);
  };

  return (
    <div className="flex flex-col gap-2">
      {valor.length > 0 ? (
        <div className="overflow-x-auto rounded-md border border-border">
          <table className="w-full text-sm" aria-label="Productos elegidos">
            <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="w-10 py-1.5 pl-2">
                  <span className="sr-only">Dibujo</span>
                </th>
                <th scope="col" className="px-2 py-1.5 font-medium">Producto</th>
                <th scope="col" className="px-2 py-1.5 text-right font-medium">Hidratos</th>
                <th scope="col" className="px-2 py-1.5 text-right font-medium">Cafeína</th>
                <th scope="col" className="px-2 py-1.5 text-right font-medium">Sodio</th>
                <th scope="col" className="px-1 py-1.5">
                  <span className="sr-only">Quitar</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {valor.map((e, i) => (
                <FilaDelElegido
                  key={esDelCatalogo(e) ? e.ref : `libre-${i}`}
                  elegido={e}
                  catalogo={catalogo}
                  conAvisos={conAvisos}
                  disabled={disabled}
                  quitar={() => poner(valor.filter((_, j) => j !== i))}
                  escribirCifras={(p) => {
                    poner(valor.filter((_, j) => j !== i));
                    setLibre(camposDesdeElCatalogo(p));
                  }}
                />
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {!lleno && libre === null ? (
        <div className="flex flex-col gap-2">
          {catalogo.length > 0 ? <ElegirDelCatalogo catalogo={catalogo} elegidos={elegidos} disabled={disabled} elegir={(p) => poner([...valor, { ref: p.id }])} /> : null}
          <Button variant="outline" size="lg" className="min-h-11 self-start" disabled={disabled} onClick={() => setLibre({ ...LIBRE_VACIO })}>
            + Uno que no está
          </Button>
        </div>
      ) : null}

      {libre !== null ? (
        <fieldset className="flex flex-col gap-2 rounded-md border border-border p-2" aria-label="Uno que no está">
          <div role="radiogroup" aria-label="Tipo" className="flex flex-wrap gap-1.5">
            {TIPOS_DE_PRODUCTO.map((t) => (
              <OptionButton key={t} selected={libre.tipo === t} disabled={disabled} onClick={() => setLibre({ ...libre, tipo: t })}>
                {TIPO_DEL_PRODUCTO[t]}
              </OptionButton>
            ))}
          </div>
          <Input value={libre.nombre} maxLength={MAX_NOMBRE_LIBRE} onChange={(e) => setLibre({ ...libre, nombre: e.target.value })} placeholder="Nombre (opcional)" aria-label="Nombre" disabled={disabled} className="h-11" />
          <div className="flex flex-wrap items-center gap-1.5 text-sm">
            <Input inputMode="decimal" value={libre.hidratos} onChange={(e) => setLibre({ ...libre, hidratos: e.target.value })} aria-label="Hidratos por unidad" disabled={disabled} className="h-11 w-20 text-center tabular-nums" />
            <span className="text-muted-foreground">g hidratos</span>
            <Input inputMode="numeric" value={libre.cafeina} onChange={(e) => setLibre({ ...libre, cafeina: e.target.value })} aria-label="Cafeína por unidad" disabled={disabled} className="h-11 w-20 text-center tabular-nums" />
            <span className="text-muted-foreground">mg cafeína</span>
            <Input inputMode="numeric" value={libre.sodio} onChange={(e) => setLibre({ ...libre, sodio: e.target.value })} aria-label="Sodio por unidad" disabled={disabled} className="h-11 w-20 text-center tabular-nums" />
            <span className="text-muted-foreground">mg sodio · por unidad</span>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" size="lg" className="min-h-11" disabled={disabled} onClick={() => {
                setLibre(null);
                setError(null);
              }}>
              Cancelar
            </Button>
            <Button variant="outline" size="lg" className="min-h-11" disabled={disabled || lleno} onClick={anadirLibre}>
              Añadir
            </Button>
          </div>
        </fieldset>
      ) : null}

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <p className="text-xs tabular-nums text-muted-foreground">
        {valor.length} / {MAX_PRODUCTOS_ELEGIDOS}
      </p>
    </div>
  );
}

/* ── La cafeína: sí/no + ya la ha probado ────────────────────────────────── */

export type SiNo = "si" | "no";

export function ElegirCafeina({
  quiere,
  probada,
  onChange,
  disabled = false,
}: {
  quiere: SiNo | null | undefined;
  probada: SiNo | null | undefined;
  onChange: (v: { cafeina_quiere: SiNo | null; cafeina_probada: SiNo | null }) => void;
  disabled?: boolean;
}) {
  const q = quiere ?? null;
  const p = probada ?? null;
  // «Probada» solo con «Sí»: con «No» (o sin decir) se borra.
  const poner = (nq: SiNo | null, np: SiNo | null) => onChange({ cafeina_quiere: nq, cafeina_probada: nq === "si" ? np : null });
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
      <div role="radiogroup" aria-label="Cafeína en carrera" className="flex gap-1.5">
        {(["si", "no"] as const).map((v) => (
          <OptionButton key={v} selected={q === v} disabled={disabled} onClick={() => poner(q === v ? null : v, p)}>
            {v === "si" ? "Sí" : "No"}
          </OptionButton>
        ))}
      </div>
      {q === "si" ? (
        <div className="flex items-center gap-1.5">
          <span className="text-sm text-muted-foreground">Probada</span>
          <div role="radiogroup" aria-label="Cafeína probada en entrenos" className="flex gap-1.5">
            {(["si", "no"] as const).map((v) => (
              <OptionButton key={v} selected={p === v} disabled={disabled} onClick={() => poner(q, p === v ? null : v)}>
                {v === "si" ? "Sí" : "No"}
              </OptionButton>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
