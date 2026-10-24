/** Lo ya puesto cuando entra o sale una lesión: «Revisar» y «Devolver». Puro. */
import { describe, expect, it } from "vitest";

import { entrada } from "@/lib/athletes/lesiones/datos-de-prueba";
import { filasParaDevolver, lineasParaRevisar, type AjusteVivo, type SesionYaPuesta } from "@/lib/athletes/lesiones/lo-ya-puesto";

const s = (over: Partial<SesionYaPuesta>): SesionYaPuesta => ({
  id: "a1",
  fecha: "2026-10-28",
  microcycleId: "mc1",
  disciplina: "carrera",
  zona: "Z4",
  workoutId: 304,
  titulo: null,
  duracionS: 3600,
  peldano: 1,
  groupSlotId: null,
  status: "planned",
  ...over,
});

const { sesiones: _s, ...E } = entrada();
void _s;

const aj = (over: Partial<AjusteVivo>): AjusteVivo => ({
  id: "j1",
  injuryId: "inj",
  assignmentId: "a1",
  slotId: null,
  accion: "sustituir",
  antes: { fecha: "2026-10-28", workoutId: 304, titulo: null, duracionS: 3600, disciplina: "carrera", zona: "Z4", microcycleId: "mc1" },
  despues: { fecha: "2026-10-28", workoutId: 204, titulo: null, duracionS: 3600, disciplina: "ciclismo", zona: "Z4", microcycleId: "mc1" },
  porque: "por lesión: …",
  ...over,
});

describe("lineasParaRevisar", () => {
  it("lo planificado de hoy en adelante que la lesión cambia; ni lo hecho, ni lo pasado, ni lo ya revisado", () => {
    const m = lineasParaRevisar(
      [
        s({}),
        s({ id: "hecha", status: "completed" }),
        s({ id: "pasada", fecha: "2026-10-20" }),
        s({ id: "revisada" }),
        s({ id: "nado", disciplina: "natacion", workoutId: 104, fecha: "2026-10-29" }),
      ],
      [aj({ assignmentId: "revisada", accion: "como_el_grupo" })],
      E,
    );
    expect([...m.keys()]).toEqual(["a1"]);
  });
});

describe("filasParaDevolver", () => {
  const deAlta = new Set(["inj"]);
  it("lo adaptado que sigue igual se devuelve; lo que él tocó después, no", () => {
    expect(filasParaDevolver([aj({})], deAlta, [s({ workoutId: 204 })], "2026-10-22").map((f) => f.ajusteId)).toEqual(["j1"]);
    expect(filasParaDevolver([aj({})], deAlta, [s({ workoutId: 999 })], "2026-10-22")).toEqual([]);
    expect(filasParaDevolver([aj({})], deAlta, [s({ workoutId: 204, status: "completed" })], "2026-10-22")).toEqual([]);
  });

  it("solo de lesiones de alta, de hoy en adelante, y nunca «Dejar como está»", () => {
    expect(filasParaDevolver([aj({})], new Set(), [s({ workoutId: 204 })], "2026-10-22")).toEqual([]);
    expect(filasParaDevolver([aj({})], deAlta, [s({ workoutId: 204 })], "2026-10-30")).toEqual([]);
    expect(filasParaDevolver([aj({ accion: "como_el_grupo" })], deAlta, [s({ workoutId: 304 })], "2026-10-22")).toEqual([]);
  });

  it("lo quitado vuelve si se sabe qué era y dónde iba", () => {
    const quitada = aj({ id: "q", accion: "quitar", assignmentId: null, despues: null });
    expect(filasParaDevolver([quitada], deAlta, [], "2026-10-22").map((f) => f.ajusteId)).toEqual(["q"]);
    const sinSitio = aj({ id: "q2", accion: "quitar", assignmentId: null, despues: null, antes: { ...aj({}).antes!, microcycleId: null } });
    expect(filasParaDevolver([sinSitio], deAlta, [], "2026-10-22")).toEqual([]);
  });
});
