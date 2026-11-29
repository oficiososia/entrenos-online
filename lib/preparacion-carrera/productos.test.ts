import { describe, expect, it } from "vitest";

import { TELEFONO } from "./motor/enmiendas";
import {
  idsDeProductos,
  MAX_PRODUCTOS_ELEGIDOS,
  nombreLibreValido,
  productoDeFila,
  productoDeLaCarreraDelPlan,
  productoDelPlan,
  productosDeLaCarreraDesdeJson,
  TELEFONO_EN_EL_NOMBRE,
  validarProductosElegidos,
  type ProductoDeLaCarrera,
  type ProductoDeNutricion,
} from "./productos";

/* La paridad con la base (la misma batería en SQL y aquí) vive en migracion-productos.test.ts. */

const GEL = "00000000-0000-0000-0000-000000002001";
const FILA = {
  id: GEL,
  clave: "enervit-liquid-gel-orange",
  marca: "Enervit",
  nombre: "Liquid Gel Orange",
  tipo: "gel",
  unidad_ml: "60.0",
  unidad_g: null,
  hidratos_g: "30.0",
  cafeina_mg: 0,
  sodio_mg: 3,
  sodio_origen: "derivado_de_sal",
  verificado: true,
  discrepancia: "La web dice «Lemon flavor» en un texto.",
  fuente_url: "https://www.enervit.com/en/products/liquid-gel-orange-4-pcs.html",
  fuente_tipo: "fabricante",
  verificado_at: "2026-11-29",
  activo: true,
};

describe("el nombre de la entrada libre", () => {
  it("vale con letras latinas, cifras y signos de envase", () => {
    for (const n of ["Mi isotónica", "Gel 100 CAF 100", "Gominola piña (bolsa)", "Bebida 1/2 + sal 5%", "L'Isotònica", "Crème brûlée gel"]) {
      expect(nombreLibreValido(n), n).toBe(true);
    }
  });

  it("rechaza correo, enlace, teléfono, vacío, largo y caracteres raros", () => {
    for (const n of ["juan@correo.es", "https://x.es", "www.tienda.es", "Juan 666555444", "+34 666 555 444", "", "  ", "x".repeat(41), "Gel\tlimón", "<script>", "Gel 🍋", "Gel: limón"]) {
      expect(nombreLibreValido(n), n).toBe(false);
    }
  });

  it("una fecha no es un teléfono (ocho cifras)", () => {
    expect(nombreLibreValido("Lote 12-12-2026")).toBe(true);
  });

  it("el teléfono es LA MISMA expresión que la de las enmiendas (y la de la base)", () => {
    expect(TELEFONO_EN_EL_NOMBRE.source).toBe(TELEFONO.source);
    expect(TELEFONO_EN_EL_NOMBRE.flags).toBe(TELEFONO.flags);
  });
});

describe("validarProductosElegidos", () => {
  it("normaliza la entrada libre: lo que falta, null", () => {
    expect(validarProductosElegidos([{ ref: GEL }, { libre: { tipo: "bebida", hidratos_g: 30 } }])).toEqual([
      { ref: GEL },
      { libre: { tipo: "bebida", nombre: null, hidratos_g: 30, cafeina_mg: null, sodio_mg: null } },
    ]);
  });

  it("como mucho seis", () => {
    const seis = Array.from({ length: MAX_PRODUCTOS_ELEGIDOS }, () => ({ libre: { tipo: "gel", hidratos_g: 25 } }));
    expect(validarProductosElegidos(seis)).toHaveLength(6);
    expect(validarProductosElegidos([...seis, { libre: { tipo: "gel", hidratos_g: 25 } }])).toBeNull();
  });

  it("seis entradas libres con el nombre más largo ocupan menos de 2 KB", () => {
    const seis = Array.from({ length: 6 }, () => ({
      libre: { tipo: "gominola", nombre: "Ñ".repeat(40), hidratos_g: 149.5, cafeina_mg: 400, sodio_mg: 3000 },
    }));
    expect(validarProductosElegidos(seis)).not.toBeNull();
    expect(new TextEncoder().encode(JSON.stringify({ productos: seis })).length).toBeLessThan(2048);
  });
});

describe("productoDeFila — lectura tolerante", () => {
  it("lee los numeric que llegan como texto y respeta el origen del sodio", () => {
    expect(productoDeFila(FILA)).toMatchObject({ unidad_ml: 60, unidad_g: null, hidratos_g: 30, sodio_mg: 3, sodio_origen: "derivado_de_sal", verificado: true, activo: true });
  });

  it("sin sodio, «sin dato» aunque diga otra cosa; un origen desconocido con sodio, «etiqueta»", () => {
    expect(productoDeFila({ ...FILA, sodio_mg: null })?.sodio_origen).toBe("sin_dato");
    expect(productoDeFila({ ...FILA, sodio_origen: "raro" })?.sodio_origen).toBe("etiqueta");
  });

  it("sin id, con un tipo desconocido, sin fuente https o sin fecha: no hay producto", () => {
    expect(productoDeFila({ ...FILA, id: null })).toBeNull();
    expect(productoDeFila({ ...FILA, tipo: "chew" })).toBeNull();
    expect(productoDeFila({ ...FILA, fuente_url: "http://x.es" })).toBeNull();
    expect(productoDeFila({ ...FILA, verificado_at: null })).toBeNull();
  });

  it("verificado solo si es true; activo salvo false", () => {
    expect(productoDeFila({ ...FILA, verificado: "true" })?.verificado).toBe(false);
    expect(productoDeFila({ ...FILA, activo: undefined })?.activo).toBe(true);
    expect(productoDeFila({ ...FILA, activo: false })?.activo).toBe(false);
  });
});

describe("la foto de las tomas", () => {
  const catalogo = [productoDeFila(FILA)!, productoDeFila({ ...FILA, id: "00000000-0000-0000-0000-000000002002", verificado: false, activo: false })!] as ProductoDeNutricion[];

  it("un producto del catálogo: sus cifras, su fuente y su fecha; también si está inactivo", () => {
    expect(productoDelPlan({ ref: GEL.toUpperCase() }, catalogo)).toMatchObject({ origen: "catalogo", producto_id: GEL, marca: "Enervit", hidratos_g: 30, verificado: true, fuente_url: FILA.fuente_url, verificado_at: "2026-11-29", certeza: null });
    expect(productoDelPlan({ ref: "00000000-0000-0000-0000-000000002002" }, catalogo)).toMatchObject({ verificado: false });
    expect(productoDelPlan({ ref: "00000000-0000-0000-0000-000000009999" }, catalogo)).toBeNull();
  });

  it("una entrada libre cuenta (son las cifras de su envase) y no tiene marca ni fuente", () => {
    expect(productoDelPlan({ libre: { tipo: "bebida", nombre: null, hidratos_g: 30, cafeina_mg: null, sodio_mg: 300 } }, catalogo)).toEqual({
      origen: "libre", producto_id: null, marca: null, nombre: null, tipo: "bebida", unidad_ml: null, unidad_g: null, hidratos_g: 30, cafeina_mg: null,
      sodio_mg: 300, sodio_origen: "etiqueta", verificado: true, fuente_url: null, verificado_at: null, certeza: null,
    });
  });

  it("lo que da la carrera lleva su certeza; sin producto o sin ficha, nada", () => {
    const ref: ProductoDeLaCarrera = { da: "geles", texto_oficial: "gel de naranja sin cafeína", producto_id: GEL, certeza: "probable", cafeina: false, fuente_url: "https://x.es", verificado_at: "2026-11-29" };
    expect(productoDeLaCarreraDelPlan(ref, catalogo)).toMatchObject({ producto_id: GEL, certeza: "probable" });
    expect(productoDeLaCarreraDelPlan({ ...ref, producto_id: null }, catalogo)).toBeNull();
    expect(idsDeProductos([{ ref: GEL.toUpperCase() }, { libre: { tipo: "gel", nombre: null, hidratos_g: 20, cafeina_mg: null, sodio_mg: null } }], [ref, { ...ref, producto_id: null }])).toEqual([GEL]);
  });
});

describe("productosDeLaCarreraDesdeJson — tolerante", () => {
  const bueno = { da: "geles", texto_oficial: "gel cítrico con cafeína", producto_id: null, certeza: "confirmado", cafeina: true, fuente_url: "https://x.es/guia", verificado_at: "2026-11-29T00:00:00Z" };
  it("se queda con lo que tiene forma", () => {
    expect(productosDeLaCarreraDesdeJson([bueno, { ...bueno, certeza: "quizá" }, { ...bueno, producto_id: "malo" }, { ...bueno, fuente_url: "http://x" }, "x", null])).toEqual([
      { ...bueno, verificado_at: "2026-11-29" },
    ]);
    expect(productosDeLaCarreraDesdeJson({ da: "geles" })).toEqual([]);
    expect(productosDeLaCarreraDesdeJson([{ ...bueno, cafeina: "sí" }])[0]!.cafeina).toBeNull();
  });
});
