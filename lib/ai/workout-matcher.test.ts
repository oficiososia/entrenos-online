import { describe, it, expect } from "vitest";
import {
  findCatalogMatches,
  bestMatch,
  resolveCandidateZones,
  type CatalogWorkout,
} from "@/lib/ai/workout-matcher";
import type { SlotProposal } from "@/lib/ai/week-planner";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeSlot(overrides: Partial<SlotProposal> = {}): SlotProposal {
  return {
    day_of_week: 2,
    session_type: "threshold",
    primary_zone: "Z4",
    duration_min: { min: 60, max: 75 },
    estimated_tss: 80,
    discipline: "carrera",
    rationale: "Test slot",
    ...overrides,
  };
}

function makeWorkout(overrides: Partial<CatalogWorkout> = {}): CatalogWorkout {
  return {
    id: 1,
    description: "Test workout",
    block_id: 1,
    discipline_code: "carrera",
    zone_code: "Z4",
    target_duration_seconds: 4200, // 70 min
    level_n: 5,
    family_id: null,
    variation_index: null,
    structure: null,
    structure_status: "unparsed",
    zone_volume_seconds: null,
    zone_volume_meters: null,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// resolveCandidateZones
// ---------------------------------------------------------------------------

describe("resolveCandidateZones — Friel 8z", () => {
  it("Z1 (recovery) stays in zona_baja: returns Z1 and Z2 as fallback", () => {
    const result = resolveCandidateZones("Z1");
    expect(result).toContain("Z1");
    expect(result).toContain("Z2");
    // Must NOT include Z3+ — warmups never go to tempo
    expect(result).not.toContain("Z3");
  });

  it("Z2 (endurance) stays in zona_baja: returns Z2 and Z1 as fallback", () => {
    const result = resolveCandidateZones("Z2");
    expect(result).toContain("Z2");
    expect(result).toContain("Z1");
    expect(result).not.toContain("Z3");
  });

  it("returns Z3 and fallback Z4 for Z3 (tempo) slot", () => {
    const result = resolveCandidateZones("Z3");
    expect(result).toContain("Z3");
  });

  it("returns Z4 for Z4 (sub-threshold) slot", () => {
    const result = resolveCandidateZones("Z4");
    expect(result).toContain("Z4");
  });

  it("returns Z5 for Z5 (threshold exact) slot", () => {
    const result = resolveCandidateZones("Z5");
    expect(result).toContain("Z5");
  });

  it("Z6 (VO2max) returns Z6 with Z7 as fallback", () => {
    const result = resolveCandidateZones("Z6");
    expect(result).toContain("Z6");
    expect(result[0]).toBe("Z6"); // Z6 first
  });

  it("returns Z8 as primary (neuromuscular)", () => {
    const result = resolveCandidateZones("Z8");
    expect(result).toContain("Z8");
  });

  it("handles null zone — returns reasonable fallback array", () => {
    const result = resolveCandidateZones(null);
    expect(result.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// findCatalogMatches — basic filtering
// ---------------------------------------------------------------------------

describe("findCatalogMatches", () => {
  it("returns empty array for rest slot", () => {
    const slot = makeSlot({ session_type: "rest", primary_zone: null });
    const catalog = [makeWorkout()];
    expect(findCatalogMatches(slot, catalog, new Set(), 5)).toHaveLength(0);
  });

  it("returns empty array when catalog is empty", () => {
    const slot = makeSlot();
    expect(findCatalogMatches(slot, [], new Set(), 5)).toHaveLength(0);
  });

  it("filters by discipline", () => {
    const slot = makeSlot({ discipline: "ciclismo" });
    const catalog = [
      makeWorkout({ id: 1, discipline_code: "carrera" }),
      makeWorkout({ id: 2, discipline_code: "ciclismo" }),
    ];
    const matches = findCatalogMatches(slot, catalog, new Set(), 5);
    expect(matches).toHaveLength(1);
    expect(matches[0].workout.id).toBe(2);
  });

  it("accepts matching discipline and zone", () => {
    const slot = makeSlot();
    const catalog = [makeWorkout()];
    const matches = findCatalogMatches(slot, catalog, new Set(), 5);
    expect(matches).toHaveLength(1);
  });

  it("filters out workouts with wrong zone and no fallback", () => {
    const slot = makeSlot({ primary_zone: "Z8" }); // Z8 has no fallback
    const catalog = [makeWorkout({ zone_code: "Z4" })]; // Z4 ≠ Z8
    const matches = findCatalogMatches(slot, catalog, new Set(), 5);
    expect(matches).toHaveLength(0);
  });

  it("Z2 endurance slot matches Z2 catalog workouts directly", () => {
    const slot = makeSlot({ primary_zone: "Z2", session_type: "endurance" });
    const catalog = [makeWorkout({ zone_code: "Z2" })];
    const matches = findCatalogMatches(slot, catalog, new Set(), 5);
    expect(matches).toHaveLength(1);
  });

  it("Z2 endurance slot falls back to Z1 (not Z3 — stays in zona_baja)", () => {
    const slot = makeSlot({ primary_zone: "Z2", session_type: "endurance" });
    const catalog = [makeWorkout({ zone_code: "Z1" })];
    const matches = findCatalogMatches(slot, catalog, new Set(), 5);
    expect(matches).toHaveLength(1);
  });

  it("Z2 endurance slot does NOT match Z3 (calentamiento en Z3 prohibido)", () => {
    const slot = makeSlot({ primary_zone: "Z2", session_type: "endurance" });
    const catalog = [makeWorkout({ zone_code: "Z3" })];
    const matches = findCatalogMatches(slot, catalog, new Set(), 5);
    expect(matches).toHaveLength(0);
  });

  it("Z1 recovery slot matches Z1 catalog workouts directly", () => {
    const slot = makeSlot({ primary_zone: "Z1", session_type: "recovery" });
    const catalog = [makeWorkout({ zone_code: "Z1" })];
    const matches = findCatalogMatches(slot, catalog, new Set(), 5);
    expect(matches).toHaveLength(1);
  });

  it("Z1 recovery slot falls back to Z2 (not Z3 — stays in zona_baja)", () => {
    const slot = makeSlot({ primary_zone: "Z1", session_type: "recovery" });
    const catalog = [makeWorkout({ zone_code: "Z2" })];
    const matches = findCatalogMatches(slot, catalog, new Set(), 5);
    expect(matches).toHaveLength(1);
  });

  it("filters by athlete level (block level must be <= athlete level)", () => {
    const slot = makeSlot();
    const catalog = [
      makeWorkout({ id: 1, level_n: 3 }), // below athlete level 5 → ok
      makeWorkout({ id: 2, level_n: 7 }), // above athlete level 5 → filtered
    ];
    const matches = findCatalogMatches(slot, catalog, new Set(), 5);
    expect(matches.map((m) => m.workout.id)).toEqual([1]);
  });

  it("duration is NOT a hard filter — all blocks regardless of duration are eligible", () => {
    // Previously, blocks outside [session_min*0.9, session_max*1.1] were excluded.
    // Now duration is only a soft scoring signal. All blocks with correct zone/discipline/level
    // should appear regardless of their target_duration_seconds.
    const slot = makeSlot({ duration_min: { min: 60, max: 75 } });
    const catalog = [
      makeWorkout({ id: 1, target_duration_seconds: 3300 }), // 55 min session-equivalent → eligible
      makeWorkout({ id: 2, target_duration_seconds: 5000 }), // 83 min session-equivalent → eligible
      makeWorkout({ id: 3, target_duration_seconds: 1200 }), // 20 min block (typical) → eligible
      makeWorkout({ id: 4, target_duration_seconds: 4200 }), // 70 min → eligible
    ];
    const matches = findCatalogMatches(slot, catalog, new Set(), 5);
    const ids = matches.map((m) => m.workout.id).sort();
    expect(ids).toEqual([1, 2, 3, 4]);
  });

  it("blocks with null duration are now eligible (no hard exclusion)", () => {
    // Previously: target_duration_seconds === null → continue (excluded).
    // Now: null duration gets a small fixed penalty (3) but is fully eligible.
    const slot = makeSlot();
    const catalog = [makeWorkout({ target_duration_seconds: null })];
    const matches = findCatalogMatches(slot, catalog, new Set(), 5);
    expect(matches).toHaveLength(1);
  });

  // ---------------------------------------------------------------------------
  // Scoring
  // ---------------------------------------------------------------------------

  it("penalizes recent workouts (higher score)", () => {
    const slot = makeSlot();
    const catalog = [
      makeWorkout({ id: 1 }),
      makeWorkout({ id: 2 }),
    ];
    const recentIds = new Set([1]);
    const matches = findCatalogMatches(slot, catalog, recentIds, 5);

    expect(matches).toHaveLength(2);
    // workout 2 (not recent) should score lower
    const score1 = matches.find((m) => m.workout.id === 1)!.score;
    const score2 = matches.find((m) => m.workout.id === 2)!.score;
    expect(score2).toBeLessThan(score1);
  });

  it("penalizes non-exact zone match", () => {
    const slot = makeSlot({ primary_zone: "Z4" });
    const catalog = [
      makeWorkout({ id: 1, zone_code: "Z4" }), // exact
      makeWorkout({ id: 2, zone_code: "Z3" }), // fallback zone
    ];
    const matches = findCatalogMatches(slot, catalog, new Set(), 5);
    const exact = matches.find((m) => m.workout.id === 1)!;
    const fallback = matches.find((m) => m.workout.id === 2)!;
    expect(exact.score).toBeLessThan(fallback.score);
  });

  it("returns results sorted by score ascending", () => {
    const slot = makeSlot();
    const catalog = [
      makeWorkout({ id: 10, zone_code: "Z3" }), // fallback zone, higher score
      makeWorkout({ id: 20, zone_code: "Z4" }), // exact zone, lower score
    ];
    const matches = findCatalogMatches(slot, catalog, new Set(), 5);
    expect(matches[0].workout.id).toBe(20); // exact zone first
  });
});

// ---------------------------------------------------------------------------
// FIX: duración como señal suave, no filtro duro
// ---------------------------------------------------------------------------
//
// Bug crítico previo: findCatalogMatches filtraba bloques cuya
// target_duration_seconds no cayera en [session_min*60*0.9, session_max*60*1.1].
// Dado que la mediana del catálogo es ~1200s (20min) y los slots son 60-90min,
// casi todos los bloques quedaban excluidos → planes vacíos (0-20% de slots).
//
// Fix: la duración es una señal de scoring suave. expectedMainSeconds = midpoint*60*0.65.
// Bloques con null: penalización fija 3. Ningún bloque es excluido por duración.

describe("Fix duración: scoring suave en lugar de filtro duro", () => {
  it("(a) bloque con target_duration_seconds NULL aparece en resultados", () => {
    // Bug anterior: null → continue (excluido). Fix: penalización fija 3, elegible.
    const slot = makeSlot({ primary_zone: "Z4", duration_min: { min: 60, max: 75 } });
    const catalog = [
      makeWorkout({ id: 1, target_duration_seconds: null, zone_code: "Z4" }),
    ];
    const matches = findCatalogMatches(slot, catalog, new Set(), 5);
    expect(matches).toHaveLength(1);
    expect(matches[0].workout.id).toBe(1);
    // El score debe incluir la penalización fija de 3 (sin penalización de zona ni recencia)
    expect(matches[0].score).toBeCloseTo(3, 1);
  });

  it("(b) bloque de 1200s (20min, típico de bloque principal) para slot de 75min es candidato", () => {
    // Bug anterior: 1200s < 60*60*0.9=3240s → excluido.
    // expectedMainSeconds = (67.5*60)*0.65 ≈ 2632s. Desviación = |1200-2632|/2632 ≈ 0.54.
    // Score = 0.54*5 ≈ 2.7 → bajo, elegible.
    const slot = makeSlot({ primary_zone: "Z4", duration_min: { min: 60, max: 75 } });
    const catalog = [
      makeWorkout({ id: 2, target_duration_seconds: 1200, zone_code: "Z4" }),
    ];
    const matches = findCatalogMatches(slot, catalog, new Set(), 5);
    expect(matches).toHaveLength(1);
    expect(matches[0].workout.id).toBe(2);
  });

  it("(c) entre dos bloques de misma zona/disciplina/nivel, gana el de duración más cercana a expectedMain", () => {
    // expectedMainSeconds para slot 60-90min: midpoint=75min, 75*60*0.65 = 2925s
    // Bloque A: 2925s → desviación 0 → durationScore = 0
    // Bloque B: 1200s → desviación |1200-2925|/2925 ≈ 0.59 → durationScore ≈ 2.95
    // Bloque A debe ganar (score más bajo).
    const slot = makeSlot({ primary_zone: "Z4", duration_min: { min: 60, max: 90 } });
    const midSec = ((60 + 90) / 2) * 60; // 4500s
    const expectedMain = midSec * 0.65;   // 2925s
    const catalog = [
      makeWorkout({ id: 10, target_duration_seconds: Math.round(expectedMain), zone_code: "Z4", level_n: 5 }),
      makeWorkout({ id: 20, target_duration_seconds: 1200, zone_code: "Z4", level_n: 5 }),
    ];
    const matches = findCatalogMatches(slot, catalog, new Set(), 5);
    expect(matches).toHaveLength(2);
    // El bloque con duración igual al expected debe tener menor score
    const scoreA = matches.find((m) => m.workout.id === 10)!.score;
    const scoreB = matches.find((m) => m.workout.id === 20)!.score;
    expect(scoreA).toBeLessThan(scoreB);
    // El primero en la lista ordenada debe ser el de duración óptima
    expect(matches[0].workout.id).toBe(10);
  });
});

// ---------------------------------------------------------------------------
// bestMatch
// ---------------------------------------------------------------------------

describe("bestMatch", () => {
  it("returns null for rest slot", () => {
    const slot = makeSlot({ session_type: "rest", primary_zone: null });
    expect(bestMatch(slot, [makeWorkout()], new Set(), 5)).toBeNull();
  });

  it("returns null when no catalog entries match", () => {
    const slot = makeSlot({ discipline: "natacion" });
    const catalog = [makeWorkout({ discipline_code: "carrera" })];
    expect(bestMatch(slot, catalog, new Set(), 5)).toBeNull();
  });

  it("returns the best scoring workout", () => {
    const slot = makeSlot();
    const catalog = [
      makeWorkout({ id: 1, zone_code: "Z3" }), // fallback
      makeWorkout({ id: 2, zone_code: "Z4" }), // exact
    ];
    const result = bestMatch(slot, catalog, new Set(), 5);
    expect(result?.id).toBe(2);
  });

  it("avoids recently used workout when better option exists", () => {
    const slot = makeSlot();
    const catalog = [
      makeWorkout({ id: 1, zone_code: "Z4" }), // exact but recent
      makeWorkout({ id: 2, zone_code: "Z4" }), // exact and not recent
    ];
    const recentIds = new Set([1]);
    const result = bestMatch(slot, catalog, recentIds, 5);
    expect(result?.id).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// Anti-repetición — comportamiento completo
// ---------------------------------------------------------------------------
//
// findCatalogMatches aplica score += 50 al workout presente en recentIds.
// Verificamos que, dado dos candidatos igual de buenos (misma zona, duración,
// nivel), el reciente siempre pierde frente a una alternativa equivalente.

describe("Anti-repetición — workout reciente pierde frente a alternativa equivalente", () => {
  it("dos candidatos idénticos en zona/duración/nivel: el reciente queda en segundo lugar", () => {
    const slot = makeSlot({ primary_zone: "Z4", duration_min: { min: 60, max: 75 } });
    const catalog = [
      makeWorkout({ id: 10, zone_code: "Z4", level_n: 5, target_duration_seconds: 4200 }),
      makeWorkout({ id: 20, zone_code: "Z4", level_n: 5, target_duration_seconds: 4200 }),
    ];

    const recentIds = new Set([10]); // workout 10 es reciente
    const matches = findCatalogMatches(slot, catalog, recentIds, 5);

    expect(matches).toHaveLength(2);
    // El reciente (id=10) debe tener un score mayor (peor) que el no-reciente (id=20)
    const scoreReciente = matches.find((m) => m.workout.id === 10)!.score;
    const scoreAlternativa = matches.find((m) => m.workout.id === 20)!.score;
    expect(scoreReciente).toBeGreaterThan(scoreAlternativa);
    // La diferencia debe ser exactamente 50 (la penalización de recentIds)
    expect(scoreReciente - scoreAlternativa).toBe(50);
  });

  it("bestMatch: con recentIds, el primer resultado es el candidato NO reciente", () => {
    const slot = makeSlot({ primary_zone: "Z4", duration_min: { min: 60, max: 75 } });
    const catalog = [
      makeWorkout({ id: 10, zone_code: "Z4", level_n: 5, target_duration_seconds: 4200 }), // reciente
      makeWorkout({ id: 20, zone_code: "Z4", level_n: 5, target_duration_seconds: 4200 }), // fresco
    ];

    const result = bestMatch(slot, catalog, new Set([10]), 5);
    // Con anti-repetición, debe elegir el workout fresco
    expect(result?.id).toBe(20);
  });

  it("sin recentIds vacíos: ambos candidatos compiten por score limpio", () => {
    const slot = makeSlot({ primary_zone: "Z4", duration_min: { min: 60, max: 75 } });
    const catalog = [
      makeWorkout({ id: 10, zone_code: "Z4", level_n: 5, target_duration_seconds: 4200 }),
      makeWorkout({ id: 20, zone_code: "Z4", level_n: 5, target_duration_seconds: 4200 }),
    ];

    const matches = findCatalogMatches(slot, catalog, new Set(), 5);

    expect(matches).toHaveLength(2);
    // Sin penalización de recencia, ambos tienen el mismo score
    expect(matches[0].score).toBe(matches[1].score);
  });

  it("workout reciente, pero el único disponible: aún aparece en los resultados", () => {
    // La penalización es scoring, no exclusión. Si solo hay un candidato,
    // debe aparecer aunque sea reciente.
    const slot = makeSlot({ primary_zone: "Z4", duration_min: { min: 60, max: 75 } });
    const catalog = [
      makeWorkout({ id: 99, zone_code: "Z4", level_n: 5, target_duration_seconds: 4200 }),
    ];

    const matches = findCatalogMatches(slot, catalog, new Set([99]), 5);

    expect(matches).toHaveLength(1);
    expect(matches[0].workout.id).toBe(99);
    // El score debe incluir la penalización de 50
    expect(matches[0].score).toBeGreaterThanOrEqual(50);
  });
});

// ---------------------------------------------------------------------------
// allowedZones — el fallback NO debe inyectar zonas fuera de target
// ---------------------------------------------------------------------------
//
// Bug crítico: cuando la zona del slot y sus vecinos fisiológicos NO estaban en
// allowedZones, el matcher abría el abanico fisiológico COMPLETO, metiendo zonas
// fuera del soporte de la distribución (p.ej. Z6 -> Z7 con target Z1-Z5). Fix:
// el fallback se restringe a allowedZones; si no hay intersección, se usa solo la
// zona principal del slot si está permitida, o se devuelve vacío.

describe("allowedZones — fallback restringido al soporte", () => {
  it("Z6 sin Z6/Z7 en allowedZones: NO devuelve workouts Z7 (no inyecta fuera de target)", () => {
    // Target Z1-Z5 (sin Z6/Z7). Un slot Z6 cuyos fallbacks fisiológicos son
    // [Z6, Z7] no debe colar un workout Z7.
    const allowed = new Set(["Z1", "Z2", "Z3", "Z4", "Z5"]);
    const slot = makeSlot({ session_type: "vo2max", primary_zone: "Z6" });
    const catalog = [
      makeWorkout({ id: 1, zone_code: "Z7" }), // fuera de target — NO debe aparecer
    ];
    const matches = findCatalogMatches(slot, catalog, new Set(), 5, allowed);
    expect(matches).toHaveLength(0);
  });

  it("Z6 con Z5 permitido (vecino fisiológico no, pero el remap del planner ya degradó): el matcher de un slot Z5 usa Z5/Z4", () => {
    // Tras el remap del planner, el slot llega como Z5. allowedZones incluye Z5.
    // Los candidatos deben quedar dentro de allowedZones (Z5, Z4), nunca Z6/Z7.
    const allowed = new Set(["Z1", "Z2", "Z3", "Z4", "Z5"]);
    const slot = makeSlot({ session_type: "threshold", primary_zone: "Z5" });
    const catalog = [
      makeWorkout({ id: 1, zone_code: "Z5" }),
      makeWorkout({ id: 2, zone_code: "Z4" }),
      makeWorkout({ id: 3, zone_code: "Z7" }), // fuera de target
    ];
    const matches = findCatalogMatches(slot, catalog, new Set(), 5, allowed);
    const ids = matches.map((m) => m.workout.id).sort();
    expect(ids).toEqual([1, 2]);
  });

  it("intersección vacía pero zona principal permitida: usa solo esa zona", () => {
    // allowedZones = [Z4]. Slot Z4: fallbacks [Z4, Z5, Z3]; solo Z4 está permitido.
    const allowed = new Set(["Z4"]);
    const slot = makeSlot({ primary_zone: "Z4" });
    const catalog = [
      makeWorkout({ id: 1, zone_code: "Z4" }),
      makeWorkout({ id: 2, zone_code: "Z5" }), // permitido fisiológicamente pero no en target
      makeWorkout({ id: 3, zone_code: "Z3" }),
    ];
    const matches = findCatalogMatches(slot, catalog, new Set(), 5, allowed);
    const ids = matches.map((m) => m.workout.id);
    expect(ids).toEqual([1]);
  });

  it("zona principal NO permitida y sin intersección: devuelve vacío (caller decide)", () => {
    // allowedZones = [Z1, Z2]. Slot Z6: ni Z6 ni Z7 ni la principal están permitidas.
    const allowed = new Set(["Z1", "Z2"]);
    const slot = makeSlot({ session_type: "vo2max", primary_zone: "Z6" });
    const catalog = [
      makeWorkout({ id: 1, zone_code: "Z6" }),
      makeWorkout({ id: 2, zone_code: "Z7" }),
    ];
    const matches = findCatalogMatches(slot, catalog, new Set(), 5, allowed);
    expect(matches).toHaveLength(0);
  });

  it("allowedZones vacío: comportamiento sin restricción (fallback fisiológico completo)", () => {
    // Sin allowedZones, Z6 puede caer a Z7 como antes (no rompemos el caso sin targets).
    const slot = makeSlot({ session_type: "vo2max", primary_zone: "Z6" });
    const catalog = [makeWorkout({ id: 1, zone_code: "Z7" })];
    const matches = findCatalogMatches(slot, catalog, new Set(), 5);
    expect(matches).toHaveLength(1);
    expect(matches[0].workout.id).toBe(1);
  });

  it("allowedZones con intersección directa: usa solo las zonas permitidas del grupo", () => {
    const allowed = new Set(["Z6"]); // Z6 permitido, Z7 no
    const slot = makeSlot({ session_type: "vo2max", primary_zone: "Z6" });
    const catalog = [
      makeWorkout({ id: 1, zone_code: "Z6" }),
      makeWorkout({ id: 2, zone_code: "Z7" }), // fuera de allowedZones
    ];
    const matches = findCatalogMatches(slot, catalog, new Set(), 5, allowed);
    const ids = matches.map((m) => m.workout.id);
    expect(ids).toEqual([1]);
  });
});
