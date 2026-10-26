import { describe, expect, it } from "vitest";

import { formatDuration, formatVolume } from "@/lib/format";
import {
  diferenciasDeDosis,
  estadoFrenteAlGrupo,
  fraseDeCambio,
  fundirCambio,
  hayDiferencia,
  nombreDeEntreno,
  tipoDeCambio,
} from "./cambios-del-atleta";

const SERIES_MARTES = { fecha: "2026-10-20", titulo: null, workoutId: 702, disciplina: "carrera", zona: "Z5" };
const RODAJE_MARTES = { fecha: "2026-10-20", titulo: null, workoutId: 261, disciplina: "carrera", zona: "Z2" };
const SERIES_JUEVES = { ...SERIES_MARTES, fecha: "2026-10-22" };

describe("la frase de un cambio individual — que se vea, corta y con solo lo que cambia", () => {
  it("cambiado por otro entreno: lo que tenía el grupo → lo que tiene ahora", () => {
    expect(fraseDeCambio("Luis", { tipo: "cambiado", antes: SERIES_MARTES, despues: RODAJE_MARTES })).toBe(
      "Luis · mar · Carrera Z5 → Carrera Z2",
    );
  });
  it("movido: mismo entreno, otro día", () => {
    expect(fraseDeCambio("Luis", { tipo: "movido", antes: SERIES_MARTES, despues: SERIES_JUEVES })).toBe(
      "Luis · Carrera Z5 · mar → jue",
    );
  });
  it("quitado (lápida)", () => {
    expect(fraseDeCambio("Luis", { tipo: "quitado", antes: SERIES_MARTES, despues: null })).toBe("Luis · mar · Carrera Z5 · quitado");
  });
  it("misma disciplina y zona con otra notación: solo el trozo que cambia", () => {
    const antes = { fecha: "2026-10-19", titulo: "10’PZ4/bajada; 7’ prog PZ4-PZ5/bajada; 5’PZ5/bajada; 1’all out", workoutId: 1153, disciplina: "ciclismo", zona: "Z6" };
    const despues = { fecha: "2026-10-19", titulo: "10’PZ4/bajada; 5’ prog PZ4-PZ5/bajada; 5’PZ5/bajada; 1’all out", workoutId: 1017 };
    expect(fraseDeCambio("Miguel", { tipo: "cambiado", antes, despues })).toBe(
      "Miguel · lun · Bici Z6: 7’ prog PZ4-PZ5/bajada → 5’ prog PZ4-PZ5/bajada",
    );
  });
  it("solo el calentamiento", () => {
    const antes = { ...SERIES_MARTES, calentamiento: null };
    const despues = { ...SERIES_MARTES, calentamiento: "cal-1" };
    expect(fraseDeCambio("Luis", { tipo: "cambiado", antes, despues })).toBe("Luis · mar · calentamiento");
  });
  it("con título, usa su título", () => {
    expect(nombreDeEntreno({ fecha: "2026-10-20", titulo: "Series 6×1000", workoutId: 1 })).toBe("Series 6×1000");
  });
});

describe("guardar sin cambiar nada no es un cambio individual (hayDiferencia)", () => {
  it("la misma foto (lo que registró en producción un «guardar» sin tocar nada): no hay diferencia", () => {
    const foto = { fecha: "2026-10-19", titulo: "10’PZ4/bajada; 1’all out", workoutId: 1153 };
    expect(hayDiferencia({ tipo: "cambiado", antes: { ...foto, disciplina: "ciclismo", zona: "Z6" }, despues: foto })).toBe(false);
    expect(hayDiferencia({ tipo: "movido", antes: SERIES_MARTES, despues: SERIES_MARTES })).toBe(false);
  });
  it("otro día, otro entreno, otro calentamiento o quitarlo: sí", () => {
    expect(hayDiferencia({ tipo: "movido", antes: SERIES_MARTES, despues: SERIES_JUEVES })).toBe(true);
    expect(hayDiferencia({ tipo: "cambiado", antes: SERIES_MARTES, despues: RODAJE_MARTES })).toBe(true);
    expect(hayDiferencia({ tipo: "cambiado", antes: { ...SERIES_MARTES, calentamiento: null }, despues: { ...SERIES_MARTES, calentamiento: "c" } })).toBe(true);
    expect(hayDiferencia({ tipo: "quitado", antes: SERIES_MARTES, despues: null })).toBe(true);
  });
  it("una foto antigua sin calentamiento no cuenta como cambio de calentamiento", () => {
    expect(hayDiferencia({ tipo: "cambiado", antes: SERIES_MARTES, despues: { ...SERIES_MARTES, calentamiento: null } })).toBe(false);
  });
  it("otra duración u otra distancia: sí, y la frase lo dice; una foto antigua sin ellas no cuenta", () => {
    const antes = { ...SERIES_MARTES, duracionS: 3600, distanciaM: 10000 };
    const masLarga = { ...antes, duracionS: 4500 };
    const masLejos = { ...antes, distanciaM: 12000 };
    expect(hayDiferencia({ tipo: "cambiado", antes, despues: masLarga })).toBe(true);
    expect(hayDiferencia({ tipo: "cambiado", antes, despues: masLejos })).toBe(true);
    expect(hayDiferencia({ tipo: "cambiado", antes, despues: { ...antes } })).toBe(false);
    expect(hayDiferencia({ tipo: "cambiado", antes: SERIES_MARTES, despues: masLarga })).toBe(false);
    expect(fraseDeCambio("Luis", { tipo: "cambiado", antes, despues: masLarga })).toBe("Luis · mar · duración");
    expect(fraseDeCambio("Luis", { tipo: "cambiado", antes, despues: masLejos })).toBe("Luis · mar · distancia");
  });
  it("otra hora: sí, y la frase lo dice; «07:00:00» y «07:00» son la misma; una foto antigua sin hora no cuenta", () => {
    const antes = { ...SERIES_MARTES, hora: "07:00:00" };
    const tarde = { ...SERIES_MARTES, hora: "18:30" };
    expect(hayDiferencia({ tipo: "cambiado", antes, despues: tarde })).toBe(true);
    expect(fraseDeCambio("Luis", { tipo: "cambiado", antes, despues: tarde })).toBe("Luis · mar · hora");
    expect(hayDiferencia({ tipo: "cambiado", antes, despues: { ...SERIES_MARTES, hora: "07:00" } })).toBe(false);
    expect(hayDiferencia({ tipo: "cambiado", antes: SERIES_MARTES, despues: tarde })).toBe(false);
  });
});

describe("diferenciasDeDosis — lo que cambia entre lo suyo y lo del grupo en la vista previa de «Aplicar»", () => {
  it("solo lo distinto, escrito como en la tarjeta", () => {
    expect(
      diferenciasDeDosis(
        { duracionS: 5400, distanciaM: 3000, hora: "18:00:00" },
        { duracionS: 3600, distanciaM: 3000, hora: "07:30" },
      ),
    ).toEqual([
      { que: "duracion", suyo: formatDuration(5400), grupo: formatDuration(3600) },
      { que: "hora", suyo: "18:00", grupo: "07:30" },
    ]);
    expect(diferenciasDeDosis({ duracionS: null, distanciaM: 2500 }, { duracionS: null, distanciaM: 2000 })).toEqual([
      { que: "distancia", suyo: formatVolume(2500), grupo: formatVolume(2000) },
    ]);
  });
  it("sin valor, «—»; una hora que no se sabe no se compara; igual, nada", () => {
    expect(diferenciasDeDosis({ duracionS: 3600, distanciaM: null, hora: null }, { duracionS: null, distanciaM: null, hora: "07:00" })).toEqual([
      { que: "duracion", suyo: formatDuration(3600), grupo: "—" },
      { que: "hora", suyo: "—", grupo: "07:00" },
    ]);
    expect(diferenciasDeDosis({ duracionS: 3600, distanciaM: null }, { duracionS: 3600, distanciaM: null, hora: "07:00" })).toEqual([]);
  });
});

describe("registrar sin perder lo que tenía el grupo", () => {
  it("cada gesto, su tipo", () => {
    expect(tipoDeCambio("editar")).toBe("cambiado");
    expect(tipoDeCambio("mover")).toBe("movido");
    expect(tipoDeCambio("quitar")).toBe("quitado");
  });

  it("mover y luego editar: queda «cambiado» y el ANTES sigue siendo lo del grupo", () => {
    const primero = fundirCambio(null, {
      tipo: "movido",
      antes: SERIES_MARTES,
      despues: SERIES_JUEVES,
      assignmentId: "a1",
      revisionVista: 1,
    });
    const segundo = fundirCambio(primero, {
      tipo: "cambiado",
      antes: SERIES_JUEVES, // lo que el camino de edición veía: ya movido
      despues: { ...RODAJE_MARTES, fecha: "2026-10-22" },
      assignmentId: "a1",
      revisionVista: 1,
    });
    expect(segundo.tipo).toBe("cambiado");
    expect(segundo.antes).toEqual(SERIES_MARTES);
  });

  it("quitar después de cambiar: lápida, sin fila", () => {
    const c = fundirCambio(
      { tipo: "cambiado", antes: SERIES_MARTES, despues: RODAJE_MARTES, assignmentId: "a1", revisionVista: 1 },
      { tipo: "quitado", antes: RODAJE_MARTES, despues: null, assignmentId: null, revisionVista: 2 },
    );
    expect(c).toMatchObject({ tipo: "quitado", despues: null, assignmentId: null, revisionVista: 2 });
    expect(c.antes).toEqual(SERIES_MARTES);
  });
});

describe("estadoFrenteAlGrupo", () => {
  it("sin override: del grupo; con override al día: cambiado; el grupo cambió después: conflicto", () => {
    expect(estadoFrenteAlGrupo(null, 3)).toBe("del_grupo");
    expect(estadoFrenteAlGrupo({ revisionVista: 3 }, 3)).toBe("cambiado");
    expect(estadoFrenteAlGrupo({ revisionVista: 2 }, 3)).toBe("conflicto");
  });
});
