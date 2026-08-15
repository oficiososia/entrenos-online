import { describe, it, expect } from "vitest";

import {
  resolveWorkoutLevelEquivalent,
  representativeLevelN,
  accumulateLevelGap,
  adaptClonedAssignmentLevels,
  groupLevelAdaptationUpdates,
  type ClonedAssignmentForLevelAdaptation,
} from "./clone-level-adaptation";
import type { CatalogBlockRow } from "./resolve-catalog-workout";
import type { LevelGapCoord } from "./plan-warnings";

/**
 * Tests de la lógica PURA de adaptación de nivel al clonar un plan a otro
 * atleta (ver el docblock de clone-level-adaptation.ts). `levelId` se elige
 * DELIBERADAMENTE distinto de `n` (levelId = 100+n) para que un test no pueda
 * colar por accidente el identity-map n===levelId que sí se da en la BD real
 * — obliga a usar de verdad `levelIdByN`/`nByLevelId`.
 */

const levelIdByN = new Map<number, number>(
  Array.from({ length: 10 }, (_, i) => [i + 1, 100 + i + 1]),
);
const nByLevelId = new Map<number, number>([...levelIdByN.entries()].map(([n, id]) => [id, n]));
const levelIdOf = (n: number) => levelIdByN.get(n)!;

const FAM_A = "aaaaaaaa-0000-4000-8000-00000000000a"; // familia normal, propagada en N4/N7/N8
const FAM_B = "bbbbbbbb-0000-4000-8000-00000000000b"; // familia SOLO propagada en N10 (como los blocks 21/22 reales)
const FAM_WINDOW = "cccccccc-0000-4000-8000-00000000000c"; // ventana_deslizante, N4..N10

function rung(overrides: Partial<CatalogBlockRow> & { workoutId: number }): CatalogBlockRow {
  return {
    disciplineId: 1,
    zoneId: 30,
    zoneCode: "Z3",
    objectiveId: 5,
    levelId: levelIdOf(8),
    estimatedTss: 40,
    variationIndex: 1,
    familyId: FAM_A,
    ...overrides,
  };
}

// FAM_A: N8 (origen, 5 peldaños) · N7 (5 peldaños) · N4 (solo 3 peldaños — escalera más corta).
const FAM_A_N8 = [1, 2, 3, 4, 5].map((vi) =>
  rung({ workoutId: 800 + vi, levelId: levelIdOf(8), variationIndex: vi }),
);
const FAM_A_N7 = [1, 2, 3, 4, 5].map((vi) =>
  rung({ workoutId: 700 + vi, levelId: levelIdOf(7), variationIndex: vi }),
);
const FAM_A_N4 = [1, 2, 3].map((vi) =>
  rung({ workoutId: 400 + vi, levelId: levelIdOf(4), variationIndex: vi }),
);

// FAM_B: SOLO tiene bloque en N10 (nunca se propagó a los demás niveles).
const FAM_B_N10 = rung({ workoutId: 900, familyId: FAM_B, levelId: levelIdOf(10), variationIndex: 1 });

// Bloque suelto, sin familia (catálogo no organizado en escalera para esa coordenada).
const NO_FAMILY_BLOCK = rung({ workoutId: 600, familyId: null, levelId: levelIdOf(8), variationIndex: 1 });

// FAM_WINDOW: natación zona alta, ventana_deslizante — un bloque por nivel N4..N10,
// cada uno con 2 peldaños, todos flagueados (mimetiza la familia real e5054769).
const FAM_WINDOW_RUNGS = [4, 5, 6, 7, 8, 9, 10].flatMap((n) =>
  [1, 2].map((vi) =>
    rung({
      workoutId: 1000 + n * 10 + vi,
      familyId: FAM_WINDOW,
      levelId: levelIdOf(n),
      variationIndex: vi,
      disciplineId: 1,
      zoneId: 60,
      zoneCode: "Z6",
      progressionSemantics: {
        v: 1,
        direccion: "hacia_continuo",
        volumenZona: "creciente",
        esqueleto: null,
        perilla: null,
        linealidad: null,
        confianza: "alta",
        origen: "agente",
        flags: ["ventana_deslizante", "serie_identica_niveles"],
        nota: null,
      },
    }),
  ),
);

const FULL_INDEX: CatalogBlockRow[] = [
  ...FAM_A_N8,
  ...FAM_A_N7,
  ...FAM_A_N4,
  FAM_B_N10,
  NO_FAMILY_BLOCK,
  ...FAM_WINDOW_RUNGS,
];

describe("resolveWorkoutLevelEquivalent", () => {
  it("camino feliz: mismo nivel origen y destino → el MISMO workout, changed=false", () => {
    const source = FAM_A_N8[2]!; // vi=3, workoutId 803
    const res = resolveWorkoutLevelEquivalent({
      index: FULL_INDEX,
      sourceBlock: source,
      targetLevelN: 8,
      levelIdByN,
      nByLevelId,
    });
    expect(res).toEqual({ ok: true, workoutId: 803, changed: false, sourceLevelN: 8, targetLevelN: 8 });
  });

  it("nivel distinto CON familia y CON bloque en destino → sustituye por el mismo peldaño de la familia", () => {
    const source = FAM_A_N8[2]!; // vi=3
    const res = resolveWorkoutLevelEquivalent({
      index: FULL_INDEX,
      sourceBlock: source,
      targetLevelN: 7,
      levelIdByN,
      nByLevelId,
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.workoutId).toBe(703); // FAM_A N7, vi=3 — mismo peldaño
      expect(res.changed).toBe(true);
      expect(res.sourceLevelN).toBe(8);
      expect(res.targetLevelN).toBe(7);
    }
  });

  it("la escalera destino es más CORTA → clampa al peldaño más alto disponible", () => {
    const source = FAM_A_N8[4]!; // vi=5, la escalera N4 solo llega a vi=3
    const res = resolveWorkoutLevelEquivalent({
      index: FULL_INDEX,
      sourceBlock: source,
      targetLevelN: 4,
      levelIdByN,
      nByLevelId,
    });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.workoutId).toBe(403); // FAM_A N4, vi=3 (el tope de esa escalera)
  });

  it("EMPATE de distancia → gana el peldaño MÁS BAJO (mismo criterio conservador que degradeToNeighbor)", () => {
    // Origen vi=2 en una escalera destino de solo 2 peldaños (vi 1 y 3):
    // dist(1)=1, dist(3)=1 → empate → gana vi=1.
    const shortLadder: CatalogBlockRow[] = [
      rung({ workoutId: 501, familyId: "empate", levelId: levelIdOf(6), variationIndex: 1 }),
      rung({ workoutId: 503, familyId: "empate", levelId: levelIdOf(6), variationIndex: 3 }),
    ];
    const source = rung({ workoutId: 599, familyId: "empate", levelId: levelIdOf(8), variationIndex: 2 });
    const res = resolveWorkoutLevelEquivalent({
      index: [...shortLadder, source],
      sourceBlock: source,
      targetLevelN: 6,
      levelIdByN,
      nByLevelId,
    });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.workoutId).toBe(501);
  });

  it("SIN FAMILIA → sin_familia, se conserva el original (hasFamily=false)", () => {
    const res = resolveWorkoutLevelEquivalent({
      index: FULL_INDEX,
      sourceBlock: NO_FAMILY_BLOCK,
      targetLevelN: 4,
      levelIdByN,
      nByLevelId,
    });
    expect(res).toEqual({ ok: false, reason: "sin_familia", sourceLevelN: 8, hasFamily: false });
  });

  it("CON familia pero SIN bloque propagado al nivel destino → sin_peldano_en_nivel_destino (hasFamily=true) — el caso real de los blocks 21/22", () => {
    const res = resolveWorkoutLevelEquivalent({
      index: FULL_INDEX,
      sourceBlock: FAM_B_N10,
      targetLevelN: 7,
      levelIdByN,
      nByLevelId,
    });
    expect(res).toEqual({
      ok: false,
      reason: "sin_peldano_en_nivel_destino",
      sourceLevelN: 10,
      hasFamily: true,
    });
  });

  it("nivel origen desconocido (levelId huérfano) → nivel_origen_desconocido, sourceLevelN null", () => {
    const orphan = rung({ workoutId: 999, levelId: 99999 });
    const res = resolveWorkoutLevelEquivalent({
      index: FULL_INDEX,
      sourceBlock: orphan,
      targetLevelN: 5,
      levelIdByN,
      nByLevelId,
    });
    expect(res).toEqual({
      ok: false,
      reason: "nivel_origen_desconocido",
      sourceLevelN: null,
      hasFamily: true,
    });
  });

  it("CASO ventana_deslizante: sigue devolviendo un equivalente REAL del nivel destino sin caerse ni inventar", () => {
    const source = FAM_WINDOW_RUNGS.find((r) => r.levelId === levelIdOf(8) && r.variationIndex === 2)!;
    const res = resolveWorkoutLevelEquivalent({
      index: FULL_INDEX,
      sourceBlock: source,
      targetLevelN: 4,
      levelIdByN,
      nByLevelId,
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.sourceLevelN).toBe(8);
      expect(res.targetLevelN).toBe(4);
      // El workout elegido pertenece de verdad al bloque de N4 de ESTA familia.
      const chosenBlock = FAM_WINDOW_RUNGS.find((r) => r.workoutId === res.workoutId);
      expect(chosenBlock?.familyId).toBe(FAM_WINDOW);
      expect(chosenBlock?.levelId).toBe(levelIdOf(4));
      expect(chosenBlock?.progressionSemantics?.flags).toContain("ventana_deslizante");
    }
  });

  it("determinista: mismo input → mismo resultado", () => {
    const source = FAM_A_N8[3]!;
    const a = resolveWorkoutLevelEquivalent({ index: FULL_INDEX, sourceBlock: source, targetLevelN: 4, levelIdByN, nByLevelId });
    const b = resolveWorkoutLevelEquivalent({ index: FULL_INDEX, sourceBlock: source, targetLevelN: 4, levelIdByN, nByLevelId });
    expect(a).toEqual(b);
  });
});

describe("representativeLevelN", () => {
  it("media redondeada de los niveles declarados", () => {
    expect(representativeLevelN({ natacion: 8, ciclismo: 7 })).toBe(8); // 7.5 → 8 (Math.round)
    expect(representativeLevelN({ natacion: 4, ciclismo: 6, carrera: 8 })).toBe(6);
  });

  it("sin niveles declarados → fallback (6 por defecto)", () => {
    expect(representativeLevelN({})).toBe(6);
    expect(representativeLevelN({}, 5)).toBe(5);
  });

  it("ignora valores no numéricos/no finitos", () => {
    expect(representativeLevelN({ natacion: 8, ciclismo: undefined })).toBe(8);
  });
});

describe("accumulateLevelGap", () => {
  it("primera entrada de una clave → count=1", () => {
    const acc = new Map<string, LevelGapCoord>();
    accumulateLevelGap(acc, { discipline: "ciclismo", zone: "Z4", requestedLevelN: 7, assignedLevelN: 10, hasFamily: true });
    expect([...acc.values()]).toEqual([
      { discipline: "ciclismo", zone: "Z4", requestedLevelN: 7, assignedLevelN: 10, count: 1, hasFamily: true },
    ]);
  });

  it("misma (disciplina,zona,nivel entregado) → incrementa count en vez de duplicar", () => {
    const acc = new Map<string, LevelGapCoord>();
    for (let i = 0; i < 19; i++) {
      accumulateLevelGap(acc, { discipline: "ciclismo", zone: "Z4", requestedLevelN: 7, assignedLevelN: 10, hasFamily: true });
    }
    expect(acc.size).toBe(1);
    expect(acc.get("ciclismo|Z4|10")!.count).toBe(19);
  });

  it("hasFamily se combina con AND: una sola entrada sin familia degrada el grupo entero", () => {
    const acc = new Map<string, LevelGapCoord>();
    accumulateLevelGap(acc, { discipline: "natacion", zone: "Z3", requestedLevelN: 4, assignedLevelN: 8, hasFamily: true });
    accumulateLevelGap(acc, { discipline: "natacion", zone: "Z3", requestedLevelN: 4, assignedLevelN: 8, hasFamily: false });
    expect(acc.get("natacion|Z3|8")!.hasFamily).toBe(false);
  });

  it("distinto nivel entregado → claves distintas (no se funden antes de tiempo)", () => {
    const acc = new Map<string, LevelGapCoord>();
    accumulateLevelGap(acc, { discipline: "natacion", zone: "Z3", requestedLevelN: 4, assignedLevelN: 8, hasFamily: true });
    accumulateLevelGap(acc, { discipline: "natacion", zone: "Z3", requestedLevelN: 4, assignedLevelN: 9, hasFamily: true });
    expect(acc.size).toBe(2);
  });
});

describe("adaptClonedAssignmentLevels — orquestación pura sobre asignaciones ya clonadas", () => {
  const discCodeById = new Map([[1, "natacion"], [2, "ciclismo"]]);

  it("adapta las que cambian de nivel, conserva las que ya coinciden, y agrega las brechas", () => {
    // workoutId 901 — DISTINTO del 900 de FAM_B_N10 (natación) ya presente en
    // FULL_INDEX: workoutId es la PK real del catálogo, nunca se repite entre
    // filas distintas, así que el fixture debe respetar esa unicidad también.
    const CICLISMO_FAM_B = rung({
      workoutId: 901,
      disciplineId: 2,
      zoneId: 40,
      zoneCode: "Z4",
      familyId: FAM_B,
      levelId: levelIdOf(10),
      variationIndex: 1,
    });
    const index = [...FULL_INDEX, CICLISMO_FAM_B];

    const assignments: ClonedAssignmentForLevelAdaptation[] = [
      { assignmentId: "a1", workoutId: 803 }, // FAM_A N8 vi=3, natación → destino N7: ADAPTA a 703
      { assignmentId: "a2", workoutId: 703 }, // FAM_A N7 vi=3, natación → destino N7: NO cambia
      { assignmentId: "a3", workoutId: 901 }, // ciclismo, FAM_B solo en N10 → destino N7: SIN equivalente (kept + gap)
    ];

    const result = adaptClonedAssignmentLevels({
      assignments,
      index,
      discCodeById,
      levelByDiscipline: { natacion: 7, ciclismo: 7 },
      fallbackLevelN: 6,
      levelIdByN,
      nByLevelId,
    });

    expect(result.updates).toEqual([{ assignmentId: "a1", newWorkoutId: 703 }]);
    expect(result.adaptedCount).toBe(1);
    expect(result.keptCount).toBe(2); // a2 (ya en nivel) + a3 (sin equivalente)
    expect(result.unresolvedCount).toBe(0);
    expect(result.gaps).toEqual([
      { discipline: "ciclismo", zone: "Z4", requestedLevelN: 7, assignedLevelN: 10, count: 1, hasFamily: true },
    ]);
  });

  it("workout_id que no está en el índice (colgado/borrado) → unresolvedCount, nunca se toca ni se avisa con datos inventados", () => {
    const result = adaptClonedAssignmentLevels({
      assignments: [{ assignmentId: "orphan", workoutId: 424242 }],
      index: FULL_INDEX,
      discCodeById,
      levelByDiscipline: { natacion: 4 },
      fallbackLevelN: 6,
      levelIdByN,
      nByLevelId,
    });
    expect(result.updates).toEqual([]);
    expect(result.gaps).toEqual([]);
    expect(result.unresolvedCount).toBe(1);
    expect(result.keptCount).toBe(0);
  });

  it("disciplina sin nivel declarado → usa el fallback representativo, no rompe", () => {
    const result = adaptClonedAssignmentLevels({
      assignments: [{ assignmentId: "a1", workoutId: 803 }], // FAM_A N8, natación
      index: FULL_INDEX,
      discCodeById,
      levelByDiscipline: {}, // natación sin declarar
      fallbackLevelN: 7,
      levelIdByN,
      nByLevelId,
    });
    expect(result.updates).toEqual([{ assignmentId: "a1", newWorkoutId: 703 }]); // cae al fallback N7
  });

  it("memoiza por (workoutId, nivel destino): muchas asignaciones del MISMO workout → un único cómputo, N updates", () => {
    const assignments: ClonedAssignmentForLevelAdaptation[] = Array.from({ length: 5 }, (_, i) => ({
      assignmentId: `rep-${i}`,
      workoutId: 803,
    }));
    const result = adaptClonedAssignmentLevels({
      assignments,
      index: FULL_INDEX,
      discCodeById,
      levelByDiscipline: { natacion: 4 },
      fallbackLevelN: 6,
      levelIdByN,
      nByLevelId,
    });
    expect(result.updates).toHaveLength(5);
    expect(result.updates.every((u) => u.newWorkoutId === 403)).toBe(true); // FAM_A N4, vi=3 clamped
    expect(result.adaptedCount).toBe(5);
  });

  it("plan vacío → todo a cero, sin lanzar", () => {
    const result = adaptClonedAssignmentLevels({
      assignments: [],
      index: FULL_INDEX,
      discCodeById,
      levelByDiscipline: {},
      fallbackLevelN: 6,
      levelIdByN,
      nByLevelId,
    });
    expect(result).toEqual({ updates: [], gaps: [], adaptedCount: 0, keptCount: 0, unresolvedCount: 0 });
  });
});

describe("groupLevelAdaptationUpdates", () => {
  it("agrupa por newWorkoutId, orden determinista ascendente", () => {
    const grouped = groupLevelAdaptationUpdates([
      { assignmentId: "c", newWorkoutId: 703 },
      { assignmentId: "a", newWorkoutId: 403 },
      { assignmentId: "b", newWorkoutId: 703 },
    ]);
    expect(grouped).toEqual([
      { newWorkoutId: 403, assignmentIds: ["a"] },
      { newWorkoutId: 703, assignmentIds: ["c", "b"] },
    ]);
  });

  it("vacío → vacío", () => {
    expect(groupLevelAdaptationUpdates([])).toEqual([]);
  });
});
