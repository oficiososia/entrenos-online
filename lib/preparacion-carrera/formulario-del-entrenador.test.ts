import { describe, expect, it, vi } from "vitest";

import { enlaceDelFormularioPublico, formularioDeFila, leerFormularioDelEntrenador } from "./formulario-del-entrenador";

const NEXO = "https://nexo.example.es";
const BORJA = { slug: "borja", encendido: true, nombre: null };

describe("el formulario público del entrenador (la 49)", () => {
  it("el enlace: `/preparar/<entrenador>/<carrera>` en Nexo, solo encendido", () => {
    expect(enlaceDelFormularioPublico(NEXO, BORJA, "maraton-sevilla")).toBe("https://nexo.example.es/preparar/borja/maraton-sevilla");
    expect(enlaceDelFormularioPublico(`${NEXO}/`, BORJA, "maraton-sevilla")).toBe("https://nexo.example.es/preparar/borja/maraton-sevilla");
  });

  it("sin dirección, apagado, sin carrera o sin una base https: ningún enlace (nunca uno roto)", () => {
    expect(enlaceDelFormularioPublico(NEXO, null, "maraton-sevilla")).toBeNull();
    expect(enlaceDelFormularioPublico(NEXO, { ...BORJA, encendido: false }, "maraton-sevilla")).toBeNull();
    expect(enlaceDelFormularioPublico(NEXO, BORJA, null)).toBeNull();
    expect(enlaceDelFormularioPublico(null, BORJA, "maraton-sevilla")).toBeNull();
    expect(enlaceDelFormularioPublico("http://nexo.example.es", BORJA, "maraton-sevilla")).toBeNull();
    expect(enlaceDelFormularioPublico("https://{app-del-atleta}", BORJA, "maraton-sevilla")).toBeNull();
  });

  it("lee lo de la base con tolerancia; sin entrenador ni pregunta; si falla, null", async () => {
    expect(formularioDeFila({ slug: "borja", encendido: true })).toEqual(BORJA);
    expect(formularioDeFila({ slug: "borja" })).toEqual({ slug: "borja", encendido: false, nombre: null });
    // La 51: el nombre con el que firma su formulario (sin él, o con la base sin la 51, null: la app cae al perfil).
    expect(formularioDeFila({ slug: "borja", encendido: true, nombre: " Borja Langarica Gines " })).toEqual({ ...BORJA, nombre: "Borja Langarica Gines" });
    expect(formularioDeFila({ slug: "borja", encendido: true, nombre: "   " })).toEqual(BORJA);
    expect(formularioDeFila({ slug: "borja", encendido: true, nombre: 7 })).toEqual(BORJA);
    expect(formularioDeFila({ slug: "Borja", encendido: true })).toBeNull();
    expect(formularioDeFila(null)).toBeNull();

    const rpc = vi.fn(async () => ({ data: { slug: "borja", encendido: true }, error: null }));
    expect(await leerFormularioDelEntrenador({ rpc }, "c1")).toEqual(BORJA);
    expect(rpc).toHaveBeenCalledWith("formulario_publico_del_entrenador", { p_coach: "c1" });
    expect(await leerFormularioDelEntrenador({ rpc }, null)).toBeNull();
    expect(rpc).toHaveBeenCalledTimes(1);
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await leerFormularioDelEntrenador({ rpc: async () => ({ data: null, error: { message: "x", code: "42501" } }) }, "c1")).toBeNull();
  });
});
