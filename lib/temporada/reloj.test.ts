import { describe, expect, it } from "vitest";

import type { IcuEvent } from "@/lib/publish/icu-payload";
import {
  diaCorto,
  estadoDelReloj,
  eventosEnLaVentana,
  fraseDelReloj,
  porEnviar,
  semanasDelReloj,
  semanasPorDelante,
  semanasValidas,
  ventanaDelReloj,
} from "./reloj";

const ev = (id: string, dia: string, name = "Rodaje", description = "Z2"): IcuEvent => ({
  category: "WORKOUT",
  external_id: id,
  start_date_local: `${dia}T00:00:00`,
  type: "Run",
  name,
  description,
});

describe("semanasPorDelante", () => {
  it("null, basura o fuera de 1–8 = 2", () => {
    for (const v of [null, undefined, 0, 9, 1.5, Number.NaN, -1]) expect(semanasPorDelante(v)).toBe(2);
  });
  it("1–8 se respeta", () => {
    expect(semanasPorDelante(1)).toBe(1);
    expect(semanasPorDelante(8)).toBe(8);
  });
  it("semanasValidas solo acepta enteros 1–8", () => {
    expect(semanasValidas(3)).toBe(true);
    expect(semanasValidas("3")).toBe(false);
    expect(semanasValidas(0)).toBe(false);
  });
});

describe("ventanaDelReloj", () => {
  it("domingo 20-dic, 2 semanas: hoy y la siguiente, hasta el 27 dic", () => {
    expect(ventanaDelReloj("2026-12-20", 2)).toEqual({ desde: "2026-12-20", hasta: "2026-12-27" });
  });
  it("lunes 21-dic, 2 semanas: hasta el domingo 3 ene", () => {
    expect(ventanaDelReloj("2026-12-21", 2)).toEqual({ desde: "2026-12-21", hasta: "2027-01-03" });
  });
  it("sin ajuste usa 2", () => {
    expect(ventanaDelReloj("2026-12-21", Number.NaN).hasta).toBe("2027-01-03");
  });
});

describe("semanasDelReloj", () => {
  const semanas = ["2026-12-07", "2026-12-14", "2026-12-21", "2026-12-28", "2027-01-04"].map((w) => ({ id: w, week_start: w }));
  it("la en curso y las N−1 siguientes; nunca las pasadas", () => {
    expect(semanasDelReloj(semanas, "2026-12-16", 2).map((s) => s.id)).toEqual(["2026-12-14", "2026-12-21"]);
    expect(semanasDelReloj(semanas, "2026-12-16", 3).map((s) => s.id)).toEqual(["2026-12-14", "2026-12-21", "2026-12-28"]);
  });
});

describe("eventosEnLaVentana", () => {
  it("nada de antes de hoy ni más allá del horizonte", () => {
    const v = { desde: "2026-12-16", hasta: "2026-12-27" };
    const r = eventosEnLaVentana([ev("a", "2026-12-15"), ev("b", "2026-12-16"), ev("c", "2026-12-27"), ev("d", "2026-12-28")], v);
    expect(r.map((e) => e.external_id)).toEqual(["b", "c"]);
  });
});

describe("porEnviar", () => {
  it("pendientes y cambiadas sí; publicadas y con error no", () => {
    const nuestros = [ev("a", "2026-12-21"), ev("b", "2026-12-22"), ev("c", "2026-12-23"), ev("d", "2026-12-24")];
    const suyos = [
      { external_id: "a", name: "Rodaje", description: "Z2" },
      { external_id: "b", name: "Rodaje", description: "Z3" },
      { external_id: "d", name: "Rodaje", description: "Z2", push_errors: [{ service: "GARMIN", message: "no" }] },
    ];
    expect(porEnviar(nuestros, suyos).map((e) => e.external_id)).toEqual(["b", "c"]);
  });
});

describe("estadoDelReloj y su frase", () => {
  const v = { desde: "2026-12-21", hasta: "2027-01-03" };
  const nuestros = [ev("a", "2026-12-21"), ev("b", "2026-12-23"), ev("c", "2026-12-30")];

  it("todo mandado: hasta el final del horizonte", () => {
    const e = estadoDelReloj(nuestros, new Set(), v);
    expect(fraseDelReloj(e)).toBe("En el reloj hasta el 3 ene");
  });
  it("falta una a mitad: hasta la víspera de la primera que falta", () => {
    expect(fraseDelReloj(estadoDelReloj(nuestros, new Set(["c"]), v))).toBe("En el reloj hasta el 29 dic");
  });
  it("falta la de hoy: Sin enviar", () => {
    expect(fraseDelReloj(estadoDelReloj(nuestros, new Set(["a"]), v))).toBe("Sin enviar");
  });
  it("sin sesiones en el horizonte: Nada que enviar", () => {
    expect(fraseDelReloj(estadoDelReloj([], new Set(), v))).toBe("Nada que enviar");
  });
  it("sin conexión", () => {
    expect(fraseDelReloj({ tipo: "sin_conexion" })).toBe("Sin intervals.icu conectado");
  });
  it("diaCorto", () => {
    expect(diaCorto("2027-01-03")).toBe("3 ene");
    expect(diaCorto("2026-12-29")).toBe("29 dic");
  });
});
