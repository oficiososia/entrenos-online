import { describe, expect, it } from "vitest";

import {
  anteriorDe,
  anteriorDelPeriodo,
  esDia,
  hrefDelPeriodo,
  leerPeriodoCurva,
  motivoFechasInvalidas,
  opcionesDelSelector,
  rangoDelPreset,
  textoDelPeriodo,
  urlPideLaCurva,
} from "./periodo-curva";
import { daysBetween, parseDate } from "@/lib/periodization/utils";

const HOY = "2026-10-15";
const dias = (desde: string, hasta: string) => daysBetween(parseDate(desde), parseDate(hasta));

describe("rangoDelPreset — días enteros que acaban hoy", () => {
  it("30 d y 90 d son exactamente 30 y 90 días, hoy incluido", () => {
    expect(rangoDelPreset("30d", HOY)).toEqual({ desde: "2026-09-16", hasta: HOY });
    expect(rangoDelPreset("90d", HOY)).toEqual({ desde: "2026-07-18", hasta: HOY });
    expect(dias("2026-09-16", HOY)).toBe(30);
    expect(dias("2026-07-18", HOY)).toBe(90);
  });

  it("6 meses y 1 año van por meses de calendario", () => {
    expect(rangoDelPreset("6m", HOY)).toEqual({ desde: "2026-04-16", hasta: HOY });
    expect(rangoDelPreset("1a", HOY)).toEqual({ desde: "2025-10-16", hasta: HOY });
  });

  it("6 meses desde un fin de mes que febrero no tiene cae al día siguiente del último de febrero", () => {
    expect(rangoDelPreset("6m", "2026-08-31")).toEqual({ desde: "2026-03-01", hasta: "2026-08-31" });
  });

  it("«todo» no tiene primer día", () => {
    expect(rangoDelPreset("todo", HOY)).toEqual({ desde: null, hasta: HOY });
  });
});

describe("la temporada — el corte de lib/importacion-tp/temporada.ts (1-nov)", () => {
  it("la actual va del 1-nov a hoy; la anterior es la temporada entera de antes", () => {
    expect(rangoDelPreset("temporada", HOY)).toEqual({ desde: "2025-11-01", hasta: HOY });
    expect(rangoDelPreset("temporada-anterior", HOY)).toEqual({ desde: "2024-11-01", hasta: "2025-10-31" });
  });

  it("el 31-oct aún es la temporada que acaba", () => {
    expect(rangoDelPreset("temporada", "2026-10-31")).toEqual({ desde: "2025-11-01", hasta: "2026-10-31" });
    expect(rangoDelPreset("temporada-anterior", "2026-10-31")).toEqual({
      desde: "2024-11-01",
      hasta: "2025-10-31",
    });
  });

  it("el 1-nov abre la temporada nueva (un día) y la que acaba pasa a ser la anterior", () => {
    expect(rangoDelPreset("temporada", "2026-11-01")).toEqual({ desde: "2026-11-01", hasta: "2026-11-01" });
    expect(rangoDelPreset("temporada-anterior", "2026-11-01")).toEqual({
      desde: "2025-11-01",
      hasta: "2026-10-31",
    });
  });

  it("las etiquetas del selector son las de la temporada", () => {
    const o = opcionesDelSelector(HOY);
    expect(o.map((x) => x.preset)).toEqual([
      "30d", "90d", "6m", "1a", "temporada", "temporada-anterior", "todo", "fechas",
    ]);
    expect(o.find((x) => x.preset === "temporada")?.corta).toBe("Temp. 25/26");
    expect(o.find((x) => x.preset === "temporada-anterior")?.corta).toBe("Temp. 24/25");
  });
});

describe("anteriorDe — la misma duración, justo antes", () => {
  it("30 d contra los 30 de antes", () => {
    expect(anteriorDe({ desde: "2026-09-16", hasta: HOY })).toEqual({ desde: "2026-08-17", hasta: "2026-09-15" });
  });

  it("107 días contra los 107 días que los preceden (la temporada en curso NO usa esto: ver anteriorDelPeriodo)", () => {
    const a = anteriorDe({ desde: "2026-07-01", hasta: HOY });
    expect(a).toEqual({ desde: "2026-03-16", hasta: "2026-06-30" });
    expect(dias(a.desde, a.hasta)).toBe(dias("2026-07-01", HOY));
  });

  it("la temporada anterior entera contra la de antes", () => {
    expect(anteriorDe({ desde: "2025-07-01", hasta: "2026-06-30" })).toEqual({
      desde: "2024-07-01",
      hasta: "2025-06-30",
    });
  });

  it("un día contra el día de antes", () => {
    expect(anteriorDe({ desde: "2026-07-01", hasta: "2026-07-01" })).toEqual({
      desde: "2026-06-30",
      hasta: "2026-06-30",
    });
  });
});

describe("anteriorDelPeriodo — con qué se compara cada periodo", () => {
  it("la temporada en curso contra el MISMO tramo de la temporada pasada (del día del corte al mismo día)", () => {
    expect(anteriorDelPeriodo("temporada", { desde: "2026-07-01", hasta: HOY })).toEqual({
      desde: "2025-07-01",
      hasta: "2025-10-15",
    });
    expect(leerPeriodoCurva({ curva: "temporada" }, HOY).anterior).toEqual({
      desde: "2024-11-01",
      hasta: "2025-10-15",
    });
  });

  it("la temporada por semanas (desde el lunes 29-jun): el anterior empieza el 29-jun de hace un año, con los MISMOS días", () => {
    expect(anteriorDelPeriodo("temporada", { desde: "2026-06-29", hasta: "2026-10-16" })).toEqual({
      desde: "2025-06-29",
      hasta: "2025-10-16",
    });
    // Con un 29 de febrero en las filas, los mismos días acaban un día después del mismo día de calendario.
    expect(anteriorDelPeriodo("temporada", { desde: "2027-07-01", hasta: "2028-03-10" })).toEqual({
      desde: "2026-07-01",
      hasta: "2027-03-11",
    });
  });

  it("el 1-jul (un día de temporada) contra el 1-jul de la pasada", () => {
    expect(anteriorDelPeriodo("temporada", { desde: "2026-07-01", hasta: "2026-07-01" })).toEqual({
      desde: "2025-07-01",
      hasta: "2025-07-01",
    });
  });

  it("el resto de periodos, contra la misma duración justo antes", () => {
    const r = { desde: "2026-09-16", hasta: HOY };
    expect(anteriorDelPeriodo("30d", r)).toEqual(anteriorDe(r));
    expect(anteriorDelPeriodo("temporada-anterior", { desde: "2025-07-01", hasta: "2026-06-30" })).toEqual({
      desde: "2024-07-01",
      hasta: "2025-06-30",
    });
  });
});

describe("leerPeriodoCurva — de la URL al periodo", () => {
  it("sin nada: 90 d comparando con los 90 de antes", () => {
    const p = leerPeriodoCurva({}, HOY);
    expect(p).toMatchObject({
      preset: "90d",
      desde: "2026-07-18",
      hasta: HOY,
      anterior: { desde: "2026-04-19", hasta: "2026-07-17" },
      comparar: true,
      aviso: null,
    });
  });

  it("un periodo desconocido cae a 90 d", () => {
    expect(leerPeriodoCurva({ curva: "2-semanas" }, HOY).preset).toBe("90d");
  });

  it("si el parámetro llega repetido, manda el primero", () => {
    expect(leerPeriodoCurva({ curva: ["30d", "1a"] }, HOY).preset).toBe("30d");
  });

  it("«todo» no tiene anterior aunque se pida comparar", () => {
    const p = leerPeriodoCurva({ curva: "todo" }, HOY);
    expect(p).toMatchObject({ desde: null, hasta: HOY, anterior: null, comparar: true });
  });

  it("comparar=no quita el anterior", () => {
    const p = leerPeriodoCurva({ curva: "1a", comparar: "no" }, HOY);
    expect(p.comparar).toBe(false);
    expect(p.anterior).toBeNull();
  });

  it("fechas válidas: ese rango y el anterior de igual duración", () => {
    const p = leerPeriodoCurva({ curva: "fechas", desde: "2025-01-01", hasta: "2025-03-31" }, HOY);
    expect(p).toMatchObject({
      preset: "fechas",
      desde: "2025-01-01",
      hasta: "2025-03-31",
      anterior: { desde: "2024-10-03", hasta: "2024-12-31" },
      fechasPedidas: { desde: "2025-01-01", hasta: "2025-03-31" },
      aviso: null,
    });
  });

  it("un «hasta» futuro se recorta a hoy (el título dice el periodo real)", () => {
    const p = leerPeriodoCurva({ curva: "fechas", desde: "2026-10-01", hasta: "2027-01-01" }, HOY);
    expect(p).toMatchObject({ desde: "2026-10-01", hasta: HOY, aviso: null });
  });

  it.each<[{ desde: string; hasta?: string }, string]>([
    [{ desde: "2026-03-01", hasta: "2026-01-01" }, "«Desde» va después de «hasta»."],
    [{ desde: "2026-02-30", hasta: "2026-03-01" }, "Fecha no válida."],
    [{ desde: "01/02/2026", hasta: "2026-03-01" }, "Fecha no válida."],
    [{ desde: "2026-03-01" }, "Faltan fechas."],
    [{ desde: "2026-11-01", hasta: "2026-12-01" }, "«Desde» es posterior a hoy."],
    // Un año absurdo no llega a ninguna cuenta (antes tumbaba la ficha entera).
    [{ desde: "1026-10-01", hasta: "2026-10-16" }, "«Desde» es anterior a 2000."],
    [{ desde: "1999-12-31", hasta: "2026-10-16" }, "«Desde» es anterior a 2000."],
  ])("fechas inválidas %o: aviso y la curva cae a 90 d", (fechas, aviso) => {
    const p = leerPeriodoCurva({ curva: "fechas", ...fechas }, HOY);
    expect(p.preset).toBe("fechas");
    expect(p.aviso).toBe(aviso);
    expect(p.desde).toBe("2026-07-18");
    expect(p.hasta).toBe(HOY);
    expect(p.fechasPedidas).toEqual({ desde: fechas.desde ?? "", hasta: fechas.hasta ?? "" });
  });

  it("motivoFechasInvalidas y esDia", () => {
    expect(motivoFechasInvalidas("2026-01-01", "2026-01-01", HOY)).toBeNull();
    expect(esDia("2024-02-29")).toBe(true);
    expect(esDia("2025-02-29")).toBe(false);
    expect(esDia(undefined)).toBe(false);
  });
});

describe("la URL y el título", () => {
  const base = "/athletes/a1/analysis";

  it("el enlace lleva siempre `curva=` (abre «Carga») y solo lo que el periodo usa", () => {
    expect(hrefDelPeriodo(base, { preset: "1a", comparar: true })).toBe(`${base}?curva=1a`);
    expect(hrefDelPeriodo(base, { preset: "90d", comparar: false })).toBe(`${base}?curva=90d&comparar=no`);
    expect(hrefDelPeriodo(base, { preset: "30d", comparar: true, desde: "2026-01-01" })).toBe(`${base}?curva=30d`);
    expect(
      hrefDelPeriodo(base, { preset: "fechas", comparar: true, desde: "2026-01-01", hasta: "2026-02-01" }),
    ).toBe(`${base}?curva=fechas&desde=2026-01-01&hasta=2026-02-01`);
  });

  it("urlPideLaCurva", () => {
    expect(urlPideLaCurva({ curva: "todo" })).toBe(true);
    expect(urlPideLaCurva({})).toBe(false);
  });

  it("el título dice el periodo real; en «todo», desde la primera salida con potencia", () => {
    expect(textoDelPeriodo({ desde: "2025-07-01", hasta: "2026-06-30" }, null)).toBe("1 jul 2025 – 30 jun 2026");
    expect(textoDelPeriodo({ desde: null, hasta: HOY }, "2026-03-28")).toBe("28 mar 2026 – 15 oct 2026");
    expect(textoDelPeriodo({ desde: null, hasta: HOY }, null)).toBe("todo");
  });
});
