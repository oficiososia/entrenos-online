import { describe, it, expect } from "vitest";

import { measureHardness, inferTargetZone, tramosDeRampa } from "@/lib/workouts/hardness";
import { derivarDescansoAbierto } from "@/lib/workouts/descanso-derivado";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import type { WorkoutStructure } from "@/lib/workouts/structure";

/**
 * Las tres correcciones de medida del 2026-08-24, con SUS CINCO CASOS reales
 * como fixtures:
 *
 *   1. la RAMPA se reparte entre las zonas que atraviesa
 *   2. el DESCANSO SIN MEDIDA (`r’:bajada`) rompe la continuidad
 *   3. su PIRÁMIDE son cuatro esfuerzos, no uno
 *
 * El texto es literal de su biblioteca exportada del calendario de
 * TrainingPeaks (`historico-tp/biblioteca/2026-08-17_a_21_ciclismo-Z6-D.MA_50.csv`,
 * 50 entrenos · 23 textos únicos · N1..N5 de `ciclismo · Z6 · D.MA`), apóstrofo
 * tipográfico U+2019 incluido. `plannedS` es su `PlannedDuration` del mismo
 * export — el dato del que se DESPEJA la duración de la «bajada».
 */
const SUS_CINCO_CASOS = {
  dosRampasConBajada: {
    texto: `2x(4’ progresivos PZ3 a PZ6)r’:bajada`,
    plannedS: 0.233333333333333 * 3600, // 2N.6 — 14’
  },
  rampaSeguida: {
    texto: `8’ puerto progresivos PZ3 a PZ6`,
    plannedS: 0.2 * 3600, // 1N.7 — 12’
  },
  piramide: {
    texto: `7’PZ4/bajada; 5’ prog PZ4-PZ5/bajada; 3’PZ5/bajada; 1’PZ6/bajada;`,
    plannedS: 0.516666666666667 * 3600, // 1N.5 — 31’
  },
  seriesConDescansoEscrito: {
    texto: `4x(2’ +1’ cuesta 5-7% PZ6 r’=3’/2’)r’=5’ PZ1`,
    plannedS: 0.733333333333333 * 3600, // 1N.3 — 44’
  },
  tresRampasConBajada: {
    texto: `3x2’45" progresivo PZ5 a PZ6 cuesta 5-7% r= bajada`,
    plannedS: 0.2375 * 3600, // 1N.9 — 14’15
  },
} as const;

function medirSuCaso(
  caso: { texto: string; plannedS: number },
  opts?: { conDescansoDerivado?: boolean },
) {
  const p = parseWorkoutDescription(caso.texto, "ciclismo");
  const d = derivarDescansoAbierto(p.structure, caso.plannedS);
  return measureHardness(p.structure, {
    cellZone: "Z6",
    descansoAbiertoS:
      opts?.conDescansoDerivado && d.estado === "derivado" ? d.segundosPorHueco : undefined,
  });
}

describe("LA RAMPA se reparte entre las zonas que atraviesa (decisión suya 2026-08-24)", () => {
  it("`8’ puerto progresivos PZ3 a PZ6` mide 2’ de Z6, no 8’ — «solo el tramo final que llega a Z6»", () => {
    // Cruza CUATRO zonas (Z3·Z4·Z5·Z6): 480 s / 4 = 120 s en cada una. Antes
    // la rampa no llevaba `target.zone`, así que era un paso MUDO: heredaba la
    // zona de la celda ENTERA y medía los 480 s como Z6.
    const m = medirSuCaso(SUS_CINCO_CASOS.rampaSeguida);
    expect(m.zoneSeconds).toBe(120);
    expect(m.offZoneSeconds).toBe(360); // Z3 + Z4 + Z5: trabajo, pero no de la celda
    expect(m.pieces).toBe(1);
    expect(m.continuity).toBe(1);
  });

  it('`3x2’45" progresivo PZ5 a PZ6` parte cada rampa a la mitad: 3 piezas de Z6', () => {
    // PZ5→PZ6 cruza DOS zonas: 165 s / 2 = 82,5 s de Z6 por repetición.
    const m = medirSuCaso(SUS_CINCO_CASOS.tresRampasConBajada);
    expect(m.zoneSeconds).toBe(247.5);
    expect(m.offZoneSeconds).toBe(247.5);
    expect(m.pieces).toBe(3);
    expect(m.continuity).toBeCloseTo(1 / 3, 10);
  });

  it("el reparto es un PARÁMETRO: `rampaRepartoUniforme:false` devuelve el 50/50 de session-zone-split", () => {
    const p = parseWorkoutDescription(SUS_CINCO_CASOS.rampaSeguida.texto, "ciclismo");
    const m = measureHardness(p.structure, { cellZone: "Z6", rampaRepartoUniforme: false });
    expect(m.zoneSeconds).toBe(240); // la MITAD de la rampa, no un cuarto
  });

  it("`tramosDeRampa` reparte en orden y conserva la dosis", () => {
    const t = tramosDeRampa(480, 3, 6);
    expect(t.map((x) => x.rango)).toEqual([3, 4, 5, 6]);
    expect(t.reduce((s, x) => s + x.dosis, 0)).toBe(480);
    // Una rampa DESCENDENTE se recorre al revés, no se normaliza.
    expect(tramosDeRampa(300, 6, 4).map((x) => x.rango)).toEqual([6, 5, 4]);
  });

  it("una rampa que no cambia de zona no se parte", () => {
    const s = {
      version: 1,
      steps: [
        { type: "ramp", duration_s: 600, ramp_from: { zone: "Z6" }, ramp_to: { zone: "Z6" } },
      ],
    } as unknown as WorkoutStructure;
    expect(measureHardness(s, { cellZone: "Z6" }).zoneSeconds).toBe(600);
  });

  it("`inferTargetZone` ya no es ciega a las rampas", () => {
    // 49 de los 59 entrenos con rampa del catálogo devolvían null — «este
    // entreno no declara ninguna zona» de un texto que declara dos.
    const p = parseWorkoutDescription(SUS_CINCO_CASOS.rampaSeguida.texto, "ciclismo");
    expect(inferTargetZone(p.structure!)).toBe("Z6");
  });
});

describe("EL DESCANSO SIN MEDIDA rompe la continuidad (decisión suya 2026-08-24)", () => {
  it("`2x(4’ progresivos PZ3 a PZ6)r’:bajada` son DOS piezas, no una tirada de 8’", () => {
    // El fallo que se arregla: la «bajada» no trae número, se DESCARTABA, y
    // las dos repeticiones quedaban pegadas → continuidad 1,000, la de un
    // esfuerzo seguido.
    const m = medirSuCaso(SUS_CINCO_CASOS.dosRampasConBajada);
    expect(m.pieces).toBe(2);
    expect(m.continuity).toBe(0.5);
    expect(m.descansosAbiertos).toBe(2);
  });

  it("sin poder derivar su duración, la densidad se declara NO FIABLE en vez de inventarla", () => {
    const m = medirSuCaso(SUS_CINCO_CASOS.dosRampasConBajada);
    expect(m.densityReliable).toBe(false);
    expect(m.recoverySeconds).toBe(0);
    expect(m.recoveryDerivedSeconds).toBe(0);
    // La dureza se apoya SOLO en la continuidad, que sí es exacta.
    expect(m.hardness).toBe(m.continuity);
  });

  it("con la duración DERIVADA de PlannedDuration, la densidad vuelve a ser medible", () => {
    const m = medirSuCaso(SUS_CINCO_CASOS.dosRampasConBajada, { conDescansoDerivado: true });
    expect(m.recoverySeconds).toBeCloseTo(360, 6); // 2 bajadas × 3’
    expect(m.recoveryDerivedSeconds).toBeCloseTo(360, 6); // TODO derivado: se pinta con `≈`
    expect(m.densityReliable).toBe(true);
    expect(m.density).toBeCloseTo(120 / 480, 9);
  });

  it("`4x(2’ +1’ … r’=3’/2’)r’=5’ PZ1` NO se mueve: sigue midiendo 4 piezas y 0,250", () => {
    // Él dio esta fila por CORRECTA. El `r’=3’/2’` es un descanso sin medida
    // que ahora corta — pero cae pegado al `r’=5’ PZ1`, que ya cortaba, así
    // que ni las piezas ni la continuidad se mueven un decimal.
    const m = medirSuCaso(SUS_CINCO_CASOS.seriesConDescansoEscrito);
    expect(m.zoneSeconds).toBe(720);
    expect(m.recoverySeconds).toBe(1200);
    expect(m.pieces).toBe(4);
    expect(m.continuity).toBe(0.25);
  });
});

describe("PIEZAS DE TRABAJO — su pirámide son cuatro esfuerzos, no uno", () => {
  it("`7’PZ4/bajada; 5’ prog…; 3’PZ5/bajada; 1’PZ6/bajada;` mide 4 piezas de trabajo", () => {
    const m = medirSuCaso(SUS_CINCO_CASOS.piramide);
    expect(m.piezasDeTrabajo).toBe(4);
    // `pieces` sigue contando SOLO los trozos de la zona de la celda, que es
    // uno: el minuto final. Los dos números responden a preguntas distintas.
    expect(m.pieces).toBe(1);
    expect(m.zoneSeconds).toBe(60);
  });

  it("la rampa intermedia es UNA pieza de trabajo aunque cruce dos zonas", () => {
    // `5’ prog PZ4-PZ5` se parte en dos tramos para la contabilidad de zona,
    // pero el atleta hace un solo esfuerzo continuo de 5’.
    const m = medirSuCaso(SUS_CINCO_CASOS.piramide);
    expect(m.offZoneSeconds).toBe(900); // 7’ Z4 + 5’ de rampa + 3’ Z5
    expect(m.piezasDeTrabajo).toBe(4);
  });

  it("con los trozos todos en la zona de la celda, `piezasDeTrabajo` === `pieces`", () => {
    const s = {
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 8,
          children: [
            { type: "interval", duration_s: 180, target: { zone: "Z4" } },
            { type: "rest", duration_s: 120, target: { zone: "Z1" } },
          ],
        },
      ],
    } as unknown as WorkoutStructure;
    const m = measureHardness(s, { cellZone: "Z4" });
    expect(m.piezasDeTrabajo).toBe(m.pieces);
    expect(m.pieces).toBe(8);
  });
});
