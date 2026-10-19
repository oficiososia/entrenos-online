/**
 * La semana tipo y la técnica del grupo por mesociclo, lo puro: qué rige en
 * un mesociclo y en una fecha (la suya si es propia, si no la base; la propia
 * vacía también manda), el primer toque sobre una copia de la base, y la
 * etiqueta del chip.
 */

import { describe, expect, it } from "vitest";

import type { DayPreferenceItem } from "@/lib/periodization/day-preferences";
import {
  etiquetaDelMesociclo,
  mesocicloDeLaFecha,
  primerToqueDeLaSemanaTipo,
  semanaTipoQueRige,
  semanaTipoQueRigeEnLaFecha,
  tecnicaQueRige,
  tecnicaQueRigeEnLaFecha,
  type MesocicloDelGrupo,
} from "./por-mesociclo";

const BASE: DayPreferenceItem[] = [
  { disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 2 },
  { disciplineCode: "ciclismo", slotKind: "larga", dayOfWeek: 7 },
];

function meso(over: Partial<MesocicloDelGrupo> = {}): MesocicloDelGrupo {
  return {
    id: "m1",
    orden: 0,
    nombre: null,
    inicio: "2026-10-05",
    fin: "2026-11-01",
    semanaTipoPropia: false,
    prefs: [],
    tecnica: null,
    ...over,
  };
}

describe("mesocicloDeLaFecha", () => {
  const mesos = [meso({ id: "a" }), meso({ id: "b", inicio: "2026-11-02", fin: "2026-11-29" })];
  it("el mesociclo en el que cae el día, con los dos extremos dentro", () => {
    expect(mesocicloDeLaFecha(mesos, "2026-10-05")?.id).toBe("a");
    expect(mesocicloDeLaFecha(mesos, "2026-11-01")?.id).toBe("a");
    expect(mesocicloDeLaFecha(mesos, "2026-11-02")?.id).toBe("b");
  });
  it("fuera del plan: ninguno", () => {
    expect(mesocicloDeLaFecha(mesos, "2026-12-01")).toBeNull();
  });
});

describe("semanaTipoQueRige", () => {
  it("sin mesociclo, o si hereda: la de la temporada", () => {
    expect(semanaTipoQueRige(BASE, null)).toEqual({ prefs: BASE, origen: "temporada" });
    expect(semanaTipoQueRige(BASE, meso())).toEqual({ prefs: BASE, origen: "temporada" });
  });
  it("propia: la suya, también si está vacía", () => {
    const suya: DayPreferenceItem[] = [{ disciplineCode: "natacion", slotKind: "larga", dayOfWeek: 6 }];
    expect(semanaTipoQueRige(BASE, meso({ semanaTipoPropia: true, prefs: suya }))).toEqual({ prefs: suya, origen: "mesociclo" });
    expect(semanaTipoQueRige(BASE, meso({ semanaTipoPropia: true, prefs: [] }))).toEqual({ prefs: [], origen: "mesociclo" });
  });
  it("por fecha: la del mesociclo del día", () => {
    const mesos = [meso({ id: "a" }), meso({ id: "b", inicio: "2026-11-02", fin: "2026-11-29", semanaTipoPropia: true })];
    expect(semanaTipoQueRigeEnLaFecha(BASE, mesos, "2026-10-20").origen).toBe("temporada");
    expect(semanaTipoQueRigeEnLaFecha(BASE, mesos, "2026-11-10")).toEqual({ prefs: [], origen: "mesociclo" });
  });
});

describe("tecnicaQueRige", () => {
  const delGrupo = { carencias: ["patada" as const], nota: null };
  it("hereda: la del grupo", () => {
    expect(tecnicaQueRige(delGrupo, meso())).toEqual({ tecnica: delGrupo, origen: "temporada" });
    expect(tecnicaQueRige(delGrupo, null).origen).toBe("temporada");
  });
  it("propia: la suya; propia vacía: nada, no la del grupo", () => {
    const suya = { carencias: ["respiracion" as const], nota: "bilateral" };
    expect(tecnicaQueRige(delGrupo, meso({ tecnica: { valor: suya } }))).toEqual({ tecnica: suya, origen: "mesociclo" });
    expect(tecnicaQueRige(delGrupo, meso({ tecnica: { valor: null } }))).toEqual({ tecnica: null, origen: "mesociclo" });
  });
  it("por fecha", () => {
    const mesos = [meso({ tecnica: { valor: null } })];
    expect(tecnicaQueRigeEnLaFecha(delGrupo, mesos, "2026-10-10").origen).toBe("mesociclo");
    expect(tecnicaQueRigeEnLaFecha(delGrupo, mesos, "2026-12-10").origen).toBe("temporada");
  });
});

describe("primerToqueDeLaSemanaTipo", () => {
  it("si hereda: copia la base y aplica el gesto sobre la copia, sin tocar la base", () => {
    const base = BASE.map((p) => ({ ...p }));
    const r = primerToqueDeLaSemanaTipo(base, meso(), { disciplina: "ciclismo", tipo: "larga", dia: 6 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.copia).toEqual(BASE);
    expect(r.activar).toBe(true);
    expect(r.prefs).toEqual([
      { disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 2 },
      { disciplineCode: "ciclismo", slotKind: "larga", dayOfWeek: 6 },
      { disciplineCode: "ciclismo", slotKind: "larga", dayOfWeek: 7 },
    ]);
    expect(base).toEqual(BASE);
  });
  it("si ya es propia: sobre lo suyo, sin copia", () => {
    const r = primerToqueDeLaSemanaTipo(BASE, meso({ semanaTipoPropia: true, prefs: [] }), { disciplina: "carrera", tipo: "calidad", dia: 4 });
    expect(r).toEqual({ ok: true, copia: null, activar: true, prefs: [{ disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 4 }] });
  });
  it("quitar el único día de la copia deja una propia vacía", () => {
    const r = primerToqueDeLaSemanaTipo([BASE[1]!], meso(), { disciplina: "ciclismo", tipo: "larga", dia: 7 });
    expect(r).toEqual({ ok: true, copia: [BASE[1]], activar: false, prefs: [] });
  });
  it("el tope de días de calidad, igual que en la base", () => {
    const tres: DayPreferenceItem[] = [2, 4, 6].map((d) => ({ disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: d }));
    expect(primerToqueDeLaSemanaTipo(tres, meso(), { disciplina: "carrera", tipo: "calidad", dia: 1 })).toEqual({ ok: false, motivo: "tope" });
  });
});

describe("etiquetaDelMesociclo", () => {
  it("sin nombre: «Bloque N»; con nombre: el suyo; y las fechas cortas", () => {
    expect(etiquetaDelMesociclo(meso({ orden: 1 }))).toEqual({ nombre: "Bloque 2", fechas: "5 oct – 1 nov" });
    expect(etiquetaDelMesociclo(meso({ nombre: " Base aeróbica " })).nombre).toBe("Base aeróbica");
  });
});
