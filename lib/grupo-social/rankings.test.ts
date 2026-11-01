import { describe, expect, it } from "vitest";

import type { FilaRanking } from "@/lib/grupo-social/contrato";
import { RANKINGS, esClaveRanking, formatearValor, tarjetasDeRanking } from "@/lib/grupo-social/rankings";

const fila = (ranking: FilaRanking["ranking"], puesto: number, nombre: string, valor: number | string, es_mio = false): FilaRanking => ({
  ranking,
  puesto,
  athlete_id: nombre,
  nombre,
  valor,
  es_mio,
});

describe("rankings", () => {
  it("Horas va la última del carrusel", () => {
    expect(RANKINGS.map((r) => r.clave)).toEqual(["constancia", "racha", "mejora", "anima", "horas"]);
    expect(esClaveRanking("horas")).toBe(true);
    expect(esClaveRanking("pulso")).toBe(false);
  });

  it("formatea cada valor", () => {
    expect(formatearValor("constancia", 92)).toBe("92 %");
    expect(formatearValor("racha", "6")).toBe("6 sem.");
    expect(formatearValor("mejora", 15)).toBe("+15 %");
    expect(formatearValor("mejora", -8)).toBe("−8 %");
    expect(formatearValor("mejora", 0)).toBe("0 %");
    expect(formatearValor("anima", 12)).toBe("12");
    expect(formatearValor("horas", "7.5")).toBe("7,5 h");
    expect(formatearValor("horas", 7)).toBe("7 h");
    expect(formatearValor("horas", "x")).toBe("—");
  });

  it("podio + tu puesto, nunca la cola", () => {
    const t = tarjetasDeRanking([
      fila("constancia", 1, "Ana G.", 100),
      fila("constancia", 2, "Luis P.", 90),
      fila("constancia", 3, "Eva R.", 85),
      fila("constancia", 7, "Yo M.", 50, true),
    ]);
    const c = t.find((x) => x.clave === "constancia")!;
    expect(c.podio.map((p) => p.nombre)).toEqual(["Ana G.", "Luis P.", "Eva R."]);
    expect(c.tuPuesto?.puesto).toBe(7);
    expect(c.enElPodio).toBe(false);
  });

  it("si estás en el podio no se repite tu puesto; con empates el podio puede tener más de tres", () => {
    const t = tarjetasDeRanking([
      fila("racha", 1, "Ana G.", 8),
      fila("racha", 2, "Yo M.", 6, true),
      fila("racha", 3, "Eva R.", 5),
      fila("racha", 3, "Bea S.", 5),
    ]);
    const r = t.find((x) => x.clave === "racha")!;
    expect(r.enElPodio).toBe(true);
    expect(r.tuPuesto).toBeNull();
    expect(r.podio.map((p) => p.nombre)).toEqual(["Ana G.", "Yo M.", "Bea S.", "Eva R."]);
  });

  it("los rankings vacíos también salen (para decir «aún nadie»)", () => {
    const t = tarjetasDeRanking([]);
    expect(t).toHaveLength(5);
    expect(t.every((x) => x.podio.length === 0 && x.tuPuesto === null)).toBe(true);
  });
});
