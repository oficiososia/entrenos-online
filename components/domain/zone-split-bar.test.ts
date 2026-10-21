import { describe, expect, it } from "vitest";

import {
  describeZoneSplit,
  summarizeZoneSplit,
} from "@/components/domain/zone-split-bar";
import { sessionZoneSplit } from "@/lib/workouts/session-zone-split";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";

const S = (steps: Step[]): WorkoutStructure => ({ version: 1, steps });
const work = (s: number, z: string): Step => ({
  type: "interval",
  duration_s: s,
  target: { zone: z },
});
const rest = (s: number, z = "Z1"): Step => ({
  type: "rest",
  duration_s: s,
  target: { zone: z },
});
const rep = (n: number, children: Step[]): Step => ({
  type: "repeat",
  reps: n,
  children,
});

/** El caso del entrenador: 2x20' Z4 + 6x15" Z7. */
const CASO_Z4_Z7 = S([
  work(900, "Z1"),
  rep(2, [work(1200, "Z4"), rest(300)]),
  rep(6, [work(15, "Z7"), rest(45)]),
]);

describe("summarizeZoneSplit", () => {
  it("ordena la BARRA por zona ascendente — se lee de suave a dura", () => {
    const s = summarizeZoneSplit(sessionZoneSplit(CASO_Z4_Z7));
    expect(s.slices.map((x) => x.zone)).toEqual(["Z1", "Z4", "Z7"]);
  });

  it("ordena los CÓDIGOS por dosis descendente y deja Z1 fuera", () => {
    const s = summarizeZoneSplit(sessionZoneSplit(CASO_Z4_Z7));
    // Z4 lleva 2400 s de trabajo; Z7, 90 s. Z1 es sostén: no se nombra.
    expect(s.workZones).toEqual(["Z4", "Z7"]);
  });

  it("los porcentajes suman 100 y usan el total del split", () => {
    const s = summarizeZoneSplit(sessionZoneSplit(CASO_Z4_Z7));
    const suma = s.slices.reduce((a, x) => a + x.pct, 0);
    expect(suma).toBeCloseTo(100, 6);
  });

  it("un peldaño mono-zona deja UNA sola zona de trabajo", () => {
    const s = summarizeZoneSplit(
      sessionZoneSplit(S([rep(4, [work(360, "Z3"), rest(120)])])),
    );
    expect(s.workZones).toEqual(["Z3"]);
  });

  it("la dosis sin zona declarada se conserva como tramo `null`, no se descarta", () => {
    const s = summarizeZoneSplit(
      sessionZoneSplit(
        S([work(600, "Z4"), { type: "interval", duration_s: 600 } as Step]),
      ),
    );
    expect(s.slices.some((x) => x.zone === null)).toBe(true);
    expect(s.total).toBe(1200);
  });

  it("reparte la rampa a sus dos extremos (convención RAMP_SPLIT_FRACTION)", () => {
    const rampa: Step = {
      type: "ramp",
      duration_s: 600,
      ramp_from: { zone: "Z2" },
      ramp_to: { zone: "Z4" },
    };
    const s = summarizeZoneSplit(sessionZoneSplit(S([rampa])));
    expect(s.slices.map((x) => x.zone)).toEqual(["Z2", "Z4"]);
    expect(s.slices.every((x) => x.amount === 300)).toBe(true);
  });

  it("natación: detecta la unidad por DISTANCIA", () => {
    const nado = S([
      rep(8, [
        { type: "interval", distance_m: 100, target: { zone: "Z4" } },
        { type: "rest", duration_s: 20, target: { zone: "Z1" } },
      ]),
    ]);
    const s = summarizeZoneSplit(sessionZoneSplit(nado));
    expect(s.unit).toBe("distance_m");
    expect(s.total).toBe(800);
  });
});

describe("describeZoneSplit", () => {
  it("anuncia MULTI-ZONA y nombra la de más dosis", () => {
    const texto = describeZoneSplit(summarizeZoneSplit(sessionZoneSplit(CASO_Z4_Z7)));
    expect(texto).toContain("Multi-zona");
    expect(texto).toContain("más dosis: Z4");
  });

  it("NO usa la palabra «dominante» — ésa sería la titular por dosis PONDERADA, que no está cableada", () => {
    // Caso real del bloque 224: bruta dice Z6 (600 s); con ECO_ZONE_VALUE (la
    // Tabla 2 de Cejuela desde el 21-oct-2026: Z6=9, Z7=15) gana Z7, 6.000
    // contra 5.400 (con la escala vieja, Z6=20 y Z7=30, era empate). Si el
    // texto dijera "dominante", afirmaría una regla que no se aplica.
    const b224 = S([
      rep(10, [
        work(60, "Z6"),
        rest(60),
        work(40, "Z7"),
        rest(180),
      ]),
    ]);
    const texto = describeZoneSplit(summarizeZoneSplit(sessionZoneSplit(b224)));
    expect(texto).not.toContain("dominante");
    expect(texto).toContain("más dosis: Z6");
  });

  it("no anuncia multi-zona cuando solo hay una zona de trabajo", () => {
    const texto = describeZoneSplit(
      summarizeZoneSplit(sessionZoneSplit(S([rep(4, [work(360, "Z3"), rest(120)])]))),
    );
    expect(texto).not.toContain("Multi-zona");
  });

  it("formatea la dosis en minutos/segundos cuando la unidad es tiempo", () => {
    const texto = describeZoneSplit(summarizeZoneSplit(sessionZoneSplit(CASO_Z4_Z7)));
    expect(texto).toContain("Z4 40′");
    expect(texto).toContain("Z7 1′30″");
  });

  it("una structure vacía no revienta", () => {
    const s = summarizeZoneSplit(sessionZoneSplit(S([])));
    expect(describeZoneSplit(s)).toBe("Sin reparto por zonas");
  });
});
