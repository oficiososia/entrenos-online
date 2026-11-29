// @vitest-environment jsdom

/**
 * EL SELECTOR DE PRODUCTOS y la cafeína (NUTRICION-TOMAS §4–§5): buscar por
 * marca o tipo, el «sin verificar» marcado (se elige, pero no cuenta) y
 * convertible en entrada libre con su nombre, la entrada libre con los
 * límites de `productos.ts`, y «Probada» solo con «Sí».
 */
import * as React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { CATALOGO_DE_MUESTRA, ID_GEL, ID_GEL_CAFEINA, ID_SIN_VERIFICAR } from "@/lib/preparacion-carrera/motor/tomas-de-muestra";
import { validarProductosElegidos, type ProductoElegido } from "@/lib/preparacion-carrera/productos";

import { camposDesdeElCatalogo, EditorDeProductos, ElegirCafeina, libreDeLosCampos, LIBRE_VACIO, mismosProductos, productosQueCasan } from "./productos-elegidos";

describe("lo puro", () => {
  it("buscar: marca, nombre o tipo, todas las palabras y sin tildes", () => {
    expect(productosQueCasan(CATALOGO_DE_MUESTRA, "maurten").map((p) => p.id)).toEqual([ID_GEL, ID_GEL_CAFEINA]);
    expect(productosQueCasan(CATALOGO_DE_MUESTRA, "bebida")).toHaveLength(1);
    expect(productosQueCasan(CATALOGO_DE_MUESTRA, "CITRICO enervit")).toHaveLength(1);
    expect(productosQueCasan(CATALOGO_DE_MUESTRA, "")).toHaveLength(CATALOGO_DE_MUESTRA.length);
  });

  it("la entrada libre: válida para la base, con un decimal en los hidratos y enteros en cafeína y sodio", () => {
    const r = libreDeLosCampos({ ...LIBRE_VACIO, nombre: "Mi isotónica", tipo: "bebida", hidratos: "30,5", sodio: "300" });
    expect(r).toEqual({ ok: true, libre: { tipo: "bebida", nombre: "Mi isotónica", hidratos_g: 30.5, cafeina_mg: null, sodio_mg: 300 } });
    expect(r.ok && validarProductosElegidos([{ libre: r.libre }])).toBeTruthy();
    expect(libreDeLosCampos({ ...LIBRE_VACIO, hidratos: "" }).ok).toBe(false);
    expect(libreDeLosCampos({ ...LIBRE_VACIO, hidratos: "200" }).ok).toBe(false);
    expect(libreDeLosCampos({ ...LIBRE_VACIO, hidratos: "25", cafeina: "500" }).ok).toBe(false);
  });

  it("el nombre libre rechaza correo, enlace y teléfono (A-01)", () => {
    for (const nombre of ["juan@correo.es", "https://tienda.es", "www.tienda.es", "Juan 666555444"]) expect(libreDeLosCampos({ ...LIBRE_VACIO, nombre, hidratos: "25" }).ok, nombre).toBe(false);
  });

  it("uno sin verificar → campos de entrada libre con su nombre (cabe en 40) y sin cifras", () => {
    const c = camposDesdeElCatalogo({ tipo: "gel", nombre: "EvoEnergy Gel sin cafeína", marca: "HSN" });
    expect(c).toEqual({ ...LIBRE_VACIO, nombre: "EvoEnergy Gel sin cafeína HSN" });
    expect(camposDesdeElCatalogo({ tipo: "gel", nombre: "Un nombre larguísimo que no cabe de ninguna manera aquí", marca: "Marca" }).nombre.length).toBeLessThanOrEqual(40);
  });

  it("misma lista", () => {
    expect(mismosProductos([{ ref: ID_GEL }], [{ ref: ID_GEL }])).toBe(true);
    expect(mismosProductos([{ ref: ID_GEL }], null)).toBe(false);
    expect(mismosProductos(null, [])).toBe(true);
  });
});

function Con({ inicial = [] as ProductoElegido[], onCambio = vi.fn() }) {
  const [v, setV] = React.useState<ProductoElegido[]>(inicial);
  return (
    <EditorDeProductos
      catalogo={CATALOGO_DE_MUESTRA}
      valor={v}
      onChange={(x) => {
        setV(x);
        onCambio(x);
      }}
    />
  );
}

describe("el selector", () => {
  it("tocar uno del catálogo lo elige; el sin verificar se marca «no cuenta» y «Escribir sus cifras» lo pasa a entrada libre", () => {
    const onCambio = vi.fn();
    render(<Con onCambio={onCambio} />);
    const lista = screen.getByRole("list", { name: "Catálogo de productos" });
    expect(within(lista).getByText("EvoEnergy Gel sin cafeína").closest("button")!.textContent).toContain("sin verificar");
    fireEvent.click(within(lista).getByText("Gel 100").closest("button")!);
    fireEvent.click(within(screen.getByRole("list", { name: "Catálogo de productos" })).getByText("EvoEnergy Gel sin cafeína").closest("button")!);
    expect(onCambio).toHaveBeenLastCalledWith([{ ref: ID_GEL }, { ref: ID_SIN_VERIFICAR }]);
    const tabla = screen.getByRole("table", { name: "Productos elegidos" });
    expect(tabla.textContent).toContain("sin verificar · no cuenta");
    fireEvent.click(screen.getByRole("button", { name: "Escribir sus cifras" }));
    expect(onCambio).toHaveBeenLastCalledWith([{ ref: ID_GEL }]);
    expect((screen.getByLabelText("Nombre") as HTMLInputElement).value).toBe("EvoEnergy Gel sin cafeína HSN");
    fireEvent.change(screen.getByLabelText("Hidratos por unidad"), { target: { value: "30" } });
    fireEvent.click(screen.getByRole("button", { name: "Añadir" }));
    expect(onCambio).toHaveBeenLastCalledWith([{ ref: ID_GEL }, { libre: { tipo: "gel", nombre: "EvoEnergy Gel sin cafeína HSN", hidratos_g: 30, cafeina_mg: null, sodio_mg: null } }]);
  });

  it("solo el entrenador ve la discrepancia de la ficha (⚠) y el sodio derivado de la sal", () => {
    render(<Con inicial={[{ ref: ID_GEL_CAFEINA }]} />);
    const tabla = screen.getByRole("table", { name: "Productos elegidos" });
    expect(tabla.textContent).toContain("⚠ La ficha UK y la ES no dan el mismo sodio.");
    expect(tabla.textContent).toContain("⚠ sodio calculado de la sal");
    expect(tabla.textContent).toContain("≈ 22 mg");
  });

  it("la entrada libre que no vale dice por qué y no se añade", () => {
    const onCambio = vi.fn();
    render(<Con onCambio={onCambio} />);
    fireEvent.click(screen.getByRole("button", { name: "+ Uno que no está" }));
    fireEvent.change(screen.getByLabelText("Hidratos por unidad"), { target: { value: "999" } });
    fireEvent.click(screen.getByRole("button", { name: "Añadir" }));
    expect(screen.getByRole("alert").textContent).toContain("Hidratos por unidad");
    expect(onCambio).not.toHaveBeenCalled();
  });

  it("con 6, ya no deja añadir", () => {
    const seis = Array.from({ length: 6 }, (): ProductoElegido => ({ libre: { tipo: "gel", nombre: null, hidratos_g: 20, cafeina_mg: 0, sodio_mg: null } }));
    render(<Con inicial={seis} />);
    expect(screen.queryByRole("list", { name: "Catálogo de productos" })).toBeNull();
    expect(screen.getByText("6 / 6")).toBeTruthy();
  });
});

describe("la cafeína", () => {
  it("«Probada» solo con «Sí»; con «No» se borra", () => {
    const onChange = vi.fn();
    const { rerender } = render(<ElegirCafeina quiere={null} probada={null} onChange={onChange} />);
    expect(screen.queryByRole("radiogroup", { name: "Cafeína probada en entrenos" })).toBeNull();
    rerender(<ElegirCafeina quiere="si" probada="si" onChange={onChange} />);
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Cafeína en carrera" })).getByText("No"));
    expect(onChange).toHaveBeenLastCalledWith({ cafeina_quiere: "no", cafeina_probada: null });
  });
});
