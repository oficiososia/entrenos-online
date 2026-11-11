import { describe, expect, it } from "vitest";

import type { FilaRanking } from "@/lib/grupo-social/contrato";
import {
  COMENTARIO_MAX,
  formatearDistancia,
  formatearDuracion,
  formatearMomento,
  META_POR_DEFECTO_PCT,
  queDelItem,
  tablaDeRankings,
  validarComentario,
  validarItem,
  validarMetaSemanal,
} from "@/lib/grupo-social/comunidad";


describe("validarComentario y validarItem", () => {
  it("comentario de 1..500 caracteres", () => {
    expect(validarComentario(" ¡bien! ")).toEqual({ ok: true, valor: "¡bien!" });
    expect(validarComentario("  ").ok).toBe(false);
    expect(validarComentario("x".repeat(COMENTARIO_MAX + 1)).ok).toBe(false);
  });

  it("ítem: tipo de la lista e id de 1-64", () => {
    expect(validarItem("sesion", "abc")).toEqual({ ok: true, valor: { tipo: "sesion", id: "abc" } });
    expect(validarItem("post", "abc").ok).toBe(false);
    expect(validarItem("insignia", "").ok).toBe(false);
    expect(validarItem("actividad", "x".repeat(65)).ok).toBe(false);
  });
});

describe("validarMetaSemanal", () => {
  it("vacía = la de por defecto (null); entero 1-100, admite «80 %»", () => {
    expect(validarMetaSemanal("")).toEqual({ ok: true, valor: null });
    expect(validarMetaSemanal(null)).toEqual({ ok: true, valor: null });
    expect(validarMetaSemanal("80")).toEqual({ ok: true, valor: 80 });
    expect(validarMetaSemanal("80 %")).toEqual({ ok: true, valor: 80 });
    expect(validarMetaSemanal(100)).toEqual({ ok: true, valor: 100 });
    expect(validarMetaSemanal("0").ok).toBe(false);
    expect(validarMetaSemanal("101").ok).toBe(false);
    expect(validarMetaSemanal("85,5").ok).toBe(false);
    expect(validarMetaSemanal("mucho").ok).toBe(false);
  });

  it("la meta por defecto sale de los parámetros (85)", () => {
    expect(META_POR_DEFECTO_PCT).toBe(85);
  });
});

describe("cómo se lee una fila del feed", () => {
  it("duración y distancia", () => {
    expect(formatearDuracion(45 * 60)).toBe("45 min");
    expect(formatearDuracion(65 * 60)).toBe("1 h 05");
    expect(formatearDuracion(null)).toBeNull();
    expect(formatearDistancia("natacion", 2300)).toBe("2300 m".replace("2300", (2300).toLocaleString("es-ES")));
    expect(formatearDistancia("carrera", 10_500)).toBe("10,5 km");
    expect(formatearDistancia("ciclismo", 100_000)).toBe("100 km");
    expect(formatearDistancia("carrera", 0)).toBeNull();
  });

  it("qué: título, o la insignia con su nombre visible, o el deporte", () => {
    const base = { titulo: null, deporte: null, insignia_clave: null, insignia_periodo: null } as const;
    expect(queDelItem({ ...base, item_tipo: "sesion", titulo: "Series 6x400", deporte: "carrera" })).toBe("Series 6x400");
    expect(queDelItem({ ...base, item_tipo: "actividad", deporte: "natacion" })).toBe("Nado");
    expect(queDelItem({ ...base, item_tipo: "insignia", insignia_clave: "racha_8", insignia_periodo: "2026-W45" })).toBe(
      "8 semanas seguidas",
    );
    expect(queDelItem({ ...base, item_tipo: "insignia", insignia_clave: "primera_distancia", insignia_periodo: "carrera-21100" })).toBe(
      "Primeros 21,1 km corriendo",
    );
  });

  it("el momento va en hora de Madrid", () => {
    expect(formatearMomento("2026-11-03T17:05:00Z")).toMatch(/3 nov.*18:05/);
    expect(formatearMomento("no")).toBe("");
  });
});

describe("tablaDeRankings", () => {
  const fila = (ranking: FilaRanking["ranking"], puesto: number, athlete_id: string, nombre: string, valor: number | string): FilaRanking => ({
    ranking,
    puesto,
    athlete_id,
    nombre,
    valor,
    es_mio: false,
  });

  it("un atleta por fila y un ranking por columna, ordenada por Constancia", () => {
    const t = tablaDeRankings([
      fila("constancia", 2, "b", "Bea R.", 90),
      fila("constancia", 1, "a", "Ana G.", "100"),
      fila("horas", 1, "b", "Bea R.", "7.5"),
      fila("racha", 1, "c", "Carlos P.", 6),
    ]);
    expect(t.map((f) => f.nombre)).toEqual(["Ana G.", "Bea R.", "Carlos P."]);
    expect(t[0]!.celdas.constancia).toEqual({ puesto: 1, texto: "100 %" });
    expect(t[1]!.celdas.horas).toEqual({ puesto: 1, texto: "7,5 h" });
    expect(t[1]!.celdas.racha).toBeNull();
    expect(t[2]!.celdas.racha).toEqual({ puesto: 1, texto: "6 sem." });
  });

  it("Constancia 0 % y Mejora −100 % se marcan «sin sustancia» (nada esta semana): no se coronan con un 1º", () => {
    const t = tablaDeRankings([
      fila("constancia", 1, "a", "Ana G.", 0),
      fila("mejora", 1, "a", "Ana G.", -100),
      fila("mejora", 2, "b", "Bea R.", -40),
      fila("constancia", 2, "b", "Bea R.", 50),
    ]);
    const ana = t.find((f) => f.athleteId === "a")!;
    const bea = t.find((f) => f.athleteId === "b")!;
    expect(ana.celdas.constancia?.sinSustancia).toBe(true);
    expect(ana.celdas.mejora?.sinSustancia).toBe(true);
    expect(bea.celdas.mejora?.sinSustancia).toBeUndefined();
    expect(bea.celdas.constancia?.sinSustancia).toBeUndefined();
  });

  it("ignora rankings que no son del catálogo", () => {
    expect(tablaDeRankings([fila("otro" as FilaRanking["ranking"], 1, "a", "Ana G.", 1)])).toEqual([]);
  });
});
