// @vitest-environment jsdom

/**
 * EL SELECTOR DE PRODUCTOS y la cafeína (NUTRICION-TOMAS §4–§5): marca →
 * producto → sabor (el sabor solo si las variantes no tienen las mismas
 * cifras), buscar como atajo, el dibujo, el «sin verificar» marcado (se elige, pero no cuenta) y
 * convertible en entrada libre con su nombre, la entrada libre con los
 * límites de `productos.ts`, y «Probada» solo con «Sí».
 */
import * as React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { CATALOGO_CON_VARIANTES, ID_CROWN_COLA, ID_CROWN_NARANJA, ID_GEL, ID_GEL_CAFEINA, ID_SIN_VERIFICAR, ID_VICTORY } from "@/lib/preparacion-carrera/motor/tomas-de-muestra";
import { validarProductosElegidos, type ProductoElegido } from "@/lib/preparacion-carrera/productos";

import { camposDesdeElCatalogo, EditorDeProductos, ElegirCafeina, libreDeLosCampos, LIBRE_VACIO, mismosProductos } from "./productos-elegidos";

describe("lo puro", () => {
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
      catalogo={CATALOGO_CON_VARIANTES}
      valor={v}
      onChange={(x) => {
        setV(x);
        onCambio(x);
      }}
    />
  );
}

describe("el selector", () => {
  it("marca → producto → sabor: el sabor se pregunta porque la cola tiene otras cifras; la fila lleva el dibujo y «marca · producto · sabor»", () => {
    const onCambio = vi.fn();
    render(<Con onCambio={onCambio} />);
    const marcas = screen.getByRole("list", { name: "Marcas" });
    expect(within(marcas).getAllByRole("button").map((x) => x.querySelector("span")!.textContent)).toEqual(["Crown Sport Nutrition", "Enervit", "HSN", "Maurten", "PowerBar", "Victory Endurance"]);
    expect(marcas.querySelectorAll("svg[data-dibujo]")).toHaveLength(6);
    fireEvent.click(within(marcas).getAllByText("Crown Sport Nutrition")[0]!.closest("button")!);
    const productos = screen.getByRole("list", { name: "Productos de Crown Sport Nutrition" });
    expect(productos.textContent).toContain("2 sabores");
    fireEvent.click(within(productos).getByText("Energy Gel").closest("button")!);
    expect(onCambio).not.toHaveBeenCalled();
    const sabores = screen.getByRole("list", { name: "Sabores de Energy Gel" });
    expect(within(sabores).getAllByRole("button").map((x) => x.textContent)).toEqual([expect.stringContaining("cola"), expect.stringContaining("naranja, limón")]);
    expect(within(sabores).getByText("cola").closest("button")!.textContent).toContain("40 mg cafeína");
    fireEvent.click(within(sabores).getByText("cola").closest("button")!);
    expect(onCambio).toHaveBeenLastCalledWith([{ ref: ID_CROWN_COLA }]);
    const tabla = screen.getByRole("table", { name: "Productos elegidos" });
    expect(tabla.textContent).toContain("Crown Sport Nutrition · Energy Gel · cola");
    // El dibujo, en el color de la cola (la tabla de colores del sabor).
    expect(tabla.querySelector("svg[data-dibujo='gel'] rect")!.getAttribute("fill")).toBe("#5b3a29");
    // Se queda en Crown (30-nov): el segundo gel de la misma marca sin volver a abrirla.
    expect(screen.queryByRole("list", { name: "Marcas" })).toBeNull();
    fireEvent.click(within(screen.getByRole("list", { name: "Productos de Crown Sport Nutrition" })).getByText("Energy Gel").closest("button")!);
    fireEvent.click(within(screen.getByRole("list", { name: "Sabores de Energy Gel" })).getByText("naranja, limón").closest("button")!);
    expect(onCambio).toHaveBeenLastCalledWith([{ ref: ID_CROWN_COLA }, { ref: ID_CROWN_NARANJA }]);
    // De Crown ya no queda nada: a las marcas.
    expect(screen.getByRole("list", { name: "Marcas" })).toBeTruthy();
  });

  it("un producto cuyos sabores tienen las mismas cifras se elige sin preguntar; la fila dice sus sabores", () => {
    const onCambio = vi.fn();
    render(<Con onCambio={onCambio} />);
    fireEvent.click(within(screen.getByRole("list", { name: "Marcas" })).getAllByText("Victory Endurance")[0]!.closest("button")!);
    fireEvent.click(within(screen.getByRole("list", { name: "Productos de Victory Endurance" })).getByText("Energy Up!").closest("button")!);
    expect(onCambio).toHaveBeenLastCalledWith([{ ref: ID_VICTORY }]);
    expect(screen.getByRole("table", { name: "Productos elegidos" }).textContent).toContain("sabores: limón, naranja, sandía");
  });

  it("«‹ Elegir otra marca» vuelve atrás; buscar es el atajo (por sabor) y elige la variante", () => {
    const onCambio = vi.fn();
    render(<Con onCambio={onCambio} />);
    fireEvent.click(within(screen.getByRole("list", { name: "Marcas" })).getAllByText("Maurten")[0]!.closest("button")!);
    fireEvent.click(screen.getByRole("button", { name: "‹ Elegir otra marca" }));
    expect(screen.getByRole("list", { name: "Marcas" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Buscar en el catálogo"), { target: { value: "cola crown" } });
    const casan = screen.getByRole("list", { name: "Lo que casa" });
    expect(within(casan).getAllByRole("button")).toHaveLength(1);
    fireEvent.click(within(casan).getByRole("button"));
    expect(onCambio).toHaveBeenLastCalledWith([{ ref: ID_CROWN_COLA }]);
    expect((screen.getByLabelText("Buscar en el catálogo") as HTMLInputElement).value).toBe("");
  });

  it("el sin verificar se elige, se marca «no cuenta» y «Escribir sus cifras» lo pasa a entrada libre", () => {
    const onCambio = vi.fn();
    render(<Con inicial={[{ ref: ID_GEL }]} onCambio={onCambio} />);
    fireEvent.change(screen.getByLabelText("Buscar en el catálogo"), { target: { value: "evoenergy" } });
    const casan = screen.getByRole("list", { name: "Lo que casa" });
    expect(within(casan).getByRole("button").textContent).toContain("sin verificar · no cuenta");
    fireEvent.click(within(casan).getByRole("button"));
    expect(onCambio).toHaveBeenLastCalledWith([{ ref: ID_GEL }, { ref: ID_SIN_VERIFICAR }]);
    const tabla = screen.getByRole("table", { name: "Productos elegidos" });
    expect(tabla.textContent).toContain("HSN · EvoEnergy Gel sin cafeína");
    expect(tabla.textContent).toContain("sin verificar · no cuenta");
    fireEvent.click(screen.getByRole("button", { name: "Escribir sus cifras" }));
    expect(onCambio).toHaveBeenLastCalledWith([{ ref: ID_GEL }]);
    expect((screen.getByLabelText("Nombre") as HTMLInputElement).value).toBe("EvoEnergy Gel sin cafeína HSN");
    fireEvent.change(screen.getByLabelText("Hidratos por unidad"), { target: { value: "30" } });
    fireEvent.click(screen.getByRole("button", { name: "Añadir" }));
    expect(onCambio).toHaveBeenLastCalledWith([{ ref: ID_GEL }, { libre: { tipo: "gel", nombre: "EvoEnergy Gel sin cafeína HSN", hidratos_g: 30, cafeina_mg: null, sodio_mg: null } }]);
  });

  it("lo ya elegido no se ofrece otra vez", () => {
    render(<Con inicial={[{ ref: ID_VICTORY }]} />);
    expect((within(screen.getByRole("list", { name: "Marcas" })).getAllByText("Victory Endurance")[0]!.closest("button") as HTMLButtonElement).disabled).toBe(true);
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
    expect(screen.queryByRole("list", { name: "Marcas" })).toBeNull();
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
