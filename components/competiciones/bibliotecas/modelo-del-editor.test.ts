import { describe, expect, it } from "vitest";

import { BIBLIOTECA_DEL_SISTEMA, type Biblioteca } from "@/lib/preparacion-carrera/bibliotecas/biblioteca";
import { validarBiblioteca } from "@/lib/preparacion-carrera/bibliotecas/validar";
import { hidratosDe } from "@/lib/preparacion-carrera/carga-de-hidratos";
import { seccionDeLaCarga } from "@/lib/preparacion-carrera/informe";
import { planDelInforme } from "@/lib/preparacion-carrera/plan";
import type { RacionDeHidratos } from "@/lib/preparacion-carrera/reglas";

import {
  cambiarUnidad,
  casaConLaBusqueda,
  claveNueva,
  gramosDeLaIdea,
  gramosDeLaRacion,
  lugarDelMotivo,
  MUESTRAS_DE_CARRERA,
  nombreCorto,
  ordenarResultados,
  patronSinTildes,
  ponerIdea,
  quitarRacion,
  racionDeUsda,
  racionSegunEtiqueta,
  textoDeLaBusqueda,
  vistaPrevia,
  type AlimentoDeReferencia,
} from "./modelo-del-editor";

const sistema = () => structuredClone(BIBLIOTECA_DEL_SISTEMA) as Biblioteca;
const claves = (b: Biblioteca) => b.alimentos.map((a) => a.clave);

const ARROZ: AlimentoDeReferencia = {
  fdc_id: 168877,
  conjunto: "SR Legacy 2018-04",
  nombre_es: "Arroz blanco, grano largo, crudo",
  nombre_en: "Rice, white, long-grain, regular, raw, enriched",
  categoria: "cereal",
  hidratos_100: 78.9,
  fibra_alta: false,
  unidad: "g",
};
const ZUMO: AlimentoDeReferencia = { ...ARROZ, fdc_id: 169098, nombre_es: "Zumo de manzana, 100 %", nombre_en: "Apple juice, canned or bottled", categoria: "bebida", hidratos_100: 11.1, unidad: "ml" };

describe("una ración nueva", () => {
  it("de USDA: clave única, «{x} g de …» sin cifras y válida en la biblioteca", () => {
    const b = sistema();
    const a = racionDeUsda(ARROZ, claves(b));
    expect(a.clave).toBe("arroz_blanco_grano_largo_crudo");
    expect(a.texto).toBe("{x} g de arroz blanco, grano largo, crudo");
    expect(a.usda).toEqual({ fdc_id: 168877, conjunto: "SR Legacy 2018-04", nombre_en: ARROZ.nombre_en });
    const z = racionDeUsda(ZUMO, claves(b));
    expect(z.texto).toBe("{x} ml de zumo de manzana");
    const r = validarBiblioteca({ ...b, alimentos: [...b.alimentos, a, z] });
    expect(r.ok ? [] : r.motivos).toEqual([]);
  });

  it("el código calcula los gramos (los del motor) en la ración fija y en la idea", () => {
    const a = racionDeUsda(ARROZ, []);
    expect(gramosDeLaRacion(a)).toBe(Math.round(hidratosDe(a as unknown as RacionDeHidratos, a.fija)));
    expect(gramosDeLaRacion(a)).toBeGreaterThanOrEqual(25);
    expect(gramosDeLaRacion(a)).toBeLessThanOrEqual(35);
    const b = sistema();
    const idea = b.plantillas.comida[0]!;
    const suma = idea.reduce((s, c) => s + gramosDeLaRacion(b.alimentos.find((x) => x.clave === c)!)!, 0);
    expect(gramosDeLaIdea(idea, b.alimentos)).toBe(suma);
    expect(gramosDeLaIdea(["no_esta"], b.alimentos)).toBeNull();
  });

  it("según etiqueta (g y pieza): válida, sin USDA", () => {
    const b = sistema();
    const g = racionSegunEtiqueta({ nombre: "Barrita de avena y miel", hidratos_100: 64, unidad: "g" }, claves(b));
    const p = racionSegunEtiqueta({ nombre: "Tortita de arroz", hidratos_100: 80, unidad: "pieza", g_por_pieza: 9 }, claves(b));
    expect(g.segun_etiqueta).toBe(true);
    expect(p).toMatchObject({ unidad: "pieza", g_por_pieza: 9, paso: 1, texto: "{n} unidades de tortita de arroz", texto_una: "una unidad de tortita de arroz" });
    const r = validarBiblioteca({ ...b, alimentos: [...b.alimentos, g, p] });
    expect(r.ok ? [] : r.motivos).toEqual([]);
  });

  it("una marca escrita a mano la rechaza el validador (decisión 6)", () => {
    const b = sistema();
    const m = racionSegunEtiqueta({ nombre: "Gel Maurten", hidratos_100: 25, unidad: "g" }, claves(b));
    expect(validarBiblioteca({ ...b, alimentos: [...b.alimentos, m] }).ok).toBe(false);
  });

  it("claves que no chocan", () => {
    expect(claveNueva("Arroz", ["arroz"])).toBe("arroz_2");
    expect(claveNueva("Plátano", ["arroz"])).toBe("platano");
    expect(claveNueva("¡!", [])).toBe("racion");
  });
});

describe("cambios en el borrador", () => {
  it("quitar una ración la saca de sus ideas", () => {
    const b = quitarRacion(sistema(), "zumo");
    expect(claves(b)).not.toContain("zumo");
    expect(Object.values(b.plantillas).flat(2)).not.toContain("zumo");
    // «desayuno_d0_liquido» tenía [["zumo"], …]: esa idea se va entera.
    expect(b.plantillas.desayuno_d0_liquido).toEqual([["batido_cacao", "platano"]]);
  });

  it("poner, cambiar y quitar ideas; después de meta sin ideas desaparece", () => {
    let b = ponerIdea(sistema(), "cena", -1, ["arroz"]);
    expect(b.plantillas.cena.at(-1)).toEqual(["arroz"]);
    b = ponerIdea(b, "cena", 0, ["pasta"]);
    expect(b.plantillas.cena[0]).toEqual(["pasta"]);
    b = ponerIdea(b, "despues_de_meta", 0, null);
    b = ponerIdea(b, "despues_de_meta", 0, null);
    expect("despues_de_meta" in b.plantillas).toBe(false);
    expect(validarBiblioteca(b).ok).toBe(true);
  });

  it("cambiar la unidad deja la ración válida", () => {
    const b = sistema();
    const i = b.alimentos.findIndex((a) => a.clave === "pan");
    for (const u of ["pieza", "ml", "g"] as const) {
      b.alimentos[i] = cambiarUnidad(b.alimentos[i]!, u);
      const r = validarBiblioteca(b);
      expect(r.ok ? [] : r.motivos).toEqual([]);
    }
  });

  it("nombre corto de una ración y lugar de un motivo", () => {
    const b = sistema();
    const arroz = b.alimentos.find((a) => a.clave === "arroz")!;
    expect(nombreCorto(arroz)).toBe("arroz blanco (peso en crudo)");
    expect(lugarDelMotivo("alimentos[0].texto", b)).toBe(nombreCorto(b.alimentos[0]!));
    expect(lugarDelMotivo("plantillas.cena[1]", b)).toBe("Cena, idea 2");
    expect(lugarDelMotivo("plantillas.desayuno_d0", b)).toBe("Desayuno del día D");
  });
});

describe("la vista previa: el motor y la tabla del informe", () => {
  it("con la del sistema, la misma tabla que el informe de hoy (sin biblioteca)", () => {
    for (const m of MUESTRAS_DE_CARRERA) {
      const sinBiblioteca = seccionDeLaCarga(
        planDelInforme({
          distancia: m.distancia,
          deporte: m.deporte,
          fecha: "2027-03-14",
          hora_salida: m.hora_salida,
          metros: { natacion: null, bici: null, carrera: null },
          puntos: [],
          respuestas: { tiempo_objetivo_min: m.tiempo_objetivo_min },
          clima: null,
          adulto: true,
          hoy: "2027-01-10",
        }),
        "2027-03-14",
      );
      const conLaDelSistema = vistaPrevia(sistema(), m);
      expect(conLaDelSistema).toEqual(sinBiblioteca);
      expect(conLaDelSistema!.filas.length).toBeGreaterThan(0);
    }
  });

  it("con otra biblioteca cambian los ejemplos, no los gramos", () => {
    const m = MUESTRAS_DE_CARRERA[0]!;
    const base = vistaPrevia(sistema(), m)!;
    const b = sistema();
    const arroz = racionDeUsda(ARROZ, claves(b));
    b.alimentos.push(arroz);
    b.plantillas.comida = [[arroz.clave]];
    const otra = vistaPrevia(b, m)!;
    const comida = (s: typeof base) => s.filas.filter((f) => f.comida === "Comida");
    expect(comida(otra).map((f) => f.g)).toEqual(comida(base).map((f) => f.g));
    expect(comida(otra)[0]!.ejemplos).toHaveLength(1);
    expect(comida(otra)[0]!.ejemplos[0]).toMatch(/^\d+ g de arroz blanco, grano largo, crudo: ≈ \d+ g de hidratos$/);
  });
});

describe("la búsqueda de alimentos", () => {
  it("lo escrito, limpio; nada con menos de dos letras", () => {
    expect(textoDeLaBusqueda("  arroz,(blanco)%  ")).toBe("arroz blanco");
    expect(textoDeLaBusqueda("a")).toBeNull();
  });

  it("con o sin tildes, en español o en inglés, cada palabra", () => {
    const platano = { nombre_es: "Plátano, crudo", nombre_en: "Bananas, raw" };
    expect(casaConLaBusqueda(platano, "platano")).toBe(true);
    expect(casaConLaBusqueda(platano, "PLÁTANO crudo")).toBe(true);
    expect(casaConLaBusqueda(platano, "banana")).toBe(true);
    expect(casaConLaBusqueda(platano, "platano cocido")).toBe(false);
    expect(patronSinTildes("plátano")).toBe("%pl_t_n_%");
    expect(patronSinTildes("piña")).toBe("%p_ñ_%");
  });

  it("primero lo que empieza por lo escrito", () => {
    const filas = [{ nombre_es: "Pan de arroz" }, { nombre_es: "Arroz con leche" }, { nombre_es: "Arroz" }];
    expect(ordenarResultados(filas, "arroz").map((f) => f.nombre_es)).toEqual(["Arroz", "Arroz con leche", "Pan de arroz"]);
  });
});
