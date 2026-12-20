import { describe, expect, it } from "vitest";

import type { AccionDeAplicar } from "@/lib/grupos/aplicar-plan";

import { avisosSinVer, cambiosDelAtleta, cambiosEnElResumen, diaCorto, diaEnMadrid, fraseDelAviso, type AplicacionParaElAviso } from "./aviso-del-grupo";

const entreno = (workoutId: number | null, titulo: string | null) =>
  ({ workoutId, titulo, nivel: null, peldano: null, totalPeldanos: 0, motivo: "exacto", nota: null }) as never;

describe("fraseDelAviso", () => {
  it("dice cuántas y qué día, en singular y plural", () => {
    expect(fraseDelAviso(3, "2026-12-20")).toBe("El grupo cambió 3 sesiones el 20-dic");
    expect(fraseDelAviso(1, "2027-01-05")).toBe("El grupo cambió 1 sesión el 5-ene");
    expect(diaCorto("2026-08-01")).toBe("1-ago");
  });

  it("el día es el de Madrid, no el de UTC", () => {
    expect(diaEnMadrid("2026-12-20T23:30:00Z")).toBe("2026-12-21");
    expect(diaEnMadrid("2026-07-20T21:59:00Z")).toBe("2026-07-20");
  });
});

describe("cambiosDelAtleta", () => {
  const acciones: AccionDeAplicar[] = [
    { tipo: "crear", huecoId: "h2", fechaDelGrupo: "2026-12-23", fecha: "2026-12-23", weekStart: "2026-12-21", entreno: entreno(501, null), revision: 1, duracionS: null, distanciaM: null, marcoEditado: null, hora: null, aviso: null, movidoA: null },
    {
      tipo: "reemplazar",
      huecoId: "h1",
      fechaDelGrupo: "2026-12-22",
      fecha: "2026-12-22",
      weekStart: "2026-12-21",
      assignmentId: "f1",
      antes: { fecha: "2026-12-22", workoutId: 500, titulo: null },
      entreno: entreno(null, "Rodaje 45' Z2"),
      revision: 2,
      duracionS: null,
      distanciaM: null,
      marcoEditado: null,
      hora: null,
      aviso: null,
      movidoA: null,
      adoptado: false,
    },
    { tipo: "quitar", huecoId: "h3", fechaDelGrupo: "2026-12-24", fecha: "2026-12-24", assignmentId: "f3", motivo: "hueco_borrado" },
    // Nada de esto le cambia el calendario:
    { tipo: "respetado", huecoId: "h4", fechaDelGrupo: "2026-12-25", override: { slotId: "h4", tipo: "cambiado", assignmentId: "f4", revisionVista: 1 } },
    { tipo: "conflicto", huecoId: "h5", fechaDelGrupo: "2026-12-25", override: { slotId: "h5", tipo: "cambiado", assignmentId: "f5", revisionVista: 1 }, revisionDelGrupo: 2 },
    { tipo: "pasado", huecoId: "h6", fechaDelGrupo: "2026-12-19" },
    { tipo: "sin_cambio", huecoId: "h7", fechaDelGrupo: "2026-12-26", assignmentId: "f7" },
  ];

  it("entra, cambia y sale, por fecha, con su título; lo respetado, los choques y lo pasado no", () => {
    const cs = cambiosDelAtleta(
      acciones,
      (w, t) => t ?? (w != null ? `Entreno ${w}` : null),
      (id) => (id === "f3" ? { workoutId: null, titulo: "Series 6x400" } : null),
    );
    expect(cs).toEqual([
      { huecoId: "h1", tipo: "cambia", fecha: "2026-12-22", titulo: "Rodaje 45' Z2" },
      { huecoId: "h2", tipo: "entra", fecha: "2026-12-23", titulo: "Entreno 501" },
      { huecoId: "h3", tipo: "sale", fecha: "2026-12-24", titulo: "Series 6x400" },
    ]);
  });
});

describe("cambiosEnElResumen", () => {
  it("lee lo suyo y descarta lo que no tiene forma", () => {
    const resumen = {
      por_atleta: [
        { athlete_id: "otro", cambios: [{ huecoId: "x", tipo: "entra", fecha: "2026-12-22", titulo: "X" }] },
        {
          athlete_id: "ana",
          cambios: [
            { huecoId: "h1", tipo: "cambia", fecha: "2026-12-22", titulo: "Rodaje" },
            { huecoId: "h2", tipo: "raro", fecha: "2026-12-22" },
            { huecoId: "h3", tipo: "sale", fecha: "mañana" },
            null,
          ],
        },
      ],
    };
    expect(cambiosEnElResumen(resumen, "ana")).toEqual({ cambios: [{ huecoId: "h1", tipo: "cambia", fecha: "2026-12-22", titulo: "Rodaje" }], sinDetalle: 0 });
    expect(cambiosEnElResumen(resumen, "nadie")).toEqual({ cambios: [], sinDetalle: 0 });
    expect(cambiosEnElResumen(null, "ana")).toEqual({ cambios: [], sinDetalle: 0 });
  });

  it("sin detalle, cuenta lo que entra, cambia y sale", () => {
    expect(cambiosEnElResumen({ por_atleta: [{ athlete_id: "ana", entran: 2, cambian: 1, quitan: 1, tuyos: 5 }] }, "ana")).toEqual({ cambios: [], sinDetalle: 4 });
  });
});

describe("avisosSinVer", () => {
  const c = (huecoId: string, tipo: "entra" | "cambia" | "sale", fecha = "2026-12-22") => ({ huecoId, tipo, fecha, titulo: huecoId });
  const ap = (id: string, creadoEn: string, cambios: AplicacionParaElAviso["cambios"], sinDetalle = 0): AplicacionParaElAviso => ({ id, creadoEn, cambios, sinDetalle });

  it("uno por día, del más reciente al más antiguo, sin los vistos", () => {
    const avisos = avisosSinVer(
      [
        ap("a1", "2026-12-19T10:00:00Z", [c("h1", "entra")]),
        ap("a2", "2026-12-20T09:00:00Z", [c("h1", "cambia"), c("h2", "entra")]),
        ap("a3", "2026-12-20T11:00:00Z", [c("h3", "sale", "2026-12-23")]),
        ap("a4", "2026-12-18T11:00:00Z", [c("h9", "sale")]),
      ],
      new Set(["a4"]),
    );
    expect(avisos.map((a) => [a.dia, a.frase, a.aplicaciones])).toEqual([
      ["2026-12-20", "El grupo cambió 3 sesiones el 20-dic", ["a2", "a3"]],
      ["2026-12-19", "El grupo cambió 1 sesión el 19-dic", ["a1"]],
    ]);
    expect(avisos[0]!.cambios.map((x) => `${x.huecoId}:${x.tipo}`)).toEqual(["h1:cambia", "h2:entra", "h3:sale"]);
  });

  it("la misma sesión dos veces el mismo día cuenta una; la que entró y salió, ninguna", () => {
    const avisos = avisosSinVer(
      [
        ap("a1", "2026-12-20T08:00:00Z", [c("h1", "entra"), c("h2", "cambia")]),
        ap("a2", "2026-12-20T09:00:00Z", [c("h1", "cambia"), c("h2", "cambia")]),
        ap("a3", "2026-12-20T10:00:00Z", [c("h3", "entra")]),
        ap("a4", "2026-12-20T11:00:00Z", [c("h3", "sale")]),
      ],
      new Set(),
    );
    expect(avisos).toHaveLength(1);
    expect(avisos[0]!.cambios.map((x) => `${x.huecoId}:${x.tipo}`)).toEqual(["h1:entra", "h2:cambia"]);
    expect(avisos[0]!.frase).toBe("El grupo cambió 2 sesiones el 20-dic");
    // «Entendido» marca todas las del día, también las que se anularon.
    expect(avisos[0]!.aplicaciones).toEqual(["a1", "a2", "a3", "a4"]);
  });

  it("un día sin sesiones cambiadas no avisa; las de antes sin detalle sí cuentan", () => {
    expect(avisosSinVer([ap("a1", "2026-12-20T08:00:00Z", [])], new Set())).toEqual([]);
    const [a] = avisosSinVer([ap("a1", "2026-12-20T08:00:00Z", [], 2)], new Set());
    expect(a!.frase).toBe("El grupo cambió 2 sesiones el 20-dic");
    expect(a!.cambios).toEqual([]);
  });
});
