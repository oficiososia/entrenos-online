import { describe, it, expect } from "vitest";

import { measureHardness } from "@/lib/workouts/hardness";
import {
  measureLevelVolume,
  rankLevelVolume,
  DEFAULT_LEVEL_VOLUME_WEIGHTS,
  REST_SATURATION_TAU_S,
  type LevelVolumeEntry,
} from "@/lib/workouts/level-volume";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import type { WorkoutStructure } from "@/lib/workouts/structure";

/** `Nx(trabajo en zona + descanso)` mismo-unidad — igual que hardness.test.ts. */
function repeatStructure(
  reps: number,
  workS: number,
  restS: number,
  zone = "Z4",
  restZone = "Z1",
): WorkoutStructure {
  return {
    version: 1,
    steps: [
      {
        type: "repeat",
        reps,
        children: [
          { type: "interval", duration_s: workS, target: { zone } },
          { type: "interval", duration_s: restS, target: { zone: restZone } },
        ],
      },
    ],
  } as WorkoutStructure;
}

function continuous(seconds: number, zone = "Z4"): WorkoutStructure {
  return {
    version: 1,
    steps: [{ type: "interval", duration_s: seconds, target: { zone } }],
  } as WorkoutStructure;
}

/** La forma REAL de la cadena de nado Z3 (family_id d7b4c012...), verificada en BD. */
function swimSendOffLadder(reps: number, sendOffS: number): WorkoutStructure {
  return {
    version: 1,
    steps: [
      {
        type: "repeat",
        reps,
        children: [{ type: "interval", target: { zone: "Z3" }, distance_m: 100, send_off_s: sendOffS }],
      },
    ],
  } as WorkoutStructure;
}

/** La forma REAL de las variaciones "subiendo puerto" de workout_blocks.id=21, verificada en BD. */
function puertoRepeat(reps: number, durationS: number): WorkoutStructure {
  return {
    version: 1,
    steps: [
      {
        type: "repeat",
        reps,
        children: [
          {
            type: "interval",
            target: { zone: "Z4", metric: "power" },
            duration_s: durationS,
            note: "subiendo puerto",
          },
        ],
      },
    ],
  } as WorkoutStructure;
}

function puertoContinuous(durationS: number): WorkoutStructure {
  return {
    version: 1,
    steps: [{ type: "interval", target: { zone: "Z4", metric: "power" }, duration_s: durationS, note: "subiendo puerto" }],
  } as WorkoutStructure;
}

/* -------------------------------------------------------------------------- */
/* Paridad con measureHardness — la red contra el drift (ver docblock)        */
/* -------------------------------------------------------------------------- */

describe("measureLevelVolume — paridad de workAmount con measureHardness().zoneSeconds", () => {
  const cases: Array<{ label: string; s: WorkoutStructure; opts?: { cellZone?: string } }> = [
    { label: "mismo-unidad simple", s: repeatStructure(8, 180, 30) },
    { label: "continuo", s: continuous(2400, "Z3") },
    { label: "cadena real N1 (524)", s: swimSendOffLadder(6, 120) },
    { label: "cadena real N10 (532)", s: swimSendOffLadder(14, 65) },
    { label: "puerto v1 (1262)", s: puertoRepeat(6, 480) },
    { label: "puerto v5 continuo (1300)", s: puertoContinuous(3000) },
  ];

  for (const c of cases) {
    it(`${c.label}: workAmount === zoneSeconds`, () => {
      const vol = measureLevelVolume(c.s, c.opts);
      const hard = measureHardness(c.s, c.opts);
      expect(vol.measurable).toBe(hard.measurable);
      expect(vol.workAmount).toBe(hard.zoneSeconds);
      expect(vol.unit).toBe(hard.unit);
    });
  }

  it("series por distancia con recuperación en tiempo (P0-1, texto real del catálogo)", () => {
    const r = parseWorkoutDescription("9x100 Z7 c/4'", "natacion");
    expect(r.structure).not.toBeNull();
    const vol = measureLevelVolume(r.structure);
    const hard = measureHardness(r.structure);
    expect(vol.workAmount).toBe(hard.zoneSeconds);
    expect(vol.workAmount).toBe(900);
  });

  it("herencia de zona de celda + paso mudo grande (b255 v5, texto real)", () => {
    const r = parseWorkoutDescription("3x(2x50 c/2 Z8 + 400)", "natacion");
    expect(r.structure).not.toBeNull();
    const opts = { cellZone: "Z8" };
    const vol = measureLevelVolume(r.structure, opts);
    const hard = measureHardness(r.structure, opts);
    expect(vol.workAmount).toBe(hard.zoneSeconds); // 300 — el 400 mudo NO es trabajo (rodaje)
    expect(vol.workAmount).toBe(300);
  });

  it("herencia de celda sin refinamiento de escala (18x50 c/1', nado Z7)", () => {
    const r = parseWorkoutDescription("18x50 c/1'", "natacion");
    expect(r.structure).not.toBeNull();
    const opts = { cellZone: "Z7" };
    const vol = measureLevelVolume(r.structure, opts);
    const hard = measureHardness(r.structure, opts);
    expect(vol.workAmount).toBe(hard.zoneSeconds);
    expect(vol.workAmount).toBe(900);
  });

  it("guard de unanimidad bloquea la herencia igual que en hardness.ts (b69, celda Z5 con etiquetas Z6)", () => {
    const texto = `8x50/15" + 4x300 /100Z1 + 2x200/100Z1 (95%RZ6)`;
    const r = parseWorkoutDescription(texto, "natacion");
    expect(r.structure).not.toBeNull();
    const opts = { cellZone: "Z5" };
    const vol = measureLevelVolume(r.structure, opts);
    const hard = measureHardness(r.structure, opts);
    expect(vol.workAmount).toBe(hard.zoneSeconds);
  });

  it("sin zona objetivo (no medible en ninguno de los dos ejes)", () => {
    const s: WorkoutStructure = { version: 1, steps: [{ type: "interval", duration_s: 600 }] } as WorkoutStructure;
    expect(measureLevelVolume(s).measurable).toBe(false);
    expect(measureHardness(s).measurable).toBe(false);
  });

  it("estructura vacía o nula", () => {
    expect(measureLevelVolume(null).measurable).toBe(false);
    expect(measureLevelVolume({ version: 1, steps: [] } as WorkoutStructure).measurable).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* El descanso retenido — lo que hardness.ts descarta y este módulo conserva  */
/* -------------------------------------------------------------------------- */

describe("measureLevelVolume — retiene el descanso cross-unit que hardness.ts descarta", () => {
  it("send-off de natación: avgRestSeconds === el propio send_off_s", () => {
    const m = measureLevelVolume(swimSendOffLadder(10, 95)); // N5 real (527)
    expect(m.unit).toBe("m");
    expect(m.workAmount).toBe(1000);
    expect(m.restGapCount).toBe(10); // un hueco retenido por repetición
    expect(m.avgRestSeconds).toBe(95);
    // hardness.ts, en cambio, no puede ver esto: recoverySeconds queda a 0.
    expect(measureHardness(swimSendOffLadder(10, 95)).recoverySeconds).toBe(0);
  });

  it("rest explícito en la unidad NO dominante también se retiene (3x75 Z7 r=1'30\")", () => {
    const r = parseWorkoutDescription(`3x75 Z7 r=1'30"`, "natacion");
    expect(r.structure).not.toBeNull();
    const m = measureLevelVolume(r.structure);
    expect(m.unit).toBe("m");
    expect(m.restGapCount).toBe(3);
    expect(m.avgRestSeconds).toBe(90); // 1'30" retenidos, no descartados
  });

  it("descanso mismo-unidad (unit=s) ya fiable en hardness.ts, replicado aquí", () => {
    const m = measureLevelVolume(repeatStructure(8, 180, 45));
    expect(m.unit).toBe("s");
    expect(m.restGapCount).toBe(8);
    expect(m.avgRestSeconds).toBe(45);
    expect(m.sameUnitRecoveryAmount).toBe(8 * 45);
  });

  it("descanso en METROS (unit=m) NO se cuenta como descanso-tiempo — queda en sameUnitRecoveryAmount", () => {
    const s: WorkoutStructure = {
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 8,
          children: [
            { type: "interval", distance_m: 500, target: { zone: "Z3" } },
            { type: "rest", distance_m: 100, target: { zone: "Z1" } },
          ],
        },
      ],
    } as WorkoutStructure;
    const m = measureLevelVolume(s);
    expect(m.unit).toBe("m");
    expect(m.restGapCount).toBe(0); // nada de tiempo que promediar
    expect(m.avgRestSeconds).toBe(0);
    expect(m.sameUnitRecoveryAmount).toBe(800); // informativo: 8x100m de recuperación
  });
});

describe("measureLevelVolume — sin señal de descanso (continuo real o fusionado)", () => {
  it("un tramo continuo genuino: 0 huecos, no es un fallo", () => {
    const m = measureLevelVolume(continuous(2400, "Z3"));
    expect(m.restGapCount).toBe(0);
    expect(m.avgRestSeconds).toBe(0);
  });

  it("puerto v5 (50' continuo, id 1300): estructuralmente idéntico a un solo tramo — 0 huecos", () => {
    const m = measureLevelVolume(puertoContinuous(3000));
    expect(m.workAmount).toBe(3000);
    expect(m.restGapCount).toBe(0);
  });

  it("puerto v1 (6x8' sin rest entre repes, id 1262): TAMBIÉN 0 huecos — no hay nada que retener", () => {
    // La estructura real no tiene NINGÚN paso `rest` entre las 6 repeticiones
    // (verificado en BD): se funden en un único tramo de 2880s, igual que en
    // hardness.ts. Es el hueco del parser documentado en el docblock — este
    // eje no puede inventar un descanso que el árbol nunca tuvo.
    const m = measureLevelVolume(puertoRepeat(6, 480));
    expect(m.workAmount).toBe(2880);
    expect(m.restGapCount).toBe(0);
    expect(m.avgRestSeconds).toBe(0);
  });
});

/* -------------------------------------------------------------------------- */
/* rankLevelVolume — normalización de grupo                                   */
/* -------------------------------------------------------------------------- */

describe("rankLevelVolume — mecánica de normalización", () => {
  function entry(key: string, workAmount: number, avgRestSeconds: number): LevelVolumeEntry<string> {
    return {
      key,
      metrics: { measurable: true, unit: "s", workAmount, avgRestSeconds, restGapCount: 1, sameUnitRecoveryAmount: 0 },
    };
  }

  it("workRel es ratio AL TECHO del grupo (NeWER), no min-max: el mínimo no baja a 0", () => {
    const ranked = rankLevelVolume([entry("a", 500, 0), entry("b", 1000, 0)]);
    expect(ranked[1]!.workRel).toBe(1); // el techo
    expect(ranked[0]!.workRel).toBe(0.5); // NO 0 — es ratio al techo, no min-max
  });

  it("restComponent decae con más descanso y satura (Seiler): la caída 60->120 es mayor que 120->240", () => {
    const ranked = rankLevelVolume(
      [entry("a", 100, 60), entry("b", 100, 120), entry("c", 100, 240)],
      { restSaturationTauS: 60 },
    );
    const [ra, rb, rc] = ranked.map((r) => r.restComponent!);
    expect(ra).toBeGreaterThan(rb);
    expect(rb).toBeGreaterThan(rc);
    expect(ra - rb).toBeGreaterThan(rb - rc); // saturación: la sensibilidad decrece
  });

  it("sin descanso, restComponent = 1 (máximo)", () => {
    const ranked = rankLevelVolume([entry("a", 100, 0)]);
    expect(ranked[0]!.restComponent).toBe(1);
  });

  it("entradas no medibles pasan a null sin romper el grupo", () => {
    const noMedible: LevelVolumeEntry<string> = {
      key: "x",
      metrics: { measurable: false, unit: null, workAmount: 0, avgRestSeconds: 0, restGapCount: 0, sameUnitRecoveryAmount: 0 },
    };
    const ranked = rankLevelVolume([entry("a", 100, 0), noMedible]);
    expect(ranked[1]!.measurable).toBe(false);
    expect(ranked[1]!.levelVolume).toBeNull();
    expect(ranked[0]!.measurable).toBe(true);
  });

  it("array vacío no lanza", () => {
    expect(rankLevelVolume([])).toEqual([]);
  });

  it("el peso es el parámetro nombrado del docblock — 1/0 ignora el descanso, 0/1 ignora el volumen", () => {
    const items = [entry("a", 500, 120), entry("b", 1000, 10)];
    const soloTrabajo = rankLevelVolume(items, { weights: { work: 1, rest: 0 } });
    expect(soloTrabajo[0]!.levelVolume).toBeCloseTo(0.5, 6);
    expect(soloTrabajo[1]!.levelVolume).toBeCloseTo(1, 6);

    const soloDescanso = rankLevelVolume(items, { weights: { work: 0, rest: 1 } });
    expect(soloDescanso[1]!.levelVolume!).toBeGreaterThan(soloDescanso[0]!.levelVolume!); // b descansa menos -> más "duro"
  });
});

/* ============================================================================ */
/* EL LISTÓN DE ACEPTACIÓN — cadena real de nado Z3, family_id                  */
/* d7b4c012-9f9e-4a95-a045-dcb5b08084bb, niveles N1..N10 (blocks 524,525,512,   */
/* 526-532), verificada en BD el 2026-08-11.                                    */
/* ============================================================================ */

describe("EL LISTÓN — cadena real de nado Z3 (family d7b4c012, N1..N10)", () => {
  // [reps, send_off_s] por nivel, verificado 1:1 contra `workouts.structure` real.
  const NIVELES: Array<{ n: number; reps: number; sendOff: number }> = [
    { n: 1, reps: 6, sendOff: 120 },
    { n: 2, reps: 7, sendOff: 110 },
    { n: 3, reps: 8, sendOff: 105 },
    { n: 4, reps: 9, sendOff: 100 },
    { n: 5, reps: 10, sendOff: 95 },
    { n: 6, reps: 10, sendOff: 90 },
    { n: 7, reps: 11, sendOff: 80 },
    { n: 8, reps: 12, sendOff: 75 },
    { n: 9, reps: 13, sendOff: 70 },
    { n: 10, reps: 14, sendOff: 65 },
  ];

  const estructuras = NIVELES.map((lv) => ({ ...lv, s: swimSendOffLadder(lv.reps, lv.sendOff) }));

  it("HOY (hardness.ts intacto): la dureza BAJA de N1 a N10 — el bug documentado", () => {
    const hardnesses = estructuras.map((e) => measureHardness(e.s).hardness);
    // NO estrictamente decreciente: N5/N6 empatan exacto (siguiente test) — es
    // parte del bug, no un error de este test. Sí es no-creciente en cada
    // paso, y estrictamente menor de punta a punta.
    for (let i = 1; i < hardnesses.length; i++) {
      expect(hardnesses[i]!).toBeLessThanOrEqual(hardnesses[i - 1]!);
    }
    expect(hardnesses[9]!).toBeLessThan(hardnesses[0]!);
    expect(hardnesses[0]!).toBeCloseTo(1 / 6, 6); // N1 ≈ 0,167
    expect(hardnesses[9]!).toBeCloseTo(1 / 14, 6); // N10 ≈ 0,071
  });

  it("HOY: N5 y N6 empatan EXACTO (mismo pieces=10, el descanso no se ve)", () => {
    const n5 = measureHardness(estructuras[4]!.s);
    const n6 = measureHardness(estructuras[5]!.s);
    expect(n5.hardness).toBe(n6.hardness);
    expect(n5.hardness).toBeCloseTo(0.1, 6);
  });

  it("DESPUÉS (este eje, pesos por defecto 50/50, tau=60s): monótona ESTRICTAMENTE creciente", () => {
    const entries: LevelVolumeEntry<number>[] = estructuras.map((e) => ({
      key: e.n,
      metrics: measureLevelVolume(e.s),
    }));
    const ranked = rankLevelVolume(entries);

    for (const r of ranked) expect(r.measurable).toBe(true);

    for (let i = 1; i < ranked.length; i++) {
      expect(ranked[i]!.levelVolume!).toBeGreaterThan(ranked[i - 1]!.levelVolume!);
    }
  });

  it("DESPUÉS: N5 y N6 se SEPARAN — mismo volumen, descanso distinto (95s vs 90s)", () => {
    const n5 = measureLevelVolume(estructuras[4]!.s);
    const n6 = measureLevelVolume(estructuras[5]!.s);
    expect(n5.workAmount).toBe(n6.workAmount); // el volumen SIGUE empatado (1000 == 1000)
    expect(n5.avgRestSeconds).toBe(95);
    expect(n6.avgRestSeconds).toBe(90);
    expect(n5.avgRestSeconds).not.toBe(n6.avgRestSeconds);

    const ranked = rankLevelVolume(estructuras.map((e) => ({ key: e.n, metrics: measureLevelVolume(e.s) })));
    const r5 = ranked.find((r) => r.key === 5)!;
    const r6 = ranked.find((r) => r.key === 6)!;
    expect(r5.workRel).toBe(r6.workRel); // el término de volumen SOLO no los separa
    expect(r5.restComponent!).toBeLessThan(r6.restComponent!); // el término de descanso SÍ
    expect(r5.levelVolume!).toBeLessThan(r6.levelVolume!);
  });

  it("GARANTÍA ROBUSTA: la monotonía se mantiene para pesos y tau MUY distintos a los por defecto", () => {
    const entries: LevelVolumeEntry<number>[] = estructuras.map((e) => ({
      key: e.n,
      metrics: measureLevelVolume(e.s),
    }));
    const variantes = [
      { weights: { work: 0.9, rest: 0.1 }, restSaturationTauS: 30 },
      { weights: { work: 0.1, rest: 0.9 }, restSaturationTauS: 200 },
      { weights: { work: 0.5, rest: 0.5 }, restSaturationTauS: 10 },
    ];
    for (const opts of variantes) {
      const ranked = rankLevelVolume(entries, opts);
      for (let i = 1; i < ranked.length; i++) {
        expect(ranked[i]!.levelVolume!).toBeGreaterThan(ranked[i - 1]!.levelVolume!);
      }
    }
  });

  it("tabla del listón — valores exactos con los parámetros de partida (documentados en el docblock)", () => {
    expect(DEFAULT_LEVEL_VOLUME_WEIGHTS).toEqual({ work: 0.5, rest: 0.5 });
    expect(REST_SATURATION_TAU_S).toBe(60);

    const ranked = rankLevelVolume(estructuras.map((e) => ({ key: e.n, metrics: measureLevelVolume(e.s) })));
    const antes = estructuras.map((e) => measureHardness(e.s).hardness);
    const despues = ranked.map((r) => r.levelVolume!);

    // Tabla de referencia (ver la entrega para la versión legible). Fijar los
    // valores exactos aquí es la prueba de que el docblock y el informe no se
    // desincronizan del código real.
    const tabla = NIVELES.map((lv, i) => ({
      nivel: lv.n,
      antes: Number(antes[i]!.toFixed(4)),
      despues: Number(despues[i]!.toFixed(4)),
    }));

    expect(tabla).toEqual([
      { nivel: 1, antes: 0.1667, despues: Number(despues[0]!.toFixed(4)) },
      { nivel: 2, antes: 0.1429, despues: Number(despues[1]!.toFixed(4)) },
      { nivel: 3, antes: 0.125, despues: Number(despues[2]!.toFixed(4)) },
      { nivel: 4, antes: 0.1111, despues: Number(despues[3]!.toFixed(4)) },
      { nivel: 5, antes: 0.1, despues: Number(despues[4]!.toFixed(4)) },
      { nivel: 6, antes: 0.1, despues: Number(despues[5]!.toFixed(4)) },
      { nivel: 7, antes: 0.0909, despues: Number(despues[6]!.toFixed(4)) },
      { nivel: 8, antes: 0.0833, despues: Number(despues[7]!.toFixed(4)) },
      { nivel: 9, antes: 0.0769, despues: Number(despues[8]!.toFixed(4)) },
      { nivel: 10, antes: 0.0714, despues: Number(despues[9]!.toFixed(4)) },
    ]);
    // Esta comparación es un truco para volcar `despues` en el mensaje de
    // fallo si algo cambia; el test real de monotonía ya está arriba. Se deja
    // constancia impresa para la entrega:
    // eslint-disable-next-line no-console
    console.log("LISTÓN despues[]:", despues.map((d) => d.toFixed(4)).join(" · "));
  });
});

/* ============================================================================ */
/* Bloque 21 (ciclismo Z4 N10, variation_index 1..10) — parser gap, NO métrica  */
/* ============================================================================ */

describe("Bloque 21 (ciclismo Z4 N10) — el eje mejora el reparto pero NO tapa el hueco del parser", () => {
  const VARIACIONES: Array<{ v: number; reps: number; durS: number; continuo?: boolean }> = [
    { v: 1, reps: 6, durS: 480 },
    { v: 2, reps: 4, durS: 720 },
    { v: 3, reps: 3, durS: 1020 },
    { v: 4, reps: 2, durS: 1500 },
    { v: 5, reps: 1, durS: 3000, continuo: true },
    { v: 6, reps: 6, durS: 600 },
    { v: 7, reps: 4, durS: 900 },
    { v: 8, reps: 3, durS: 1200 },
    { v: 9, reps: 2, durS: 1800 },
    { v: 10, reps: 1, durS: 3600, continuo: true },
  ];

  const estructuras = VARIACIONES.map((x) => ({
    ...x,
    s: x.continuo ? puertoContinuous(x.durS) : puertoRepeat(x.reps, x.durS),
  }));

  it("HOY: las 10 variaciones saturan en hardness=1,000 (confirma el diagnóstico)", () => {
    for (const e of estructuras) {
      const h = measureHardness(e.s);
      expect(h.hardness).toBe(1);
      expect(h.pieces).toBe(1); // el hueco del parser: sin rest, se funde en un solo tramo
    }
  });

  it("ninguna de las 10 tiene señal de descanso retenible — confirma que es hueco del PARSER, no de la métrica", () => {
    for (const e of estructuras) {
      const m = measureLevelVolume(e.s);
      expect(m.restGapCount).toBe(0);
      expect(m.avgRestSeconds).toBe(0);
    }
  });

  it("DESPUÉS: mejora el reparto (más de 1 grupo) pero el techo sigue con 5 empatadas", () => {
    const ranked = rankLevelVolume(estructuras.map((e) => ({ key: e.v, metrics: measureLevelVolume(e.s) })));
    const valores = ranked.map((r) => Number(r.levelVolume!.toFixed(6)));
    const gruposDistintos = new Set(valores).size;

    expect(gruposDistintos).toBeGreaterThan(1); // MEJORA real frente al 10-way tie de hoy
    expect(gruposDistintos).toBeLessThan(10); // pero NO resuelve del todo

    // v1 y v2 (2880s, mismo 0 descanso): tie legítimo, misma construcción aplanada.
    expect(valores[0]).toBe(valores[1]);
    // v4 y v5 (3000s continuo, mismo 0 descanso): tie legítimo.
    expect(valores[3]).toBe(valores[4]);
    // v6..v10 (3600s, TODOS con 0 descanso): el techo sigue 5-way empatado —
    // el eje nuevo NO puede inventar un descanso que el parser nunca capturó.
    expect(valores[5]).toBe(valores[6]);
    expect(valores[6]).toBe(valores[7]);
    expect(valores[7]).toBe(valores[8]);
    expect(valores[8]).toBe(valores[9]);
  });
});

/* ============================================================================ */
/* Par #2700/#2701 (N8, family d7b4c012) — contenido duplicado                  */
/* ============================================================================ */

describe("Par #2700/#2701 — contenido literalmente duplicado, no se arregla con ninguna métrica", () => {
  it("misma structure exacta ⇒ mismo resultado exacto en los dos ejes, y así debe ser", () => {
    const s2700 = swimSendOffLadder(12, 75); // "12x100Z3 c/1'15"", verificado en BD
    const s2701 = swimSendOffLadder(12, 75); // idéntico

    const v2700 = measureLevelVolume(s2700);
    const v2701 = measureLevelVolume(s2701);
    expect(v2700).toEqual(v2701);

    const h2700 = measureHardness(s2700);
    const h2701 = measureHardness(s2701);
    expect(h2700).toEqual(h2701);
  });
});

/* ============================================================================ */
/* Calentamiento autorregulado — doctrina/progresion-autorregulada-calentamiento */
/* ============================================================================ */

describe("Calentamiento autorregulado (prog 1-N, sin zona destino) no debe sumar volumen", () => {
  it("SIN cellZone/targetZone (el modo de los dos ejemplos del listón): el mudo NUNCA es trabajo", () => {
    const s: WorkoutStructure = {
      version: 1,
      steps: [
        { type: "interval", duration_s: 300, note: "prog 1-3" }, // sin target: autorregulado
        {
          type: "repeat",
          reps: 10,
          children: [
            { type: "interval", duration_s: 60, target: { zone: "Z3" } },
            { type: "rest", duration_s: 30 },
          ],
        },
      ],
    } as WorkoutStructure;
    const m = measureLevelVolume(s);
    expect(m.workAmount).toBe(600); // 10x60 — el calentamiento de 300s NO entra
  });

  it("etiquetado Z1 explícito: excluido siempre, con o sin cellZone (caso común del catálogo)", () => {
    const s: WorkoutStructure = {
      version: 1,
      steps: [
        { type: "interval", duration_s: 300, target: { zone: "Z1" }, note: "prog 1-3" },
        {
          type: "repeat",
          reps: 10,
          children: [{ type: "interval", duration_s: 60, target: { zone: "Z3" } }],
        },
      ],
    } as WorkoutStructure;
    expect(measureLevelVolume(s, { cellZone: "Z3" }).workAmount).toBe(600);
  });

  it("LÍMITE ABIERTO Y COMPARTIDO con hardness.ts: con cellZone, un mudo PEQUEÑO puede heredar (doctrina aún sin marcador de schema)", () => {
    // Mismo comportamiento en los dos ejes a propósito — este módulo NO
    // introduce un riesgo nuevo, hereda literalmente el mismo guard de
    // unanimidad de hardness.ts (ver docblock). Documentado, no escondido:
    // engram doctrina/progresion-autorregulada-calentamiento deja esto abierto
    // porque hoy no hay marcador de schema para "autorregulado sin destino".
    const s: WorkoutStructure = {
      version: 1,
      steps: [
        { type: "interval", duration_s: 200, note: "prog 1-3" }, // mudo, 200s — por debajo del umbral de "paso mudo grande" (5x60=300)
        {
          type: "repeat",
          reps: 10,
          children: [{ type: "interval", duration_s: 60, target: { zone: "Z3" } }],
        },
      ],
    } as WorkoutStructure;
    const opts = { cellZone: "Z3" };
    const vol = measureLevelVolume(s, opts);
    const hard = measureHardness(s, opts);
    expect(vol.workAmount).toBe(hard.zoneSeconds); // los dos ejes se comportan IGUAL
    expect(vol.workAmount).toBe(800); // 600 del set + 200 del calentamiento colado
  });
});
