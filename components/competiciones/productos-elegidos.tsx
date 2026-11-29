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
 * Del catálogo se elige cualquiera activo: el «sin verificar» se marca y NO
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

/* ── Lo puro (con sus pruebas) ───────────────────────────────────────────── */

const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Los del catálogo que casan con lo escrito (marca, nombre o tipo; todas las palabras, sin tildes). */
export function productosQueCasan(catalogo: readonly ProductoDeNutricion[], busca: string): ProductoDeNutricion[] {
  const palabras = sinTildes(busca.trim()).split(/\s+/).filter(Boolean);
  if (palabras.length === 0) return [...catalogo];
  return catalogo.filter((p) => {
    const todo = sinTildes(`${p.marca} ${p.nombre} ${TIPO_DEL_PRODUCTO[p.tipo]} ${p.tipo}`);
    return palabras.every((x) => todo.includes(x));
  });
}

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
  const nombre = del ? `${del.nombre} · ${del.marca}` : libre ? (libre.nombre ?? `${TIPO_DEL_PRODUCTO[libre.tipo]} sin nombre`) : "No está en el catálogo";
  const unidad = del ? unidadDelProducto(del) : null;
  const hidratos = del ? (del.verificado ? del.hidratos_g : null) : (libre?.hidratos_g ?? null);
  const cafeina = del ? (del.verificado ? del.cafeina_mg : null) : (libre?.cafeina_mg ?? null);
  const sodio = del ? (del.verificado ? del.sodio_mg : null) : (libre?.sodio_mg ?? null);
  const derivado = !!del && del.verificado && del.sodio_origen === "derivado_de_sal" && del.sodio_mg !== null;
  return (
    <tr className="border-t border-border align-middle first:border-t-0">
      <td className="px-2 py-1.5">
        <span className="font-medium text-foreground">{nombre}</span>
        <span className="block text-xs text-muted-foreground">
          {libre ? "escrito de su envase · " : ""}
          {TIPO_DEL_PRODUCTO[del?.tipo ?? libre?.tipo ?? "gel"]}
          {unidad ? ` · ${unidad}` : ""}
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
  const [busca, setBusca] = React.useState("");
  const [libre, setLibre] = React.useState<CamposDelLibre | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const lleno = valor.length >= MAX_PRODUCTOS_ELEGIDOS;
  const elegidos = new Set(valor.filter(esDelCatalogo).map((x) => x.ref.toLowerCase()));
  const casan = productosQueCasan(catalogo, busca).filter((p) => !elegidos.has(p.id.toLowerCase()));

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
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar gel, bebida o barrita…" disabled={disabled} className="h-11 min-w-0 flex-1" autoComplete="off" aria-label="Buscar en el catálogo" />
            <Button variant="outline" size="lg" className="min-h-11" disabled={disabled} onClick={() => setLibre({ ...LIBRE_VACIO })}>
              + Uno que no está
            </Button>
          </div>
          <ul aria-label="Catálogo de productos" className="max-h-56 overflow-y-auto rounded-md border border-border">
            {casan.length === 0 ? (
              <li className="px-3 py-3 text-sm text-muted-foreground">Nada.</li>
            ) : (
              casan.map((p) => (
                <li key={p.id} className="border-t border-border first:border-t-0">
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => poner([...valor, { ref: p.id }])}
                    className="flex min-h-11 w-full flex-wrap items-baseline gap-x-2 px-3 py-1.5 text-left text-sm hover:bg-muted/60 foco"
                  >
                    <span className="font-medium text-foreground">{p.nombre}</span>
                    <span className="text-muted-foreground">· {p.marca}</span>
                    <span className="text-muted-foreground">· {TIPO_DEL_PRODUCTO[p.tipo]}</span>
                    {p.verificado ? (
                      <span className="tabular-nums text-muted-foreground">
                        · {cifra(p.hidratos_g, "g")}
                        {p.cafeina_mg ? ` · ${p.cafeina_mg} mg cafeína` : ""}
                      </span>
                    ) : (
                      <span className="text-amber-700 dark:text-amber-400">· sin verificar</span>
                    )}
                  </button>
                </li>
              ))
            )}
          </ul>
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
