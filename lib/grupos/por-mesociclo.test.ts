/**
 * La técnica del grupo por mesociclo, lo puro: qué rige en un mesociclo y en
 * una fecha (la suya si es propia, si no la base; la propia vacía también
 * manda), y la etiqueta del chip.
 */

import { describe, expect, it } from "vitest";

import {
  etiquetaDelMesociclo,
  mesocicloDeLaFecha,
  tecnicaQueRige,
  tecnicaQueRigeEnLaFecha,
  type MesocicloDelGrupo,
} from "./por-mesociclo";

function meso(over: Partial<MesocicloDelGrupo> = {}): MesocicloDelGrupo {
  return {
    id: "m1",
    orden: 0,
    nombre: null,
    inicio: "2026-10-05",
    fin: "2026-11-01",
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

describe("etiquetaDelMesociclo", () => {
  it("sin nombre: «Bloque N»; con nombre: el suyo; y las fechas cortas", () => {
    expect(etiquetaDelMesociclo(meso({ orden: 1 }))).toEqual({ nombre: "Bloque 2", fechas: "5 oct – 1 nov" });
    expect(etiquetaDelMesociclo(meso({ nombre: " Base aeróbica " })).nombre).toBe("Base aeróbica");
  });
});
