import { describe, expect, it } from "vitest";

import { ejemploDePedido, leerPedido } from "./leer-pedido";

/** Lo que escribiría quien copia el ejemplo: sin los puntos del final. */
const sinPuntos = (t: string) => t.replace(/…$/, "");

describe("ejemploDePedido", () => {
  it.each([["natacion"], ["ciclismo"], ["carrera"]] as const)(
    "en %s es un pedido completo de esa disciplina",
    (disciplina) => {
      const pedido = leerPedido(sinPuntos(ejemploDePedido(disciplina)), { disciplina });
      expect(pedido.disciplina).toBe(disciplina);
      expect(pedido.falta).toEqual([]);
    },
  );

  it("en natación no habla de bici ni de horas", () => {
    expect(ejemploDePedido("natacion")).not.toMatch(/bici|\bh\b/);
  });

  it("sin disciplina, el ejemplo la dice y se entiende", () => {
    const pedido = leerPedido(sinPuntos(ejemploDePedido(null)));
    expect(pedido.disciplina).toBe("ciclismo");
    expect(pedido.falta).toEqual([]);
  });
});
