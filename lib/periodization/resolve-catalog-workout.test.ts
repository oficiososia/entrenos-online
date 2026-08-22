import { describe, it, expect } from "vitest";

import {
  DEFAULT_LEVEL_MAX_UP,
  resolveCatalogWorkout,
  resolveOrGenerate,
  resolveOrGenerateAsync,
  zoneNum,
  type CatalogBlockRow,
  type GenerateOnMissCoord,
  type GeneratedSession,
} from "./resolve-catalog-workout";
import type { WorkoutStructure } from "@/lib/workouts/structure";

const INDEX: CatalogBlockRow[] = [
  { workoutId: 10, disciplineId: 1, zoneId: 100, zoneCode: "Z2", objectiveId: 5, levelId: 6, estimatedTss: 40 }, // exacto
  { workoutId: 11, disciplineId: 1, zoneId: 100, zoneCode: "Z2", objectiveId: 9, levelId: 6, estimatedTss: 45 }, // mismo nivel, otro objetivo
  { workoutId: 12, disciplineId: 1, zoneId: 100, zoneCode: "Z2", objectiveId: 5, levelId: 3, estimatedTss: 30 }, // mismo objetivo, otro nivel
  { workoutId: 13, disciplineId: 1, zoneId: 100, zoneCode: "Z2", objectiveId: 7, levelId: 8, estimatedTss: 50 }, // solo disc+zona
  { workoutId: 20, disciplineId: 2, zoneId: 200, zoneCode: "Z2", objectiveId: 5, levelId: 6, estimatedTss: 60 }, // otra disciplina/zona
];

describe("resolveCatalogWorkout", () => {
  it("prioriza el match EXACTO (disciplina, zona, nivel, objetivo)", () => {
    expect(resolveCatalogWorkout(INDEX, 1, 100, 6, 5)?.workoutId).toBe(10);
  });

  it("cae a (disciplina, zona, nivel) cuando el objetivo no existe (base sin código propio)", () => {
    // objetivo 999 no existe → mismo nivel 6 → el menor workoutId (10 u 11).
    const r = resolveCatalogWorkout(INDEX, 1, 100, 6, 999);
    expect(r?.levelId).toBe(6);
    expect(r?.workoutId).toBe(10);
  });

  it("nivel sin celda → manda el nivel MÁS CERCANO POR DEBAJO, por encima del objetivo (J5)", () => {
    // Nivel 99 no existe → por debajo hay {8, 6, 3}: gana el 8 aunque su único
    // bloque (13) NO tenga el objetivo pedido. Antes este caso caía al tier
    // "(disciplina, zona, objetivo)" y servía el nivel que hubiera — la
    // doctrina del juez (J5) invierte la prioridad: cercanía de nivel primero.
    const r = resolveCatalogWorkout(INDEX, 1, 100, 99, 5);
    expect(r?.levelId).toBe(8);
    expect(r?.workoutId).toBe(13);
  });

  it("dentro del nivel de fallback sí se prefiere el objetivo pedido", () => {
    // Nivel 5 no existe → por debajo el más cercano es el 3, cuyo bloque (12)
    // SÍ tiene el objetivo 5: se sirve ese, no cualquiera.
    const r = resolveCatalogWorkout(INDEX, 1, 100, 5, 5);
    expect(r?.workoutId).toBe(12);
  });

  it("cae a (disciplina, zona) como último recurso — intensidad correcta garantizada", () => {
    expect(resolveCatalogWorkout(INDEX, 1, 100, 99, 999)?.disciplineId).toBe(1);
  });

  it("levelId null (caller sin nivel): objetivo y luego todo, como siempre", () => {
    const r = resolveCatalogWorkout(INDEX, 1, 100, null, 5, 0);
    expect(r?.objectiveId).toBe(5);
  });

  it("devuelve null si NO hay bloque para (disciplina, zona) — no inventa", () => {
    expect(resolveCatalogWorkout(INDEX, 1, 999, 6, 5)).toBeNull();
    expect(resolveCatalogWorkout(INDEX, 9, 100, 6, 5)).toBeNull();
  });

  it("es determinista para un seed dado: mismo input+seed → mismo workout", () => {
    const a = resolveCatalogWorkout(INDEX, 1, 100, 6, 999, 3);
    const b = resolveCatalogWorkout(INDEX, 1, 100, 6, 999, 3);
    // Ancla: sin ella, dos `null` comparan `undefined === undefined` y el test
    // certifica "determinismo" aunque el resolver no resuelva nada.
    expect(a).not.toBeNull();
    expect(a?.workoutId).toBe(b?.workoutId);
  });

  it("VARÍA con el seed dentro del mejor tier (no clona — P1 it05)", () => {
    // nivel 6 tiene 2 workouts (10, 11): seeds 0 y 1 deben dar distintos.
    const s0 = resolveCatalogWorkout(INDEX, 1, 100, 6, 999, 0)?.workoutId;
    const s1 = resolveCatalogWorkout(INDEX, 1, 100, 6, 999, 1)?.workoutId;
    expect(new Set([s0, s1]).size).toBe(2);
  });
});

describe("resolveOrGenerate (generador de huecos — Capa 3)", () => {
  // Disciplina 1: Z2 (zona 100) y Z5 (zona 105). NO tiene Z3 ni Z4.
  const IDX: CatalogBlockRow[] = [
    { workoutId: 10, disciplineId: 1, zoneId: 100, zoneCode: "Z2", objectiveId: 5, levelId: 6, estimatedTss: 40 },
    { workoutId: 15, disciplineId: 1, zoneId: 105, zoneCode: "Z5", objectiveId: 7, levelId: 6, estimatedTss: 70 },
    { workoutId: 20, disciplineId: 2, zoneId: 200, zoneCode: "Z2", objectiveId: 5, levelId: 6, estimatedTss: 60 },
  ];

  it("coordenada EXISTE → entreno real (generated=false)", () => {
    const r = resolveOrGenerate(IDX, 1, 100, "Z2", 6, 5);
    expect(r?.generated).toBe(false);
    expect(r?.block.workoutId).toBe(10);
  });

  it("HUECO (disc 1, Z4 no existe) → adapta la zona ADYACENTE más cercana (Z5), generated=true", () => {
    // Z4 objetivo: vecinos por distancia = Z5 (d1) antes que Z2 (d2).
    const r = resolveOrGenerate(IDX, 1, 999, "Z4", 6, 7);
    expect(r?.generated).toBe(true);
    expect(r?.block.zoneCode).toBe("Z5");
  });

  it("HUECO Z3 → Z2 (d1) igual de cerca que Z5 (d2)? no: Z2 dist1 gana", () => {
    const r = resolveOrGenerate(IDX, 1, 999, "Z3", 6, 5);
    expect(r?.generated).toBe(true);
    expect(r?.block.zoneCode).toBe("Z2"); // |3-2|=1 < |3-5|=2
  });

  it("disciplina SIN ningún workout → null (no inventa de cero)", () => {
    expect(resolveOrGenerate(IDX, 9, 999, "Z3", 6, 5)).toBeNull();
  });

  it("determinista: mismo input → misma adaptación", () => {
    const a = resolveOrGenerate(IDX, 1, 999, "Z4", 6, 7);
    const b = resolveOrGenerate(IDX, 1, 999, "Z4", 6, 7);
    expect(a).not.toBeNull();
    expect(a?.block.workoutId).toBe(b?.block.workoutId);
  });

  it("EMPATE de distancia (Z3 y Z5 para un Z4) → desempate CONSERVADOR: gana la MÁS FÁCIL (Z3)", () => {
    // Decisión it11 (P1): un stand-in generado errа hacia menos intensidad.
    const TIE: CatalogBlockRow[] = [
      { workoutId: 30, disciplineId: 1, zoneId: 103, zoneCode: "Z3", objectiveId: 5, levelId: 6, estimatedTss: 45 },
      { workoutId: 35, disciplineId: 1, zoneId: 105, zoneCode: "Z5", objectiveId: 7, levelId: 6, estimatedTss: 70 },
    ];
    const r = resolveOrGenerate(TIE, 1, 999, "Z4", 6, 5);
    expect(r?.generated).toBe(true);
    expect(r?.block.zoneCode).toBe("Z3"); // |4-3| = |4-5| = 1 → conservador
  });
});

// ---------------------------------------------------------------------------
// excludeWorkoutIds — P0 "dos días el mismo entreno"
// ---------------------------------------------------------------------------
//
// El bug real: con el seed colisionando entre celdas de la misma semana (o con
// un tier de un único candidato), una zona SIN catálogo que degrada a su
// vecina podía resolver EXACTAMENTE el mismo workout que la celda REAL de esa
// vecina. `excludeWorkoutIds` es la guarda: workouts YA entregados esta MISMA
// semana, que `pickRotating` (vía resolveCatalogWorkout/degradeToNeighbor) debe
// saltar. Aquí se fuerzan colisiones DELIBERADAS (mismo seed en ambas
// llamadas) para probar el mecanismo con independencia de que, en producción,
// el seed único por sesión (fix A) ya evite muchos casos por sí solo.

describe("pickRotating / resolveCatalogWorkout — exclusión (rota hasta el primer candidato libre)", () => {
  // Nivel 6 tiene DOS candidatos (10, 11) para el mismo objetivo — el mejor
  // tier con más de un elemento en el INDEX de cabecera del fichero.
  it("con el candidato del seed EXCLUIDO, rota al siguiente del mismo tier (mismo seed que sin exclusión)", () => {
    const sinExcluir = resolveCatalogWorkout(INDEX, 1, 100, 6, 999, 0);
    expect(sinExcluir?.workoutId).toBe(10); // seed=0 → idx=0 → el primero (10)

    const conExclusion = resolveCatalogWorkout(INDEX, 1, 100, 6, 999, 0, new Set([10]));
    expect(conExclusion?.workoutId).toBe(11); // salta el excluido, coge el siguiente
  });

  it("excluir TODOS los candidatos de un tier hace caer al tier siguiente (más amplio)", () => {
    const TIERED: CatalogBlockRow[] = [
      { workoutId: 10, disciplineId: 1, zoneId: 100, zoneCode: "Z2", objectiveId: 5, levelId: 6, estimatedTss: 40 }, // tier1 exacto (nivel 6 + obj 5)
      { workoutId: 99, disciplineId: 1, zoneId: 100, zoneCode: "Z2", objectiveId: 7, levelId: 9, estimatedTss: 41 }, // solo tier4 (disc+zona)
    ];
    // Sin exclusión: tier1 tiene un único candidato (10) y gana.
    expect(resolveCatalogWorkout(TIERED, 1, 100, 6, 5, 0)?.workoutId).toBe(10);
    // Excluyendo 10, tier1 (y tier2 y tier3, que en este fixture son el mismo
    // candidato) se agotan; cae al tier4 (disc+zona), que SÍ tiene otro (99).
    expect(resolveCatalogWorkout(TIERED, 1, 100, 6, 5, 0, new Set([10]))?.workoutId).toBe(99);
  });

  it("excluir TODOS los candidatos de TODOS los tiers → null (el caller decide: degradar o repetir)", () => {
    expect(resolveCatalogWorkout(INDEX, 1, 100, 6, 5, 0, new Set([10, 11, 12, 13]))).toBeNull();
  });

  it("Set vacío es un NO-OP: idéntico a omitir el parámetro", () => {
    const a = resolveCatalogWorkout(INDEX, 1, 100, 6, 999, 0);
    const b = resolveCatalogWorkout(INDEX, 1, 100, 6, 999, 0, new Set());
    expect(a).not.toBeNull();
    expect(a?.workoutId).toBe(b?.workoutId);
  });

  it("es determinista: mismo seed + misma exclusión → mismo resultado", () => {
    const a = resolveCatalogWorkout(INDEX, 1, 100, 6, 999, 0, new Set([10]));
    const b = resolveCatalogWorkout(INDEX, 1, 100, 6, 999, 0, new Set([10]));
    expect(a).not.toBeNull();
    expect(a?.workoutId).toBe(b?.workoutId);
  });
});

describe("resolveOrGenerate — exclusión semanal end-to-end (degradación + repetición forzada)", () => {
  // Disciplina 1: Z2 con DOS candidatos (600, 601); Z5 con UNO (615). Z1/Z3/Z4
  // NO tienen catálogo — cualquier sesión ahí degrada.
  const IDX: CatalogBlockRow[] = [
    { workoutId: 600, disciplineId: 1, zoneId: 200, zoneCode: "Z2", objectiveId: 5, levelId: 6, estimatedTss: 40 },
    { workoutId: 601, disciplineId: 1, zoneId: 200, zoneCode: "Z2", objectiveId: 5, levelId: 6, estimatedTss: 42 },
    { workoutId: 615, disciplineId: 1, zoneId: 205, zoneCode: "Z5", objectiveId: 7, levelId: 6, estimatedTss: 70 },
  ];

  it("Z1 sin catálogo degrada a Z2 y EXCLUYE lo que ya usó la celda Z2 real: elige el OTRO candidato, no un duplicado", () => {
    // Sin exclusión, la degradación desde Z1 con el MISMO seed que usó la
    // celda Z2 real habría colisionado en el mismo workout (600) — el bug.
    const sinExclusion = resolveOrGenerate(IDX, 1, 999, "Z1", 6, 5, 0);
    expect(sinExclusion?.block.workoutId).toBe(600);

    const conExclusion = resolveOrGenerate(IDX, 1, 999, "Z1", 6, 5, 0, new Set([600]));
    expect(conExclusion?.generated).toBe(true); // sigue siendo degradado (Z1→Z2)
    expect(conExclusion?.block.workoutId).toBe(601); // el OTRO candidato, no 600 otra vez
    expect(conExclusion?.repeated).toBeFalsy();
  });

  it("degradeToNeighbor plumbing: si la zona vecina más cercana se agota por exclusión, sigue buscando en la siguiente", () => {
    // Z3 (sin catálogo): vecinas por distancia = Z2 (d1) antes que Z5 (d2).
    // Excluyendo AMBOS candidatos de Z2, debe seguir hasta Z5.
    const r = resolveOrGenerate(IDX, 1, 999, "Z3", 6, 5, 0, new Set([600, 601]));
    expect(r?.block.zoneCode).toBe("Z5");
    expect(r?.block.workoutId).toBe(615);
    expect(r?.repeated).toBeFalsy(); // SÍ encontró algo real, no tuvo que repetir
  });

  it("única coordenada de toda la disciplina, ya excluida → repite (mejor que un hueco) y lo MARCA", () => {
    const SINGLE: CatalogBlockRow[] = [
      { workoutId: 20, disciplineId: 2, zoneId: 300, zoneCode: "Z2", objectiveId: 5, levelId: 6, estimatedTss: 60 },
    ];
    const primera = resolveOrGenerate(SINGLE, 2, 300, "Z2", 6, 5, 0);
    expect(primera?.block.workoutId).toBe(20);
    expect(primera?.repeated).toBeFalsy();

    // Ya usada esta semana por otra sesión de la MISMA coordenada: no hay NADA
    // más en toda la disciplina (ni siquiera degradando) → repite, marcado.
    const segunda = resolveOrGenerate(SINGLE, 2, 300, "Z2", 6, 5, 1, new Set([20]));
    expect(segunda?.block.workoutId).toBe(20);
    expect(segunda?.repeated).toBe(true);
  });

  it("disciplina sin NINGÚN workout sigue devolviendo null con o sin exclusión (no inventa nada)", () => {
    expect(resolveOrGenerate(IDX, 9, 999, "Z3", 6, 5, 0)).toBeNull();
    expect(resolveOrGenerate(IDX, 9, 999, "Z3", 6, 5, 0, new Set([600]))).toBeNull();
  });

  it("Set de exclusión vacío es un NO-OP: idéntico a omitir el parámetro, `repeated` ausente", () => {
    const a = resolveOrGenerate(IDX, 1, 200, "Z2", 6, 5, 0);
    const b = resolveOrGenerate(IDX, 1, 200, "Z2", 6, 5, 0, new Set());
    expect(a).not.toBeNull();
    expect(b).not.toBeNull();
    expect(a?.block.workoutId).toBe(b?.block.workoutId);
    // `toBeFalsy` colaba tanto `false` como `undefined`; el contrato que dice
    // el nombre del test es AUSENTE, así que se afirma la ausencia.
    expect(b?.repeated).toBeUndefined();
  });

  it("es determinista: mismo input + misma exclusión → mismo resultado", () => {
    const a = resolveOrGenerate(IDX, 1, 999, "Z1", 6, 5, 0, new Set([600]));
    const b = resolveOrGenerate(IDX, 1, 999, "Z1", 6, 5, 0, new Set([600]));
    expect(a).not.toBeNull();
    expect(a?.block.workoutId).toBe(b?.block.workoutId);
    expect(a?.repeated).toBe(b?.repeated);
  });
});

// ---------------------------------------------------------------------------
// resolveOrGenerateAsync — HOOK de generación on-demand (PATH B, eje 2)
// ---------------------------------------------------------------------------
//
// El generador va MOCKEADO (una función async, sin LLM): así testeamos la LÓGICA
// del hook (cuándo genera vs cuándo degrada) de forma pura y determinista.

describe("resolveOrGenerateAsync (PATH B — generación on-demand tras el flag)", () => {
  // Disciplina 1 (natación): Z2 (zona 100) y Z5 (zona 105). NO tiene Z3 ni Z4 —
  // el hueco real del catálogo de nado (docs/metodologias/umbral-natacion-z4.md).
  const IDX: CatalogBlockRow[] = [
    { workoutId: 10, disciplineId: 1, zoneId: 100, zoneCode: "Z2", objectiveId: 5, levelId: 6, estimatedTss: 40 },
    { workoutId: 15, disciplineId: 1, zoneId: 105, zoneCode: "Z5", objectiveId: 7, levelId: 6, estimatedTss: 70 },
    { workoutId: 20, disciplineId: 2, zoneId: 200, zoneCode: "Z2", objectiveId: 5, levelId: 6, estimatedTss: 60 },
  ];

  const STUB_STRUCTURE: WorkoutStructure = { version: 1, steps: [] };

  /** Mock del hook: registra las coordenadas recibidas y devuelve (o no) sesión. */
  function makeHook(returnSession = true) {
    const calls: GenerateOnMissCoord[] = [];
    const hook = async (coord: GenerateOnMissCoord): Promise<GeneratedSession | null> => {
      calls.push(coord);
      if (!returnSession) return null;
      return {
        structure: STUB_STRUCTURE,
        zoneCode: coord.zoneCode, // el generador entrega la zona CORRECTA pedida
        objectiveId: coord.objectiveId,
        levelId: coord.levelId,
        estimatedTss: null,
      };
    };
    return { hook, calls };
  }

  it("match EXACTO → source 'catalog'; el hook NI se llama", async () => {
    const { hook, calls } = makeHook();
    const r = await resolveOrGenerateAsync(IDX, 1, 100, "Z2", 6, 5, 0, { generateOnMiss: hook });
    expect(r?.source).toBe("catalog");
    expect(r?.generated).toBe(false);
    expect(r?.block?.workoutId).toBe(10);
    expect(calls).toHaveLength(0);
  });

  it("SIN flag (opts omitido) → degrada como el síncrono (source 'adapted'), NO genera", async () => {
    const r = await resolveOrGenerateAsync(IDX, 1, 999, "Z4", 6, 7);
    expect(r?.source).toBe("adapted");
    expect(r?.generated).toBe(true);
    expect(r?.block?.zoneCode).toBe("Z5"); // vecino más cercano a Z4
    // Equivalente EXACTO a la decisión del síncrono (cero cambio de comportamiento).
    expect(r?.block?.workoutId).toBe(resolveOrGenerate(IDX, 1, 999, "Z4", 6, 7)?.block.workoutId);
  });

  it("HUECO Z4 + flag ON → GENERA en la zona CORRECTA (Z4), NO degrada", async () => {
    const { hook, calls } = makeHook();
    const r = await resolveOrGenerateAsync(IDX, 1, 999, "Z4", 6, 7, 3, { generateOnMiss: hook });
    expect(r?.source).toBe("generated");
    expect(r?.generated).toBe(true);
    expect(r?.block).toBeNull(); // no hay workoutId: es provisional
    expect(r?.generatedSession?.zoneCode).toBe("Z4"); // zona CORRECTA, no Z5 degradada
    // El hook recibió la coordenada EXACTA del hueco (incluida la semilla).
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ disciplineId: 1, zoneCode: "Z4", objectiveId: 7, levelId: 6, variationSeed: 3 });
  });

  it("HUECO Z3 + flag ON → por debajo de minZone (4) NO genera: degrada (hook nunca llamado)", async () => {
    const { hook, calls } = makeHook();
    const r = await resolveOrGenerateAsync(IDX, 1, 999, "Z3", 6, 5, 0, { generateOnMiss: hook });
    expect(r?.source).toBe("adapted");
    expect(r?.block?.zoneCode).toBe("Z2"); // |3-2|=1 < |3-5|=2
    expect(calls).toHaveLength(0);
  });

  it("minZone configurable: Z3 + minZone 3 → SÍ genera", async () => {
    const { hook, calls } = makeHook();
    const r = await resolveOrGenerateAsync(IDX, 1, 999, "Z3", 6, 5, 0, { generateOnMiss: hook, minZone: 3 });
    expect(r?.source).toBe("generated");
    expect(r?.generatedSession?.zoneCode).toBe("Z3");
    expect(calls).toHaveLength(1);
  });

  it("hook DECLINA (null) → cae al degradado seguro (source 'adapted')", async () => {
    const { hook, calls } = makeHook(false); // devuelve null
    const r = await resolveOrGenerateAsync(IDX, 1, 999, "Z4", 6, 7, 0, { generateOnMiss: hook });
    expect(calls).toHaveLength(1); // se intentó
    expect(r?.source).toBe("adapted"); // pero se degradó
    expect(r?.block?.zoneCode).toBe("Z5");
  });

  it("disciplina SIN workouts + hook que genera → devuelve GENERADO (el síncrono daría null)", async () => {
    // El generador no necesita contenido previo del catálogo: puede rellenar una
    // disciplina vacía. Es una MEJORA sobre el síncrono (que devuelve null).
    const { hook } = makeHook();
    const r = await resolveOrGenerateAsync(IDX, 9, 999, "Z4", 6, 7, 0, { generateOnMiss: hook });
    expect(r?.source).toBe("generated");
    expect(r?.generatedSession?.zoneCode).toBe("Z4");
    // Sin hook, la misma coordenada es irresoluble.
    expect(await resolveOrGenerateAsync(IDX, 9, 999, "Z4", 6, 7)).toBeNull();
  });

  it("disciplina SIN workouts + hook que DECLINA → null (no inventa de cero)", async () => {
    const { hook } = makeHook(false);
    expect(await resolveOrGenerateAsync(IDX, 9, 999, "Z4", 6, 7, 0, { generateOnMiss: hook })).toBeNull();
  });

  it("determinista: mismo input+seed → mismo resultado (catalog y adapted)", async () => {
    const a = await resolveOrGenerateAsync(IDX, 1, 100, "Z2", 6, 5);
    const b = await resolveOrGenerateAsync(IDX, 1, 100, "Z2", 6, 5);
    expect(a).not.toBeNull();
    expect(a?.block?.workoutId).toBe(b?.block?.workoutId);
    const c = await resolveOrGenerateAsync(IDX, 1, 999, "Z4", 6, 7);
    const d = await resolveOrGenerateAsync(IDX, 1, 999, "Z4", 6, 7);
    expect(c).not.toBeNull();
    expect(c?.block?.workoutId).toBe(d?.block?.workoutId);
  });
});

// ---------------------------------------------------------------------------
// resolveOrGenerate — maxZoneNumber (F1 · tope_zona de la ficha del atleta)
// ---------------------------------------------------------------------------
//
// El vocabulario de injuries.ts define tope_zona como "nada por encima de
// Zx": aquí se verifica que el resolver lo cumple al pie de la letra — nunca
// sirve la zona pedida ni una vecina por encima del tope, y si no hay NADA
// al tope o por debajo, devuelve null (hueco, no inventa).

describe("resolveOrGenerate — maxZoneNumber (tope de zona F1)", () => {
  // Disciplina 1: Z2 (zona 100, DOS candidatos), Z3 (zona 103), Z5 (zona 105).
  const IDX: CatalogBlockRow[] = [
    { workoutId: 10, disciplineId: 1, zoneId: 100, zoneCode: "Z2", objectiveId: 5, levelId: 6, estimatedTss: 40 },
    { workoutId: 11, disciplineId: 1, zoneId: 100, zoneCode: "Z2", objectiveId: 5, levelId: 6, estimatedTss: 41 },
    { workoutId: 13, disciplineId: 1, zoneId: 103, zoneCode: "Z3", objectiveId: 5, levelId: 6, estimatedTss: 55 },
    { workoutId: 15, disciplineId: 1, zoneId: 105, zoneCode: "Z5", objectiveId: 7, levelId: 6, estimatedTss: 70 },
  ];

  it("zona pedida POR ENCIMA del tope → NUNCA la sirve; degrada a la más alta permitida (Z3, tope Z3)", () => {
    const r = resolveOrGenerate(IDX, 1, 105, "Z5", 6, 7, 0, undefined, 3);
    expect(r?.block.zoneCode).toBe("Z3");
    expect(r?.block.workoutId).toBe(13);
    expect(r?.generated).toBe(true); // sigue siendo una adaptación de zona
  });

  it("con tope MÁS estricto (Z2), la misma zona pedida (Z5) degrada hasta Z2, nunca Z3", () => {
    const r = resolveOrGenerate(IDX, 1, 105, "Z5", 6, 7, 0, undefined, 2);
    expect(r?.block.zoneCode).toBe("Z2");
    expect([10, 11]).toContain(r?.block.workoutId);
  });

  it("zona pedida YA está al tope o por debajo → sin cambio de comportamiento (match exacto, generated=false)", () => {
    const conTope = resolveOrGenerate(IDX, 1, 100, "Z2", 6, 5, 0, undefined, 4);
    const sinTope = resolveOrGenerate(IDX, 1, 100, "Z2", 6, 5, 0, undefined, undefined);
    expect(conTope?.block.workoutId).toBe(sinTope?.block.workoutId);
    expect(conTope?.generated).toBe(false);
  });

  it("NI al tope ni por debajo hay contenido → null: hueco, NO inventa por encima del tope", () => {
    // Disciplina SOLO tiene Z5; con tope Z2 no hay nada permitido.
    const SOLO_Z5: CatalogBlockRow[] = [
      { workoutId: 99, disciplineId: 1, zoneId: 105, zoneCode: "Z5", objectiveId: 7, levelId: 6, estimatedTss: 70 },
    ];
    expect(resolveOrGenerate(SOLO_Z5, 1, 105, "Z5", 6, 7, 0, undefined, 2)).toBeNull();
  });

  it("maxZoneNumber ausente (undefined) → comportamiento IDÉNTICO a no pasar el parámetro", () => {
    const a = resolveOrGenerate(IDX, 1, 105, "Z5", 6, 7, 3);
    const b = resolveOrGenerate(IDX, 1, 105, "Z5", 6, 7, 3, undefined, undefined);
    expect(a?.block.workoutId).toBe(b?.block.workoutId);
    expect(a?.block.zoneCode).toBe("Z5"); // exacto, sin tope que lo impida
  });

  it("interactúa con excludeWorkoutIds: el reintento SIN exclusión (repeated) sigue respetando el tope", () => {
    // Único candidato AL TOPE (Z2, tope Z2) ya usado esta semana → el
    // reintento sin exclusión repite ese MISMO candidato (mejor repetir real
    // que dejar un hueco), pero JAMÁS sube a Z3/Z5 para evitar la repetición.
    const UNICO: CatalogBlockRow[] = [
      { workoutId: 10, disciplineId: 1, zoneId: 100, zoneCode: "Z2", objectiveId: 5, levelId: 6, estimatedTss: 40 },
      { workoutId: 13, disciplineId: 1, zoneId: 103, zoneCode: "Z3", objectiveId: 5, levelId: 6, estimatedTss: 55 },
    ];
    const r = resolveOrGenerate(UNICO, 1, 103, "Z3", 6, 5, 0, new Set([10]), 2);
    expect(r?.block.zoneCode).toBe("Z2");
    expect(r?.block.workoutId).toBe(10);
    expect(r?.repeated).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// J5 · FALLBACK DE NIVEL — la regla del entrenador (veredicto-juez, hallazgo 5)
// ---------------------------------------------------------------------------
//
// El juez midió 121 asignaciones con el bloque ≥3 niveles por encima del
// atleta (`6x8' PZ4 subiendo puerto` de N10 a un N3): los antiguos tiers 3-4
// no filtraban por nivel. La regla nueva: (1) el nivel más cercano POR DEBAJO,
// da igual la distancia; (2) por encima solo dentro de `maxLevelUp` (+1 por
// defecto, doctrina a calibrar); (3) más allá, el contenido sale MARCADO
// `generated` + `levelExceededUp` → nota `⚙ GENERADO:` + cola «Por validar»,
// jamás como asignación normal en silencio.
//
// Las formas de catálogo de estos fixtures son las REALES (BD 2026-08-21):
// ciclismo Z4/Z5 SOLO tienen celdas N10; natación Z2 tiene un workout por
// nivel en los 10 niveles.

describe("J5 · resolveOrGenerate — tope de nivel hacia ARRIBA", () => {
  // La forma real de `ciclismo Z4`: dos bloques, ambos N10, nada más.
  const SOLO_N10: CatalogBlockRow[] = [
    { workoutId: 41, disciplineId: 1, zoneId: 104, zoneCode: "Z4", objectiveId: 7, levelId: 10, estimatedTss: 80 },
    { workoutId: 42, disciplineId: 1, zoneId: 104, zoneCode: "Z4", objectiveId: 7, levelId: 10, estimatedTss: 85 },
  ];

  it("(a) el caso del juez: atleta N3, celda con solo N10 → sale por el camino ADAPTADO, nunca como normal", () => {
    const r = resolveOrGenerate(SOLO_N10, 1, 104, "Z4", 3, 7);
    expect(r).not.toBeNull();
    expect(r?.block.levelId).toBe(10); // zona/intensidad correcta: se sirve lo que hay…
    expect(r?.generated).toBe(true); // …pero PROVISIONAL → ⚙ GENERADO + pending → «Por validar»
    expect(r?.levelExceededUp).toBe(true); // y con el PORQUÉ, para la nota honesta del caller
  });

  it("(b) atleta N4 con celdas N3 y N7 → elige N3 (por debajo primero), asignación NORMAL", () => {
    const IDX: CatalogBlockRow[] = [
      { workoutId: 73, disciplineId: 1, zoneId: 104, zoneCode: "Z4", objectiveId: 7, levelId: 3, estimatedTss: 50 },
      { workoutId: 77, disciplineId: 1, zoneId: 104, zoneCode: "Z4", objectiveId: 7, levelId: 7, estimatedTss: 70 },
    ];
    const r = resolveOrGenerate(IDX, 1, 104, "Z4", 4, 7);
    expect(r?.block.workoutId).toBe(73);
    expect(r?.generated).toBe(false);
    expect(r?.levelExceededUp).toBeUndefined();
  });

  it("(c) la celda exacta existe → sin cambio alguno (mismo workout, sin marcas)", () => {
    const IDX: CatalogBlockRow[] = [
      ...SOLO_N10,
      { workoutId: 33, disciplineId: 1, zoneId: 104, zoneCode: "Z4", objectiveId: 7, levelId: 3, estimatedTss: 45 },
    ];
    const r = resolveOrGenerate(IDX, 1, 104, "Z4", 3, 7);
    expect(r?.block.workoutId).toBe(33);
    expect(r?.generated).toBe(false);
    expect(r?.levelExceededUp).toBeUndefined();
  });

  it("por debajo manda aunque el de ARRIBA esté más cerca: atleta N4 con N1 y N5 → N1", () => {
    // |4−5|=1 (dentro incluso del tope) pero la regla es POR DEBAJO PRIMERO:
    // un entreno más suave nunca lesiona; uno más duro sin validar, sí puede.
    const IDX: CatalogBlockRow[] = [
      { workoutId: 71, disciplineId: 1, zoneId: 104, zoneCode: "Z4", objectiveId: 7, levelId: 1, estimatedTss: 30 },
      { workoutId: 75, disciplineId: 1, zoneId: 104, zoneCode: "Z4", objectiveId: 7, levelId: 5, estimatedTss: 60 },
    ];
    const r = resolveOrGenerate(IDX, 1, 104, "Z4", 4, 7);
    expect(r?.block.workoutId).toBe(71);
    expect(r?.generated).toBe(false);
  });

  it("entre varios por debajo gana el MÁS CERCANO: atleta N8 con N3 y N5 → N5", () => {
    const IDX: CatalogBlockRow[] = [
      { workoutId: 83, disciplineId: 1, zoneId: 104, zoneCode: "Z4", objectiveId: 7, levelId: 3, estimatedTss: 45 },
      { workoutId: 85, disciplineId: 1, zoneId: 104, zoneCode: "Z4", objectiveId: 7, levelId: 5, estimatedTss: 55 },
    ];
    expect(resolveOrGenerate(IDX, 1, 104, "Z4", 8, 7)?.block.workoutId).toBe(85);
  });

  it("por encima DENTRO del tope (+1) y sin nada por debajo → normal, sin marcar", () => {
    const IDX: CatalogBlockRow[] = [
      { workoutId: 95, disciplineId: 1, zoneId: 104, zoneCode: "Z4", objectiveId: 7, levelId: 5, estimatedTss: 55 },
    ];
    const r = resolveOrGenerate(IDX, 1, 104, "Z4", 4, 7);
    expect(r?.block.workoutId).toBe(95);
    expect(r?.generated).toBe(false);
    expect(r?.levelExceededUp).toBeUndefined();
  });

  it("más allá del tope elige el MENOS malo (el más cercano por encima), marcado: atleta N3 con N7 y N10 → N7", () => {
    const IDX: CatalogBlockRow[] = [
      { workoutId: 97, disciplineId: 1, zoneId: 104, zoneCode: "Z4", objectiveId: 7, levelId: 7, estimatedTss: 70 },
      { workoutId: 90, disciplineId: 1, zoneId: 104, zoneCode: "Z4", objectiveId: 7, levelId: 10, estimatedTss: 80 },
    ];
    const r = resolveOrGenerate(IDX, 1, 104, "Z4", 3, 7);
    expect(r?.block.levelId).toBe(7);
    expect(r?.generated).toBe(true);
    expect(r?.levelExceededUp).toBe(true);
  });

  it("maxLevelUp es DOCTRINA configurable: +7 legaliza el N10 para un N3; +6 lo sigue marcando", () => {
    const legal = resolveOrGenerate(SOLO_N10, 1, 104, "Z4", 3, 7, 0, undefined, undefined, 7);
    expect(legal?.generated).toBe(false);
    expect(legal?.levelExceededUp).toBeUndefined();
    const marcado = resolveOrGenerate(SOLO_N10, 1, 104, "Z4", 3, 7, 0, undefined, undefined, 6);
    expect(marcado?.generated).toBe(true);
    expect(marcado?.levelExceededUp).toBe(true);
  });

  it("el reintento por exclusión (repeated) CONSERVA la marca: repetir no legaliza un nivel excedido", () => {
    const UNICO: CatalogBlockRow[] = [SOLO_N10[0]!];
    const r = resolveOrGenerate(UNICO, 1, 104, "Z4", 3, 7, 0, new Set([41]));
    expect(r?.block.workoutId).toBe(41);
    expect(r?.repeated).toBe(true);
    expect(r?.generated).toBe(true);
    expect(r?.levelExceededUp).toBe(true);
  });

  it("(d) barrido niveles 1-10 × celdas escasas: JAMÁS un salto hacia arriba mayor que el tope sin marcar", () => {
    // Formas escasas reales o plausibles: solo el extremo alto, solo el bajo,
    // dos islas, una celda intermedia… — el catálogo real es así de irregular.
    const shapes: number[][] = [[10], [1], [3, 7], [5], [2, 9], [1, 10], [4, 5, 6], [8], [6, 7]];
    for (const levels of shapes) {
      const idx: CatalogBlockRow[] = levels.map((lvl, i) => ({
        workoutId: 500 + lvl * 10 + i,
        disciplineId: 1,
        zoneId: 104,
        zoneCode: "Z4",
        objectiveId: 7,
        levelId: lvl,
        estimatedTss: 50,
      }));
      for (let athlete = 1; athlete <= 10; athlete++) {
        for (const seed of [0, 1, 5]) {
          const r = resolveOrGenerate(idx, 1, 104, "Z4", athlete, 7, seed);
          expect(r).not.toBeNull();
          const served = r!.block.levelId;
          if (r!.levelExceededUp) {
            // Marcado ⇒ SIEMPRE provisional (cola «Por validar») y de verdad excedido.
            expect(r!.generated).toBe(true);
            expect(served - athlete).toBeGreaterThan(DEFAULT_LEVEL_MAX_UP);
          } else {
            // Sin marcar ⇒ el salto hacia arriba respeta el tope.
            expect(served - athlete).toBeLessThanOrEqual(DEFAULT_LEVEL_MAX_UP);
          }
          // Y si existe ALGO al nivel del atleta o por debajo, lo servido
          // nunca queda por encima de él (la preferencia por debajo).
          if (levels.some((l) => l <= athlete)) {
            expect(served).toBeLessThanOrEqual(athlete);
          }
        }
      }
    }
  });
});

describe("J5 · el 'ascensor' entre semanas — el fallback ya no salta de escalera", () => {
  // La forma REAL de natación Z2 (BD 2026-08-21): un workout por nivel, 10
  // niveles. El `natacion Z2 N10 a un N4` del juez salía de aquí: el SEGUNDO
  // nado Z2 de la semana excluye el workout del nivel exacto (P0
  // anti-duplicado) y el tier sin nivel rotaba por los OTROS 9 NIVELES con la
  // semilla de la semana — cada semana una escalera distinta (nivel, familia y
  // peldaño a saltos). El fallback nuevo cae SIEMPRE al vecino por debajo:
  // nivel estable ⇒ misma familia ⇒ el peldaño progresa dentro de UNA escalera.
  //
  // NOTA de alcance (medido en BD para el informe J5): el ascensor 1→8→10 de
  // carrera Z4 del sprint (`10x500Z4`→`2000+1500+1000+5000Z4`→`5000Z4`) vive
  // ENTERO en la familia 7992c865 a nivel N3 — mismo nivel, misma escalera —
  // así que AQUEL salto es de la selección de peldaño por dureza, no de este
  // fallback. Lo que este fix suaviza es el salto de ESCALERA (nivel/familia)
  // que este test mide.
  const SWIM_Z2: CatalogBlockRow[] = Array.from({ length: 10 }, (_, i) => ({
    workoutId: 901 + i,
    disciplineId: 1,
    zoneId: 100,
    zoneCode: "Z2",
    objectiveId: 5,
    levelId: i + 1,
    estimatedTss: 40,
    familyId: `fam-z2-n${i + 1}`,
    variationIndex: 1,
  }));

  it("celda N4 agotada por la exclusión semanal → semanas con semillas distintas sirven SIEMPRE el N3", () => {
    const excluded = new Set([SWIM_Z2[3]!.workoutId]); // el N4, ya usado esta semana
    const servedLevels = [0, 1, 2, 3, 4, 5].map(
      (weekSeed) => resolveOrGenerate(SWIM_Z2, 1, 100, "Z2", 4, 5, weekSeed, excluded)?.block.levelId,
    );
    // Estable (una sola escalera) y NUNCA por encima del atleta: antes la
    // rotación sin nivel repartía estas 6 semanas entre niveles 1-10.
    expect(new Set(servedLevels)).toEqual(new Set([3]));
  });

  it("…y ese fallback por debajo sigue siendo asignación NORMAL (la brecha la agrega el caller como brecha_nivel)", () => {
    const r = resolveOrGenerate(SWIM_Z2, 1, 100, "Z2", 4, 5, 0, new Set([SWIM_Z2[3]!.workoutId]));
    expect(r?.generated).toBe(false);
    expect(r?.levelExceededUp).toBeUndefined();
    expect(r?.repeated).toBeFalsy();
  });
});

describe("J5 · interacción con la degradación de ZONA y con el PATH B", () => {
  it("la zona correcta con nivel excedido GANA a la zona vecina: el eje de intensidad sigue mandando", () => {
    // Z4 pedida: existe (solo N10). Z3 vecina: existe al nivel del atleta.
    // Doctrina: servir la INTENSIDAD pedida marcada antes que cambiar de zona
    // (un Z3 haciendo de Z4 no es umbral — el porqué del PATH B).
    const IDX: CatalogBlockRow[] = [
      { workoutId: 41, disciplineId: 1, zoneId: 104, zoneCode: "Z4", objectiveId: 7, levelId: 10, estimatedTss: 80 },
      { workoutId: 31, disciplineId: 1, zoneId: 103, zoneCode: "Z3", objectiveId: 7, levelId: 3, estimatedTss: 50 },
    ];
    const r = resolveOrGenerate(IDX, 1, 104, "Z4", 3, 7);
    expect(r?.block.zoneCode).toBe("Z4");
    expect(r?.generated).toBe(true);
    expect(r?.levelExceededUp).toBe(true);
  });

  it("una degradación de zona cuyo único nivel excede el tope arrastra el flag (la nota podrá decirlo)", () => {
    // Z4 pedida SIN catálogo; la vecina Z3 solo tiene N10 → adaptado de zona
    // (generated, como siempre) Y ADEMÁS levelExceededUp.
    const IDX: CatalogBlockRow[] = [
      { workoutId: 39, disciplineId: 1, zoneId: 103, zoneCode: "Z3", objectiveId: 7, levelId: 10, estimatedTss: 60 },
    ];
    const r = resolveOrGenerate(IDX, 1, 999, "Z4", 3, 7);
    expect(r?.generated).toBe(true);
    expect(r?.block.zoneCode).toBe("Z3");
    expect(r?.levelExceededUp).toBe(true);
  });

  it("una degradación de zona AL nivel del atleta no lleva flag de nivel", () => {
    const IDX: CatalogBlockRow[] = [
      { workoutId: 33, disciplineId: 1, zoneId: 103, zoneCode: "Z3", objectiveId: 7, levelId: 3, estimatedTss: 50 },
    ];
    const r = resolveOrGenerate(IDX, 1, 999, "Z4", 3, 7);
    expect(r?.generated).toBe(true);
    expect(r?.levelExceededUp).toBeUndefined();
  });

  it("async: el nivel excedido sale como source 'adapted' con el flag — nunca como 'catalog'", async () => {
    const SOLO_N10: CatalogBlockRow[] = [
      { workoutId: 41, disciplineId: 1, zoneId: 104, zoneCode: "Z4", objectiveId: 7, levelId: 10, estimatedTss: 80 },
    ];
    const r = await resolveOrGenerateAsync(SOLO_N10, 1, 104, "Z4", 3, 7);
    expect(r?.source).toBe("adapted");
    expect(r?.generated).toBe(true);
    expect(r?.levelExceededUp).toBe(true);
  });

  it("async + hook: un hueco de NIVEL no dispara la generación on-demand (la coordenada SÍ tiene catálogo)", async () => {
    const SOLO_N10: CatalogBlockRow[] = [
      { workoutId: 41, disciplineId: 1, zoneId: 104, zoneCode: "Z4", objectiveId: 7, levelId: 10, estimatedTss: 80 },
    ];
    let llamado = false;
    const r = await resolveOrGenerateAsync(SOLO_N10, 1, 104, "Z4", 3, 7, 0, {
      generateOnMiss: async () => {
        llamado = true;
        return null;
      },
    });
    expect(llamado).toBe(false); // el disparador sigue siendo el hueco de COORDENADA
    expect(r?.source).toBe("adapted");
    expect(r?.levelExceededUp).toBe(true);
  });

  it("async: la celda exacta sigue saliendo como 'catalog' limpio (sin flag)", async () => {
    const IDX: CatalogBlockRow[] = [
      { workoutId: 33, disciplineId: 1, zoneId: 104, zoneCode: "Z4", objectiveId: 7, levelId: 3, estimatedTss: 45 },
    ];
    const r = await resolveOrGenerateAsync(IDX, 1, 104, "Z4", 3, 7);
    expect(r?.source).toBe("catalog");
    expect(r?.generated).toBe(false);
    expect(r?.levelExceededUp).toBeUndefined();
  });

  it("determinista: mismo input → mismo resultado y misma marca", () => {
    const SOLO_N10: CatalogBlockRow[] = [
      { workoutId: 41, disciplineId: 1, zoneId: 104, zoneCode: "Z4", objectiveId: 7, levelId: 10, estimatedTss: 80 },
      { workoutId: 42, disciplineId: 1, zoneId: 104, zoneCode: "Z4", objectiveId: 7, levelId: 10, estimatedTss: 85 },
    ];
    const a = resolveOrGenerate(SOLO_N10, 1, 104, "Z4", 3, 7, 4);
    const b = resolveOrGenerate(SOLO_N10, 1, 104, "Z4", 3, 7, 4);
    expect(a).not.toBeNull();
    expect(a?.block.workoutId).toBe(b?.block.workoutId);
    expect(a?.levelExceededUp).toBe(b?.levelExceededUp);
  });
});

describe("zoneNum (exportada para el caller de maxZoneNumber)", () => {
  it("extrae el número de un código de zona", () => {
    expect(zoneNum("Z1")).toBe(1);
    expect(zoneNum("Z8")).toBe(8);
  });

  it("de un RANGO toma el extremo alto (misma lectura que @/lib/zones)", () => {
    expect(zoneNum("Z3-Z5")).toBe(5);
  });

  it("sin dígitos → NaN, NO 0 (con 0 el tope por lesión no se aplicaba nunca)", () => {
    // `Number("".replace(...))` daba 0, y `0 <= maxZoneNumber` es cierto bajo
    // CUALQUIER tope: una zona ilegible colaba por debajo del cap de la lesión
    // en `degradeToNeighbor`. Con NaN toda comparación es false → queda fuera.
    expect(zoneNum("x")).toBeNaN();
    expect(zoneNum("x") <= 2).toBe(false);
  });
});
