import { describe, expect, it } from "vitest";

import { agruparTareas, casaConBusqueda, casaConPantalla, normalizar } from "@/lib/ayuda/buscar";
import type { TareaDeAyuda } from "@/lib/ayuda/tipos";

const tarea = (id: string, seccion: TareaDeAyuda["seccion"], titulo: string, extra: Partial<TareaDeAyuda> = {}): TareaDeAyuda => ({
  id,
  seccion,
  titulo,
  empieza: "/athletes",
  pasos: [{ donde: "x", frase: "Toca." }],
  ...extra,
});

describe("casaConPantalla", () => {
  it("casa segmentos dinámicos y no cuenta la consulta", () => {
    expect(casaConPantalla("/athletes/[id]", "/athletes/abc-123")).toBe(true);
    expect(casaConPantalla("/athletes", "/athletes?testAthletes=1")).toBe(true);
    expect(casaConPantalla("/athletes", "/athletes/abc")).toBe(false);
    expect(casaConPantalla("/athletes/[id]/temporada", "/athletes/abc")).toBe(false);
  });
});

describe("el buscador", () => {
  it("no mira acentos ni mayúsculas", () => {
    expect(normalizar("  Lesión  ÁRBOL ")).toBe("lesion arbol");
    const t = tarea("a", "atletas", "Registrar una lesión");
    expect(casaConBusqueda(t, "LESION")).toBe(true);
    expect(casaConBusqueda(t, "lesion grupo")).toBe(false);
  });

  it("busca también en sus palabras y en las frases de los pasos", () => {
    const t = tarea("a", "atletas", "Emparejarlo", { palabras: ["garmin"] });
    expect(casaConBusqueda(t, "garmin")).toBe(true);
    expect(casaConBusqueda(t, "toca")).toBe(true);
  });
});

describe("agruparTareas", () => {
  const tareas = [
    tarea("lista", "atletas", "En la lista"),
    tarea("ficha", "atletas", "En la ficha", { empieza: "/athletes", pantallas: ["/athletes/[id]"] }),
    tarea("plan", "periodizacion", "Plan", { empieza: "/athletes/grupos" }),
  ];

  it("lo de la pantalla actual va primero y no se repite", () => {
    const g = agruparTareas(tareas, "/athletes/xyz");
    expect(g.map((x) => x.clave)).toEqual(["aqui", "atletas", "periodizacion"]);
    expect(g[0]!.tareas.map((t) => t.id)).toEqual(["ficha"]);
    expect(g[1]!.tareas.map((t) => t.id)).toEqual(["lista"]);
  });

  it("sin nada de esta pantalla, solo las secciones; las vacías no salen", () => {
    const g = agruparTareas(tareas, "/library", "plan");
    expect(g.map((x) => x.clave)).toEqual(["periodizacion"]);
  });
});
