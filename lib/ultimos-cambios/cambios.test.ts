import { describe, expect, it, vi } from "vitest";

import { avisoDeArrastre, loQueArrastra, type CambioApuntado } from "./cambios";
import { botonDe, deshacerConElRegistro, type RegistroDeAmbito } from "./registro";

const c = (id: string, fecha: string, donde: string | null, deshecho = false): CambioApuntado => ({
  id,
  ambito: "biblioteca",
  tipo: "escribir_entreno",
  que: `cambio ${id}`,
  donde,
  deshecho,
  fecha,
  deshacer: { id },
});

describe("lo que arrastra deshacer un cambio", () => {
  const lista = [
    c("a", "2026-12-20T10:00:00Z", "Z6·N10"),
    c("b", "2026-12-20T11:00:00Z", "Z6·N10"),
    c("c", "2026-12-20T12:00:00Z", "Z6·N9"),
    c("d", "2026-12-20T13:00:00Z", "Z6·N10", true),
  ];
  it("solo los vivos de después en el mismo sitio", () => {
    expect(loQueArrastra(lista, "a").map((x) => x.id)).toEqual(["b"]);
    expect(loQueArrastra(lista, "b")).toEqual([]);
    expect(avisoDeArrastre(lista, "a")).toMatch(/Encima hay 1 cambio en el mismo sitio \(«cambio b»\)/);
    expect(avisoDeArrastre(lista, "c")).toBeNull();
  });
});

describe("el registro de un ámbito", () => {
  const deshacer = vi.fn(async () => ({ ok: true as const }));
  const registro: RegistroDeAmbito = {
    escribir_entreno: { boton: "Deshacer", deshacer },
    descartar_derivada: { boton: "Recuperar", deshacer },
  };
  it("el botón según el tipo; sin token, deshecho o tipo desconocido, ninguno", () => {
    expect(botonDe(registro, { tipo: "descartar_derivada", deshecho: false, deshacer: {} })).toBe("Recuperar");
    expect(botonDe(registro, { tipo: "escribir_entreno", deshecho: true, deshacer: {} })).toBeNull();
    expect(botonDe(registro, { tipo: "escribir_entreno", deshecho: false, deshacer: null })).toBeNull();
    expect(botonDe(registro, { tipo: "otro", deshecho: false, deshacer: {} })).toBeNull();
  });
  it("deshace con el token apuntado y el id de su fila (para reclamarla); se niega con lo ya deshecho", async () => {
    expect(await deshacerConElRegistro(registro, { id: "c-1", tipo: "escribir_entreno", deshecho: false, deshacer: { x: 1 } })).toEqual({ ok: true });
    expect(deshacer).toHaveBeenCalledWith({ x: 1 }, "c-1");
    expect((await deshacerConElRegistro(registro, { id: "c-2", tipo: "escribir_entreno", deshecho: true, deshacer: {} })).ok).toBe(false);
  });
});
